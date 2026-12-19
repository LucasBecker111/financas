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
