import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  agruparParcelas,
  dataLocal,
  diasDoCartao,
  faturaPaga,
  mapearTransacaoCartao,
  mapearTransacaoConta,
  nomeDaConta,
  normalizarDescricao,
  valorComSinal,
  cartaoDaTransacao,
  ajusteDaPrevisao,
  ehTransferenciaPropria,
  creditosRepetidos,
  toleranciaPagamento,
} from "./mapear.ts";
import type { PluggyFatura, PluggyTransacao } from "./api.ts";

const tx = (p: Partial<PluggyTransacao>): PluggyTransacao => ({
  id: "t1",
  description: "Compra",
  amount: 10,
  date: "2026-12-10T00:00:00.000Z",
  type: "DEBIT",
  status: "POSTED",
  ...p,
});

describe("datas e valores", () => {
  it("meia-noite UTC é data pura; outros horários vão para Brasília", () => {
    assert.equal(dataLocal("2026-12-10T00:00:00.000Z"), "2026-12-10");
    assert.equal(dataLocal("2026-12-10"), "2026-12-10");
    assert.equal(dataLocal("2026-12-11T02:30:00.000Z"), "2026-12-10");
  });
  it("sinal pelo tipo: DEBIT negativo, CREDIT positivo", () => {
    assert.equal(valorComSinal({ type: "DEBIT", amount: 12.34 }), -1234);
    assert.equal(valorComSinal({ type: "DEBIT", amount: -12.34 }), -1234);
    assert.equal(valorComSinal({ type: "CREDIT", amount: -50 }), 5000);
    assert.equal(valorComSinal({ type: "CREDIT", amount: 0.1 + 0.2 }), 30);
    // Compra em pesos: vale o valor em reais da fatura.
    assert.equal(valorComSinal({ type: "DEBIT", amount: 20000, amountInAccountCurrency: 77.02 }), -7702);
    assert.equal(valorComSinal({ type: "DEBIT", amount: 8.4, amountInAccountCurrency: -54.51 }), -5451);
    assert.equal(valorComSinal({ type: "CREDIT", amount: 12, amountInAccountCurrency: null }), 1200);
  });
});

describe("cartão", () => {
  const ctx = { cartaoId: "c1", vencimentoPorFatura: new Map([["b1", "2027-01-05T00:00:00.000Z"]]) };

  it("compra com fatura do banco (billId)", () => {
    const l = mapearTransacaoCartao(tx({ creditCardMetadata: { billId: "b1" } }), ctx)!;
    assert.equal(l.valor_centavos, -1000);
    assert.equal(l.tipo, "normal");
    assert.equal(l.fatura_do_banco, true);
    assert.equal(l.vencimento_fatura, "2027-01-05");
  });

  it("compra pendente usa a previsão de fatura (billForecastDate)", () => {
    const l = mapearTransacaoCartao(
      tx({ status: "PENDING", creditCardMetadata: { billForecastDate: "2027-02" } }),
      ctx,
    )!;
    assert.equal(l.pendente, true);
    assert.equal(l.vencimento_fatura, "2027-02-01");
  });

  it("sem informação do banco, fica com o nosso cálculo", () => {
    const l = mapearTransacaoCartao(tx({}), ctx)!;
    assert.equal(l.fatura_do_banco, false);
    assert.equal(l.vencimento_fatura, null);
  });

  it("estorno entra positivo; pagamento da fatura no cartão é ignorado", () => {
    const e = mapearTransacaoCartao(tx({ type: "CREDIT", amount: -30, description: "Estorno Loja" }), ctx)!;
    assert.equal(e.tipo, "estorno");
    assert.equal(e.valor_centavos, 3000);
    assert.equal(
      mapearTransacaoCartao(tx({ type: "CREDIT", amount: -500, description: "Pagamento recebido" }), ctx),
      null,
    );
    assert.equal(
      mapearTransacaoCartao(tx({ type: "CREDIT", amount: -500, description: "X", operationType: "PAGAMENTO_FATURA" }), ctx),
      null,
    );
  });

  it("parcela usa a data original da compra e as parcelas ficam na mesma compra", () => {
    const meta = (n: number) => ({ installmentNumber: n, totalInstallments: 3, purchaseDate: "2026-11-20" });
    const linhas = agruparParcelas([
      mapearTransacaoCartao(tx({ id: "p1", description: "LOJA X 01/03", date: "2026-11-20T00:00:00.000Z", creditCardMetadata: meta(1) }), ctx)!,
      mapearTransacaoCartao(tx({ id: "p2", description: "LOJA X 02/03", date: "2026-12-20T00:00:00.000Z", creditCardMetadata: meta(2) }), ctx)!,
      mapearTransacaoCartao(tx({ id: "p3", description: "LOJA X PARC 3/3", date: "2027-01-20T00:00:00.000Z", creditCardMetadata: meta(3) }), ctx)!,
    ]);
    assert.deepEqual(linhas.map((l) => [l.data, l.parcela_numero, l.parcela_total]), [
      ["2026-11-20", 1, 3],
      ["2026-11-20", 2, 3],
      ["2026-11-20", 3, 3],
    ]);
    assert.ok(linhas[0].compra_id);
    assert.ok(linhas.every((l) => l.compra_id === linhas[0].compra_id));
    assert.ok(linhas.every((l) => !("chave_compra" in l)));
  });

  it("hora da data da compra não separa as parcelas (a Caixa manda uma hora diferente em cada fatura)", () => {
    const meta = (n: number, purchaseDate: string) => ({ installmentNumber: n, totalInstallments: 12, purchaseDate });
    const [a, b] = agruparParcelas([
      mapearTransacaoCartao(tx({ id: "p1", creditCardMetadata: meta(1, "2026-11-10T00:19:05.000Z") }), ctx)!,
      mapearTransacaoCartao(tx({ id: "p2", creditCardMetadata: meta(2, "2026-11-10T23:23:16.000Z") }), ctx)!,
    ]);
    assert.deepEqual([a.data, b.data], ["2026-11-10", "2026-11-10"]);
    assert.equal(a.compra_id, b.compra_id);
  });

  it("duas compras iguais no mesmo dia viram compras separadas", () => {
    const meta = { installmentNumber: 1, totalInstallments: 2, purchaseDate: "2026-11-20" };
    const [a, b] = agruparParcelas([
      mapearTransacaoCartao(tx({ id: "a", creditCardMetadata: meta }), ctx)!,
      mapearTransacaoCartao(tx({ id: "b", creditCardMetadata: meta }), ctx)!,
    ]);
    assert.notEqual(a.compra_id, b.compra_id);
  });

  it("normaliza descrição de parcela", () => {
    assert.equal(normalizarDescricao("LOJA X 02/10"), "loja x");
    assert.equal(normalizarDescricao("Loja X - Parc 2 de 10"), "loja x");
  });
});

describe("conta corrente", () => {
  const cartoes = [
    { id: "nu", nome: "Nubank Ultravioleta", conexao_id: "cx-nu", vencimentos: ["2026-12-05", "2027-01-05"] },
    { id: "itau", nome: "Itaú Click", conexao_id: "cx-itau", vencimentos: ["2026-12-10", "2027-01-10"] },
  ];
  const ctx = { contaId: "cc", conexaoId: "cx-itau", cartoes };

  it("despesa e receita comuns", () => {
    assert.equal(mapearTransacaoConta(tx({ description: "Padaria", amount: -8 }), ctx)!.valor_centavos, -800);
    const salario = mapearTransacaoConta(tx({ type: "CREDIT", amount: 5000, description: "Salário" }), ctx)!;
    assert.equal(salario.valor_centavos, 500000);
    assert.equal(salario.tipo, "normal");
  });

  it("pagamento de fatura reconhecido pelo nome do cartão", () => {
    const l = mapearTransacaoConta(
      tx({ description: "PAGAMENTO FATURA NUBANK", amount: -1200, date: "2027-01-03T00:00:00.000Z" }),
      ctx,
    )!;
    assert.equal(l.tipo, "pagamento_fatura");
    assert.equal(l.fatura_cartao_id, "nu");
    assert.equal(l.vencimento_fatura, "2027-01-05");
  });

  it("pagamento de fatura sem cartão identificável vira transferência", () => {
    const l = mapearTransacaoConta(
      tx({ description: "PAGTO CARTAO CREDITO", amount: -100, date: "2027-01-03T00:00:00.000Z" }),
      { ...ctx, conexaoId: "outro-banco" },
    )!;
    assert.equal(l.tipo, "transferencia");
    assert.equal(l.fatura_cartao_id, null);
  });

  it("fatura paga: vencimento mais próximo a partir de 10 dias antes", () => {
    assert.equal(faturaPaga("2027-01-03", ["2026-12-05", "2027-01-05", "2027-02-05"]), "2027-01-05");
    assert.equal(faturaPaga("2027-01-08", ["2027-01-05", "2027-02-05"]), "2027-01-05");
    assert.equal(faturaPaga("2027-06-01", ["2027-01-05"]), null);
  });
});

describe("dias do cartão", () => {
  it("pela fatura mais recente com fechamento (último dia de compra = véspera)", () => {
    assert.deepEqual(
      diasDoCartao(
        [
          { id: "1", dueDate: "2026-12-05T00:00:00.000Z", billClosingDate: "2026-11-27T00:00:00.000Z" },
          { id: "2", dueDate: "2027-01-05T00:00:00.000Z", billClosingDate: "2026-12-26T00:00:00.000Z" },
        ],
        {},
      ),
      { dia_fechamento: 25, dia_vencimento: 5 },
    );
    assert.deepEqual(diasDoCartao([{ id: "1", dueDate: "2027-03-10", billClosingDate: "2027-03-01" }], {}), {
      dia_fechamento: 28,
      dia_vencimento: 10,
    });
  });
  it("sem fechamento informado, estima 7 dias antes do vencimento", () => {
    assert.deepEqual(diasDoCartao([{ id: "1", dueDate: "2027-01-10" }], {}), {
      dia_fechamento: 3,
      dia_vencimento: 10,
    });
    assert.deepEqual(diasDoCartao([{ id: "1", dueDate: "2027-01-05" }], {}), {
      dia_fechamento: 29,
      dia_vencimento: 5,
    });
  });
  it("sem nenhuma fatura nem vencimento", () => {
    assert.equal(diasDoCartao([], { creditData: null }), null);
  });
});

describe("nome da conta no app", () => {
  const xp = { name: "Conta XP", marketingName: null, number: "123-9", subtype: "CHECKING_ACCOUNT" };

  it("usa nome e final do número", () => {
    assert.equal(nomeDaConta(xp, new Set()), "Conta XP ••23-9");
  });

  it("nome já usado por outra conta ganha o tipo e, se ainda repetir, um número", () => {
    const usados = new Set(["Conta XP ••23-9"]);
    assert.equal(nomeDaConta(xp, usados), "Conta XP ••23-9 (corrente)");
    usados.add("Conta XP ••23-9 (corrente)");
    assert.equal(nomeDaConta(xp, usados), "Conta XP ••23-9 (corrente) 2");
    assert.equal(nomeDaConta({ ...xp, subtype: null }, new Set(["Conta XP ••23-9"])), "Conta XP ••23-9 2");
  });
});

describe("débito automático da fatura (operationType CARTAO)", () => {
  const cartao = {
    id: "c-itau",
    nome: "PERSONNALITE MULT BLACK PTS ••9141",
    conexao_id: "x-itau",
    vencimentos: ["2026-08-10", "2026-09-10"],
    valores: [
      { vencimento: "2026-08-10", centavos: 5000 },
      { vencimento: "2026-09-10", centavos: 5000 },
    ],
  };
  const ctx = { contaId: "conta", conexaoId: "x-itau", cartoes: [cartao] };
  const debito = (p: Partial<PluggyTransacao>) =>
    mapearTransacaoConta(
      tx({ description: "Débito automático Itau Black 3111-6382", operationType: "CARTAO", amount: -50, ...p }),
      ctx,
    );

  it("valor igual ao da fatura vira pagamento dessa fatura", () => {
    const l = debito({ date: "2026-09-11T00:00:00.000Z" });
    assert.equal(l?.tipo, "pagamento_fatura");
    assert.equal(l?.fatura_cartao_id, "c-itau");
    assert.equal(l?.vencimento_fatura, "2026-09-10");
  });

  it("valor diferente continua despesa comum (pode ser compra no débito)", () => {
    const l = debito({ date: "2026-09-11T00:00:00.000Z", amount: -49.9 });
    assert.equal(l?.tipo, "normal");
    assert.equal(l?.fatura_cartao_id, null);
  });

  it("poucos centavos a menos que a fatura (0,1%, até R$ 1,00) ainda é pagamento dela", () => {
    const grande = { ...cartao, valores: [{ vencimento: "2026-04-10", centavos: 530328 }], vencimentos: ["2026-04-10"] };
    const pagar = (amount: number) =>
      mapearTransacaoConta(
        tx({ description: "DEBITO AUT. FAT.CARTAO", operationType: "CARTAO", amount, date: "2026-04-10T00:00:00.000Z" }),
        { ...ctx, cartoes: [grande] },
      );
    assert.equal(pagar(-5303.25)?.vencimento_fatura, "2026-04-10");
    assert.equal(pagar(-5302.28)?.vencimento_fatura, "2026-04-10"); // R$ 1,00 a menos
    assert.equal(pagar(-5302.27)?.tipo, "normal"); // passou do limite
    assert.equal(toleranciaPagamento(5000), 5);
  });

  it("boleto com o valor de uma fatura de outro banco vira pagamento dela", () => {
    const caixa = { ...cartao, id: "c-caixa", conexao_id: "x-caixa", valores: [{ vencimento: "2026-12-05", centavos: 1780579 }], vencimentos: ["2026-12-05"] };
    const boleto = (amount: number) =>
      mapearTransacaoConta(
        tx({
          description: "PAGAMENTO DE BOLETO OUTROS BANCOS   CARTOES CAIXA VISA PF",
          operationType: "BOLETO",
          amount,
          date: "2026-12-07T00:00:00.000Z",
        }),
        { contaId: "conta", conexaoId: "x-santander", cartoes: [caixa] },
      );
    assert.equal(boleto(-17805.79)?.tipo, "pagamento_fatura");
    assert.equal(boleto(-17805.79)?.fatura_cartao_id, "c-caixa");
    assert.equal(boleto(-17805.79)?.vencimento_fatura, "2026-12-05");
    assert.equal(boleto(-120)?.tipo, "normal");
  });

  it("dois cartões de outros bancos com o mesmo valor: não chuta", () => {
    const outro = { ...cartao, id: "c-2", conexao_id: "x-2" };
    const l = mapearTransacaoConta(
      tx({ description: "Débito automático", operationType: "CARTAO", amount: -50, date: "2026-09-11T00:00:00.000Z" }),
      { contaId: "conta", conexaoId: "x-3", cartoes: [{ ...cartao, conexao_id: "x-1" }, outro] },
    );
    assert.equal(l?.tipo, "normal");
  });
});

describe("cartão adicional", () => {
  const adicionais = new Map([["9622", "deborah"]]);
  it("compra com o final do adicional vai para ele; o resto fica no titular", () => {
    assert.equal(cartaoDaTransacao({ creditCardMetadata: { cardNumber: "9622" } }, "caixa", adicionais), "deborah");
    assert.equal(cartaoDaTransacao({ creditCardMetadata: { cardNumber: "**** 9622" } }, "caixa", adicionais), "deborah");
    assert.equal(cartaoDaTransacao({ creditCardMetadata: { cardNumber: "4757" } }, "caixa", adicionais), "caixa");
    assert.equal(cartaoDaTransacao({ creditCardMetadata: { cardNumber: "0682" } }, "caixa", adicionais), "caixa");
    assert.equal(cartaoDaTransacao({ creditCardMetadata: null }, "caixa", adicionais), "caixa");
  });
});

describe("extrato do cartão da Caixa", () => {
  const ctx = { cartaoId: "c1", vencimentoPorFatura: new Map<string, string>() };
  it("ignora o saldo da fatura anterior", () => {
    assert.equal(mapearTransacaoCartao(tx({ description: "TOTAL DA FATURA ANTERIOR", amount: 20710.79 }), ctx), null);
  });
  it("previsão no mês do fechamento: soma um mês para chegar ao vencimento", () => {
    const fatura = { id: "b1", dueDate: "2026-12-05T00:00:00.000Z" } as PluggyFatura;
    const conhecidas = [
      tx({ creditCardMetadata: { billId: "b1", billForecastDate: "2026-11" } }),
      tx({ creditCardMetadata: { billId: "b1", billForecastDate: "2026-11" } }),
    ];
    assert.equal(ajusteDaPrevisao(conhecidas, [fatura]), 1);
    assert.equal(ajusteDaPrevisao([tx({ creditCardMetadata: { billId: "b1", billForecastDate: "2026-12" } })], [fatura]), 0);
    assert.equal(ajusteDaPrevisao([], [fatura]), 0);
    const aberta = mapearTransacaoCartao(tx({ creditCardMetadata: { billForecastDate: "2026-12" } }), { ...ctx, ajustePrevisao: 1 })!;
    assert.equal(aberta.vencimento_fatura, "2027-01-01");
  });
});

describe("transferência entre contas do mesmo dono", () => {
  const ctx = { contaId: "conta", conexaoId: "x", cartoes: [] };
  const mesmoDoc = { payer: { documentNumber: { value: "111.222.333-44" } }, receiver: { documentNumber: { value: "11122233344" } } };
  it("categoria do Pluggy ou mesmo CPF dos dois lados vira transferência (fora de receitas/despesas)", () => {
    const saiu = mapearTransacaoConta(
      tx({ description: "PIX ENVIADO Lucas", operationType: "PIX", amount: -1000, category: "Same person transfer" }),
      ctx,
    );
    assert.equal(saiu?.tipo, "transferencia");
    assert.equal(saiu?.valor_centavos, -100000);
    const entrou = mapearTransacaoConta(tx({ type: "CREDIT", amount: 1000, operationType: "PIX", paymentData: mesmoDoc }), ctx);
    assert.equal(entrou?.tipo, "transferencia");
  });
  it("Pix para outra pessoa continua normal", () => {
    const outro = { payer: { documentNumber: { value: "11122233344" } }, receiver: { documentNumber: { value: "99988877766" } } };
    assert.equal(ehTransferenciaPropria({ category: "Transfer - PIX", paymentData: outro }), false);
    assert.equal(ehTransferenciaPropria({ category: null, paymentData: null }), false);
  });
});

describe("Caixa: cashback e créditos repetidos", () => {
  const ctx = { cartaoId: "c1", vencimentoPorFatura: new Map<string, string>() };
  it("débito de cashback é o desconto com o sinal trocado: entra como crédito", () => {
    const debito = mapearTransacaoCartao(tx({ description: "CASHBACK ANUIDADE GASTOS TIT", amount: 68.75 }), ctx);
    assert.equal(debito?.valor_centavos, 6875);
    assert.equal(debito?.tipo, "estorno");
    const credito = mapearTransacaoCartao(tx({ description: "CASHBACK ANUIDADE GASTOS TIT", type: "CREDIT", amount: -68.75 }), ctx);
    assert.equal(credito?.valor_centavos, 6875);
  });

  it("crédito igual ao da fatura anterior é repetição, contando um a um", () => {
    const faturas = [
      { id: "nov", dueDate: "2026-11-05T00:00:00.000Z" },
      { id: "dez", dueDate: "2026-12-05T00:00:00.000Z" },
    ] as PluggyFatura[];
    const estorno = (id: string, bill: string) =>
      tx({ id, type: "CREDIT", amount: -472.91, description: "AMERICAN AIR*capt", date: "2026-10-03T00:00:00.000Z", creditCardMetadata: { billId: bill, cardNumber: "4757" } });
    const pg = (id: string, bill: string) =>
      tx({ id, type: "CREDIT", amount: -70.01, description: "PG *INDUSTRIA E C", date: "2026-08-05T00:00:00.000Z", creditCardMetadata: { billId: bill, cardNumber: "9622" } });
    const r = creditosRepetidos(
      [estorno("n1", "nov"), estorno("n2", "nov"), estorno("d1", "dez"), estorno("d2", "dez"), pg("n3", "nov"), pg("d3", "dez"), pg("d4", "dez")],
      faturas,
    );
    assert.deepEqual([...r].sort(), ["d1", "d2", "d3"]);
  });

  it("desconto da anuidade vale na fatura em que veio como débito; o crédito da seguinte é repetição", () => {
    const desconto = (id: string, type: "DEBIT" | "CREDIT", hora: string, mes: string) =>
      tx({
        id, type, amount: type === "DEBIT" ? 137.5 : -137.5, description: "CASHBACK ANUIDADE GASTOS TIT",
        date: `2026-12-24T${hora}.000Z`, creditCardMetadata: { billForecastDate: mes, cardNumber: "4757" },
      });
    // Fatura aberta, só com a previsão (Caixa: mês do fechamento, vencimento um mês depois).
    const r = creditosRepetidos([desconto("fev", "CREDIT", "00:21:03", "2027-01"), desconto("jan", "DEBIT", "23:23:16", "2026-12")], [], 1);
    assert.deepEqual([...r], ["fev"]);
    // Sem o débito na fatura anterior, o crédito vale.
    assert.equal(creditosRepetidos([desconto("fev", "CREDIT", "00:21:03", "2027-01")], [], 1).size, 0);
  });

  it("estorno mensal de mesmo valor não é repetição: o dia de postagem é outro", () => {
    const e = (id: string, mes: string, postagem: string) =>
      tx({ id, type: "CREDIT", amount: -70.01, date: "2026-08-05T00:19:05.000Z", creditCardMetadata: { billForecastDate: mes, billPostDate: postagem } });
    const r = creditosRepetidos(
      [e("set", "2026-09", "2026-09-03"), e("out", "2026-10", "2026-10-08"), e("rep", "2026-11", "2026-10-08"), e("nov", "2026-11", "2026-11-03")],
      [],
    );
    assert.deepEqual([...r], ["rep"]);
  });
});
