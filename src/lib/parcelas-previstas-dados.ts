// Lê as parcelas conhecidas e os cartões e projeta as previstas (regra em parcelas-previstas.ts).
// Usado por todas as telas que mostram parcelas previstas.
import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarTudo } from "./contas.ts";
import { parcelasPrevistas, primeiraFaturaPrevista, type ParcelaConhecida, type ParcelaPrevista } from "./parcelas-previstas.ts";

/** Meses ("YYYY-MM") com fatura oficial, por cartão titular. Vazio se a tabela ainda não existe. */
async function mesesPublicados(supabase: SupabaseClient): Promise<Map<string, Set<string>>> {
  const { data } = await supabase.from("faturas_banco").select("cartao_id, mes");
  const r = new Map<string, Set<string>>();
  for (const f of (data ?? []) as { cartao_id: string; mes: string }[]) {
    r.set(f.cartao_id, (r.get(f.cartao_id) ?? new Set()).add(f.mes.slice(0, 7)));
  }
  return r;
}

/** Parcelas previstas de todos os cartões, da primeira fatura ainda não publicada pelo banco em diante. */
export async function carregarPrevistas(supabase: SupabaseClient, hoje: string): Promise<ParcelaPrevista[]> {
  const [cartoesR, publicadas, parcelas] = await Promise.all([
    supabase.from("cartoes").select("id, dia_fechamento, dia_vencimento, titular_id"),
    mesesPublicados(supabase),
    buscarTudo<ParcelaConhecida>((de, ate) =>
      supabase
        .from("lancamentos")
        .select("id, compra_id, cartao_id, descricao, data, parcela_numero, parcela_total, valor_centavos, vencimento_fatura, categoria_id")
        .not("cartao_id", "is", null)
        .not("compra_id", "is", null)
        .order("id")
        .range(de, ate),
    ),
  ]);
  if (cartoesR.error) throw new Error(cartoesR.error.message);
  return ((cartoesR.data ?? []) as { id: string; dia_fechamento: number; dia_vencimento: number; titular_id: string | null }[]).flatMap((c) => {
    const regra = { diaFechamento: c.dia_fechamento, diaVencimento: c.dia_vencimento };
    return parcelasPrevistas(
      parcelas.filter((p) => p.cartao_id === c.id),
      new Map([[c.id, regra]]),
      primeiraFaturaPrevista(hoje, regra, publicadas.get(c.titular_id ?? c.id) ?? null),
    );
  });
}
