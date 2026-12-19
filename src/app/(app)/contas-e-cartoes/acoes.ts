"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario, voltar } from "@/lib/supabase/acesso";
import { lerValor } from "@/lib/dinheiro";

const PAGINA = "/contas-e-cartoes";
const TIPOS_CONTA = ["corrente", "poupanca", "investimento", "dinheiro", "outro"];

function texto(f: FormData, nome: string) {
  return String(f.get(nome) ?? "").trim();
}

function dia(f: FormData, nome: string): number | null {
  const n = Number(texto(f, nome));
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
}

/** Valor opcional em reais -> centavos (vazio = null; inválido = undefined). */
function valorOpcional(f: FormData, nome: string): number | null | undefined {
  const t = texto(f, nome);
  if (!t) return null;
  const negativo = t.startsWith("-");
  const v = lerValor(negativo ? t.slice(1) : t);
  if (v === null) return undefined;
  return negativo ? -v : v;
}

export async function criarConta(f: FormData) {
  const { supabase } = await exigirUsuario();
  const nome = texto(f, "nome");
  const tipo = texto(f, "tipo");
  const saldo = valorOpcional(f, "saldo_inicial");
  if (!nome) voltar(PAGINA, { erro: "Informe o nome da conta." });
  if (!TIPOS_CONTA.includes(tipo)) voltar(PAGINA, { erro: "Tipo de conta inválido." });
  if (saldo === undefined) voltar(PAGINA, { erro: "Saldo inicial inválido. Use, por exemplo, 1.234,56." });

  const { error } = await supabase
    .from("contas")
    .insert({ nome, tipo, saldo_inicial_centavos: saldo ?? 0 });
  if (error) voltar(PAGINA, { erro: mensagemDeErro(error.message) });
  revalidatePath("/", "layout");
  voltar(PAGINA, { ok: `Conta "${nome}" criada.` });
}

type DadosCartao = {
  nome: string;
  dia_fechamento: number;
  dia_vencimento: number;
  conta_pagamento_id: string | null;
  limite_centavos: number | null;
};

function lerCartao(f: FormData): DadosCartao | string {
  const nome = texto(f, "nome");
  const fechamento = dia(f, "dia_fechamento");
  const vencimento = dia(f, "dia_vencimento");
  const limite = valorOpcional(f, "limite");
  if (!nome) return "Informe o nome do cartão.";
  if (!fechamento || !vencimento) return "Dias de fechamento e vencimento devem ser de 1 a 31.";
  if (limite === undefined || (limite !== null && limite < 0)) return "Limite inválido.";
  return {
    nome,
    dia_fechamento: fechamento,
    dia_vencimento: vencimento,
    conta_pagamento_id: texto(f, "conta_pagamento_id") || null,
    limite_centavos: limite,
  };
}

export async function criarCartao(f: FormData) {
  const { supabase } = await exigirUsuario();
  const dados = lerCartao(f);
  if (typeof dados === "string") voltar(PAGINA, { erro: dados });
  const { error } = await supabase.from("cartoes").insert(dados);
  if (error) voltar(PAGINA, { erro: mensagemDeErro(error.message) });
  revalidatePath("/", "layout");
  voltar(PAGINA, { ok: `Cartão "${dados.nome}" criado.` });
}

export async function atualizarCartao(id: string, f: FormData) {
  const { supabase } = await exigirUsuario();
  const dados = lerCartao(f);
  if (typeof dados === "string") voltar(PAGINA, { erro: dados });

  const { data: antes } = await supabase
    .from("cartoes")
    .select("dia_fechamento, dia_vencimento")
    .eq("id", id)
    .single();
  // Se os dias mudarem, o banco recalcula as faturas das compras (menos as movidas à mão).
  const { error } = await supabase.from("cartoes").update(dados).eq("id", id);
  if (error) voltar(PAGINA, { erro: mensagemDeErro(error.message) });

  const mudouDias =
    antes &&
    (antes.dia_fechamento !== dados.dia_fechamento || antes.dia_vencimento !== dados.dia_vencimento);
  revalidatePath("/", "layout");
  voltar(PAGINA, {
    ok: mudouDias
      ? `Cartão "${dados.nome}" salvo. As faturas das compras foram recalculadas (menos as que você moveu à mão).`
      : `Cartão "${dados.nome}" salvo.`,
  });
}

/**
 * Cartão adicional (ex.: o da esposa): um cartão próprio no app, ligado ao titular. Usa os dias e a
 * conta de pagamento do titular; as compras importadas com o final dele passam a ir para ele na
 * próxima sincronização.
 */
function lerAdicional(f: FormData) {
  const nome = texto(f, "nome");
  const final = texto(f, "final").replace(/\D/g, "");
  if (!nome) return "Dê um nome ao cartão adicional.";
  if (final.length !== 4) return "Informe os 4 últimos dígitos do cartão adicional.";
  return { nome, final };
}

export async function criarAdicional(titularId: string, f: FormData) {
  const { supabase } = await exigirUsuario();
  const dados = lerAdicional(f);
  if (typeof dados === "string") voltar(PAGINA, { erro: dados });
  const { data: titular } = await supabase
    .from("cartoes")
    .select("dia_fechamento, dia_vencimento")
    .eq("id", titularId)
    .maybeSingle();
  if (!titular) voltar(PAGINA, { erro: "Cartão titular não encontrado." });
  // Dias vêm do titular (o banco também garante isso).
  const { error } = await supabase.from("cartoes").insert({ ...dados, ...titular, titular_id: titularId });
  if (error) voltar(PAGINA, { erro: mensagemDeErro(error.message) });
  revalidatePath("/", "layout");
  voltar(PAGINA, {
    ok: `Cartão adicional "${dados.nome}" criado. Sincronize em Conexões para as compras do final ${dados.final} irem para ele.`,
  });
}

export async function atualizarAdicional(id: string, f: FormData) {
  const { supabase } = await exigirUsuario();
  const dados = lerAdicional(f);
  if (typeof dados === "string") voltar(PAGINA, { erro: dados });
  const { error } = await supabase.from("cartoes").update(dados).eq("id", id);
  if (error) voltar(PAGINA, { erro: mensagemDeErro(error.message) });
  revalidatePath("/", "layout");
  voltar(PAGINA, { ok: `Cartão adicional "${dados.nome}" salvo.` });
}

function mensagemDeErro(msg: string): string {
  if (msg.includes("cartoes_final_do_adicional")) return "Esse final já é de outro adicional deste cartão.";
  if (msg.includes("duplicate key")) return "Já existe um cadastro com esse nome.";
  return `Não foi possível salvar: ${msg}`;
}
