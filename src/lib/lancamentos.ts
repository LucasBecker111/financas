// Regras de leitura dos lançamentos (ver CLAUDE.md).

export type LancamentoLinha = {
  id: string;
  descricao: string;
  valor_centavos: number;
  data: string;
  tipo: string;
  conta_id: string | null;
  cartao_id: string | null;
  fatura_cartao_id: string | null;
  vencimento_fatura: string | null;
  fatura_manual: boolean;
  parcela_numero: number | null;
  parcela_total: number | null;
  compra_id?: string | null;
  categoria_id?: string | null;
  pendente?: boolean;
  fatura_do_banco?: boolean;
  pluggy_transaction_id?: string | null;
  /** Parcela prevista (ainda não lançada pelo banco): não existe no banco de dados. */
  prevista?: boolean;
  /** Receita ou fixo do orçamento que ainda não aconteceu (previstos-orcamento.ts); idem. */
  doOrcamento?: boolean;
};

export const COLUNAS_LANCAMENTO =
  "id, descricao, valor_centavos, data, tipo, conta_id, cartao_id, fatura_cartao_id, vencimento_fatura, fatura_manual, fatura_do_banco, pendente, parcela_numero, parcela_total, compra_id, pluggy_transaction_id, categoria_id";

/**
 * Entra em receitas/despesas? Pagamento de fatura e transferência não:
 * as compras do cartão já contaram no mês do vencimento da fatura.
 */
export function contaNoResultado(l: { tipo: string }): boolean {
  return l.tipo !== "pagamento_fatura" && l.tipo !== "transferencia";
}

/** Entradas, saídas e resultado de um conjunto de lançamentos (em centavos). */
export function resumo(lancamentos: { tipo: string; valor_centavos: number }[]) {
  let entradas = 0;
  let saidas = 0;
  for (const l of lancamentos) {
    if (!contaNoResultado(l)) continue;
    const v = Number(l.valor_centavos);
    if (v > 0) entradas += v;
    else saidas += v;
  }
  return { entradas, saidas, resultado: entradas + saidas };
}

/** Texto para comparar: sem acento, minúsculo, espaços simples. */
export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Busca por grafia semelhante: ignora maiúsculas e acentos, e cada palavra digitada
 * pode estar em qualquer parte da descrição ("pao acucar" acha "PÃO DE AÇÚCAR 123").
 */
export function combinaBusca(descricao: string, busca: string): boolean {
  const palavras = normalizar(busca).split(" ").filter(Boolean);
  if (!palavras.length) return true;
  const alvo = normalizar(descricao);
  return palavras.every((p) => alvo.includes(p));
}

export type FiltroTipo = "todas" | "receitas" | "despesas" | "parcelas";

/**
 * Receitas = entradas; despesas = saídas e estornos do cartão (abatem gasto).
 * Transferências e pagamentos de fatura não são nenhum dos dois (só em "todas").
 * Parcelas = lançamentos de compra parcelada (com `compra_id`).
 */
export function combinaTipo(
  l: { tipo: string; valor_centavos: number; compra_id?: string | null },
  filtro: FiltroTipo,
): boolean {
  if (filtro === "todas") return true;
  if (filtro === "parcelas") return !!l.compra_id;
  if (!contaNoResultado(l)) return false;
  const despesa = Number(l.valor_centavos) < 0 || l.tipo === "estorno";
  return filtro === "despesas" ? despesa : !despesa;
}

type Substituivel = {
  id: string;
  descricao: string;
  valor_centavos: number;
  data: string;
  parcela_numero: number | null;
  categoria_id: string | null;
};

/**
 * O banco às vezes troca o id de um lançamento (ex.: quando a fatura fecha): o antigo some e chega
 * um novo igual. O novo fica com a categoria do antigo: mesma descrição, valor e parcela, e data com
 * até 1 dia de diferença, um para um. Devolve categoria -> ids a preencher.
 */
export function categoriasDasSubstituidas(sumiram: Substituivel[], novos: Substituivel[]): Map<string, string[]> {
  const dias = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
  const livres = novos.filter((n) => !n.categoria_id);
  const r = new Map<string, string[]>();
  for (const s of sumiram) {
    if (!s.categoria_id) continue;
    const iguais = livres.filter(
      (n) =>
        n.descricao === s.descricao &&
        Number(n.valor_centavos) === Number(s.valor_centavos) &&
        n.parcela_numero === s.parcela_numero &&
        dias(n.data, s.data) <= 1,
    );
    if (!iguais.length) continue;
    const novo = iguais.reduce((a, b) => (dias(b.data, s.data) < dias(a.data, s.data) ? b : a));
    livres.splice(livres.indexOf(novo), 1);
    r.set(s.categoria_id, [...(r.get(s.categoria_id) ?? []), novo.id]);
  }
  return r;
}

/**
 * Parcelas sem categoria que herdam a das outras parcelas da mesma compra (a parcela nova que
 * chega do banco). Vale a categoria da parcela de maior número já classificada.
 * Devolve categoria -> ids a preencher.
 */
export function categoriasHerdadas(
  parcelas: { id: string; compra_id: string | null; categoria_id: string | null; parcela_numero: number | null }[],
): Map<string, string[]> {
  const daCompra = new Map<string, { categoria: string; numero: number }>();
  for (const p of parcelas) {
    if (!p.compra_id || !p.categoria_id) continue;
    const atual = daCompra.get(p.compra_id);
    const numero = p.parcela_numero ?? 0;
    if (!atual || numero > atual.numero) daCompra.set(p.compra_id, { categoria: p.categoria_id, numero });
  }
  const r = new Map<string, string[]>();
  for (const p of parcelas) {
    if (!p.compra_id || p.categoria_id) continue;
    const cat = daCompra.get(p.compra_id)?.categoria;
    if (cat) r.set(cat, [...(r.get(cat) ?? []), p.id]);
  }
  return r;
}
