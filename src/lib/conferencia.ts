// Conferência da fatura fechada: total informado pelo banco x lançamentos do app, e parcelas
// previstas x parcelas que vieram de fato.
import type { Cartao } from "./fatura.ts";
import { parcelasPrevistas, serie, type ParcelaConhecida, type ParcelaPrevista } from "./parcelas-previstas.ts";

/** Primeira fatura ajustada ao total do banco; as anteriores ficam como foram importadas. */
export const AJUSTE_DESDE = "2027-01";
const PREFIXO = "diferenca:";
export const idDaDiferenca = (cartaoId: string, mes: string) => `${PREFIXO}${cartaoId}:${mes}`;
export const ehDiferenca = (pluggyId: string | null | undefined) => !!pluggyId?.startsWith(PREFIXO);

export type LancDaFatura = {
  pluggy_transaction_id: string | null;
  valor_centavos: number;
  vencimento_fatura: string | null;
  fatura_manual: boolean;
};

/**
 * Quanto falta lançar em cada fatura para somar o total do banco (centavos, com o sinal do
 * lançamento: negativo = falta despesa). Compra movida à mão conta na fatura em que o banco a pôs
 * (`mesNoBanco`), para o ajuste não desfazer a escolha do dono.
 */
export function diferencas(
  faturas: { mes: string; total_centavos: number }[],
  lancamentos: LancDaFatura[],
  mesNoBanco: Map<string, string | null> = new Map(),
): Map<string, number> {
  const soma = new Map<string, number>();
  for (const l of lancamentos) {
    if (ehDiferenca(l.pluggy_transaction_id)) continue;
    const mes =
      l.fatura_manual && l.pluggy_transaction_id
        ? mesNoBanco.get(l.pluggy_transaction_id)
        : l.vencimento_fatura?.slice(0, 7);
    if (mes) soma.set(mes, (soma.get(mes) ?? 0) + Number(l.valor_centavos));
  }
  return new Map(faturas.map((f) => [f.mes, -f.total_centavos - (soma.get(f.mes) ?? 0)]));
}

/** Diferença de valor até aqui é arredondamento da divisão em parcelas. */
const TOLERANCIA = 5;

export type ConferenciaDeParcelas = {
  previstas: number;
  chegaram: number;
  faltaram: ParcelaPrevista[];
  outroValor: { prevista: ParcelaPrevista; real: ParcelaConhecida }[];
  /** Parcela 2 em diante que o app não previa. */
  naoPrevistas: ParcelaConhecida[];
};

/** Compara as parcelas da fatura do `mes` com as que seriam previstas só com as faturas anteriores. */
export function conferirParcelas(
  parcelas: ParcelaConhecida[],
  cartoes: Map<string, Cartao>,
  mes: string,
): ConferenciaDeParcelas {
  const mesDe = (p: ParcelaConhecida) => p.vencimento_fatura?.slice(0, 7) ?? "";
  const previstas = parcelasPrevistas(
    parcelas.filter((p) => mesDe(p) && mesDe(p) < mes),
    cartoes,
    mes,
  ).filter((p) => p.vencimento.startsWith(mes));

  const reais = new Map<string, ParcelaConhecida[]>();
  for (const p of parcelas) {
    if (mesDe(p) !== mes || !p.parcela_numero) continue;
    reais.set(serie(p), [...(reais.get(serie(p)) ?? []), p]);
  }
  const r: ConferenciaDeParcelas = { previstas: previstas.length, chegaram: 0, faltaram: [], outroValor: [], naoPrevistas: [] };
  const dif = (p: ParcelaPrevista, l: ParcelaConhecida) => Math.abs(Number(l.valor_centavos) - p.valor_centavos);
  for (const p of previstas) {
    // Compras iguais na mesma loja: casa com a de valor mais próximo.
    const candidatas = reais.get(
      serie({ ...p, parcela_numero: p.numero, parcela_total: p.total, vencimento_fatura: p.vencimento }),
    );
    if (!candidatas?.length) {
      r.faltaram.push(p);
      continue;
    }
    const real = candidatas.reduce((a, b) => (dif(p, b) < dif(p, a) ? b : a));
    candidatas.splice(candidatas.indexOf(real), 1);
    r.chegaram++;
    if (dif(p, real) > TOLERANCIA) r.outroValor.push({ prevista: p, real });
  }
  r.naoPrevistas = [...reais.values()].flat().filter((l) => l.parcela_numero! > 1);
  return r;
}
