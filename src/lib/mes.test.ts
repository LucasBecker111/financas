import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Categoria } from "./categorias.ts";
import { composicaoDoMes, comprometidoNoMes, dataSugerida, mesPadrao, previsaoDeSaldo, restanteDoMes, visaoDoMes, type LancMes } from "./mes.ts";

const cat = (id: string, tipo: "despesa" | "receita", grupo_id: string | null = null, fixa = false): Categoria => ({
  id, nome: id, tipo, grupo_id, cor: null, ordem: 0, ativa: true, fixa,
});

const categorias = [
  cat("casa", "despesa"),
  cat("aluguel", "despesa", "casa", true),
  cat("faxina", "despesa", "casa"),
  cat("alimentacao", "despesa"),
  cat("mercado", "despesa", "alimentacao"),
  cat("ifood", "despesa", "alimentacao"),
  cat("credito", "receita"),
  cat("cdv", "receita", "credito"),
];

let n = 0;
const l = (valor: number, categoria_id: string | null, extra: Partial<LancMes> = {}): LancMes => ({
  id: `l${++n}`,
  descricao: `item ${n}`,
  valor_centavos: valor,
  mes_caixa: "2027-01-01",
  data: "2026-12-10",
  tipo: "normal",
  categoria_id,
  cartao_id: "caixa",
  conta_id: null,
  ...extra,
});

const orcado = new Map([
  ["cdv", 2500000],
  ["aluguel", 420000],
  ["faxina", 42000],
  ["mercado", 150000],
  ["ifood", 50000],
]);

describe("tela Mês", () => {
  it("mês padrão: o seguinte; a partir do dia 25, o depois dele", () => {
    assert.equal(mesPadrao("2026-12-19"), "2027-01");
    assert.equal(mesPadrao("2026-12-24"), "2027-01");
    assert.equal(mesPadrao("2026-12-25"), "2027-02");
    assert.equal(mesPadrao("2027-01-31"), "2027-03");
  });

  it("data sugerida: hoje nos meses em andamento; dia 1 nos outros", () => {
    assert.equal(dataSugerida(null, "2026-12-31"), "2026-12-31");
    assert.equal(dataSugerida("lixo", "2026-12-31"), "2026-12-31");
    for (const mes of ["2026-12", "2027-01", "2027-02"]) assert.equal(dataSugerida(mes, "2026-12-31"), "2026-12-31");
    assert.equal(dataSugerida("2026-11", "2026-12-31"), "2026-11-01");
    assert.equal(dataSugerida("2027-03", "2026-12-31"), "2027-03-01");
  });

  it("ainda posso gastar = receitas − aporte − fixos − consumido − parcelas − sem categoria", () => {
    const v = visaoDoMes({
      mes: "2027-01",
      categorias,
      orcado,
      meta: 500000,
      lancamentos: [
        l(-90000, "mercado"),
        l(-60000, "ifood"), // passou do limite de 500
        l(5000, "mercado", { tipo: "estorno" }),
        l(-41000, null, { compra_id: "c1", parcela_numero: 3, parcela_total: 10, descricao: "Passagem" }),
        l(-2500, null), // sem categoria
        l(-999999, null, { tipo: "pagamento_fatura", cartao_id: null, conta_id: "itau" }), // fora
        l(-80000, "mercado", { mes_caixa: "2027-02-01" }), // outro mês
      ],
    });
    assert.equal(v.receitas, 2500000);
    assert.equal(v.aporte, 500000);
    assert.equal(v.fixos.comprometido, 420000);
    assert.equal(v.parcelas.total, 41000);
    assert.equal(v.semCategoria, 2500);

    const alim = v.variaveis.find((g) => g.id === "alimentacao")!;
    assert.deepEqual(
      alim.subs.map((s) => [s.id, s.previsto, s.consumido, s.sobra]),
      [["ifood", 50000, 60000, -10000], ["mercado", 150000, 85000, 65000]],
    );
    const esperado = 2500000 - 500000 - 420000 - (85000 + 60000) - 41000 - 2500;
    assert.equal(v.disponivel, esperado);

    // O destaque é a soma das sobras das variáveis mais o livre.
    const sobras = v.variaveis.reduce((s, g) => s + g.sobra, 0);
    assert.equal(v.livre + sobras, v.disponivel);
    assert.equal(v.livre, 2500000 - 500000 - 420000 - (42000 + 150000 + 50000) - 41000 - 2500);
  });

  it("fixo: vale o maior entre previsto e consumido, e não sobra nada para gastar", () => {
    const v = visaoDoMes({
      mes: "2027-01",
      categorias,
      orcado,
      meta: 0,
      lancamentos: [l(-450000, "aluguel", { cartao_id: null, conta_id: "itau" })],
    });
    assert.equal(v.fixos.comprometido, 450000);
    assert.equal(v.fixos.grupos[0].subs[0].sobra, 0);
    // Casa aparece nos dois blocos: Aluguel (fixo) e Faxina (variável).
    assert.deepEqual(v.variaveis.find((g) => g.id === "casa")!.subs.map((s) => s.id), ["faxina"]);
  });

  it("fixo é só classificação: na tela, Aluguel fica dentro de Casa junto com Faxina", () => {
    const v = visaoDoMes({
      mes: "2027-01",
      categorias,
      orcado,
      meta: 0,
      lancamentos: [l(-450000, "aluguel", { cartao_id: null, conta_id: "itau" })],
    });
    const casa = v.grupos.find((g) => g.id === "casa")!;
    assert.deepEqual(
      casa.subs.map((s) => [s.id, s.fixa]).sort(),
      [
        ["aluguel", true],
        ["faxina", false],
      ],
    );
    assert.equal(casa.reservado, 450000); // fixos do grupo: maior entre previsto e consumido
    assert.equal(casa.consumido, 450000);
    // Sobra do grupo conta só as variáveis (o fixo já está reservado).
    assert.equal(casa.sobra, v.variaveis.find((g) => g.id === "casa")!.sobra);
    // Todo grupo de despesa com subcategoria aparece uma vez só.
    assert.equal(new Set(v.grupos.map((g) => g.id)).size, v.grupos.length);
  });

  it("parcelas: as de categoria sem orçamento somam no bloco; com orçamento, gastam o orçamento e só aparecem", () => {
    const parc = (valor: number, categoria_id: string | null, compra: string) =>
      l(valor, categoria_id, { compra_id: compra, parcela_numero: 2, parcela_total: 5 });
    const v = visaoDoMes({
      mes: "2027-01",
      categorias,
      orcado: new Map([["faxina", 42000]]), // mercado sem orçamento no mês
      meta: 0,
      lancamentos: [
        parc(-10000, "mercado", "c1"),
        parc(-30000, null, "c2"),
        parc(-20000, "faxina", "c3"),
        parc(-5000, "faxina", "c4"),
        l(-7000, "faxina"),
      ],
    });
    assert.deepEqual(
      v.parcelas.porCategoria.map((g) => [g.id, g.total, g.itens.length, g.noOrcamento]),
      [
        ["mercado", 10000, 1, false],
        ["faxina", 25000, 2, true], // no orçamento: depois das que somam
        [null, 30000, 1, false], // sem categoria sempre por último
      ],
    );
    // O bloco soma só o que está fora dos orçamentos; o resto já está na categoria.
    assert.equal(v.parcelas.total, 40000);
    assert.equal(v.parcelas.noOrcamento, 25000);
    const faxina = v.grupos.find((g) => g.id === "casa")!.subs.find((s) => s.id === "faxina")!;
    assert.equal(faxina.consumido, 32000);
    assert.equal(faxina.sobra, 42000 - 32000);
    const mercado = v.grupos.find((g) => g.id === "alimentacao")!.subs.find((s) => s.id === "mercado")!;
    assert.equal(mercado.consumido, 0);
    // Cada parcela conta uma vez no comprometido: 32.000 (faxina) + 40.000 (bloco).
    assert.equal(comprometidoNoMes(v), 72000);
  });

  it("composição do mês: gasto + fixos a pagar + aporte + ainda posso gastar = receitas", () => {
    const parc = (valor: number, categoria_id: string | null) =>
      l(valor, categoria_id, { compra_id: `c${valor}`, parcela_numero: 1, parcela_total: 3 });
    const v = visaoDoMes({
      mes: "2027-01",
      categorias,
      orcado,
      meta: 500000,
      lancamentos: [l(-100000, "aluguel"), l(-60000, "mercado"), l(-80000, "ifood"), parc(-20000, null), l(-5000, null)],
    });
    const c = composicaoDoMes(v);
    assert.equal(c.gasto, 100000 + 60000 + 80000 + 20000 + 5000);
    assert.equal(c.fixosAPagar, 420000 - 100000);
    assert.equal(c.gasto + c.fixosAPagar + c.aporte + c.aindaPossoGastar, c.receitas);
    assert.equal(c.sobraVariaveis + c.livre, c.aindaPossoGastar);
    const k = c.contaDoLivre;
    assert.equal(k.receitas - k.aporte - k.fixos - k.limites - k.parcelas - k.semCategoria, c.livre);
    assert.equal(c.passou, 0);

    // Meta maior que a sobra: o aporte é só o que sobra, e não há nada para gastar.
    const cheio = composicaoDoMes(visaoDoMes({ mes: "2027-01", categorias, orcado, meta: 2400000, lancamentos: [] }));
    assert.deepEqual([cheio.aporte, cheio.aindaPossoGastar, cheio.passou], [2500000 - 420000, 0, 0]);

    // Passou da receita: sem aporte, nada para gastar e quanto passou.
    const vApertado = visaoDoMes({ mes: "2027-01", categorias, orcado, meta: 500000, lancamentos: [l(-2200000, "mercado")] });
    assert.deepEqual([vApertado.aporte, vApertado.metaAporte, vApertado.disponivel], [0, 500000, -120000]);
    const apertado = composicaoDoMes(vApertado);
    assert.equal(apertado.passou, 120000);
    assert.equal(apertado.aindaPossoGastar, 0);
    assert.equal(apertado.gasto + apertado.fixosAPagar + apertado.aporte - apertado.passou, apertado.receitas);
  });

  it("receita: previsto ou recebido, o maior; entrada sem categoria na conta conta como receita", () => {
    const v = visaoDoMes({
      mes: "2027-01",
      categorias,
      orcado,
      meta: 0,
      lancamentos: [
        l(2600000, "cdv", { cartao_id: null, conta_id: "itau" }),
        l(100000, null, { cartao_id: null, conta_id: "itau" }),
      ],
    });
    assert.equal(v.receitas, 2700000);
    assert.equal(v.receitasRecebidas, 2700000);
    assert.deepEqual(restanteDoMes(v), { receitas: 0, fixos: 420000 });
  });

  it("comprometido no mês e previsão de saldo encadeada", () => {
    const v = visaoDoMes({ mes: "2027-01", categorias, orcado, meta: 0, lancamentos: [l(-10000, "mercado")] });
    assert.equal(comprometidoNoMes(v), 420000 + 10000);
    const [dez, jan, fev, mar] = previsaoDeSaldo(626981, [
      { receitas: 0, saidas: 0, meta: 0 },
      { receitas: 2589012, saidas: 3352235, meta: 500000 },
      { receitas: 2545649, saidas: 1000000, meta: 500000 },
      { receitas: 0, saidas: 845649, meta: 500000 },
    ]);
    assert.equal(dez.fim, 626981);
    // Fecha no negativo: sem aporte, a reserva cobre e o mês seguinte começa em zero.
    assert.deepEqual([jan.inicio, jan.aporte, jan.fim, jan.cobrir], [626981, 0, -136242, 136242]);
    assert.deepEqual([fev.inicio, fev.aporte, fev.fim, fev.cobrir], [0, 500000, 1045649, 0]);
    // Sobra menor que a meta: o aporte é só o que sobrou.
    assert.deepEqual([mar.antesDoAporte, mar.aporte, mar.fim, mar.cobrir], [200000, 200000, 0, 0]);
  });
});
