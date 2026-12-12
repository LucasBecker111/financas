import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { faturaDaCompra, parcelar } from "./fatura.ts";

const cartao = { diaFechamento: 25, diaVencimento: 5 };

describe("faturaDaCompra", () => {
  it("compra antes do fechamento entra na fatura do mês", () => {
    assert.deepEqual(faturaDaCompra("2026-12-10", cartao), {
      fechamento: "2026-12-25",
      vencimento: "2027-01-05",
      mesCaixa: "2027-01",
    });
  });

  it("compra no dia do fechamento ainda entra na fatura atual", () => {
    assert.equal(faturaDaCompra("2026-12-25", cartao).mesCaixa, "2027-01");
  });

  it("compra a partir do dia seguinte ao fechamento vai para a próxima fatura", () => {
    assert.deepEqual(faturaDaCompra("2026-12-26", cartao), {
      fechamento: "2027-01-25",
      vencimento: "2027-02-05",
      mesCaixa: "2027-02",
    });
  });

  it("vencimento depois do fechamento cai no mesmo mês do fechamento", () => {
    const c = { diaFechamento: 3, diaVencimento: 10 };
    assert.equal(faturaDaCompra("2026-12-02", c).vencimento, "2026-12-10");
    assert.equal(faturaDaCompra("2026-12-04", c).vencimento, "2027-01-10");
  });

  it("dia que não existe no mês vira o último dia", () => {
    const c = { diaFechamento: 30, diaVencimento: 31 };
    assert.deepEqual(faturaDaCompra("2027-02-28", c), {
      fechamento: "2027-02-28",
      vencimento: "2027-02-28",
      mesCaixa: "2027-02",
    });
    assert.equal(faturaDaCompra("2027-03-31", c).fechamento, "2027-04-30");
  });

  it("rejeita data inválida", () => {
    assert.throws(() => faturaDaCompra("2027-02-30", cartao));
    assert.throws(() => faturaDaCompra("12/10/2026", cartao));
  });
});

describe("parcelar", () => {
  it("uma parcela por fatura, sobra de centavos na primeira", () => {
    const p = parcelar(-10000, 3, "2026-12-26", cartao);
    assert.deepEqual(
      p.map((x) => [x.numero, x.valorCentavos, x.mesCaixa]),
      [
        [1, -3334, "2027-02"],
        [2, -3333, "2027-03"],
        [3, -3333, "2027-04"],
      ],
    );
    assert.equal(p.reduce((s, x) => s + x.valorCentavos, 0), -10000);
  });

  it("atravessa a virada de ano", () => {
    const p = parcelar(-1200, 12, "2026-03-01", cartao);
    assert.equal(p[0].mesCaixa, "2026-04");
    assert.equal(p[11].mesCaixa, "2027-03");
  });

  it("rejeita valor não inteiro ou parcelas inválidas", () => {
    assert.throws(() => parcelar(10.5, 2, "2026-12-01", cartao));
    assert.throws(() => parcelar(1000, 0, "2026-12-01", cartao));
  });
});
