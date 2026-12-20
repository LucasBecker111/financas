// Lê do banco tudo o que entra no patrimônio e calcula (regras em patrimonio.ts).
// Usado pela tela Patrimônio e pela foto mensal gravada a cada sincronização.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarTudo, carregarContas } from "./contas";
import { COLUNAS_FATURA, comSituacaoGrupo, type FaturaLinha } from "./faturas";
import { carregarPrevistas } from "./parcelas-previstas-dados";
import { calcularPatrimonio, type Bem, type Investimento } from "./patrimonio";

export type Foto = { mes: string; liquido_centavos: number; ativos: number; dividas_centavos: number };

export async function carregarPatrimonio(supabase: SupabaseClient, hoje: string) {
  const [{ contas }, invR, bensR, faturas, previstas] = await Promise.all([
    carregarContas(supabase, hoje),
    supabase
      .from("investimentos")
      .select("id, nome, tipo, subtipo, instituicao, saldo_centavos, situacao, atualizado_em")
      .order("saldo_centavos", { ascending: false }),
    supabase.from("bens").select("id, tipo, nome, valor_centavos, observacao, atualizado_em").order("valor_centavos", {
      ascending: false,
    }),
    buscarTudo<FaturaLinha>((de, ate) =>
      supabase.from("faturas").select(COLUNAS_FATURA).order("cartao_id").order("vencimento").range(de, ate),
    ),
    carregarPrevistas(supabase, hoje),
  ]);
  // Antes de rodar a migração do patrimônio as tabelas novas não existem: avisa na tela.
  const falta = invR.error?.message ?? bensR.error?.message ?? null;

  const investimentos = (invR.data ?? []) as (Investimento & { atualizado_em: string })[];
  const bens = (bensR.data ?? []) as (Bem & { observacao: string | null; atualizado_em: string })[];
  const patrimonio = calcularPatrimonio({
    hoje,
    contas,
    investimentos,
    bens,
    faturas: comSituacaoGrupo(faturas, hoje),
    previstas,
  });
  return { patrimonio, contas, investimentos, bens, falta };
}

/** Grava a foto do mês (a última sincronização do mês é a que fica). */
export async function registrarFoto(supabase: SupabaseClient, userId: string, hoje: string) {
  const { patrimonio: p, falta } = await carregarPatrimonio(supabase, hoje);
  if (falta) return; // migração ainda não aplicada
  const { error } = await supabase.from("patrimonio_historico").upsert(
    {
      user_id: userId,
      mes: `${hoje.slice(0, 7)}-01`,
      contas_centavos: p.contas,
      investimentos_centavos: p.investimentos,
      bens_centavos: p.bens,
      dividas_centavos: p.dividas.total,
      liquido_centavos: p.liquido,
      registrado_em: new Date().toISOString(),
    },
    { onConflict: "user_id,mes" },
  );
  if (error) throw new Error(error.message);
}
