"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario, voltar } from "@/lib/supabase/acesso";
import { buscarItem, criarConnectToken, idDoMeuPluggy, pluggyConfigurado } from "@/lib/pluggy/api";
import { sincronizarConexao } from "@/lib/pluggy/sincronizar";
import { registrarFoto } from "@/lib/patrimonio-dados";
import { hoje } from "@/lib/datas";
import { precisaSincronizar, temNovidade } from "@/lib/sincronizacao-auto";

const PAGINA = "/conexoes";

const ITEM_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Prepara a janela "Conectar banco": chave temporária do Pluggy e o conector MeuPluggy. */
export async function prepararConexao(): Promise<
  { token: string; conectorId: number | null } | { erro: string }
> {
  const { user } = await exigirUsuario();
  if (!pluggyConfigurado()) {
    return { erro: "Preencha PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no .env.local e reinicie o app." };
  }
  try {
    const [token, conectorId] = await Promise.all([criarConnectToken(user.id), idDoMeuPluggy().catch(() => null)]);
    return { token, conectorId };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : String(e) };
  }
}

/** Guarda os bancos que a janela do Pluggy conectou e já traz os dados deles. */
export async function salvarBancosConectados(itemIds: string[]) {
  const { supabase, user } = await exigirUsuario();
  const validos = [...new Set(itemIds)].filter((id) => ITEM_ID.test(id));
  if (!validos.length) voltar(PAGINA, { erro: "O Pluggy não devolveu nenhum banco conectado." });

  for (const id of validos) {
    const { error } = await supabase.from("conexoes").insert({ pluggy_item_id: id });
    if (error && !error.message.includes("duplicate")) {
      voltar(PAGINA, { erro: `Não foi possível salvar: ${error.message}` });
    }
  }
  const { data: conexoes, error } = await supabase
    .from("conexoes")
    .select("id, pluggy_item_id")
    .in("pluggy_item_id", validos);
  if (error) voltar(PAGINA, { erro: error.message });

  const resumos = await sincronizarLista(supabase, user.id, conexoes);
  revalidatePath("/", "layout");
  const total = resumos.reduce((s, r) => s + r.importados, 0);
  const texto = `${validos.length} banco(s) conectado(s). Sincronizado: ${total} lançamentos.`;
  if (resumos.some((r) => r.erro)) voltar(PAGINA, { erro: `${texto} Houve erro (veja abaixo).` });
  voltar(PAGINA, { ok: texto });
}

export async function adicionarConexao(f: FormData) {
  const { supabase } = await exigirUsuario();
  const itemId = String(f.get("item_id") ?? "").trim();
  if (!ITEM_ID.test(itemId)) {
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

  const resumos = await sincronizarLista(supabase, user.id, conexoes);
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

type Supa = Awaited<ReturnType<typeof exigirUsuario>>["supabase"];

/** Sincroniza cada banco e tira a foto do patrimônio do mês (a foto não derruba a sincronização). */
async function sincronizarLista(supabase: Supa, userId: string, conexoes: { id: string; pluggy_item_id: string }[]) {
  const resumos = [];
  for (const c of conexoes) resumos.push(await sincronizarConexao(supabase, userId, c));
  await registrarFoto(supabase, userId, hoje()).catch((e) =>
    console.error("Foto do patrimônio:", e instanceof Error ? e.message : e),
  );
  return resumos;
}

/**
 * Atualiza os dados do banco sem trocar de tela. `forcar` (botão de atualizar) busca sempre;
 * sem ele (ao abrir o app ou voltar para a aba), só busca se o Pluggy tem novidade ou se a
 * última sincronização passou de 6 h.
 */
export async function atualizarDoBanco(forcar: boolean): Promise<{ feito: boolean; erro?: string }> {
  const { supabase, user } = await exigirUsuario();
  if (!pluggyConfigurado()) {
    return { feito: false, erro: "Faltam as chaves do Pluggy neste endereço do app (PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET)." };
  }
  const { data: conexoes, error } = await supabase.from("conexoes").select("id, pluggy_item_id, sincronizado_em").order("created_at");
  if (error) return { feito: false, erro: `Não consegui ler as conexões: ${error.message}` };
  if (!conexoes.length) return forcar ? { feito: false, erro: "Nenhum banco conectado (veja em Conexões)." } : { feito: false };

  if (forcar !== true && !precisaSincronizar(conexoes.map((c) => c.sincronizado_em), new Date())) {
    const noPluggy = await Promise.all(
      conexoes.map(async (c) => ({
        sincronizado_em: c.sincronizado_em as string | null,
        atualizado_no_pluggy: await buscarItem(c.pluggy_item_id).then(
          (i) => i.lastUpdatedAt,
          () => null,
        ),
      })),
    );
    if (!temNovidade(noPluggy)) return { feito: false };
  }

  const resumos = await sincronizarLista(supabase, user.id, conexoes);
  revalidatePath("/", "layout");
  const erros = resumos.filter((r) => r.erro).length;
  return { feito: true, ...(erros ? { erro: `${erros} banco(s) com erro na atualização (veja em Conexões).` } : {}) };
}
