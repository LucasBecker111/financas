import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatarReais, lerValor } from "./dinheiro.ts";
import { dataBr, ehData, ehMes, hoje, nomeDoMes, saudacao, somarMeses } from "./datas.ts";

describe("dinheiro", () => {
  it("lê valores digitados", () => {
    assert.equal(lerValor("1.234,56"), 123456);
    assert.equal(lerValor("1234,5"), 123450);
    assert.equal(lerValor("1234.56"), 123456);
    assert.equal(lerValor("1.234"), 123400);
    assert.equal(lerValor("50"), 5000);
    assert.equal(lerValor("R$ 12,30"), 1230);
    assert.equal(lerValor("0,01"), 1);
  });
  it("recusa valores inválidos", () => {
    for (const t of ["", "abc", "-5", "1,234", "1,2,3", "12,345"]) {
      assert.equal(lerValor(t), null, t);
    }
  });
  it("formata em reais", () => {
    assert.equal(formatarReais(123456).replace(/\s/g, " "), "R$ 1.234,56");
    assert.equal(formatarReais(-500).replace(/\s/g, " "), "-R$ 5,00");
  });
});

describe("datas", () => {
  it("hoje usa o horário de Brasília", () => {
    // 02:00 UTC de 1º de janeiro ainda é 31 de dezembro em Brasília.
    assert.equal(hoje(new Date("2027-01-01T02:00:00Z")), "2026-12-31");
  });
  it("valida mês e data", () => {
    assert.ok(ehMes("2026-12"));
    assert.ok(!ehMes("2026-13"));
    assert.ok(ehData("2028-02-29"));
    assert.ok(!ehData("2027-02-29"));
  });
  it("soma meses e formata", () => {
    assert.equal(somarMeses("2026-12", 1), "2027-01");
    assert.equal(somarMeses("2027-01", -1), "2026-12");
    assert.equal(nomeDoMes("2026-12"), "dezembro de 2026");
    assert.equal(dataBr("2026-12-05"), "05/12/2026");
  });
});

describe("saudação", () => {
  it("usa a hora de Brasília (UTC−3)", () => {
    assert.equal(saudacao(new Date("2026-12-13T11:00:00Z")), "Bom dia"); // 08h
    assert.equal(saudacao(new Date("2026-12-13T18:00:00Z")), "Boa tarde"); // 15h
    assert.equal(saudacao(new Date("2026-12-13T23:30:00Z")), "Boa noite"); // 20h30
    assert.equal(saudacao(new Date("2026-12-14T05:00:00Z")), "Boa noite"); // 02h
  });
});
