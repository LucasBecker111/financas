import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { comSituacao, comSituacaoGrupo, type FaturaLinha } from "./faturas.ts";

const f = (cartao: string, total: number, pago: number, titular: string | null = null): FaturaLinha => ({
  cartao_id: cartao,
  cartao_nome: cartao,
  fechamento: "2026-11-25",
  vencimento: "2026-12-05",
  mes_caixa: "2026-12-01",
  total_centavos: total,
  pago_centavos: pago,
  lancamentos: 1,
  titular_id: titular,
});

describe("faturas com cartão adicional", () => {
  it("pagamento no titular quita titular e adicional juntos", () => {
    const [t, a] = comSituacaoGrupo([f("caixa", -15000, 20000), f("deborah", -5000, 0, "caixa")], "2026-12-10");
    assert.equal(t.situacao, "paga");
    assert.equal(a.situacao, "paga");
    assert.equal(a.faltaPropriaCentavos, 0);
    assert.equal(a.devidoProprioCentavos, 5000);
  });

  it("a pagar fica no titular (com o adicional); o adicional não soma de novo", () => {
    const [t, a] = comSituacaoGrupo([f("caixa", -15000, 0), f("deborah", -5000, 0, "caixa")], "2026-12-01");
    assert.equal(t.situacao, "fechada");
    assert.equal(t.devidoCentavos, 20000);
    assert.equal(t.faltaCentavos, 20000);
    assert.equal(a.devidoCentavos, 0);
    assert.equal(a.faltaCentavos, 0);
    assert.equal(a.faltaPropriaCentavos, 5000);
  });

  it("pago em parte: o adicional mostra no máximo o próprio valor", () => {
    const [, a] = comSituacaoGrupo([f("caixa", -15000, 17000), f("deborah", -5000, 0, "caixa")], "2026-12-03");
    assert.equal(a.situacao, "parcial");
    assert.equal(a.faltaPropriaCentavos, 3000);
  });

  it("cartão sem adicional continua como antes", () => {
    const r = comSituacao(f("itau", -10000, 4000), "2026-12-10");
    assert.equal(r.situacao, "atrasada");
    assert.equal(r.faltaCentavos, 6000);
    assert.equal(r.devidoCentavos, 10000);
  });
});
