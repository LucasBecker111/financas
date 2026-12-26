import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { categoriasDasSubstituidas, categoriasHerdadas, combinaBusca, combinaTipo, resumo } from "./lancamentos.ts";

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
  it("parcelas: só lançamentos de compra parcelada", () => {
    const parcela = { tipo: "normal", valor_centavos: -15000, compra_id: "c1" };
    assert.deepEqual([salario, compra, estorno, parcela].map((l) => combinaTipo(l, "parcelas")), [false, false, false, true]);
  });
  it("todas mostra também transferências e pagamentos de fatura", () => {
    assert.ok([salario, compra, estorno, pagamento, transf].every((l) => combinaTipo(l, "todas")));
  });
});

describe("banco trocou o id do lançamento", () => {
  const l = (id: string, categoria_id: string | null, extra = {}) => ({
    id, categoria_id, descricao: "PADARIA", valor_centavos: -1000, data: "2026-12-10", parcela_numero: null, ...extra,
  });
  it("o novo recebe a categoria do antigo, um para um", () => {
    const r = categoriasDasSubstituidas(
      [l("v1", "mercado"), l("v2", "lazer", { data: "2026-12-11" }), l("v3", null)],
      [l("n2", null, { data: "2026-12-11" }), l("n1", null), l("n3", null)],
    );
    assert.deepEqual([...r], [["mercado", ["n1"]], ["lazer", ["n2"]]]);
  });
  it("valor, parcela ou data diferentes não são o mesmo lançamento", () => {
    const novos = [
      l("a", null, { valor_centavos: -1001 }),
      l("b", null, { parcela_numero: 2 }),
      l("c", null, { data: "2026-12-13" }),
      l("d", "saude"),
    ];
    assert.equal(categoriasDasSubstituidas([l("v", "mercado")], novos).size, 0);
  });
});

describe("parcela nova herda a categoria da compra", () => {
  it("preenche só as sem categoria, com a da parcela de maior número classificada", () => {
    const p = (id: string, compra_id: string | null, categoria_id: string | null, parcela_numero: number) => ({
      id, compra_id, categoria_id, parcela_numero,
    });
    const r = categoriasHerdadas([
      p("a1", "A", "vestuario", 1),
      p("a2", "A", "presentes", 2), // "só esta" mudou: vale a mais recente
      p("a3", "A", null, 3),
      p("b1", "B", null, 1), // compra sem categoria: nada a herdar
      p("c1", "C", "saude", 1),
      p("c2", "C", "viagens", 2), // já escolhida: não muda
      p("x", null, null, 1),
    ]);
    assert.deepEqual([...r], [["presentes", ["a3"]]]);
  });
});
