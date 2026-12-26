import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Categoria } from "./categorias.ts";
import {
  mediaRecente,
  orcamentoSomado,
  parcelasNosOrcamentos,
  parcelasQueSomam,
  realizadoAVista,
  SEM_DESPESA,
  situacaoDoMes,
  valorDoMes,
  visaoDoAno,
  type LancOrc,
} from "./orcamento.ts";

const cat = (id: string, nome: string, tipo: "despesa" | "receita", grupo_id: string | null = null): Categoria => ({
  id, nome, tipo, grupo_id, cor: null, ordem: 0, ativa: true,
});
const categorias = [
  cat("casa", "Casa", "despesa"),
  cat("aluguel", "Aluguel", "despesa", "casa"),
  cat("mercado", "Mercado", "despesa", "casa"),
  cat("credito", "Crédito", "receita"),
  cat("cdv", "CDV", "receita", "credito"),
];
const l = (mes: string, valor: number, categoria_id: string | null, extra: Partial<LancOrc> = {}): LancOrc => ({
  valor_centavos: valor, mes_caixa: `${mes}-01`, tipo: "normal", categoria_id, compra_id: null, cartao_id: null, ...extra,
});

describe("orçamento", () => {
  it("à vista por categoria: despesa positiva, estorno abate, sem categoria pelo sinal", () => {
    const tipoDe = new Map(categorias.map((c) => [c.id, c.tipo]));
    const r = realizadoAVista(
      [
        l("2027-01", -50000, "mercado"),
        l("2027-01", 2000, "mercado", { tipo: "estorno" }),
        l("2027-01", -3000, null),
        l("2027-01", -99999, null, { tipo: "pagamento_fatura" }),
        l("2027-01", -10000, "mercado", { compra_id: "c1", cartao_id: "k1" }),
      ],
      tipoDe,
    );
    assert.equal(r.get("2027-01")?.get("mercado"), 48000);
    assert.equal(r.get("2027-01")?.get(SEM_DESPESA), 3000);
  });

  it("passado = realizado; atual e futuro = maior entre previsto e realizado", () => {
    assert.equal(situacaoDoMes("2026-11", "2026-12"), "realizado");
    assert.equal(situacaoDoMes("2026-12", "2026-12"), "atual");
    assert.equal(situacaoDoMes("2027-01", "2026-12"), "previsto");
    assert.equal(valorDoMes("realizado", 100, 500), 100);
    assert.equal(valorDoMes("atual", 100, 500), 500);
    assert.equal(valorDoMes("atual", 700, 500), 700);
    assert.equal(valorDoMes("previsto", 0, undefined), 0);
    // Despesa variável em andamento: só o já gasto; no mês futuro, o orçado; receita, a prevista.
    assert.equal(valorDoMes("atual", 100, 500, categorias[2]), 100);
    assert.equal(valorDoMes("previsto", 100, 500, categorias[2]), 500);
    assert.equal(valorDoMes("atual", 100, 500, categorias[4]), 500);
    // Fixa de conta única: a conta que chegou vale no lugar do previsto, mesmo menor.
    const luz = { ...categorias[1], fixa: true, conta_unica: true };
    assert.equal(valorDoMes("atual", 100, 500, luz), 100);
    assert.equal(valorDoMes("atual", 0, 500, luz), 500);
    assert.equal(valorDoMes("atual", 100, 500, { ...luz, conta_unica: false }), 500);
  });

  it("média dos últimos meses fechados, só desde o primeiro mês com dados", () => {
    const real = new Map([
      ["2026-10", new Map([["mercado", 30000]])],
      ["2026-11", new Map([["mercado", 50000]])],
    ]);
    assert.equal(mediaRecente(real, "mercado", "2026-12", "2026-10"), 40000);
    assert.equal(mediaRecente(real, "mercado", "2026-12", null), 0);
  });

  it("visão do ano: categorias, parcelas por categoria à parte, saldo e acumulado", () => {
    const v = visaoDoAno({
      ano: 2027,
      mesAtual: "2027-02",
      categorias,
      lancamentos: [
        l("2027-01", 2545600, "cdv"),
        l("2027-01", -420000, "aluguel"),
        l("2027-01", -60000, "mercado"),
        l("2027-02", -20000, "mercado"),
        l("2027-01", -100000, null, { compra_id: "c1", cartao_id: "caixa" }),
        l("2027-03", -100000, null, { compra_id: "c1", cartao_id: "caixa" }),
        l("2027-01", -30000, "mercado", { compra_id: "c2", cartao_id: "caixa" }),
      ],
      orcamentos: [
        { categoria_id: "cdv", mes: "2027-02-01", valor_centavos: 2545600 },
        { categoria_id: "cdv", mes: "2027-03-01", valor_centavos: 2545600 },
        { categoria_id: "aluguel", mes: "2027-01-01", valor_centavos: 999999 }, // passado: vale o realizado
        { categoria_id: "aluguel", mes: "2027-03-01", valor_centavos: 420000 },
        { categoria_id: "mercado", mes: "2027-02-01", valor_centavos: 50000 },
      ],
    });
    assert.deepEqual(v.meses.slice(0, 3).map((m) => m.situacao), ["realizado", "atual", "previsto"]);

    const casa = v.despesas.find((d) => d.id === "casa")!;
    assert.deepEqual(casa.valores.slice(0, 3), [480000, 20000, 420000]);
    assert.deepEqual(casa.subs.map((s) => s.nome), ["Aluguel", "Mercado"]);
    // Parcelas por grupo → subcategoria da compra; sem categoria por último; não entram em Casa.
    assert.deepEqual(
      v.parcelas.map((p) => [p.id, p.valores.slice(0, 4), p.subs.map((s) => [s.id, s.valores.slice(0, 4)])]),
      [
        ["casa", [30000, 0, 0, 0], [["mercado", [30000, 0, 0, 0]]]],
        [SEM_DESPESA, [100000, 0, 100000, 0], []],
      ],
    );

    assert.deepEqual(v.totais.receitas.slice(0, 4), [2545600, 2545600, 2545600, 0]);
    assert.deepEqual(v.totais.despesas.slice(0, 4), [610000, 20000, 520000, 0]);
    assert.deepEqual(v.totais.saldo.slice(0, 3), [1935600, 2525600, 2025600]);
    assert.equal(v.totais.acumulado[2], 1935600 + 2525600 + 2025600);
  });
  it("parcela de categoria com orçamento no mês gasta o orçamento e não soma de novo no bloco", () => {
    const v = visaoDoAno({
      ano: 2027,
      mesAtual: "2027-01",
      categorias,
      lancamentos: [
        l("2027-01", -33800, "mercado", { compra_id: "aula", cartao_id: "caixa" }),
        l("2027-01", -19900, "mercado", { compra_id: "raquete", cartao_id: "caixa" }),
        l("2027-02", -33800, "mercado", { compra_id: "aula", cartao_id: "caixa" }), // fevereiro sem orçamento
      ],
      orcamentos: [{ categoria_id: "mercado", mes: "2027-01-01", valor_centavos: 33800 }],
    });
    const mercado = v.despesas.find((d) => d.id === "casa")!.subs.find((s) => s.id === "mercado")!;
    assert.deepEqual(mercado.valores.slice(0, 2), [53700, 0]); // janeiro: as duas parcelas no orçamento
    assert.deepEqual(mercado.andamento?.[0], { real: 53700, previsto: 33800 });
    // No bloco Parcelas elas continuam aparecendo, marcadas como já no orçamento.
    const casa = v.parcelas.find((p) => p.id === "casa")!;
    assert.deepEqual(casa.valores.slice(0, 2), [53700, 33800]);
    assert.deepEqual(casa.noOrcamento?.slice(0, 2), [53700, 0]);
    assert.deepEqual([parcelasQueSomam(v.parcelas, 0), parcelasNosOrcamentos(v.parcelas, 0)], [0, 53700]);
    assert.deepEqual([parcelasQueSomam(v.parcelas, 1), parcelasNosOrcamentos(v.parcelas, 1)], [33800, 0]);
    // Total: cada parcela uma vez.
    assert.deepEqual(v.totais.despesas.slice(0, 2), [53700, 33800]);
  });
  it("meses em andamento: do mês atual até o da tela Mês; variável guarda realizado e previsto", () => {
    const v = visaoDoAno({
      ano: 2027,
      mesAtual: "2026-12",
      mesAte: "2027-01",
      categorias: [...categorias.slice(0, 1), { ...categorias[1], fixa: true }, ...categorias.slice(2)],
      lancamentos: [l("2027-01", -40000, "mercado"), l("2027-01", -100000, "aluguel")],
      orcamentos: [
        { categoria_id: "mercado", mes: "2027-01-01", valor_centavos: 150000 },
        { categoria_id: "aluguel", mes: "2027-01-01", valor_centavos: 420000 },
      ],
    });
    assert.deepEqual(v.meses.slice(0, 2).map((m) => m.situacao), ["atual", "previsto"]);
    const casa = v.despesas.find((d) => d.id === "casa")!;
    const mercado = casa.subs.find((s) => s.id === "mercado")!;
    assert.equal(mercado.valores[0], 40000); // soma só o já gasto
    assert.equal(casa.valores[0], 40000 + 420000); // fixo: o previsto até a conta chegar inteira
    assert.deepEqual(mercado.andamento?.slice(0, 2), [{ real: 40000, previsto: 150000 }, null]);
    assert.equal(casa.subs.find((s) => s.id === "aluguel")!.andamento, undefined); // fixo: só o valor
  });
  it("orçamento antigo de um grupo que ganhou subcategorias não conta; as folhas trazem previsto e realizado", () => {
    const v = visaoDoAno({
      ano: 2027,
      mesAtual: "2026-12",
      categorias,
      lancamentos: [l("2027-02", -5000, "casa"), l("2027-02", -7000, "mercado")],
      orcamentos: [
        { categoria_id: "casa", mes: "2027-02-01", valor_centavos: 90000 },
        { categoria_id: "mercado", mes: "2027-02-01", valor_centavos: 20000 },
      ],
    });
    const casa = v.despesas.find((d) => d.id === "casa")!;
    assert.equal(casa.valores[1], 5000 + 20000);
    assert.equal(casa.orcavel, undefined);
    const mercado = casa.subs.find((s) => s.id === "mercado")!;
    assert.deepEqual([mercado.orcavel?.previsto[1], mercado.orcavel?.realizado[1]], [20000, 7000]);
  });
});

describe("orçamento ao excluir categoria", () => {
  it("soma no destino mês a mês, só nos meses das excluídas", () => {
    const o = (categoria_id: string, mes: string, valor_centavos: number) => ({ categoria_id, mes, valor_centavos });
    const r = orcamentoSomado(
      [o("luz", "2027-01-01", 100), o("gas", "2027-01-01", 50), o("luz", "2027-02-01", 100), o("casa", "2027-01-01", 1000), o("casa", "2027-03-01", 1000)],
      ["luz", "gas"],
      "casa",
    );
    assert.deepEqual(r, [o("casa", "2027-01-01", 1150), o("casa", "2027-02-01", 100)]);
  });
});
