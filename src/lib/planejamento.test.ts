import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Categoria } from "./categorias.ts";
import { visaoDoAno, type LancOrc } from "./orcamento.ts";
import { diferencaPorMes, lerSimulacao, mesesDoProjeto, planejar, SEM_CATEGORIA, textoPorMes, type EntradaSimulacao, type Simulacao } from "./planejamento.ts";

const c = (id: string, grupo_id: string | null = null, tipo: Categoria["tipo"] = "despesa", extra: Partial<Categoria> = {}): Categoria => ({
  id, nome: id, grupo_id, tipo, ordem: 0, cor: null, ativa: true, ...extra,
});
const categorias = [c("casa"), c("aluguel", "casa", "despesa", { fixa: true }), c("mercado", "casa"), c("lazer"), c("salario", null, "receita")];
const MESES = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, "0")}`);
const orcamentos = MESES.flatMap((m) =>
  Object.entries({ aluguel: 300000, mercado: 100000, lazer: 50000, salario: 1000000 }).map(([categoria_id, valor_centavos]) => ({
    categoria_id, mes: `${m}-01`, valor_centavos,
  })),
);
const l = (mes: string, valor: number, categoria_id: string | null, extra: Partial<LancOrc> = {}): LancOrc => ({
  valor_centavos: valor, mes_caixa: `${mes}-01`, tipo: "normal", categoria_id, compra_id: null, cartao_id: null, ...extra,
});
const lancamentos = [
  l("2027-02", -40000, "mercado"), // já gasto
  l("2027-03", -7000, null, { compra_id: "x", cartao_id: "k" }), // parcela já feita
];
const visao = visaoDoAno({ ano: 2027, mesAtual: "2026-12", mesAte: "0000-00", categorias, lancamentos, orcamentos });
const sim = (s: Partial<Simulacao>): Simulacao => ({
  id: "s", nome: "S", tipo: "gasto", categoria_id: null, forma: null, valor_centavos: null, percentual: null,
  parcelas: null, mes_inicio: "2027-02-01", mes_fim: null, ativa: true, ...s,
});
const plano = (...simulacoes: Simulacao[]) => planejar({ visao, de: "2027-02", simulacoes });
const BASE = 11 * 550000 - 7000; // economia de fev a dez com o orçamento

describe("planejamento", () => {
  it("sem simulação: orçamento inteiro de fevereiro a dezembro, com as parcelas já feitas", () => {
    const p = plano();
    assert.equal(p.meses.length, 11);
    assert.equal(p.parcelas, 7000);
    assert.deepEqual(p.economia, { base: BASE, simulado: BASE });
    // Variável em mês em andamento conta inteira (100000), não só os 40000 gastos.
    assert.deepEqual(p.grupos.map((g) => [g.id, g.base]), [["casa", 11 * 400000], ["lazer", 11 * 50000]]);
    assert.equal(p.meses.at(-1)!.acumulada.base, BASE);
    assert.deepEqual(p.antes, { meses: ["2027-01"], economia: 550000 });
    assert.equal(p.gastos.base, p.grupos.reduce((s, g) => s + g.base, 0) + p.parcelas);
  });

  it("projeto parcelado: centavos na primeira e o que passa de dezembro fica à parte", () => {
    const s = sim({ forma: "parcelada", valor_centavos: 100001, parcelas: 4, mes_inicio: "2027-11-01", categoria_id: "mercado" });
    assert.deepEqual(mesesDoProjeto(s).map((m) => [m.mes, m.centavos]), [["2027-11", 25001], ["2027-12", 25000], ["2028-01", 25000], ["2028-02", 25000]]);
    const p = plano(s);
    assert.deepEqual(p.impactos.get("s"), { economia: -50001, depois: 50000 });
    assert.equal(p.grupos.find((g) => g.id === "casa")!.simulado, 11 * 400000 + 50001); // soma no grupo da subcategoria
  });

  it("projeto sem categoria tem linha própria; receita extra aumenta a economia", () => {
    const p = plano(
      sim({ id: "a", forma: "unica", valor_centavos: 9000, mes_inicio: "2027-05-01" }),
      sim({ id: "b", tipo: "receita", forma: "mensal", valor_centavos: 1000, mes_inicio: "2027-10-01", mes_fim: "2028-03-01" }),
    );
    assert.deepEqual(p.grupos.at(-1), {
      id: SEM_CATEGORIA, nome: "Projetos sem categoria", cor: null, base: 0, simulado: 9000, efeitos: [],
      subs: [{ id: "a", nome: "S", base: 0, simulado: 9000, efeitos: [] }],
    });
    assert.equal(p.economia.simulado, BASE - 9000 + 3000);
    assert.equal(p.impactos.get("b")!.depois, 3000);
  });

  it("desligada não entra na conta, mas mostra o efeito", () => {
    const p = plano(sim({ forma: "unica", valor_centavos: 9000, ativa: false }));
    assert.equal(p.economia.simulado, BASE);
    assert.equal(p.impactos.get("s")!.economia, -9000);
  });

  it("reduzir não passa do que já foi gasto; aumentar em % vale no grupo inteiro", () => {
    const menos = plano(sim({ tipo: "ajuste", categoria_id: "mercado", valor_centavos: -80000, mes_inicio: "2027-02-01", mes_fim: "2027-03-01" }));
    assert.equal(menos.impactos.get("s")!.economia, 60000 + 80000); // fevereiro já tinha 40000 gastos
    const mais = plano(sim({ tipo: "ajuste", categoria_id: "casa", percentual: 10, mes_inicio: "2027-12-01", mes_fim: "2027-12-01" }));
    assert.equal(mais.impactos.get("s")!.economia, -40000);
  });

  it("cortar zera a categoria no período, mantendo o já gasto, e vale sobre os ajustes", () => {
    const corte = sim({ id: "c", tipo: "corte", categoria_id: "mercado", mes_inicio: "2027-01-01", mes_fim: "2027-04-01" });
    const ajuste = sim({ id: "a", tipo: "ajuste", categoria_id: "mercado", valor_centavos: 5000, mes_inicio: "2027-03-01", mes_fim: "2027-03-01" });
    assert.equal(plano(corte).impactos.get("c")!.economia, 60000 + 200000); // janeiro está fora do período
    assert.equal(plano(corte, ajuste).economia.simulado, BASE + 260000);
  });

  it("ajuste de categoria apagada não tem efeito; receita também pode ser ajustada", () => {
    assert.equal(plano(sim({ tipo: "corte", mes_fim: "2027-12-01" })).economia.simulado, BASE);
    const r = plano(sim({ tipo: "ajuste", categoria_id: "salario", percentual: 5, mes_inicio: "2027-12-01", mes_fim: "2027-12-01" }));
    assert.equal(r.impactos.get("s")!.economia, 50000);
  });
});

describe("categoria aberta", () => {
  it("cada subcategoria mostra o valor do período e as simulações que a mudam", () => {
    const p = plano(
      sim({ id: "v", nome: "Viagem", forma: "unica", valor_centavos: 9000, categoria_id: "mercado" }),
      sim({ id: "t", nome: "Tudo", tipo: "ajuste", categoria_id: "casa", percentual: 10, mes_inicio: "2027-12-01", mes_fim: "2027-12-01" }),
      sim({ id: "g", nome: "Obra", forma: "unica", valor_centavos: 7000, categoria_id: "casa" }),
      sim({ id: "l", nome: "Sem lazer", tipo: "corte", categoria_id: "lazer", mes_inicio: "2027-12-01", mes_fim: "2027-12-01" }),
      sim({ id: "off", forma: "unica", valor_centavos: 1, categoria_id: "mercado", ativa: false }),
    );
    const casa = p.grupos.find((g) => g.id === "casa")!;
    assert.deepEqual(casa.subs, [
      { id: "aluguel", nome: "aluguel", base: 3300000, simulado: 3330000, efeitos: [{ id: "t", nome: "Tudo", valor: 30000 }] },
      {
        id: "mercado", nome: "mercado", base: 1100000, simulado: 1119000,
        efeitos: [{ id: "v", nome: "Viagem", valor: 9000 }, { id: "t", nome: "Tudo", valor: 10000 }],
      },
      { id: "g", nome: "Obra", base: 0, simulado: 7000, efeitos: [] },
    ]);
    // Grupo sem subcategorias: o efeito fica nele mesmo.
    const lazer = p.grupos.find((g) => g.id === "lazer")!;
    assert.deepEqual([lazer.subs, lazer.efeitos], [[], [{ id: "l", nome: "Sem lazer", valor: -50000 }]]);
    // Tudo fecha: subcategorias com o grupo, grupos com o total.
    for (const g of p.grupos) if (g.subs.length) assert.equal(g.simulado, g.subs.reduce((s, x) => s + x.simulado, 0));
    assert.equal(p.gastos.simulado, p.grupos.reduce((s, g) => s + g.simulado, 0) + p.parcelas);
    assert.equal(p.parcelasPorGrupo.reduce((s, g) => s + g.valor, 0), p.parcelas);
  });

  it("corte sobre ajuste: cada simulação mostra a sua parte e a soma fecha", () => {
    const p = plano(
      sim({ id: "c", nome: "lazer", tipo: "corte", categoria_id: "lazer", mes_inicio: "2027-12-01", mes_fim: "2027-12-01" }),
      sim({ id: "a", tipo: "ajuste", categoria_id: "lazer", valor_centavos: 1000, mes_inicio: "2027-12-01", mes_fim: "2027-12-01" }),
    );
    const lazer = p.grupos.find((g) => g.id === "lazer")!;
    assert.deepEqual(lazer.efeitos.map((x) => [x.nome, x.valor]), [["S", 1000], ["Cortar lazer", -51000]]);
    assert.equal(lazer.simulado, lazer.base - 50000);
  });
});

describe("novo valor", () => {
  const novo = (s: Partial<Simulacao>) => sim({ tipo: "valor", mes_inicio: "2027-02-01", mes_fim: "2027-03-01", ...s });

  it("a categoria passa ao valor no período, sem ficar abaixo do já gasto", () => {
    assert.equal(plano(novo({ categoria_id: "mercado", valor_centavos: 130000 })).impactos.get("s")!.economia, -60000);
    // Fevereiro já tem 40000 gastos: fica nos 40000; março cai para 30000.
    assert.equal(plano(novo({ categoria_id: "mercado", valor_centavos: 30000 })).impactos.get("s")!.economia, 60000 + 70000);
  });

  it("no grupo, divide na proporção de cada subcategoria e nomeia a mudança", () => {
    const p = plano(novo({ nome: "casa", categoria_id: "casa", valor_centavos: 440000, mes_inicio: "2027-12-01", mes_fim: "2027-12-01" }));
    const casa = p.grupos.find((g) => g.id === "casa")!;
    assert.deepEqual(casa.subs.map((s) => [s.id, s.simulado - s.base]), [["aluguel", 30000], ["mercado", 10000]]);
    assert.equal(casa.subs[0].efeitos[0].nome.replace(/\u00a0/g, " "), "casa a R$ 4.400/mês");
  });

  it("funciona em categoria sem orçamento; no grupo sem valor vira linha própria", () => {
    const cats = [...categorias, c("viagem"), c("ferias", "viagem"), c("passeio", "viagem")];
    const v = visaoDoAno({ ano: 2027, mesAtual: "2026-12", mesAte: "0000-00", categorias: cats, lancamentos, orcamentos });
    const de = (categoria_id: string) =>
      planejar({ visao: v, de: "2027-02", simulacoes: [novo({ categoria_id, valor_centavos: 50000 })] }).grupos.find((g) => g.id === "viagem")!;
    assert.deepEqual(de("ferias").subs.map((s) => [s.id, s.simulado]), [["ferias", 100000]]);
    assert.deepEqual([de("viagem").simulado, de("viagem").subs.map((s) => [s.id, s.simulado])], [100000, [["s", 100000]]]);
  });

  it("mostra a diferença por mês enquanto se digita", () => {
    const v = [100, 100, 200].map((n, i) => ({ mes: `2027-0${i + 1}`, centavos: n * 100 }));
    const d = (novo: number, a: string, b: string) => diferencaPorMes(novo, v, a, b).replace(/\u00a0/g, " ");
    assert.equal(d(8000, "2027-01", "2027-02"), "R$ 20 a menos por mês");
    assert.equal(d(20000, "2027-02", "2027-03"), "R$ 50 a mais por mês, em média");
    assert.equal(d(10000, "2027-01", "2027-02"), "Igual ao orçamento atual");
    assert.equal(d(10000, "2028-01", "2028-02"), "");
  });
});

describe("valor por mês", () => {
  const texto = (...cs: number[]) => textoPorMes(cs.map((centavos, i) => ({ mes: `2027-0${i + 1}`, centavos }))).replace(/\u00a0/g, " ");

  it("igual em todos, igual em alguns, um só mês, variando e vazio", () => {
    assert.equal(texto(150000, 150000, 150000), "R$ 1.500/mês");
    assert.equal(texto(13750, 13750), "R$ 137,50/mês");
    assert.equal(texto(0, 10800, 10800), "R$ 108/mês em 2 meses");
    assert.equal(texto(0, 70000, 0), "R$ 700, só em fevereiro");
    assert.equal(texto(100000, 200000, 0), "média de R$ 1.000/mês");
    assert.equal(texto(0, 0), "");
  });

  it("no plano vale o orçamento do período, sem as simulações", () => {
    const p = plano(sim({ tipo: "ajuste", categoria_id: "mercado", percentual: 50, mes_fim: "2027-12-01" }));
    const de = (id: string) => p.porMes.get(id)?.replace(/\u00a0/g, " ");
    assert.deepEqual([de("casa"), de("mercado"), de("salario")], ["R$ 4.000/mês", "R$ 1.000/mês", "R$ 10.000/mês"]);
  });
});

describe("formulário da simulação", () => {
  const e = (x: Partial<EntradaSimulacao>): EntradaSimulacao => ({
    tipo: "gasto", nome: "Viagem", categoriaId: "", forma: "unica", valor: "1.200,50", parcelas: "", direcao: "reduzir",
    unidade: "reais", inicio: "2027-08", fim: "2027-12", ...x,
  });
  const ler = (x: Partial<EntradaSimulacao>) => lerSimulacao(e(x), categorias);

  it("monta a linha de cada tipo só com os campos dele", () => {
    const base = { nome: "Viagem", categoria_id: null, forma: null, valor_centavos: null, percentual: null, parcelas: null, mes_inicio: "2027-08-01", mes_fim: null };
    assert.deepEqual(ler({}), { ...base, tipo: "gasto", forma: "unica", valor_centavos: 120050 });
    assert.deepEqual(ler({ forma: "parcelada", parcelas: "4" }), { ...base, tipo: "gasto", forma: "parcelada", valor_centavos: 120050, parcelas: 4 });
    assert.deepEqual(ler({ tipo: "ajuste", nome: "", categoriaId: "mercado", valor: "200" }), {
      ...base, tipo: "ajuste", nome: "mercado", categoria_id: "mercado", valor_centavos: -20000, mes_fim: "2027-12-01",
    });
    assert.deepEqual(ler({ tipo: "ajuste", categoriaId: "mercado", unidade: "percentual", direcao: "aumentar", valor: "10%" }), {
      ...base, tipo: "ajuste", categoria_id: "mercado", percentual: 10, mes_fim: "2027-12-01",
    });
    assert.deepEqual(ler({ tipo: "corte", categoriaId: "lazer", valor: "" }), { ...base, tipo: "corte", categoria_id: "lazer", mes_fim: "2027-12-01" });
  });

  it("novo valor vira o tipo valor; zero manda usar Cortar", () => {
    const l = ler({ tipo: "ajuste", nome: "", categoriaId: "mercado", direcao: "valor", unidade: "percentual", valor: "1.300" });
    assert.ok(!("erro" in l));
    assert.deepEqual([l.tipo, l.valor_centavos, l.percentual, l.mes_fim], ["valor", 130000, null, "2027-12-01"]);
    assert.deepEqual(ler({ tipo: "ajuste", categoriaId: "mercado", direcao: "valor", valor: "0" }), { erro: "Para zerar a categoria, use Cortar." });
  });

  it("avisa o que falta", () => {
    for (const x of [
      { nome: " " }, { valor: "abc" }, { valor: "0" }, { forma: "parcelada", parcelas: "1" }, { forma: "mensal", fim: "2027-07" },
      { tipo: "ajuste" }, { tipo: "corte" }, { categoriaId: "salario" }, { tipo: "receita", categoriaId: "lazer" }, { inicio: "" }, { tipo: "x" },
      { tipo: "ajuste", categoriaId: "mercado", unidade: "percentual", valor: "101" },
    ]) assert.ok("erro" in ler(x), JSON.stringify(x));
  });
});
