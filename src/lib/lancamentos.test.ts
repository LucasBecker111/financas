import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { combinaBusca, combinaTipo, resumo } from "./lancamentos.ts";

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

describe("busca por grafia semelhante", () => {
  it("ignora maiúsculas e acentos, e as palavras podem estar em qualquer ordem e posição", () => {
    assert.equal(combinaBusca("PÃO DE AÇÚCAR 123", "pao acucar"), true);
    assert.equal(combinaBusca("UBER *TRIP", "uber"), true);
    assert.equal(combinaBusca("PG *UBER", "Uber"), true);
    assert.equal(combinaBusca("Uber Eats", "eats uber"), true);
    assert.equal(combinaBusca("Farmácia São João", "farmacia joão"), true);
  });
  it("todas as palavras precisam aparecer; busca vazia acha tudo", () => {
    assert.equal(combinaBusca("UBER *TRIP", "uber eats"), false);
    assert.equal(combinaBusca("Mercado", "  "), true);
  });
});

describe("filtro receitas / despesas", () => {
  const salario = { tipo: "normal", valor_centavos: 500000 };
  const compra = { tipo: "normal", valor_centavos: -12000 };
  const estorno = { tipo: "estorno", valor_centavos: 3000 };
  const pagamento = { tipo: "pagamento_fatura", valor_centavos: -100000 };
  const transf = { tipo: "transferencia", valor_centavos: 50000 };
  it("receitas = entradas; despesas = saídas e estornos", () => {
    assert.deepEqual([salario, compra, estorno, pagamento, transf].map((l) => combinaTipo(l, "receitas")), [true, false, false, false, false]);
    assert.deepEqual([salario, compra, estorno, pagamento, transf].map((l) => combinaTipo(l, "despesas")), [false, true, true, false, false]);
  });
  it("todas mostra também transferências e pagamentos de fatura", () => {
    assert.ok([salario, compra, estorno, pagamento, transf].every((l) => combinaTipo(l, "todas")));
  });
});
