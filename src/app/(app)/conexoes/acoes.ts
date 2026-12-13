"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario, voltar } from "@/lib/supabase/acesso";
import { pluggyConfigurado } from "@/lib/pluggy/api";
import { sincronizarConexao } from "@/lib/pluggy/sincronizar";

const PAGINA = "/conexoes";

export async function adicionarConexao(f: FormData) {
  const { supabase } = await exigirUsuario();
  const itemId = String(f.get("item_id") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(itemId)) {
    voltar(PAGINA, { erro: "Esse não parece um itemId do Pluggy (formato 1a2b3c4d-....)." });
  }
  const { error } = await supabase.from("conexoes").insert({ pluggy_item_id: itemId });
  if (error) {
    voltar(PAGINA, {
      erro: error.message.includes("duplicate") ? "Esse banco já está conectado." : `Não foi possível salvar: ${error.message}`,
    });
  }
  revalidatePath("/", "layout");
  voltar(PAGINA, { ok: "Banco adicionado. Clique em Sincronizar agora para importar os dados." });
}

export async function removerConexao(id: string) {
  const { supabase } = await exigirUsuario();
  // Contas e cartões ficam (com seus lançamentos), mas deixam de ser atualizados.
  const { error } = await supabase.from("conexoes").delete().eq("id", id);
  if (error) voltar(PAGINA, { erro: `Não foi possível remover: ${error.message}` });
  revalidatePath("/", "layout");
  voltar(PAGINA, { ok: "Conexão removida. Os dados já importados continuam no app." });
}

export async function sincronizarTudo() {
  const { supabase, user } = await exigirUsuario();
  if (!pluggyConfigurado()) {
    voltar(PAGINA, { erro: "Preencha PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no .env.local e reinicie o app." });
  }
  const { data: conexoes, error } = await supabase.from("conexoes").select("id, pluggy_item_id").order("created_at");
  if (error) voltar(PAGINA, { erro: error.message });
  if (!conexoes.length) voltar(PAGINA, { erro: "Adicione um banco antes de sincronizar." });

  const resumos = [];
  for (const c of conexoes) resumos.push(await sincronizarConexao(supabase, user.id, c));
  revalidatePath("/", "layout");

  const erros = resumos.filter((r) => r.erro);
  const total = resumos.reduce((s, r) => s + r.importados, 0);
  const removidos = resumos.reduce((s, r) => s + r.removidos, 0);
  const texto = `Sincronizado: ${total} lançamentos do banco${removidos ? `, ${removidos} removidos` : ""}.`;
  if (erros.length) {
    voltar(PAGINA, { erro: `${erros.length} banco(s) com erro (veja abaixo). ${texto}` });
  }
  voltar(PAGINA, { ok: texto });
}
