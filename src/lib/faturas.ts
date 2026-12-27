import { situacaoFatura, type Situacao } from "./fatura.ts";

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
  /** Cartão adicional: o titular (a fatura do banco é a do titular, com os adicionais). */
  titular_id?: string | null;
};

export const COLUNAS_FATURA =
  "cartao_id, cartao_nome, fechamento, vencimento, mes_caixa, total_centavos, pago_centavos, lancamentos, titular_id";

export type FaturaComSituacao = FaturaLinha & {
  situacao: Situacao;
  /** A pagar por esta linha. No titular inclui os adicionais; no adicional é 0 (está no titular). */
  devidoCentavos: number;
  faltaCentavos: number;
  /** Só do próprio cartão (para mostrar a fatura do adicional). */
  devidoProprioCentavos: number;
  faltaPropriaCentavos: number;
};

/**
 * Soma às faturas as parcelas previstas (que o banco ainda não lançou). Fatura futura que ainda
 * não existe no banco é criada, como aberta, se o cartão já tem alguma fatura (de onde vem o nome).
 */
export function comPrevistas(
  linhas: FaturaLinha[],
  previstas: { cartao_id: string; vencimento: string; mes_caixa: string; valor_centavos: number }[],
): FaturaLinha[] {
  const chave = (f: { cartao_id: string; vencimento: string }) => `${f.cartao_id}|${f.vencimento}`;
  const r = new Map(linhas.map((f) => [chave(f), { ...f, total_centavos: Number(f.total_centavos) }]));
  const somar = (cartao: string, p: (typeof previstas)[number], valor: number) => {
    const k = chave({ cartao_id: cartao, vencimento: p.vencimento });
    const modelo = linhas.find((f) => f.cartao_id === cartao);
    if (!r.has(k) && modelo) {
      r.set(k, {
        ...modelo,
        fechamento: p.vencimento, // só para a situação: futura = aberta
        vencimento: p.vencimento,
        mes_caixa: p.mes_caixa,
        total_centavos: 0,
        pago_centavos: 0,
        lancamentos: 0,
      });
    }
    const f = r.get(k);
    if (f) f.total_centavos += valor;
    return f;
  };
  for (const p of previstas) {
    const f = somar(p.cartao_id, p, p.valor_centavos);
    // Adicional: quem mostra o valor a pagar é a fatura do titular, então ela precisa existir.
    if (f?.titular_id) somar(f.titular_id, p, 0);
  }
  return [...r.values()].sort((a, b) => a.vencimento.localeCompare(b.vencimento));
}

export function comSituacao(f: FaturaLinha, hoje: string): FaturaComSituacao {
  return comSituacaoGrupo([f], hoje)[0];
}

/**
 * Situação das faturas, juntando titular e adicionais do mesmo vencimento: no banco é uma
 * fatura só, paga de uma vez (o pagamento fica no titular). Os valores a pagar ficam no
 * titular, para não contar duas vezes em somas; o adicional tem os próprios à parte.
 */
export function comSituacaoGrupo(linhas: FaturaLinha[], hoje: string): FaturaComSituacao[] {
  const grupo = new Map<string, { total: number; pago: number }>();
  const chave = (f: FaturaLinha) => `${f.titular_id ?? f.cartao_id}|${f.vencimento}`;
  for (const f of linhas) {
    const g = grupo.get(chave(f)) ?? { total: 0, pago: 0 };
    g.total += Number(f.total_centavos);
    g.pago += Number(f.pago_centavos);
    grupo.set(chave(f), g);
  }

  return linhas.map((f) => {
    const total = Number(f.total_centavos);
    const pago = Number(f.pago_centavos);
    const g = grupo.get(chave(f))!;
    const s = situacaoFatura(
      { fechamento: f.fechamento, vencimento: f.vencimento, totalCentavos: g.total, pagoCentavos: g.pago },
      hoje,
    );
    const devidoProprio = Math.max(0, -total);
    const adicional = !!f.titular_id;
    // Adicional: o pagamento da fatura conjunta (no titular) já cobre a parte dele? Então está
    // paga, mesmo que o grupo ainda deva alguma diferença (essa fica no titular).
    const cobertaPeloTitular =
      adicional && (s.situacao === "parcial" || s.situacao === "atrasada") && g.pago > 0 && g.pago >= devidoProprio;
    const situacao = cobertaPeloTitular ? "paga" : s.situacao;
    const faltaPropria = situacao === "paga" ? 0 : Math.min(devidoProprio, s.faltaCentavos);
    return {
      ...f,
      total_centavos: total,
      pago_centavos: pago,
      situacao,
      devidoCentavos: adicional ? 0 : Math.max(0, -g.total),
      faltaCentavos: adicional ? 0 : s.faltaCentavos,
      devidoProprioCentavos: devidoProprio,
      faltaPropriaCentavos: adicional ? faltaPropria : s.faltaCentavos,
    };
  });
}

/**
 * Ordem dos cartões em Faturas (o primeiro é o que abre): antes o titular que tem adicional, que é o
 * cartão principal do dono, seguido dos adicionais; depois os outros, na ordem recebida (nome).
 */
export function cartoesEmOrdem<C extends { id: string; titular_id: string | null }>(cartoes: C[]): C[] {
  const ids = new Set(cartoes.map((c) => c.id));
  const grupos = cartoes
    .filter((c) => !c.titular_id || !ids.has(c.titular_id))
    .map((t) => [t, ...cartoes.filter((c) => c.titular_id === t.id)]);
  return [...grupos.filter((g) => g.length > 1), ...grupos.filter((g) => g.length === 1)].flat();
}
