// Leitura do banco para as telas de orçamento (o cálculo fica em orcamento.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarTudo } from "./contas.ts";
import { COLUNAS_CATEGORIA, type Categoria } from "./categorias.ts";
import type { LancOrc, Orc } from "./orcamento.ts";
import { carregarPrevistas } from "./parcelas-previstas-dados.ts";

/**
 * Categorias, lançamentos e orçamentos de `de` a `ate` (meses YYYY-MM, inclusive).
 * As parcelas previstas (que o banco ainda não lançou) entram como parcelas, a partir da fatura aberta em `hoje`.
 */
export async function carregarDadosOrcamento(supabase: SupabaseClient, de: string, ate: string, hoje: string) {
  const [catR, conhecidos, orcamentos, cartoesR, primeiroR, previstas] = await Promise.all([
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
    carregarPrevistas(supabase, hoje),
  ]);
  if (catR.error) throw new Error(catR.error.message);
  const lancamentos: LancOrc[] = [
    ...conhecidos,
    ...previstas
      .filter((p) => p.mes_caixa >= `${de}-01` && p.mes_caixa <= `${ate}-01`)
      .map((p) => ({
        valor_centavos: p.valor_centavos,
        mes_caixa: p.mes_caixa,
        tipo: "normal",
        categoria_id: p.categoria_id,
        compra_id: p.compra_id,
        cartao_id: p.cartao_id,
      })),
  ];
  return {
    categorias: (catR.data ?? []) as Categoria[],
    lancamentos,
    orcamentos,
    nomeCartao: new Map(((cartoesR.data ?? []) as { id: string; nome: string }[]).map((c) => [c.id, c.nome])),
    /** Primeiro mês com lançamento (YYYY-MM), para a média não contar meses vazios. */
    primeiroMes: primeiroR.data ? String(primeiroR.data.mes_caixa).slice(0, 7) : null,
  };
}
