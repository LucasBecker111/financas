import { situacaoFatura, type Situacao } from "./fatura";

/** Linha da visão `faturas` do banco. */
export type FaturaLinha = {
  cartao_id: string;
  cartao_nome: string;
  fechamento: string;
  vencimento: string;
  mes_caixa: string;
  total_centavos: number;
  pago_centavos: number;
  lancamentos: number;
};

export const COLUNAS_FATURA =
  "cartao_id, cartao_nome, fechamento, vencimento, mes_caixa, total_centavos, pago_centavos, lancamentos";

export type FaturaComSituacao = FaturaLinha & {
  situacao: Situacao;
  devidoCentavos: number;
  faltaCentavos: number;
};

export function comSituacao(f: FaturaLinha, hoje: string): FaturaComSituacao {
  const total = Number(f.total_centavos);
  const pago = Number(f.pago_centavos);
  const s = situacaoFatura(
    { fechamento: f.fechamento, vencimento: f.vencimento, totalCentavos: total, pagoCentavos: pago },
    hoje,
  );
  return {
    ...f,
    total_centavos: total,
    pago_centavos: pago,
    situacao: s.situacao,
    devidoCentavos: Math.max(0, -total),
    faltaCentavos: s.faltaCentavos,
  };
}
