// Lê as parcelas conhecidas e os cartões e projeta as previstas (regra em parcelas-previstas.ts).
// Usado pela visão do ano (Orçamento) e pelo Patrimônio.
import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarTudo } from "./contas.ts";
import { faturaDaCompra } from "./fatura.ts";
import { parcelasPrevistas, type ParcelaConhecida, type ParcelaPrevista } from "./parcelas-previstas.ts";

/** Parcelas previstas de todos os cartões, da fatura que ainda não fechou (em `hoje`) em diante. */
export async function carregarPrevistas(supabase: SupabaseClient, hoje: string): Promise<ParcelaPrevista[]> {
  const [cartoesR, parcelas] = await Promise.all([
    supabase.from("cartoes").select("id, dia_fechamento, dia_vencimento"),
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
  return ((cartoesR.data ?? []) as { id: string; dia_fechamento: number; dia_vencimento: number }[]).flatMap((c) => {
    const regra = { diaFechamento: c.dia_fechamento, diaVencimento: c.dia_vencimento };
    return parcelasPrevistas(
      parcelas.filter((p) => p.cartao_id === c.id),
      new Map([[c.id, regra]]),
      faturaDaCompra(hoje, regra).mesCaixa,
    );
  });
}
