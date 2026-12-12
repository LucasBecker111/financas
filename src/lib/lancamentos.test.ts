import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resumo } from "./lancamentos.ts";

describe("resumo do mês", () => {
  it("pagamento de fatura e transferência não contam como despesa", () => {
    assert.deepEqual(
      resumo([
        { tipo: "normal", valor_centavos: 500000 }, // salário
        { tipo: "normal", valor_centavos: -120000 }, // compra no cartão
        { tipo: "estorno", valor_centavos: 20000 },
        { tipo: "pagamento_fatura", valor_centavos: -100000 },
        { tipo: "transferencia", valor_centavos: -50000 },
      ]),
      { entradas: 520000, saidas: -120000, resultado: 400000 },
    );
  });
});
