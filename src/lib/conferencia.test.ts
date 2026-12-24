import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { conferirParcelas, diferencas, idDaDiferenca, type LancDaFatura } from "./conferencia.ts";
import type { ParcelaConhecida } from "./parcelas-previstas.ts";

const l = (valor: number, mes: string, extra: Partial<LancDaFatura> = {}): LancDaFatura => ({
  pluggy_transaction_id: `t${valor}`,
  valor_centavos: valor,
  vencimento_fatura: `${mes}-05`,
  fatura_manual: false,
  ...extra,
});

describe("conferência da fatura com o banco", () => {
  it("diferença = o que falta para somar o total do banco, sem contar a própria linha de ajuste", () => {
    const d = diferencas(
      [
        { mes: "2027-01", total_centavos: 100000 },
        { mes: "2027-02", total_centavos: 50000 },
        { mes: "2027-03", total_centavos: 1000 },
      ],
      [
        l(-90000, "2027-01"),
        l(5000, "2027-01"), // estorno
        l(-15000, "2027-01", { pluggy_transaction_id: idDaDiferenca("caixa", "2027-01") }),
        l(-50000, "2027-02", { pluggy_transaction_id: null }), // lançada à mão também conta
        l(-3000, "2027-03"),
      ],
    );
    assert.deepEqual([...d], [["2027-01", -15000], ["2027-02", 0], ["2027-03", 2000]]);
  });

  it("compra movida à mão conta na fatura em que o banco a colocou", () => {
    const movida = l(-7000, "2027-02", { pluggy_transaction_id: "m", fatura_manual: true });
    const faturas = [
      { mes: "2027-01", total_centavos: 7000 },
      { mes: "2027-02", total_centavos: 0 },
    ];
    assert.deepEqual([...diferencas(faturas, [movida], new Map([["m", "2027-01"]])).values()].map((x) => x || 0), [0, 0]);
  });

  it("parcelas: chegaram, faltaram, vieram com outro valor e não previstas", () => {
    const p = (id: string, descricao: string, n: number, total: number, valor: number, mes: string): ParcelaConhecida => ({
      id, descricao, compra_id: id.split("-")[0], cartao_id: "caixa", data: "2026-11-01",
      parcela_numero: n, parcela_total: total, valor_centavos: valor, vencimento_fatura: `${mes}-05`,
    });
    const c = conferirParcelas(
      [
        p("a-1", "TV", 1, 3, -10000, "2026-12"), p("a-2", "TV", 2, 3, -10000, "2027-01"),
        p("b-1", "CURSO", 1, 3, -5000, "2026-12"), // não chegou
        p("c-1", "VIAGEM", 1, 3, -20000, "2026-12"), p("c-2", "VIAGEM", 2, 3, -21000, "2027-01"),
        // Duas compras iguais na mesma loja: casa pelo valor.
        p("d-1", "LOJA", 1, 2, -3000, "2026-12"), p("e-1", "LOJA", 1, 2, -8000, "2026-12"),
        p("d-2", "LOJA", 2, 2, -8000, "2027-01"), p("e-2", "LOJA", 2, 2, -3000, "2027-01"),
        p("f-4", "SURPRESA", 4, 6, -900, "2027-01"),
        p("g-1", "NOVA", 1, 2, -700, "2027-01"), // compra nova: normal, não é surpresa
        p("a-3", "TV", 3, 3, -10000, "2027-02"), // fatura seguinte não interfere
      ],
      new Map([["caixa", { diaFechamento: 25, diaVencimento: 5 }]]),
      "2027-01",
    );
    assert.deepEqual([c.previstas, c.chegaram], [5, 4]);
    assert.deepEqual(c.faltaram.map((x) => x.descricao), ["CURSO"]);
    assert.deepEqual(c.outroValor.map((x) => [x.prevista.valor_centavos, x.real.valor_centavos]), [[-20000, -21000]]);
    assert.deepEqual(c.naoPrevistas.map((x) => x.id), ["f-4"]);
  });
});
