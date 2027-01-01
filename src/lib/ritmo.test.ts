import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Categoria } from "./categorias.ts";
import { visaoDoMes, type LancMes } from "./mes.ts";
import { ritmoDoMes } from "./ritmo.ts";

const cat = (id: string, fixa = false, grupo_id: string | null = "g"): Categoria => ({
  id, nome: id, tipo: "despesa", grupo_id, cor: null, ordem: 0, ativa: true, fixa,
});
const categorias = [cat("g", false, null), cat("mercado"), cat("academia"), cat("farmacia"), cat("luz", true), cat("solta"), { ...cat("salario", false, null), tipo: "receita" as const }];
const orcado = new Map([["mercado", 100000], ["academia", 18000], ["farmacia", 10000], ["luz", 20000], ["salario", 400000]]);

let n = 0;
const l = (categoria_id: string, valor: number, extra: Partial<LancMes> = {}): LancMes => ({
  id: `l${++n}`, descricao: "x", valor_centavos: -valor, mes_caixa: "2027-02-01", data: "2026-12-28",
  tipo: "normal", categoria_id, cartao_id: "c", conta_id: null, ...extra,
});
const ritmo = (lancamentos: LancMes[], hoje = "2027-01-01", mes = "2027-02") =>
  ritmoDoMes({ visao: visaoDoMes({ mes, categorias, lancamentos, orcado, meta: 0 }), lancamentos, mes, hoje });

describe("ritmo de gasto", () => {
  it("período da fatura, contando hoje", () => {
    const r = ritmo([])!;
    assert.deepEqual([r.fecha, r.diasTotais, r.diasRestantes], ["2027-01-24", 31, 24]);
    assert.equal(r.decorrido, 8 / 31);
    // disponível = 4.000 − 200 de luz
    assert.equal(Math.round(r.porSemana), Math.round((380000 / 24) * 7));
    assert.equal(ritmo([], "2027-01-24")!.diasRestantes, 1);
    assert.equal(ritmo([], "2026-12-25")!.diasRestantes, 31);
  });

  it("só no mês da tela Mês", () => {
    assert.equal(ritmo([], "2027-01-25"), null);
    assert.equal(ritmo([], "2027-01-01", "2027-01"), null);
  });

  it("chama atenção 15 pontos à frente do tempo, com mais de uma compra", () => {
    // passaram 8/31 = 25,8%: entra a partir de 40,8%
    assert.deepEqual(ritmo([l("mercado", 30000), l("mercado", 10000)])!.atencao, []);
    const [c] = ritmo([l("mercado", 30000), l("mercado", 12000)])!.atencao;
    assert.equal(c.nome, "mercado");
    assert.equal(Math.round(c.porSemana), Math.round((58000 / 24) * 7));
  });

  it("cobrança única dentro do limite não entra; parcelada conta como uma", () => {
    assert.deepEqual(ritmo([l("academia", 17990)])!.atencao, []);
    const p = { compra_id: "c1" };
    assert.deepEqual(ritmo([l("academia", 9000, p), l("academia", 8990, p)])!.atencao, []);
  });

  it("quem passou do limite entra sempre, a mais usada primeiro; fixo e sem orçamento, nunca", () => {
    const r = ritmo([l("farmacia", 11500), l("mercado", 50000), l("mercado", 5000), l("luz", 30000), l("luz", 100), l("solta", 9000), l("solta", 1)])!;
    assert.deepEqual(r.atencao.map((c) => [c.nome, c.sobra, c.porSemana > 0]), [["farmacia", -1500, false], ["mercado", 45000, true]]);
  });

  it("mês no negativo não tem valor por semana", () => {
    assert.equal(ritmo([l("mercado", 900000)])!.porSemana, 0);
  });
});
