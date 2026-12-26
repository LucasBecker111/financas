// Cliente mínimo da API do Pluggy. Só roda no servidor: lê as credenciais do .env.local
// (PLUGGY_CLIENT_ID / PLUGGY_CLIENT_SECRET, sem NEXT_PUBLIC_) e nunca as expõe.
// Documentação: https://docs.pluggy.ai (transações pelo /v2, com cursor).
import "server-only";

const BASE = "https://api.pluggy.ai";

export type PluggyItem = {
  id: string;
  status: string;
  executionStatus?: string;
  lastUpdatedAt?: string | null;
  consentExpiresAt?: string | null;
  error?: { code?: string; message?: string } | null;
  connector?: { name?: string } | null;
};

export type PluggyConta = {
  id: string;
  type: "BANK" | "CREDIT" | string;
  subtype?: string | null;
  name: string;
  marketingName?: string | null;
  number?: string | null;
  balance: number;
  creditData?: {
    balanceCloseDate?: string | null;
    balanceDueDate?: string | null;
    creditLimit?: number | null;
    availableCreditLimit?: number | null;
  } | null;
};

export type PluggyFatura = {
  id: string;
  dueDate: string;
  billClosingDate?: string | null;
  totalAmount?: number | null;
};

export type PluggyTransacao = {
  id: string;
  description: string;
  descriptionRaw?: string | null;
  amount: number;
  /** Moeda da transação (ex.: ARS numa compra no exterior). */
  currencyCode?: string | null;
  /** Valor na moeda da conta (reais), quando a transação é em outra moeda. */
  amountInAccountCurrency?: number | null;
  date: string;
  type: "DEBIT" | "CREDIT" | string;
  status?: "POSTED" | "PENDING" | string;
  operationType?: string | null;
  /** Categoria do Pluggy (ex.: "Same person transfer"). */
  category?: string | null;
  /** Quem pagou e quem recebeu (Pix, TED, boleto). */
  paymentData?: {
    payer?: { documentNumber?: { value?: string | null } | null } | null;
    receiver?: { documentNumber?: { value?: string | null } | null } | null;
  } | null;
  creditCardMetadata?: {
    /** Final do cartão que fez a compra (titular, adicional ou virtual). */
    cardNumber?: string | null;
    installmentNumber?: number | null;
    totalInstallments?: number | null;
    purchaseDate?: string | null;
    billId?: string | null;
    billForecastDate?: string | null;
    /** Dia em que o banco postou o lançamento na fatura. */
    billPostDate?: string | null;
  } | null;
};

/** Investimento (GET /investments): só os campos usados no patrimônio. */
export type PluggyInvestimento = {
  id: string;
  name: string;
  type: string;
  subtype?: string | null;
  balance?: number | null;
  status?: string | null;
  dueDate?: string | null;
};

export class ErroPluggy extends Error {
  constructor(
    message: string,
    public status: number,
    public codigo?: string,
  ) {
    super(message);
  }
}

export function pluggyConfigurado(): boolean {
  const id = process.env.PLUGGY_CLIENT_ID;
  const secret = process.env.PLUGGY_CLIENT_SECRET;
  return !!id && !!secret && id !== "seu-client-id" && secret !== "seu-client-secret";
}

let chave: { valor: string; expira: number } | null = null;

async function apiKey(): Promise<string> {
  if (chave && chave.expira > Date.now()) return chave.valor;
  if (!pluggyConfigurado()) {
    throw new ErroPluggy("Credenciais do Pluggy não configuradas no .env.local.", 0);
  }
  const r = await fetch(`${BASE}/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      clientId: process.env.PLUGGY_CLIENT_ID,
      clientSecret: process.env.PLUGGY_CLIENT_SECRET,
    }),
    cache: "no-store",
  });
  if (!r.ok) {
    const corpo = await r.json().catch(() => ({}));
    const codigo = corpo?.code ?? corpo?.codeDescription;
    const msg =
      codigo === "CLIENT_SECRET_EXPIRED"
        ? "O Client Secret do Pluggy venceu (validade de 180 dias). Gere outro no painel do Pluggy e atualize o .env.local."
        : "O Pluggy recusou o Client ID/Client Secret. Confira os valores no .env.local.";
    throw new ErroPluggy(msg, r.status, codigo);
  }
  const { apiKey: valor } = (await r.json()) as { apiKey: string };
  // A chave vale 2 horas; renovamos antes disso.
  chave = { valor, expira: Date.now() + 100 * 60 * 1000 };
  return valor;
}

async function get<T>(caminho: string): Promise<T> {
  const r = await fetch(`${BASE}${caminho}`, {
    headers: { "X-API-KEY": await apiKey() },
    cache: "no-store",
  });
  if (!r.ok) {
    const corpo = await r.json().catch(() => ({}));
    if (r.status === 401) chave = null;
    throw new ErroPluggy(
      `Pluggy respondeu ${r.status}${corpo?.message ? `: ${corpo.message}` : ""}`,
      r.status,
      corpo?.code,
    );
  }
  return (await r.json()) as T;
}

async function post<T>(caminho: string, corpo: unknown): Promise<T> {
  const r = await fetch(`${BASE}${caminho}`, {
    method: "POST",
    headers: { "X-API-KEY": await apiKey(), "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
    cache: "no-store",
  });
  if (!r.ok) {
    const resp = await r.json().catch(() => ({}));
    if (r.status === 401) chave = null;
    throw new ErroPluggy(`Pluggy respondeu ${r.status}${resp?.message ? `: ${resp.message}` : ""}`, r.status, resp?.code);
  }
  return (await r.json()) as T;
}

/**
 * Chave temporária (30 min) para abrir a janela do Pluggy Connect no navegador.
 * Não dá acesso às credenciais; `clientUserId` é o id do usuário no app (sem dados pessoais).
 */
export async function criarConnectToken(clientUserId: string): Promise<string> {
  const r = await post<{ accessToken: string }>("/connect_token", {
    options: { clientUserId, avoidDuplicates: true },
  });
  return r.accessToken;
}

/** Id do conector "MeuPluggy" (para a janela abrir direto nele); null se não achar. */
export async function idDoMeuPluggy(): Promise<number | null> {
  const r = await get<{ results: { id: number; name: string }[] }>(`/connectors?name=${encodeURIComponent("MeuPluggy")}`);
  const achado = r.results.find((c) => c.name.replace(/\s/g, "").toLowerCase() === "meupluggy");
  return achado?.id ?? null;
}

/** Lê todas as páginas de um endpoint paginado por número de página. */
async function todasAsPaginas<T>(caminho: string): Promise<T[]> {
  const sep = caminho.includes("?") ? "&" : "?";
  const tudo: T[] = [];
  for (let page = 1; ; page++) {
    const r = await get<{ results: T[]; totalPages?: number }>(`${caminho}${sep}page=${page}&pageSize=500`);
    tudo.push(...r.results);
    if (!r.totalPages || page >= r.totalPages) return tudo;
  }
}

export function buscarItem(itemId: string) {
  return get<PluggyItem>(`/items/${encodeURIComponent(itemId)}`);
}

export function buscarContas(itemId: string) {
  return todasAsPaginas<PluggyConta>(`/accounts?itemId=${encodeURIComponent(itemId)}`);
}

export function buscarFaturas(accountId: string) {
  return todasAsPaginas<PluggyFatura>(`/bills?accountId=${encodeURIComponent(accountId)}`);
}

export function buscarInvestimentos(itemId: string) {
  return todasAsPaginas<PluggyInvestimento>(`/investments?itemId=${encodeURIComponent(itemId)}`);
}

/** Todas as transações da conta (/v2, cursor: cola o `next` no caminho até vir null). */
export async function buscarTransacoes(accountId: string): Promise<PluggyTransacao[]> {
  const tudo: PluggyTransacao[] = [];
  let proxima: string | null = `?accountId=${encodeURIComponent(accountId)}`;
  while (proxima) {
    const r: { results: PluggyTransacao[]; next: string | null } = await get(`/v2/transactions${proxima}`);
    tudo.push(...r.results);
    proxima = r.next;
  }
  return tudo;
}
