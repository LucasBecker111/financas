import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sugerirCategorias, type Classificado } from "./sugestoes.ts";

const h = (descricao: string, categoria_id: string, extra: Partial<Classificado> = {}): Classificado => ({
  descricao, categoria_id, valor_centavos: -1000, tipo: "normal", ...extra,
});
const n = (descricao: string, extra: object = {}) => ({ id: "x", descricao, valor_centavos: -2500, tipo: "normal", ...extra });
const sugestao = (linha: ReturnType<typeof n>, hist: Classificado[]) => sugerirCategorias([linha], hist).get("x");

describe("sugestão de categoria", () => {
  it("mesma descrição, fora números e meses, com qualquer valor", () => {
    assert.equal(sugestao(n("UBER *TRIP 998", { valor_centavos: -90000 }), [h("Uber *Trip 123", "uber")]), "uber");
    assert.equal(sugestao(n("PADARIA SOL"), [h("UBER *TRIP", "uber")]), undefined);
  });

  it("descrição usada de formas diferentes: só sugere com 60% na mesma categoria", () => {
    const um = [h("UBER", "uber"), h("UBER", "ferias")];
    assert.equal(sugestao(n("UBER"), um), undefined);
    assert.equal(sugestao(n("UBER"), [...um, h("UBER", "uber")]), "uber");
  });

  it("compra parcelada conta uma vez só", () => {
    const parcelas = [1, 2, 3, 4].map(() => h("LOJA", "compras", { compra_id: "c1" }));
    assert.equal(sugestao(n("LOJA"), [...parcelas, h("LOJA", "casa"), h("LOJA", "casa")]), "casa");
  });

  it("não mistura entrada com saída nem estorno com receita", () => {
    assert.equal(sugestao(n("LOJA", { valor_centavos: 500, tipo: "estorno" }), [h("LOJA", "compras")]), undefined);
    assert.equal(sugestao(n("LOJA", { valor_centavos: 500 }), [h("LOJA", "reembolso", { valor_centavos: 900, tipo: "estorno" })]), undefined);
  });

  it("descrição genérica não sugere; com o nome de quem recebeu, sim", () => {
    assert.equal(sugestao(n("Pix enviado Pix enviado"), [h("Pix enviado Pix enviado", "casa")]), undefined);
    assert.equal(sugestao(n("PIX ENVIADO Maria"), [h("Pix enviado Maria", "faxina")]), "faxina");
  });

  it("ignora o que já tem categoria, transferência e pagamento de fatura", () => {
    const hist = [h("LOJA", "compras"), h("FATURA X", "compras", { tipo: "pagamento_fatura" })];
    assert.equal(sugestao(n("LOJA", { categoria_id: "casa" }), hist), undefined);
    assert.equal(sugestao(n("LOJA", { tipo: "transferencia" }), hist), undefined);
    assert.equal(sugestao(n("FATURA X", { tipo: "pagamento_fatura" }), hist), undefined);
  });
});
