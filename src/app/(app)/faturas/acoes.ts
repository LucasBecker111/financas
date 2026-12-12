"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario, voltar } from "@/lib/supabase/acesso";
import { lerValor } from "@/lib/dinheiro";
import { dataBr, ehData } from "@/lib/datas";

/**
 * Pagamento de fatura: um lançamento na conta (negativo), ligado à fatura paga.
 * Diminui o saldo da conta, mas não entra como despesa (as compras já contaram).
 */
export async function pagarFatura(cartaoId: string, vencimento: string, f: FormData) {
  const { supabase } = await exigirUsuario();
  const volta = `/faturas/${cartaoId}/${vencimento}`;
  const contaId = String(f.get("conta_id") ?? "");
  const valor = lerValor(String(f.get("valor") ?? ""));
  const data = String(f.get("data") ?? "");
  if (!contaId) voltar(volta, { erro: "Escolha a conta de onde saiu o pagamento." });
  if (!valor) voltar(volta, { erro: "Valor inválido." });
  if (!ehData(data) || !ehData(vencimento)) voltar(volta, { erro: "Data inválida." });

  const { data: cartao } = await supabase.from("cartoes").select("nome").eq("id", cartaoId).maybeSingle();
  if (!cartao) voltar("/faturas", { erro: "Cartão não encontrado." });

  const { error } = await supabase.from("lancamentos").insert({
    descricao: `Pagamento fatura ${cartao.nome} ${dataBr(vencimento).slice(3)}`,
    valor_centavos: -valor,
    data,
    conta_id: contaId,
    tipo: "pagamento_fatura",
    fatura_cartao_id: cartaoId,
    vencimento_fatura: vencimento,
  });
  if (error) voltar(volta, { erro: `Não foi possível registrar o pagamento: ${error.message}` });
  revalidatePath("/", "layout");
  voltar(volta, { ok: "Pagamento registrado." });
}
