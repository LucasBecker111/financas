import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buscarTudo, fimDoMes, saldosNaData, serieDeSaldo } from "./contas.ts";

describe("saldos das contas", () => {
  const contas = [
    { id: "a", nome: "A", tipo: "corrente", saldo_inicial_centavos: 1000 },
    { id: "b", nome: "B", tipo: "corrente", saldo_inicial_centavos: 0 },
  ];
  const movs = [
    { conta_id: "a", data: "2026-11-30", valor_centavos: 500 },
    { conta_id: "a", data: "2026-12-02", valor_centavos: -200 },
    { conta_id: "b", data: "2026-12-02", valor_centavos: 300 },
    { conta_id: "b", data: "2026-12-05", valor_centavos: -100 },
  ];

  it("saldo na data ignora o que vem depois", () => {
    assert.deepEqual(
      saldosNaData(contas, movs, "2026-12-02").map((c) => c.saldo),
      [1300, 300],
    );
  });

  it("série diária parte do saldo antes do mês e repete o saldo nos dias sem movimento", () => {
    assert.deepEqual(serieDeSaldo(1000, movs, "2026-12-01", "2026-12-05"), [
      { data: "2026-12-01", saldo: 1500 },
      { data: "2026-12-02", saldo: 1600 },
      { data: "2026-12-03", saldo: 1600 },
      { data: "2026-12-04", saldo: 1600 },
      { data: "2026-12-05", saldo: 1500 },
    ]);
  });

  it("fim do mês, inclusive fevereiro e ano bissexto", () => {
    assert.equal(fimDoMes("2026-12"), "2026-12-31");
    assert.equal(fimDoMes("2027-02"), "2027-02-28");
    assert.equal(fimDoMes("2028-02"), "2028-02-29");
  });

  it("buscarTudo lê páginas até vir uma incompleta", async () => {
    const linhas = Array.from({ length: 2500 }, (_, i) => i);
    const lidas = await buscarTudo<number>(async (de, ate) => ({ data: linhas.slice(de, ate + 1), error: null }));
    assert.equal(lidas.length, 2500);
  });
});
