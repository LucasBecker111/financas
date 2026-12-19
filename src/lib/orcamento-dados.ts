// Leitura do banco para as telas de orçamento (o cálculo fica em orcamento.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarTudo } from "./contas.ts";
import { COLUNAS_CATEGORIA, type Categoria } from "./categorias.ts";
import type { LancOrc, Orc } from "./orcamento.ts";

/** Categorias, lançamentos e orçamentos de `de` a `ate` (meses YYYY-MM, inclusive). */
export async function carregarDadosOrcamento(supabase: SupabaseClient, de: string, ate: string) {
  const [catR, lancamentos, orcamentos, cartoesR, primeiroR] = await Promise.all([
    supabase.from("categorias").select(COLUNAS_CATEGORIA),
    buscarTudo<LancOrc>((i, fim) =>
      supabase
        .from("lancamentos")
        .select("valor_centavos, mes_caixa, tipo, categoria_id, compra_id, cartao_id")
        .gte("mes_caixa", `${de}-01`)
        .lte("mes_caixa", `${ate}-01`)
        .order("id")
        .range(i, fim),
    ),
    buscarTudo<Orc>((i, fim) =>
      supabase
        .from("orcamentos")
        .select("categoria_id, mes, valor_centavos")
        .gte("mes", `${de}-01`)
        .lte("mes", `${ate}-01`)
        .order("id")
        .range(i, fim),
    ),
    supabase.from("cartoes").select("id, nome"),
    supabase.from("lancamentos").select("mes_caixa").order("mes_caixa").limit(1).maybeSingle(),
  ]);
  if (catR.error) throw new Error(catR.error.message);
  return {
    categorias: (catR.data ?? []) as Categoria[],
    lancamentos,
    orcamentos,
    nomeCartao: new Map(((cartoesR.data ?? []) as { id: string; nome: string }[]).map((c) => [c.id, c.nome])),
    /** Primeiro mês com lançamento (YYYY-MM), para a média não contar meses vazios. */
    primeiroMes: primeiroR.data ? String(primeiroR.data.mes_caixa).slice(0, 7) : null,
  };
}
