import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Categoria } from "./categorias.ts";
import { restanteDoMes, visaoDoMes } from "./mes.ts";
import { categoriasRecorrentes, previstosDoOrcamento } from "./previstos-orcamento.ts";

const cat = (id: string, tipo: "despesa" | "receita", grupo_id: string | null = null, fixa = false): Categoria => ({
  id, nome: id, tipo, grupo_id, cor: null, ordem: 0, ativa: true, fixa,
});
const categorias = [
  cat("credito", "receita"), cat("salario", "receita", "credito"),
  cat("moradia", "despesa"), cat("aluguel", "despesa", "moradia", true), cat("luz", "despesa", "moradia", true),
  cat("mercado", "despesa", "moradia"),
];
const orcado = new Map([["salario", 2500000], ["aluguel", 409000], ["luz", 18000], ["mercado", 150000]]);
const l = (valor_centavos: number, categoria_id: string | null, extra: object = {}) => ({
  tipo: "normal", valor_centavos, categoria_id, compra_id: null, mes_caixa: "2027-01-01", data: "2027-01-05", cartao_id: null, conta_id: "c", ...extra,
});
const falta = (lancamentos: ReturnType<typeof l>[]) =>
  previstosDoOrcamento({ categorias, orcado, lancamentos }).map((x) => [x.categoria.id, x.centavos]);

describe("previstos do orçamento", () => {
  it("receitas e fixos orçados que ainda não aconteceram; variável fica fora", () => {
    assert.deepEqual(falta([]), [["salario", 2500000], ["aluguel", -409000], ["luz", -18000]]);
  });

  it("o real substitui o previsto; parte paga deixa só a diferença; passar do previsto não sobra nada", () => {
    assert.deepEqual(falta([l(2500000, "salario"), l(-409000, "aluguel"), l(-10000, "luz")]), [["luz", -8000]]);
    assert.deepEqual(falta([l(2600000, "salario"), l(-420000, "aluguel"), l(-20000, "luz")]), []);
    // Transferência e lançamento sem categoria não abatem.
    assert.equal(falta([l(-409000, "aluguel", { tipo: "transferencia" }), l(2500000, null)]).length, 3);
  });

  it("conta única: quando chega, o previsto zera, maior ou menor; e a tela Mês dá o mesmo", () => {
    const cats = categorias.map((c) => (c.id === "luz" ? { ...c, conta_unica: true } : c));
    const orc = new Map([["luz", 18000]]);
    for (const [valor, falta] of [[null, 18000], [15000, 0], [21000, 0]] as const) {
      const lancamentos = valor ? [l(-valor, "luz")] : [];
      const p = previstosDoOrcamento({ categorias: cats, orcado: orc, lancamentos });
      assert.equal(p.reduce((s, x) => s - x.centavos, 0), falta);
      const v = visaoDoMes({ mes: "2027-01", categorias: cats, orcado: orc, meta: 0, lancamentos });
      assert.equal(restanteDoMes(v).fixos, falta);
      assert.equal(v.fixos.comprometido, valor ?? 18000);
      assert.equal(v.disponivel, -(valor ?? 18000));
    }
  });

  it("dá o mesmo total que a tela Mês", () => {
    const lancamentos = [l(-10000, "luz"), l(-5000, "luz", { compra_id: "x" }), l(1000000, "salario"), l(-7000, "mercado")];
    const r = restanteDoMes(visaoDoMes({ mes: "2027-01", categorias, orcado, meta: 0, lancamentos }));
    const p = previstosDoOrcamento({ categorias, orcado, lancamentos });
    const soma = (f: (v: number) => boolean) => p.filter((x) => f(x.centavos)).reduce((s, x) => s + Math.abs(x.centavos), 0);
    assert.equal(soma((v) => v > 0), r.receitas);
    assert.equal(soma((v) => v < 0), r.fixos);
  });
});

describe("reconhecer lançamento que se repete", () => {
  const h = (descricao: string, valor_centavos: number, categoria_id: string, data = "2026-12-01") => ({ id: "h", descricao, valor_centavos, categoria_id, data });
  const n = (id: string, descricao: string, valor_centavos: number) => ({ id, descricao, valor_centavos, data: "2027-01-02" });

  it("mesma descrição, fora números e meses, com valor parecido", () => {
    const hist = [h("BOLETO CONDOMINIO DEZ/26 123", -117600, "condominio"), h("CEMIG 000123", -18000, "luz")];
    assert.deepEqual([...categoriasRecorrentes([n("a", "Boleto Condomínio JAN/27 456", -120000), n("b", "CEMIG 000999", -25000)], hist)], [
      ["condominio", ["a"]], ["luz", ["b"]],
    ]);
  });

  it("mesmo pagador, valores diferentes: salário e reembolso não se confundem", () => {
    const salario = h("PIX RECEBIDO EMPRESA", 2500000, "salario");
    assert.equal(categoriasRecorrentes([n("a", "PIX RECEBIDO EMPRESA", 269000)], [salario]).size, 0);
    const hist = [salario, h("PIX RECEBIDO EMPRESA", 269000, "reembolso", "2026-12-10")];
    assert.deepEqual([...categoriasRecorrentes([n("a", "PIX RECEBIDO EMPRESA", 2550000), n("b", "PIX RECEBIDO EMPRESA", 200000)], hist)], [
      ["salario", ["a"]], ["reembolso", ["b"]],
    ]);
  });

  it("sinal trocado, descrição diferente ou só números: não preenche", () => {
    const hist = [h("ALUGUEL", -409000, "aluguel"), h("123", -100, "luz")];
    assert.equal(categoriasRecorrentes([n("a", "ALUGUEL", 409000), n("b", "OUTRO", -409000), n("c", "456", -100)], hist).size, 0);
  });
});
