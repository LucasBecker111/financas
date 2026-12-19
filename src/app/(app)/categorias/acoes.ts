"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario, voltar } from "@/lib/supabase/acesso";
import { COLUNAS_CATEGORIA, corDoGrupo, lerLote, type Categoria, type TipoCategoria } from "@/lib/categorias";

const PAGINA = "/categorias";

function texto(f: FormData, nome: string) {
  return String(f.get(nome) ?? "").trim();
}

function tipoDe(f: FormData): TipoCategoria | null {
  const t = texto(f, "tipo");
  return t === "despesa" || t === "receita" ? t : null;
}

function mensagemDeErro(msg: string): string {
  if (msg.includes("categorias_nome_unico") || msg.includes("duplicate key")) return "Já existe uma categoria com esse nome nesse grupo.";
  return `Não foi possível salvar: ${msg}`;
}

const chave = (s: string) => s.trim().toLocaleLowerCase("pt-BR");

export async function criarCategoria(f: FormData) {
  const { supabase } = await exigirUsuario();
  const nome = texto(f, "nome");
  const grupo_id = texto(f, "grupo_id") || null;
  let tipo = tipoDe(f);
  if (!nome) voltar(PAGINA, { erro: "Informe o nome da categoria." });

  let cor: string | null = null;
  let ordem = 0;
  if (grupo_id) {
    // Subcategoria herda o tipo do grupo.
    const { data: grupo } = await supabase.from("categorias").select("tipo").eq("id", grupo_id).single();
    if (!grupo) voltar(PAGINA, { erro: "Grupo não encontrado." });
    tipo = grupo.tipo as TipoCategoria;
  } else {
    if (!tipo) voltar(PAGINA, { erro: "Escolha se é despesa ou receita." });
    const { count } = await supabase.from("categorias").select("id", { count: "exact", head: true }).is("grupo_id", null);
    ordem = count ?? 0;
    cor = corDoGrupo(ordem);
  }

  const { error } = await supabase.from("categorias").insert({ nome, tipo, grupo_id, cor, ordem });
  if (error) voltar(PAGINA, { erro: mensagemDeErro(error.message) });
  revalidatePath("/", "layout");
  voltar(PAGINA, { ok: `Categoria "${nome}" criada.` });
}

/** Cadastro em lote: "Grupo: sub1, sub2". Reaproveita grupos e subcategorias que já existem. */
export async function criarEmLote(f: FormData) {
  const { supabase } = await exigirUsuario();
  const tipo = tipoDe(f);
  const lote = lerLote(texto(f, "lote"));
  if (!tipo) voltar(PAGINA, { erro: "Escolha se é despesa ou receita." });
  if (!lote.length) voltar(PAGINA, { erro: "Escreva ao menos uma linha, como: Moradia: Aluguel, IPTU" });

  const { data, error: erroLeitura } = await supabase.from("categorias").select(COLUNAS_CATEGORIA);
  if (erroLeitura) voltar(PAGINA, { erro: mensagemDeErro(erroLeitura.message) });
  const existentes = (data ?? []) as Categoria[];
  let ordemGrupo = existentes.filter((c) => !c.grupo_id).length;
  let criadas = 0;

  for (const linha of lote) {
    let grupo = existentes.find((c) => !c.grupo_id && c.tipo === tipo && chave(c.nome) === chave(linha.grupo));
    if (!grupo) {
      const { data: novo, error } = await supabase
        .from("categorias")
        .insert({ nome: linha.grupo, tipo, cor: corDoGrupo(ordemGrupo), ordem: ordemGrupo })
        .select(COLUNAS_CATEGORIA)
        .single();
      if (error || !novo) voltar(PAGINA, { erro: mensagemDeErro(error?.message ?? "sem resposta") });
      grupo = novo as Categoria;
      existentes.push(grupo);
      ordemGrupo++;
      criadas++;
    }
    const jaTem = new Set(existentes.filter((c) => c.grupo_id === grupo.id).map((c) => chave(c.nome)));
    const novas = linha.subcategorias
      .filter((s) => !jaTem.has(chave(s)))
      .map((nome, i) => ({ nome, tipo, grupo_id: grupo.id, ordem: jaTem.size + i }));
    if (novas.length) {
      const { error } = await supabase.from("categorias").insert(novas);
      if (error) voltar(PAGINA, { erro: mensagemDeErro(error.message) });
      criadas += novas.length;
    }
  }

  revalidatePath("/", "layout");
  voltar(PAGINA, { ok: criadas ? `${criadas} categorias criadas.` : "Nada novo: essas categorias já existiam." });
}

export async function editarCategoria(id: string, f: FormData) {
  const { supabase } = await exigirUsuario();
  const nome = texto(f, "nome");
  const cor = texto(f, "cor");
  if (!nome) voltar(PAGINA, { erro: "Informe o nome da categoria." });
  const dados: { nome: string; cor?: string } = { nome };
  if (/^#[0-9a-fA-F]{6}$/.test(cor)) dados.cor = cor;
  const { error } = await supabase.from("categorias").update(dados).eq("id", id);
  if (error) voltar(PAGINA, { erro: mensagemDeErro(error.message) });
  revalidatePath("/", "layout");
  voltar(PAGINA, { ok: `Categoria "${nome}" salva.` });
}

export async function removerCategoria(id: string) {
  const { supabase } = await exigirUsuario();
  const { data, error } = await supabase.from("categorias").delete().eq("id", id).select("nome");
  if (error) voltar(PAGINA, { erro: mensagemDeErro(error.message) });
  revalidatePath("/", "layout");
  voltar(PAGINA, { ok: data?.length ? `Categoria "${data[0].nome}" removida.` : "Categoria já tinha sido removida." });
}
