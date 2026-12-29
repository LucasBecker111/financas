"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { COLUNAS_CATEGORIA, type Categoria } from "@/lib/categorias";
import { lerSimulacao, type EntradaSimulacao } from "@/lib/planejamento";

type Resposta = { erro?: string };

/** Cria (id nulo) ou altera uma simulação. Não mexe em orçamento nem em lançamentos. */
export async function salvarSimulacao(id: string | null, entrada: EntradaSimulacao): Promise<Resposta> {
  const { supabase } = await exigirUsuario();
  const { data, error } = await supabase.from("categorias").select(COLUNAS_CATEGORIA);
  if (error) return { erro: `Não foi possível salvar: ${error.message}` };
  const campo = (nome: keyof EntradaSimulacao) => String(entrada?.[nome] ?? "");
  const linha = lerSimulacao(
    {
      tipo: campo("tipo"),
      nome: campo("nome"),
      categoriaId: campo("categoriaId"),
      forma: campo("forma"),
      valor: campo("valor"),
      parcelas: campo("parcelas"),
      direcao: campo("direcao"),
      unidade: campo("unidade"),
      inicio: campo("inicio"),
      fim: campo("fim"),
    },
    (data ?? []) as Categoria[],
  );
  if ("erro" in linha) return linha;
  const r =
    id === null
      ? await supabase.from("simulacoes").insert(linha).select("id")
      : await supabase.from("simulacoes").update(linha).eq("id", String(id)).select("id");
  if (r.error?.code === "23514" && linha.tipo === "valor") {
    return { erro: "Falta atualizar o banco: rode a migração 20261229100000_simulacoes_novo_valor.sql no SQL Editor do Supabase." };
  }
  if (r.error) return { erro: `Não foi possível salvar: ${r.error.message}` };
  if (!r.data.length) return { erro: "Esta simulação não existe mais." };
  revalidatePath("/planejamento");
  return {};
}

export async function ligarSimulacao(id: string, ativa: boolean): Promise<Resposta> {
  const { supabase } = await exigirUsuario();
  const { error } = await supabase.from("simulacoes").update({ ativa: ativa === true }).eq("id", String(id));
  if (error) return { erro: `Não foi possível salvar: ${error.message}` };
  revalidatePath("/planejamento");
  return {};
}

export async function excluirSimulacao(id: string): Promise<Resposta> {
  const { supabase } = await exigirUsuario();
  const { error } = await supabase.from("simulacoes").delete().eq("id", String(id));
  if (error) return { erro: `Não foi possível excluir: ${error.message}` };
  revalidatePath("/planejamento");
  return {};
}
