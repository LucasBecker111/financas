"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario, voltar } from "@/lib/supabase/acesso";
import { lerValor } from "@/lib/dinheiro";
import { hoje } from "@/lib/datas";

const PAGINA = "/patrimonio";

function texto(f: FormData, nome: string) {
  return String(f.get(nome) ?? "").trim();
}

function lerBem(f: FormData) {
  const tipo = texto(f, "tipo");
  const nome = texto(f, "nome");
  const valor = lerValor(texto(f, "valor"));
  if (tipo !== "bem" && tipo !== "divida") voltar(PAGINA, { erro: "Escolha se é um bem ou uma dívida." });
  if (!nome) voltar(PAGINA, { erro: "Dê um nome (ex.: Apartamento, Carro, Financiamento)." });
  if (valor == null) voltar(PAGINA, { erro: "Valor inválido. Use, por exemplo, 350.000,00." });
  return { tipo, nome, valor_centavos: valor, observacao: texto(f, "observacao") || null };
}

export async function criarBem(f: FormData) {
  const { supabase } = await exigirUsuario();
  const dados = lerBem(f);
  const { error } = await supabase.from("bens").insert(dados);
  if (error) voltar(PAGINA, { erro: `Não foi possível salvar: ${error.message}` });
  revalidatePath("/patrimonio");
  voltar(PAGINA, { ok: dados.tipo === "bem" ? "Bem adicionado." : "Dívida adicionada." });
}

export async function atualizarBem(id: string, f: FormData) {
  const { supabase } = await exigirUsuario();
  const dados = lerBem(f);
  const { error } = await supabase.from("bens").update({ ...dados, atualizado_em: hoje() }).eq("id", id);
  if (error) voltar(PAGINA, { erro: `Não foi possível salvar: ${error.message}` });
  revalidatePath("/patrimonio");
  voltar(PAGINA, { ok: "Valor atualizado." });
}

export async function excluirBem(id: string) {
  const { supabase } = await exigirUsuario();
  const { error } = await supabase.from("bens").delete().eq("id", id);
  if (error) voltar(PAGINA, { erro: `Não foi possível apagar: ${error.message}` });
  revalidatePath("/patrimonio");
  voltar(PAGINA, { ok: "Removido." });
}
