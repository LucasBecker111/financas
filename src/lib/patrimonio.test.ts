import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calcularPatrimonio, classeDoInvestimento, type Investimento } from "./patrimonio.ts";

const inv = (id: string, tipo: string, saldo: number, situacao: string | null = "ACTIVE"): Investimento => ({
  id,
  nome: id,
  tipo,
  subtipo: null,
  instituicao: "XP",
  saldo_centavos: saldo,
  situacao,
});

describe("patrimônio", () => {
  const p = calcularPatrimonio({
    hoje: "2026-12-20",
    contas: [
      { id: "itau", nome: "Itaú", saldo: 500000 },
      { id: "xp", nome: "XP", saldo: -20000 }, // no negativo: vira dívida
    ],
    investimentos: [
      inv("cdb1", "FIXED_INCOME", 10000000),
      inv("cdb2", "FIXED_INCOME", 5000000),
      inv("fundo", "MUTUAL_FUND", 3000000),
      inv("resgatado", "MUTUAL_FUND", 0, "TOTAL_WITHDRAWAL"),
      inv("velho", "ETF", 100, "TOTAL_WITHDRAWAL"), // resgatado: não conta
    ],
    bens: [
      { id: "ap", tipo: "bem", nome: "Apartamento", valor_centavos: 50000000 },
      { id: "fin", tipo: "divida", nome: "Financiamento", valor_centavos: 20000000 },
    ],
    faturas: [{ faltaCentavos: 300000 }, { faltaCentavos: 0 }, { faltaCentavos: 150000 }],
    previstas: [
      { valor_centavos: -40000, vencimento: "2027-01-05" },
      { valor_centavos: -40000, vencimento: "2026-12-05" }, // já venceu: não é dívida futura
    ],
  });

  it("soma o que tenho: contas positivas, investimentos ativos e bens", () => {
    assert.equal(p.contas, 500000);
    assert.equal(p.investimentos, 18000000);
    assert.equal(p.bens, 50000000);
    assert.equal(p.ativos, 68500000);
  });

  it("soma o que devo: faturas, parcelas futuras, dívidas e contas no negativo", () => {
    assert.deepEqual(p.dividas, {
      cartoes: 450000,
      parcelasPrevistas: 40000,
      outras: 20000000,
      contasNegativas: 20000,
      total: 20510000,
    });
    assert.equal(p.liquido, 68500000 - 20510000);
  });

  it("investimentos por classe, maior primeiro; resgatados ficam de fora", () => {
    assert.deepEqual(
      p.porClasse.map((c) => [c.classe, c.valor, c.itens.map((i) => i.id)]),
      [
        ["Renda fixa", 15000000, ["cdb1", "cdb2"]],
        ["Fundos", 3000000, ["fundo"]],
      ],
    );
    assert.equal(classeDoInvestimento("ETF"), "ETFs");
    assert.equal(classeDoInvestimento("ALGO_NOVO"), "Outros");
  });
});
