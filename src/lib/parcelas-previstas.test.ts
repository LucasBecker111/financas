import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { categoriasDaSerie, parcelasPrevistas, previstoPorMes, primeiraFaturaPrevista, type ParcelaConhecida } from "./parcelas-previstas.ts";

const cartoes = new Map([["santander", { diaFechamento: 3, diaVencimento: 10 }]]);

const p = (numero: number, vencimento: string, extra: Partial<ParcelaConhecida> = {}): ParcelaConhecida => ({
  id: `l${numero}`,
  compra_id: "anuidade",
  cartao_id: "santander",
  descricao: "ANUIDADE DIFERENCIADA",
  data: "2026-01-03",
  parcela_numero: numero,
  parcela_total: 12,
  valor_centavos: -6800,
  vencimento_fatura: vencimento,
  ...extra,
});

describe("categoria pela série", () => {
  it("parcela com data e compra próprias herda a da anterior", () => {
    const r = categoriasDaSerie([
      p(10, "2026-11-10", { compra_id: "a", categoria_id: "taxas" }),
      p(11, "2026-12-10", { compra_id: "b" }),
      p(12, "2027-01-10", { compra_id: "c" }),
    ]);
    assert.deepEqual([...r], [["taxas", ["l11", "l12"]]]);
  });

  it("duas compras na mesma loja: vale a do mesmo valor; na dúvida, não escolhe", () => {
    const antes = [
      p(1, "2026-12-10", { id: "x1", categoria_id: "saude" }),
      p(1, "2026-12-10", { id: "y1", categoria_id: "lazer", valor_centavos: -9000 }),
    ];
    const chegou = p(2, "2027-01-10", { id: "y2", valor_centavos: -9002 });
    assert.deepEqual([...categoriasDaSerie([...antes, chegou])], [["lazer", ["y2"]]]);
    const igual = p(1, "2026-12-10", { id: "z1", categoria_id: "casa", valor_centavos: -9000 });
    assert.equal(categoriasDaSerie([...antes, igual, chegou]).size, 0);
  });

  it("categoria já escolhida não muda", () => {
    assert.equal(categoriasDaSerie([p(1, "2026-11-10", { categoria_id: "a" }), p(2, "2026-12-10", { categoria_id: "b" })]).size, 0);
  });
});

describe("parcelas previstas", () => {
  it("projeta da última parcela conhecida até a última, uma por fatura", () => {
    const r = parcelasPrevistas([p(10, "2026-11-10"), p(11, "2026-12-10")], cartoes);
    assert.deepEqual(
      r.map((x) => [x.numero, x.vencimento, x.mes_caixa, x.valor_centavos]),
      [[12, "2027-01-10", "2027-01-01", -6800]],
    );
    assert.equal(r[0].id, "prevista:anuidade:12");
  });

  it("compra já completa, à vista ou sem fatura não gera previsão", () => {
    const r = parcelasPrevistas(
      [
        p(12, "2027-01-10"),
        p(1, "2026-12-10", { compra_id: null, parcela_numero: null, parcela_total: null }),
        p(2, null as unknown as string, { compra_id: "x", vencimento_fatura: null }),
      ],
      cartoes,
    );
    assert.deepEqual(r, []);
  });

  it("vira o ano e soma por mês de vencimento", () => {
    const r = parcelasPrevistas(
      [
        p(3, "2026-11-10", { compra_id: "tv", parcela_total: 5, valor_centavos: -20000, descricao: "TV" }),
        p(11, "2026-12-10"),
      ],
      cartoes,
    );
    assert.deepEqual(
      r.map((x) => `${x.descricao} ${x.numero}/${x.total} ${x.vencimento}`),
      ["ANUIDADE DIFERENCIADA 12/12 2027-01-10", "TV 4/5 2026-12-10", "TV 5/5 2027-01-10"].sort((a, b) =>
        a.slice(-10).localeCompare(b.slice(-10)) || a.localeCompare(b),
      ),
    );
    assert.deepEqual([...previstoPorMes(r)], [["2026-12", 20000], ["2027-01", 26800]]);
  });

  it("parcelas da mesma série com datas e compras diferentes (anuidade) contam como uma série só", () => {
    const r = parcelasPrevistas(
      [
        p(3, "2026-04-10", { compra_id: "a3", data: "2026-04-02" }),
        p(11, "2026-12-10", { compra_id: "a11", data: "2026-12-03" }),
      ],
      cartoes,
    );
    assert.deepEqual(r.map((x) => `${x.numero} ${x.vencimento}`), ["12 2027-01-10"]);
  });

  it("não prevê faturas que já fecharam", () => {
    const r = parcelasPrevistas([p(5, "2026-05-10", { parcela_total: 10 })], cartoes, "2027-01");
    assert.deepEqual(r, []); // 6..10 cairiam de jun a out/2026
    const r2 = parcelasPrevistas([p(5, "2026-10-10", { parcela_total: 10 })], cartoes, "2027-01");
    assert.deepEqual(r2.map((x) => x.numero), [8, 9, 10]);
  });

  it("duas compras na mesma loja, com as mesmas parcelas e fatura, são previstas as duas", () => {
    const loja = { parcela_total: 2, descricao: "LOJA" };
    const r = parcelasPrevistas(
      [p(1, "2026-12-10", { ...loja, compra_id: "x", valor_centavos: -100 }), p(1, "2026-12-10", { ...loja, compra_id: "y", valor_centavos: -300 })],
      cartoes,
    );
    assert.deepEqual(r.map((x) => x.valor_centavos), [-100, -300]);
  });

  it("fatura fechada continua recebendo previstas até o banco publicar a oficial", () => {
    const caixa = { diaFechamento: 25, diaVencimento: 5 };
    const antes = new Set(["2026-11", "2026-12"]);
    assert.equal(primeiraFaturaPrevista("2026-12-25", caixa, antes), "2027-01"); // ainda aberta
    assert.equal(primeiraFaturaPrevista("2026-12-26", caixa, antes), "2027-01"); // fechou, não publicada
    assert.equal(primeiraFaturaPrevista("2026-12-28", caixa, new Set([...antes, "2027-01"])), "2027-02");
    // Sem informação do banco: até o vencimento.
    assert.equal(primeiraFaturaPrevista("2027-01-05", caixa, null), "2027-01");
    assert.equal(primeiraFaturaPrevista("2027-01-06", caixa, null), "2027-02");
  });

  it("cartão desconhecido é ignorado", () => {
    assert.deepEqual(parcelasPrevistas([p(1, "2026-12-10", { cartao_id: "outro" })], cartoes), []);
  });
});
