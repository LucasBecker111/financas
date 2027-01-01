// Lê o que já foi classificado para sugerir categorias (regra em sugestoes.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarTudo } from "./contas";
import { contaNoResultado } from "./lancamentos";
import { sugerirCategorias, type Classificado } from "./sugestoes";

/** Só consulta o banco se houver algo sem categoria. Falha na leitura = sem sugestões. */
export async function carregarSugestoes(
  supabase: SupabaseClient,
  linhas: Parameters<typeof sugerirCategorias>[0],
): Promise<Map<string, string>> {
  const sem = linhas.filter((l) => !l.categoria_id && contaNoResultado(l));
  if (!sem.length) return new Map();
  try {
    const classificados = await buscarTudo<Classificado>((de, ate) =>
      supabase
        .from("lancamentos")
        .select("descricao, valor_centavos, tipo, categoria_id, compra_id")
        .not("categoria_id", "is", null)
        .order("id")
        .range(de, ate),
    );
    return sugerirCategorias(sem, classificados);
  } catch {
    return new Map();
  }
}
