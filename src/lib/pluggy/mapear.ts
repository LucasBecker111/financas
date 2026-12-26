// Traduz dados do Pluggy para as regras do app (ver CLAUDE.md). Funções puras, testadas
// em mapear.test.ts. Valores do Pluggy vêm em reais (número); aqui viram centavos.
import { createHash } from "node:crypto";
import type { PluggyConta, PluggyFatura, PluggyTransacao } from "./api";

const FUSO = "America/Sao_Paulo";

const TIPO_DA_CONTA: Record<string, string> = {
  CHECKING_ACCOUNT: "corrente",
  SAVINGS_ACCOUNT: "poupança",
  CREDIT_CARD: "cartão",
};

/**
 * Nome da conta/cartão no app: "Nome ••1234". O banco não aceita dois nomes iguais por usuário,
 * então, se já estiver em uso (`usados`), acrescenta o tipo e, se ainda repetir, um número.
 */
export function nomeDaConta(
  c: Pick<PluggyConta, "name" | "marketingName" | "number" | "subtype">,
  usados: Set<string>,
): string {
  const base = (c.marketingName || c.name || "Conta").trim();
  const nome = c.number ? `${base} ••${c.number.slice(-4)}` : base;
  if (!usados.has(nome)) return nome;
  const tipo = c.subtype ? TIPO_DA_CONTA[c.subtype] : undefined;
  const comTipo = tipo ? `${nome} (${tipo})` : nome;
  if (!usados.has(comTipo)) return comTipo;
  for (let n = 2; ; n++) if (!usados.has(`${comTipo} ${n}`)) return `${comTipo} ${n}`;
}

/**
 * Cartão do app para uma compra: o adicional cujo final bate com o cartão que fez a compra;
 * senão, o titular (conta do Pluggy).
 */
export function cartaoDaTransacao(
  t: Pick<PluggyTransacao, "creditCardMetadata">,
  titularId: string,
  adicionaisPorFinal: Map<string, string>,
): string {
  const final = t.creditCardMetadata?.cardNumber?.replace(/\D/g, "").slice(-4);
  return (final && adicionaisPorFinal.get(final)) || titularId;
}

/** Data do Pluggy -> "YYYY-MM-DD" em Brasília. Meia-noite UTC = data sem hora (não volta um dia). */
export function dataLocal(valor: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor;
  if (/T00:00:00(\.000)?Z$/.test(valor)) return valor.slice(0, 10);
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(new Date(valor));
}

export function centavos(reais: number): number {
  return Math.round(Math.abs(reais) * 100);
}

/**
 * DEBIT = sai dinheiro (negativo); CREDIT = entra (positivo). Vale para conta e cartão.
 * Compra em outra moeda (ex.: 20.000 ARS): vale o valor na moeda da conta (R$ 77,02).
 */
export function valorComSinal(
  t: Pick<PluggyTransacao, "type" | "amount" | "amountInAccountCurrency">,
): number {
  const bruto = t.amountInAccountCurrency ?? t.amount;
  const v = centavos(bruto);
  if (t.type === "DEBIT") return -v;
  if (t.type === "CREDIT") return v;
  return -Math.round(bruto * 100); // sem tipo: positivo no Pluggy = despesa
}

function dia(data: string): number {
  return Number(data.slice(8, 10));
}

/**
 * Dias de fechamento e vencimento de um cartão novo, pela fatura mais recente do banco. O dia em que
 * o banco fecha já conta para a fatura seguinte: o último dia de compra (o nosso fechamento) é a véspera.
 */
export function diasDoCartao(
  faturas: PluggyFatura[],
  conta: Pick<PluggyConta, "creditData">,
): { dia_fechamento: number; dia_vencimento: number } | null {
  const ordenadas = [...faturas].sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  const comFechamento = ordenadas.find((f) => f.billClosingDate);
  if (comFechamento?.billClosingDate) {
    const vespera = new Date(`${dataLocal(comFechamento.billClosingDate)}T00:00:00Z`);
    vespera.setUTCDate(vespera.getUTCDate() - 1);
    return {
      dia_fechamento: vespera.getUTCDate(),
      dia_vencimento: dia(dataLocal(comFechamento.dueDate)),
    };
  }
  const vencimento = ordenadas[0]?.dueDate ?? conta.creditData?.balanceDueDate;
  if (!vencimento) return null;
  const v = dia(dataLocal(vencimento));
  // Sem data de fechamento: os bancos costumam fechar ~7 dias antes do vencimento.
  return { dia_fechamento: ((v - 8 + 31) % 31) + 1, dia_vencimento: v };
}

const PAGAMENTO_NO_CARTAO = /pagamento|pagto|pgto|pag\s+fat/i;
/** Saldo da fatura anterior repetido no extrato do cartão (ex.: Caixa): não é compra. */
const SALDO_ANTERIOR = /total da fatura anterior|saldo (da )?fatura anterior|saldo anterior/i;

/**
 * Desconto (cashback) que a Caixa manda como DÉBITO na fatura em que ele vale: é um crédito com o
 * sinal trocado. Cashback nunca é cobrança.
 */
const ehCashbackInvertido = (t: PluggyTransacao) => valorComSinal(t) < 0 && /cashback/i.test(descricaoDe(t));

/** Mês do vencimento ("YYYY-MM") informado pelo banco: fatura fechada (billId) ou prevista. */
function mesInformado(t: PluggyTransacao, vencimentos: Map<string, string>, ajuste: number): string | null {
  const m = t.creditCardMetadata;
  const vencimento = m?.billId ? vencimentos.get(m.billId) : undefined;
  if (vencimento) return dataLocal(vencimento).slice(0, 7);
  return m?.billForecastDate && /^\d{4}-\d{2}/.test(m.billForecastDate)
    ? somarMesesAqui(m.billForecastDate.slice(0, 7), ajuste)
    : null;
}

/**
 * Créditos repetidos (Caixa): estornos, descontos e créditos de uma fatura voltam na fatura
 * seguinte com outro id. Um crédito igual (dia de postagem, valor, descrição e final do cartão) a um da fatura
 * anterior é repetição; conta um a um, para não perder créditos iguais legítimos da mesma fatura.
 * Vale também para a fatura aberta (mês previsto). O desconto vem como débito na primeira vez.
 */
export function creditosRepetidos(transacoes: PluggyTransacao[], faturas: PluggyFatura[], ajustePrevisao = 0): Set<string> {
  const vencimentos = new Map(faturas.map((f) => [f.id, f.dueDate]));
  const chave = (t: PluggyTransacao) =>
    [
      Math.abs(valorComSinal(t)),
      // O ajuste de centavos muda de nome entre uma fatura e outra.
      descricaoDe(t).replace(/^AJUSTE CRED.*/i, "AJUSTE CRED"),
      t.creditCardMetadata?.cardNumber ?? "",
    ].join("|");
  // A repetição mantém o dia de postagem; estorno novo de mesmo valor (ex.: um por parcela) tem outro.
  const diaDePostagem = (t: PluggyTransacao) => t.creditCardMetadata?.billPostDate?.slice(0, 10);
  // Sem ele, a data; a hora da repetição é inventada: basta bater o dia em UTC ou em Brasília.
  const mesmoDia = (a: PluggyTransacao, b: PluggyTransacao) =>
    diaDePostagem(a) && diaDePostagem(b)
      ? diaDePostagem(a) === diaDePostagem(b)
      : a.date.slice(0, 10) === b.date.slice(0, 10) || dataLocal(a.date) === dataLocal(b.date);

  const porMes = new Map<string, PluggyTransacao[]>();
  for (const t of transacoes) {
    if (valorComSinal(t) <= 0 && !ehCashbackInvertido(t)) continue;
    const mes = mesInformado(t, vencimentos, ajustePrevisao);
    if (mes) porMes.set(mes, [...(porMes.get(mes) ?? []), t]);
  }
  const repetidos = new Set<string>();
  for (const [mes, creditos] of porMes) {
    const anteriores = [...(porMes.get(somarMesesAqui(mes, -1)) ?? [])];
    for (const t of creditos) {
      if (ehCashbackInvertido(t)) continue; // é o original
      const i = anteriores.findIndex((a) => chave(a) === chave(t) && mesmoDia(a, t));
      if (i < 0) continue;
      repetidos.add(t.id);
      anteriores.splice(i, 1);
    }
  }
  return repetidos;
}

/** Soma n meses a "YYYY-MM". */
function somarMesesAqui(mes: string, n: number): string {
  const total = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/**
 * Quantos meses somar ao `billForecastDate` para chegar ao mês do vencimento. Cada banco usa
 * uma convenção (Santander: mês do vencimento; Caixa: mês do fechamento); descobre pelas
 * compras que já têm fatura conhecida (billId).
 */
export function ajusteDaPrevisao(transacoes: PluggyTransacao[], faturas: PluggyFatura[]): number {
  const porId = new Map(faturas.map((f) => [f.id, f]));
  const votos = new Map<number, number>();
  for (const t of transacoes) {
    const m = t.creditCardMetadata;
    const f = m?.billId ? porId.get(m.billId) : undefined;
    if (!f || !m?.billForecastDate || !/^\d{4}-\d{2}/.test(m.billForecastDate)) continue;
    const previsto = m.billForecastDate.slice(0, 7);
    const venc = dataLocal(f.dueDate).slice(0, 7);
    for (const n of [0, 1, 2]) {
      if (somarMesesAqui(previsto, n) === venc) {
        votos.set(n, (votos.get(n) ?? 0) + 1);
        break;
      }
    }
  }
  let melhor = 0;
  for (const [n, q] of votos) if (q > (votos.get(melhor) ?? 0)) melhor = n;
  return melhor;
}
const PAGAMENTO_DE_FATURA_NA_CONTA = /fatura|cart[aã]o de cr[eé]dito|pag(to|amento)?\s*cart|pgto\s*cart/i;

export type LinhaImportada = {
  pluggy_transaction_id: string;
  descricao: string;
  valor_centavos: number;
  data: string;
  pendente: boolean;
  tipo: "normal" | "estorno" | "pagamento_fatura" | "transferencia";
  conta_id: string | null;
  cartao_id: string | null;
  fatura_do_banco: boolean;
  vencimento_fatura: string | null;
  fatura_cartao_id: string | null;
  parcela_numero: number | null;
  parcela_total: number | null;
  compra_id: string | null;
  /** Só para agrupar parcelas; não vai para o banco. */
  chave_compra?: string;
};

function descricaoDe(t: PluggyTransacao) {
  return (t.description || t.descriptionRaw || "Sem descrição").trim();
}

/**
 * Compra no cartão. Devolve null quando a linha não deve ser importada
 * (pagamento da fatura no extrato do cartão: o pagamento fica registrado na conta).
 */
export function mapearTransacaoCartao(
  t: PluggyTransacao,
  ctx: { cartaoId: string; vencimentoPorFatura: Map<string, string>; ajustePrevisao?: number },
): LinhaImportada | null {
  const valor = ehCashbackInvertido(t) ? -valorComSinal(t) : valorComSinal(t);
  if (valor === 0) return null;
  const descricao = descricaoDe(t);
  if (SALDO_ANTERIOR.test(descricao)) return null;
  if (valor > 0 && (t.operationType === "PAGAMENTO_FATURA" || PAGAMENTO_NO_CARTAO.test(descricao))) {
    return null;
  }

  const m = t.creditCardMetadata ?? {};
  // Data da compra parcelada: vale o dia escrito. A hora não é a da compra (a Caixa manda a hora
  // em que gerou o dado, que muda a cada fatura); converter para Brasília separaria as parcelas.
  const data = m.purchaseDate ? m.purchaseDate.slice(0, 10) : dataLocal(t.date);

  // Fatura informada pelo banco (vale sobre o nosso cálculo).
  let vencimento: string | null = null;
  if (m.billId && ctx.vencimentoPorFatura.has(m.billId)) {
    vencimento = dataLocal(ctx.vencimentoPorFatura.get(m.billId)!);
  } else if (m.billForecastDate && /^\d{4}-\d{2}/.test(m.billForecastDate)) {
    vencimento = `${somarMesesAqui(m.billForecastDate.slice(0, 7), ctx.ajustePrevisao ?? 0)}-01`;
  }

  const total = m.totalInstallments ?? 0;
  const numero = m.installmentNumber ?? 0;
  const parcelado = total > 1 && numero >= 1 && numero <= total && valor < 0;

  return {
    pluggy_transaction_id: t.id,
    descricao,
    valor_centavos: valor,
    data,
    pendente: t.status === "PENDING",
    tipo: valor > 0 ? "estorno" : "normal",
    conta_id: null,
    cartao_id: ctx.cartaoId,
    fatura_do_banco: vencimento !== null,
    vencimento_fatura: vencimento,
    fatura_cartao_id: null,
    parcela_numero: parcelado ? numero : null,
    parcela_total: parcelado ? total : null,
    compra_id: null,
    chave_compra: parcelado ? `${ctx.cartaoId}|${data}|${total}|${normalizarDescricao(descricao)}` : undefined,
  };
}

/** Tira "03/10", "PARC 3 DE 10" etc. para as parcelas de uma compra terem a mesma chave. */
export function normalizarDescricao(d: string): string {
  return d
    .toLowerCase()
    .replace(/\bparc(ela)?\.?\s*\d{1,2}\s*(\/|de)\s*\d{1,2}\b/g, "")
    .replace(/\b\d{1,2}\s*\/\s*\d{1,2}\b/g, "")
    .replace(/[^a-z0-9à-ú]+/g, " ")
    .trim();
}

function uuidDe(texto: string): string {
  const h = createHash("sha256").update(texto).digest("hex");
  // Formato UUID (versão 5-like) a partir do hash: estável entre sincronizações.
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * Liga as parcelas de uma mesma compra (mesmo compra_id). O Pluggy não dá um id de compra;
 * agrupamos por cartão + data da compra + nº de parcelas + descrição. Se duas compras iguais
 * no mesmo dia repetirem o número da parcela, viram compras separadas.
 */
export function agruparParcelas(linhas: LinhaImportada[]): LinhaImportada[] {
  const grupos = new Map<string, LinhaImportada[]>();
  for (const l of linhas) {
    if (!l.chave_compra) continue;
    const g = grupos.get(l.chave_compra) ?? [];
    g.push(l);
    grupos.set(l.chave_compra, g);
  }
  for (const [chave, grupo] of grupos) {
    const vistos = new Map<number, number>();
    for (const l of [...grupo].sort((a, b) => a.pluggy_transaction_id.localeCompare(b.pluggy_transaction_id))) {
      const ordem = vistos.get(l.parcela_numero!) ?? 0;
      vistos.set(l.parcela_numero!, ordem + 1);
      l.compra_id = uuidDe(`${chave}|${ordem}`);
    }
  }
  return linhas.map((l) => {
    const copia = { ...l };
    delete copia.chave_compra;
    return copia;
  });
}

export type CartaoParaPagamento = {
  id: string;
  nome: string;
  conexao_id: string | null;
  vencimentos: string[]; // vencimentos de faturas conhecidas ("YYYY-MM-DD")
  /** Valor de cada fatura conhecida (centavos, positivo = quanto se deve pagar). */
  valores?: { vencimento: string; centavos: number }[];
};

/**
 * Lançamento da conta corrente. Pagamento de fatura vira `pagamento_fatura` (ligado ao cartão
 * e à fatura) quando dá para saber qual; senão `transferencia`. Os dois ficam fora das despesas.
 */
/**
 * Transferência entre contas do mesmo dono (ex.: Pix do Santander para o Itaú): o Pluggy marca
 * "Same person transfer", ou quem paga e quem recebe têm o mesmo CPF/CNPJ.
 */
export function ehTransferenciaPropria(t: Pick<PluggyTransacao, "category" | "paymentData">): boolean {
  if (/same person transfer/i.test(t.category ?? "")) return true;
  const doc = (p?: { documentNumber?: { value?: string | null } | null } | null) =>
    p?.documentNumber?.value?.replace(/\D/g, "") || null;
  const pagador = doc(t.paymentData?.payer);
  return pagador !== null && pagador === doc(t.paymentData?.receiver);
}

export function mapearTransacaoConta(
  t: PluggyTransacao,
  ctx: { contaId: string; conexaoId: string; cartoes: CartaoParaPagamento[] },
): LinhaImportada | null {
  const valor = valorComSinal(t);
  if (valor === 0) return null;
  const descricao = descricaoDe(t);
  const base: LinhaImportada = {
    pluggy_transaction_id: t.id,
    descricao,
    valor_centavos: valor,
    data: dataLocal(t.date),
    pendente: t.status === "PENDING",
    tipo: "normal",
    conta_id: ctx.contaId,
    cartao_id: null,
    fatura_do_banco: false,
    vencimento_fatura: null,
    fatura_cartao_id: null,
    parcela_numero: null,
    parcela_total: null,
    compra_id: null,
  };

  // Entre contas do próprio dono: não é receita nem despesa.
  if (ehTransferenciaPropria(t)) return { ...base, tipo: "transferencia" };

  const operacao = (t.operationType ?? "").toUpperCase();
  const ehPagamento =
    valor < 0 && (operacao.includes("FATURA") || PAGAMENTO_DE_FATURA_NA_CONTA.test(descricao));
  if (!ehPagamento) {
    // "CARTAO" no Open Finance pode ser débito automático da fatura (ex.: "Débito automático Itau Black")
    // ou compra no débito: só vira pagamento se o valor bater com uma fatura próxima.
    // Boleto também: fatura de outro banco paga por boleto (ex.: "CARTOES CAIXA VISA PF" pago no Santander).
    const achado =
      valor < 0 && (operacao === "CARTAO" || operacao === "BOLETO") ? faturaPeloValor(base.data, -valor, ctx) : null;
    return achado
      ? { ...base, tipo: "pagamento_fatura", fatura_cartao_id: achado.cartaoId, vencimento_fatura: achado.vencimento }
      : base;
  }

  const cartao = escolherCartao(descricao, ctx);
  const vencimento = cartao ? faturaPaga(base.data, cartao.vencimentos) : null;
  if (!cartao || !vencimento) return { ...base, tipo: "transferencia" };
  return { ...base, tipo: "pagamento_fatura", fatura_cartao_id: cartao.id, vencimento_fatura: vencimento };
}

function escolherCartao(descricao: string, ctx: { conexaoId: string; cartoes: CartaoParaPagamento[] }) {
  if (ctx.cartoes.length === 1) return ctx.cartoes[0];
  const d = descricao.toLowerCase();
  const peloNome = ctx.cartoes.filter((c) =>
    c.nome.toLowerCase().split(/\s+/).some((p) => p.length >= 4 && d.includes(p)),
  );
  if (peloNome.length === 1) return peloNome[0];
  const mesmoBanco = ctx.cartoes.filter((c) => c.conexao_id === ctx.conexaoId);
  return mesmoBanco.length === 1 ? mesmoBanco[0] : null;
}

/**
 * Fatura de valor igual ao pago, com vencimento na mesma janela de `faturaPaga`.
 * Só responde se um único cartão tiver fatura assim (preferindo os do mesmo banco).
 */
export function faturaPeloValor(
  dataPagamento: string,
  centavos: number,
  ctx: { conexaoId: string; cartoes: CartaoParaPagamento[] },
): { cartaoId: string; vencimento: string } | null {
  // Valor exato primeiro; senão, poucos centavos de diferença (o banco às vezes debita centavos a menos).
  for (const aceitaDiferenca of [false, true]) {
    const achados = ctx.cartoes.flatMap((c) => {
      const perto = (c.valores ?? [])
        .filter((f) => Math.abs(f.centavos - centavos) <= (aceitaDiferenca ? toleranciaPagamento(f.centavos) : 0))
        .map((f) => f.vencimento);
      const vencimento = faturaPaga(dataPagamento, perto);
      return vencimento ? [{ cartaoId: c.id, vencimento, mesmoBanco: c.conexao_id === ctx.conexaoId }] : [];
    });
    const doBanco = achados.filter((a) => a.mesmoBanco);
    const unico = doBanco.length === 1 ? doBanco[0] : achados.length === 1 ? achados[0] : null;
    if (unico) return { cartaoId: unico.cartaoId, vencimento: unico.vencimento };
    if (achados.length) return null; // mais de um candidato: não chuta
  }
  return null;
}

/** Diferença aceita entre o pagamento e o total da fatura: 0,1% do total, no máximo R$ 1,00 (centavos). */
export function toleranciaPagamento(totalCentavos: number): number {
  return Math.min(100, Math.floor(totalCentavos / 1000));
}

/** Fatura paga: a de vencimento mais próximo a partir de 10 dias antes do pagamento (até 45 dias depois). */
export function faturaPaga(dataPagamento: string, vencimentos: string[]): string | null {
  const t = Date.parse(`${dataPagamento}T00:00:00Z`);
  const dia = 86400000;
  const candidatos = vencimentos
    .filter((v) => {
      const d = Date.parse(`${v}T00:00:00Z`);
      return d >= t - 10 * dia && d <= t + 45 * dia;
    })
    .sort();
  return candidatos[0] ?? null;
}
