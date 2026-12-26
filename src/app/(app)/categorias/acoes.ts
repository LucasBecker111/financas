"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario, voltar } from "@/lib/supabase/acesso";
import { COLUNAS_CATEGORIA, corDoGrupo, lerLote, moverPara, novaCategoria, planoDeExclusao, reordenar, type Categoria, type TipoCategoria } from "@/lib/categorias";
import { orcamentoSomado, type Orc } from "@/lib/orcamento";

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

/** Cria categoria (`grupoId` null) ou subcategoria e devolve o id. Usada também pelo botão + de Lançamentos. */
export async function criarClassificacao(p: {
  nome: string;
  tipo: TipoCategoria | null;
  grupoId: string | null;
}): Promise<{ id: string } | { erro: string }> {
  const { supabase } = await exigirUsuario();
  const { data, error } = await supabase.from("categorias").select(COLUNAS_CATEGORIA);
  if (error) return { erro: mensagemDeErro(error.message) };
  const nova = novaCategoria((data ?? []) as Categoria[], {
    nome: String(p?.nome ?? "").slice(0, 60),
    tipo: p?.tipo === "despesa" || p?.tipo === "receita" ? p.tipo : null,
    grupoId: p?.grupoId === null ? null : String(p?.grupoId ?? ""),
  });
  if ("erro" in nova) return nova;
  const { data: criada, error: e } = await supabase.from("categorias").insert(nova).select("id").single();
  if (e || !criada) return { erro: mensagemDeErro(e?.message ?? "sem resposta") };
  revalidatePath("/", "layout");
  return { id: criada.id as string };
}

export async function criarCategoria(f: FormData) {
  const nome = texto(f, "nome");
  const r = await criarClassificacao({ nome, tipo: tipoDe(f), grupoId: texto(f, "grupo_id") || null });
  if ("erro" in r) voltar(PAGINA, { erro: r.erro });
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

/** Muda o nome e, em grupo, a cor. */
export async function salvarCategoria(p: { id: string; nome: string; cor: string | null }): Promise<{ erro?: string }> {
  const { supabase } = await exigirUsuario();
  const nome = String(p?.nome ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!nome) return { erro: "Informe o nome da categoria." };
  const dados: { nome: string; cor?: string } = { nome };
  if (p.cor && /^#[0-9a-fA-F]{6}$/.test(p.cor)) dados.cor = p.cor;
  const { data, error } = await supabase.from("categorias").update(dados).eq("id", String(p.id)).select("id");
  if (error) return { erro: mensagemDeErro(error.message) };
  if (!data?.length) return { erro: "Categoria não encontrada. Ela pode já ter sido excluída." };
  revalidatePath("/", "layout");
  return {};
}

export async function editarCategoria(id: string, f: FormData) {
  const nome = texto(f, "nome");
  const { erro } = await salvarCategoria({ id, nome, cor: texto(f, "cor") || null });
  voltar(PAGINA, erro ? { erro } : { ok: `Categoria "${nome}" salva.` });
}

/** Quantos lançamentos e meses de orçamento a exclusão afeta (grupo: conta as subcategorias). */
export async function impactoDaExclusao(id: string): Promise<{ lancamentos: number; meses: number } | { erro: string }> {
  const { supabase } = await exigirUsuario();
  const { data, error } = await supabase.from("categorias").select(COLUNAS_CATEGORIA);
  if (error) return { erro: `Não foi possível conferir: ${error.message}` };
  const plano = planoDeExclusao((data ?? []) as Categoria[], id, null);
  if ("erro" in plano) return plano;
  const [lanc, orc] = await Promise.all([
    supabase.from("lancamentos").select("id", { count: "exact", head: true }).in("categoria_id", plano.ids),
    supabase.from("orcamentos").select("mes").in("categoria_id", plano.ids),
  ]);
  const e = lanc.error ?? orc.error;
  if (e) return { erro: `Não foi possível conferir: ${e.message}` };
  return { lancamentos: lanc.count ?? 0, meses: new Set((orc.data ?? []).map((o) => o.mes)).size };
}

/**
 * Exclui a categoria (e as subcategorias, se for grupo). Com `destino`, os lançamentos passam para ele
 * antes e, se pedido, o orçamento é somado. Sem destino, o banco deixa os lançamentos sem categoria.
 */
export async function excluirCategoria(p: { id: string; destino: string | null; comOrcamento: boolean }): Promise<{ erro?: string }> {
  const { supabase, user } = await exigirUsuario();
  const { data, error } = await supabase.from("categorias").select(COLUNAS_CATEGORIA);
  if (error) return { erro: `Não foi possível excluir: ${error.message}` };
  const destino = p?.destino === null ? null : String(p?.destino ?? "");
  const plano = planoDeExclusao((data ?? []) as Categoria[], String(p?.id), destino);
  if ("erro" in plano) return plano;
  const { ids } = plano;

  if (destino !== null) {
    const { error: e } = await supabase.from("lancamentos").update({ categoria_id: destino }).in("categoria_id", ids);
    if (e) return { erro: `Nada foi excluído. Não consegui passar os lançamentos: ${e.message}` };
    if (p.comOrcamento === true) {
      const lidos = await supabase.from("orcamentos").select("categoria_id, mes, valor_centavos").in("categoria_id", [...ids, destino]);
      if (lidos.error) return { erro: `Os lançamentos passaram, mas a categoria não foi excluída: ${lidos.error.message}` };
      const somados = orcamentoSomado((lidos.data ?? []) as Orc[], ids, destino).map((o) => ({ ...o, user_id: user.id }));
      if (somados.length) {
        const r = await supabase.from("orcamentos").upsert(somados, { onConflict: "user_id,categoria_id,mes" });
        if (r.error) return { erro: `Os lançamentos passaram, mas não consegui somar o orçamento: ${r.error.message}` };
        // Já somado: sai logo daqui, para uma nova tentativa não somar de novo.
        const apagado = await supabase.from("orcamentos").delete().in("categoria_id", ids);
        if (apagado.error) return { erro: `O orçamento já foi somado, mas a categoria não foi excluída: ${apagado.error.message}` };
      }
    }
  }

  const { error: e } = await supabase.from("categorias").delete().eq("id", ids[0]);
  if (e) return { erro: `Não foi possível excluir: ${e.message}` };
  revalidatePath("/", "layout");
  return {};
}

/** Só aceita voltar para uma tela do próprio app. */
const destinoSeguro = (volta: string) => (volta.startsWith("/") && !volta.startsWith("//") ? volta : PAGINA);

async function lerCategorias(volta: string) {
  const { supabase } = await exigirUsuario();
  const { data, error } = await supabase.from("categorias").select(COLUNAS_CATEGORIA);
  if (error) voltar(volta, { erro: mensagemDeErro(error.message) });
  return { supabase, categorias: (data ?? []) as Categoria[] };
}

/** Sobe (-1) ou desce (+1) a categoria entre as irmãs. A ordem vale no app inteiro. */
export async function subirOuDescer(id: string, direcao: -1 | 1, volta: string) {
  const destino = destinoSeguro(volta);
  const { supabase, categorias } = await lerCategorias(destino);
  for (const { id: alvo, ordem } of reordenar(categorias, id, direcao === -1 ? -1 : 1)) {
    const { error } = await supabase.from("categorias").update({ ordem }).eq("id", alvo);
    if (error) voltar(destino, { erro: mensagemDeErro(error.message) });
  }
  revalidatePath("/", "layout");
  voltar(destino);
}

/** Leva a categoria para outro grupo (campo "destino") ou a transforma em grupo (destino vazio). */
export async function moverParaGrupo(id: string, volta: string, f: FormData) {
  const destino = destinoSeguro(volta);
  const { supabase, categorias } = await lerCategorias(destino);
  const r = moverPara(categorias, id, texto(f, "destino") || null);
  if ("erro" in r) voltar(destino, { erro: r.erro });
  const { error } = await supabase.from("categorias").update(r).eq("id", id);
  if (error) voltar(destino, { erro: mensagemDeErro(error.message) });
  const nome = categorias.find((c) => c.id === id)?.nome ?? "Categoria";
  const grupo = r.grupo_id ? categorias.find((c) => c.id === r.grupo_id)?.nome : null;
  revalidatePath("/", "layout");
  voltar(destino, { ok: grupo ? `"${nome}" agora está em ${grupo}.` : `"${nome}" agora é um grupo.` });
}
