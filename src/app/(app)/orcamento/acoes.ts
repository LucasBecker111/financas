"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario, voltar } from "@/lib/supabase/acesso";
import { lerValor } from "@/lib/dinheiro";
import { ehMes, hoje, mesDe, somarMeses } from "@/lib/datas";
import { COLUNAS_CATEGORIA, folhas, type Categoria } from "@/lib/categorias";
import { carregarDadosOrcamento } from "@/lib/orcamento-dados";
import { mediaRecente, realizadoAVista } from "@/lib/orcamento";

const pagina = (mes: string) => `/orcamento/mes?mes=${mes}`;

/** Meses de `mes` até dezembro do mesmo ano. */
function ateDezembro(mes: string): string[] {
  const r: string[] = [];
  for (let m = mes; m.slice(0, 4) === mes.slice(0, 4); m = somarMeses(m, 1)) r.push(m);
  return r;
}

/** Salva os valores do mês. Campo vazio ou zero remove; "repetir" vale até dezembro. */
export async function salvarOrcamento(mes: string, f: FormData) {
  const { supabase, user } = await exigirUsuario();
  if (!ehMes(mes)) voltar("/orcamento", { erro: "Mês inválido." });

  const { data } = await supabase.from("categorias").select(COLUNAS_CATEGORIA);
  const validas = new Set(folhas((data ?? []) as Categoria[]).map((c) => c.id));

  const gravar: { user_id: string; categoria_id: string; mes: string; valor_centavos: number }[] = [];
  const remover = new Map<string, string[]>(); // categoria -> meses
  const invalidos: string[] = [];

  for (const [campo, bruto] of f.entries()) {
    if (!campo.startsWith("v:")) continue;
    const id = campo.slice(2);
    if (!validas.has(id)) continue;
    const texto = String(bruto).trim();
    const valor = texto ? lerValor(texto) : 0;
    if (valor === null) {
      invalidos.push(texto);
      continue;
    }
    const meses = f.get(`r:${id}`) === "sim" ? ateDezembro(mes) : [mes];
    if (valor > 0) for (const m of meses) gravar.push({ user_id: user.id, categoria_id: id, mes: `${m}-01`, valor_centavos: valor });
    else remover.set(id, meses.map((m) => `${m}-01`));
  }
  // Meta de economia do mês (vazio ou zero remove).
  const metaTexto = String(f.get("meta") ?? "").trim();
  const meta = metaTexto ? lerValor(metaTexto) : 0;
  if (meta === null) invalidos.push(metaTexto);
  if (invalidos.length) voltar(pagina(mes), { erro: `Valor inválido: ${invalidos[0]}. Use, por exemplo, 1.234,56.` });

  const mesesMeta = (f.get("meta_repetir") === "sim" ? ateDezembro(mes) : [mes]).map((m) => `${m}-01`);
  if (f.has("meta")) {
    const r = meta
      ? await supabase
          .from("metas")
          .upsert(mesesMeta.map((m) => ({ user_id: user.id, mes: m, economia_centavos: meta })), { onConflict: "user_id,mes" })
      : await supabase.from("metas").delete().in("mes", mesesMeta);
    if (r.error) voltar(pagina(mes), { erro: `Não foi possível salvar a meta: ${r.error.message}` });
  }

  // Variável, fixa ou fixa de conta única (só as que mudaram).
  const tipoDaDespesa = (c: Categoria) => (!c.fixa ? "variavel" : c.conta_unica ? "unica" : "fixa");
  const atuais = new Map(((data ?? []) as Categoria[]).map((c) => [c.id, tipoDaDespesa(c)]));
  for (const [campo, bruto] of f.entries()) {
    if (!campo.startsWith("f:")) continue;
    const id = campo.slice(2);
    if (bruto !== "variavel" && bruto !== "fixa" && bruto !== "unica") continue;
    if (!atuais.has(id) || atuais.get(id) === bruto) continue;
    const { error } = await supabase.from("categorias").update({ fixa: bruto !== "variavel", conta_unica: bruto === "unica" }).eq("id", id);
    if (error) voltar(pagina(mes), { erro: `Não foi possível salvar fixo/variável: ${error.message}` });
  }

  if (gravar.length) {
    const { error } = await supabase.from("orcamentos").upsert(gravar, { onConflict: "user_id,categoria_id,mes" });
    if (error) voltar(pagina(mes), { erro: `Não foi possível salvar: ${error.message}` });
  }
  for (const [id, meses] of remover) {
    const { error } = await supabase.from("orcamentos").delete().eq("categoria_id", id).in("mes", meses);
    if (error) voltar(pagina(mes), { erro: `Não foi possível salvar: ${error.message}` });
  }

  revalidatePath("/", "layout");
  voltar(pagina(mes), { ok: "Orçamento salvo." });
}

/** Previsto de uma categoria num mês, direto da visão do ano. Vazio ou zero remove; "repetir" vale até dezembro. */
export async function salvarPrevisto(p: { categoriaId: string; mes: string; valor: string; repetir: boolean }): Promise<{ erro?: string }> {
  const { supabase, user } = await exigirUsuario();
  if (!ehMes(p?.mes) || p.mes < mesDe(hoje())) return { erro: "Só dá para mudar o previsto do mês atual em diante." };
  const texto = String(p.valor ?? "").trim();
  const valor = texto ? lerValor(texto) : 0;
  if (valor === null) return { erro: `Valor inválido: ${texto}. Use, por exemplo, 1.234,56.` };
  const { data, error: erroLeitura } = await supabase.from("categorias").select(COLUNAS_CATEGORIA);
  if (erroLeitura) return { erro: `Não foi possível salvar: ${erroLeitura.message}` };
  if (!folhas((data ?? []) as Categoria[]).some((c) => c.id === p.categoriaId)) {
    return { erro: "Essa categoria não recebe orçamento (tem subcategorias ou foi apagada)." };
  }
  const meses = (p.repetir === true ? ateDezembro(p.mes) : [p.mes]).map((m) => `${m}-01`);
  const { error } = valor
    ? await supabase.from("orcamentos").upsert(
        meses.map((mes) => ({ user_id: user.id, categoria_id: p.categoriaId, mes, valor_centavos: valor })),
        { onConflict: "user_id,categoria_id,mes" },
      )
    : await supabase.from("orcamentos").delete().eq("categoria_id", p.categoriaId).in("mes", meses);
  if (error) return { erro: `Não foi possível salvar: ${error.message}` };
  revalidatePath("/", "layout");
  return {};
}

/** Preenche as categorias ainda sem valor neste mês com o valor do mês anterior. */
export async function copiarMesAnterior(mes: string) {
  const { supabase, user } = await exigirUsuario();
  if (!ehMes(mes)) voltar("/orcamento", { erro: "Mês inválido." });
  const anterior = somarMeses(mes, -1);
  const [antR, atualR] = await Promise.all([
    supabase.from("orcamentos").select("categoria_id, valor_centavos").eq("mes", `${anterior}-01`),
    supabase.from("orcamentos").select("categoria_id").eq("mes", `${mes}-01`),
  ]);
  const jaTem = new Set((atualR.data ?? []).map((o) => o.categoria_id));
  const novos = (antR.data ?? [])
    .filter((o) => !jaTem.has(o.categoria_id))
    .map((o) => ({ user_id: user.id, categoria_id: o.categoria_id, mes: `${mes}-01`, valor_centavos: o.valor_centavos }));
  if (novos.length) {
    const { error } = await supabase.from("orcamentos").insert(novos);
    if (error) voltar(pagina(mes), { erro: `Não foi possível copiar: ${error.message}` });
  }
  revalidatePath("/orcamento", "layout");
  voltar(pagina(mes), {
    ok: novos.length ? `${novos.length} valores copiados do mês anterior.` : "Nada a copiar: o mês anterior não tem valores novos para este.",
  });
}

/** Preenche as categorias ainda sem valor com a média à vista dos últimos 6 meses (em reais inteiros). */
export async function sugerirPeloHistorico(mes: string) {
  const { supabase, user } = await exigirUsuario();
  if (!ehMes(mes)) voltar("/orcamento", { erro: "Mês inválido." });
  const dados = await carregarDadosOrcamento(supabase, somarMeses(mes, -6), mes, hoje()).catch((e: Error) =>
    voltar(pagina(mes), { erro: `Não consegui ler o histórico: ${e.message}` }),
  );
  const tipoDe = new Map(dados.categorias.map((c) => [c.id, c.tipo]));
  const real = realizadoAVista(dados.lancamentos, tipoDe);
  const jaTem = new Set(dados.orcamentos.filter((o) => o.mes.startsWith(mes)).map((o) => o.categoria_id));

  const novos = folhas(dados.categorias)
    .filter((c) => !jaTem.has(c.id))
    .map((c) => ({ c, media: Math.round(mediaRecente(real, c.id, mes, dados.primeiroMes) / 100) * 100 }))
    .filter(({ media }) => media > 0)
    .map(({ c, media }) => ({ user_id: user.id, categoria_id: c.id, mes: `${mes}-01`, valor_centavos: media }));
  if (novos.length) {
    const { error } = await supabase.from("orcamentos").insert(novos);
    if (error) voltar(pagina(mes), { erro: `Não foi possível sugerir: ${error.message}` });
  }
  revalidatePath("/orcamento", "layout");
  voltar(pagina(mes), {
    ok: novos.length
      ? `${novos.length} categorias preenchidas com a média dos últimos meses. Confira e salve o que mudar.`
      : "Sem histórico novo para sugerir (categorias sem gasto nos últimos meses ou já preenchidas).",
  });
}
