// Ritmo de gasto na tela Mês: quanto dá por semana até a fatura fechar e quais categorias
// variáveis estão gastando mais rápido que o tempo. Só mostra; não muda nenhuma conta.
import { contaNoResultado } from "./lancamentos.ts";
import { somarMeses } from "./datas.ts";
import { DIA_DA_VIRADA, mesPadrao, type LancMes, type VisaoDoMes } from "./mes.ts";

/** Quantos pontos (fração) à frente do tempo uma categoria precisa estar para chamar atenção. */
export const FOLGA = 0.15;

export type CategoriaEmAtencao = {
  id: string;
  nome: string;
  cor: string | null;
  usado: number; // fração do orçamento (1 = tudo)
  sobra: number; // negativo = passou do limite
  porSemana: number; // quanto dá por semana até fechar (0 se passou)
};

export type Ritmo = {
  fecha: string; // último dia de compra da fatura (YYYY-MM-DD)
  diasRestantes: number; // contando hoje
  diasTotais: number;
  decorrido: number; // fração do período que passou, contando hoje
  porSemana: number; // "ainda posso gastar" por semana; 0 se não sobra
  porDia: number;
  atencao: CategoriaEmAtencao[]; // a mais usada primeiro
};

const dias = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 86400000);

/**
 * Só para o mês da tela Mês (o que está correndo); nos outros, null. O período é o da fatura do
 * cartão principal: do dia da virada até a véspera dele, um mês antes do vencimento.
 */
export function ritmoDoMes(p: { visao: VisaoDoMes; lancamentos: LancMes[]; mes: string; hoje: string }): Ritmo | null {
  if (p.mes !== mesPadrao(p.hoje)) return null;
  const inicio = `${somarMeses(p.mes, -2)}-${DIA_DA_VIRADA}`;
  const fecha = `${somarMeses(p.mes, -1)}-${DIA_DA_VIRADA - 1}`;
  const diasTotais = dias(inicio, fecha) + 1;
  const diasRestantes = dias(p.hoje, fecha) + 1;
  const decorrido = (dias(inicio, p.hoje) + 1) / diasTotais;
  const porDia = (centavos: number) => Math.max(0, centavos) / diasRestantes;

  // Compras por categoria (a parcelada conta uma vez): uma cobrança só não é ritmo.
  const compras = new Map<string, Set<string>>();
  p.lancamentos.forEach((l, i) => {
    if (!l.categoria_id || Number(l.valor_centavos) >= 0 || !l.mes_caixa.startsWith(p.mes) || !contaNoResultado(l)) return;
    compras.set(l.categoria_id, (compras.get(l.categoria_id) ?? new Set()).add(l.compra_id ?? l.id ?? String(i)));
  });

  const atencao = p.visao.variaveis
    .flatMap((g) => g.subs.map((s) => ({ ...s, cor: g.cor })))
    .filter((s) => s.previsto > 0)
    .map((s) => ({
      id: s.id,
      nome: s.nome,
      cor: s.cor,
      usado: s.consumido / s.previsto,
      sobra: s.sobra,
      porSemana: porDia(s.sobra) * 7,
    }))
    .filter((c) => c.sobra < 0 || (c.usado >= decorrido + FOLGA && (compras.get(c.id)?.size ?? 0) > 1))
    .sort((a, b) => b.usado - a.usado);

  return {
    fecha,
    diasRestantes,
    diasTotais,
    decorrido,
    porSemana: porDia(p.visao.disponivel) * 7,
    porDia: porDia(p.visao.disponivel),
    atencao,
  };
}
