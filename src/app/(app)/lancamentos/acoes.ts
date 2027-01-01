"use server";

import { revalidatePath } from "next/cache";
import { exigirUsuario, voltar } from "@/lib/supabase/acesso";
import { lerValor } from "@/lib/dinheiro";
import { ehData, ehMes, nomeDoMes } from "@/lib/datas";
import { parcelar } from "@/lib/fatura";

type Natureza = "despesa" | "receita" | "estorno";
type Escopo = "esta" | "proximas" | "todas";

function texto(f: FormData, nome: string) {
  return String(f.get(nome) ?? "").trim();
}

/** "conta:<id>" ou "cartao:<id>" */
function lerOnde(valor: string): { conta_id: string | null; cartao_id: string | null } | null {
  const [tipo, id] = valor.split(":");
  if (!id) return null;
  if (tipo === "conta") return { conta_id: id, cartao_id: null };
  if (tipo === "cartao") return { conta_id: null, cartao_id: id };
  return null;
}

/** Chamada pela janela "Novo lançamento", que fica aberta em caso de erro. */
export async function criarLancamento(f: FormData): Promise<{ erro: string } | { ok: string; mes: string }> {
  const { supabase } = await exigirUsuario();
  const natureza = texto(f, "natureza") as Natureza;
  const descricao = texto(f, "descricao");
  const valor = lerValor(texto(f, "valor"));
  const data = texto(f, "data");
  const onde = lerOnde(texto(f, "onde"));
  const parcelas = Number(texto(f, "parcelas") || "1");

  if (!["despesa", "receita", "estorno"].includes(natureza)) return { erro: "Tipo inválido." };
  if (!descricao) return { erro: "Informe a descrição." };
  if (!valor) return { erro: "Valor inválido. Use, por exemplo, 1.234,56." };
  if (!ehData(data)) return { erro: "Data inválida." };
  if (!onde) return { erro: "Escolha a conta ou o cartão." };
  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 48) {
    return { erro: "Parcelas devem ser de 1 a 48." };
  }
  if (onde.cartao_id && natureza === "receita") {
    return { erro: "No cartão, use Despesa ou Estorno (estorno é positivo)." };
  }
  if (onde.conta_id && natureza === "estorno") {
    return { erro: "Estorno é lançado no cartão. Na conta, use Receita." };
  }
  if (parcelas > 1 && (!onde.cartao_id || natureza !== "despesa")) {
    return { erro: "Só compras no cartão podem ser parceladas." };
  }

  const sinal = natureza === "despesa" ? -1 : 1;
  const base = {
    descricao,
    data,
    conta_id: onde.conta_id,
    cartao_id: onde.cartao_id,
    tipo: natureza === "estorno" ? "estorno" : "normal",
    categoria_id: texto(f, "categoria_id") || null,
  };

  let linhas: Record<string, unknown>[];
  if (parcelas === 1) {
    linhas = [{ ...base, valor_centavos: sinal * valor }];
  } else {
    // A divisão do valor vem do fatura.ts; a fatura de cada parcela, o banco calcula.
    const compraId = crypto.randomUUID();
    const cartaoQualquer = { diaFechamento: 1, diaVencimento: 2 }; // só para dividir o valor
    linhas = parcelar(sinal * valor, parcelas, data, cartaoQualquer).map((p) => ({
      ...base,
      valor_centavos: p.valorCentavos,
      compra_id: compraId,
      parcela_numero: p.numero,
      parcela_total: p.total,
    }));
  }

  // O mês em que caiu (o banco calcula pela fatura); na compra parcelada, o da primeira parcela.
  const { data: salvas, error } = await supabase.from("lancamentos").insert(linhas).select("mes_caixa").order("mes_caixa");
  if (error) return { erro: `Não foi possível salvar: ${error.message}` };
  revalidatePath("/", "layout");
  const mes = String(salvas[0].mes_caixa).slice(0, 7);
  return {
    ok: parcelas > 1 ? `Lançado em ${parcelas} parcelas, a partir de ${nomeDoMes(mes)}.` : `Lançado em ${nomeDoMes(mes)}.`,
    mes,
  };
}

type Linha = {
  id: string;
  compra_id: string | null;
  parcela_numero: number | null;
  valor_centavos: number;
  cartao_id: string | null;
  data: string;
};

async function carregar(supabase: Awaited<ReturnType<typeof exigirUsuario>>["supabase"], id: string) {
  const { data } = await supabase
    .from("lancamentos")
    .select("id, compra_id, parcela_numero, valor_centavos, cartao_id, data")
    .eq("id", id)
    .single();
  return data as Linha | null;
}

/** Filtro das linhas afetadas conforme o escopo (só faz diferença em compra parcelada). */
function filtrarEscopo<Q extends { eq: (c: string, v: unknown) => Q; gte: (c: string, v: unknown) => Q }>(
  q: Q,
  linha: Linha,
  escopo: Escopo,
): Q {
  if (!linha.compra_id || escopo === "esta") return q.eq("id", linha.id);
  if (escopo === "proximas") return q.eq("compra_id", linha.compra_id).gte("parcela_numero", linha.parcela_numero);
  return q.eq("compra_id", linha.compra_id);
}

function lerEscopo(f: FormData): Escopo {
  const e = texto(f, "escopo");
  return e === "proximas" || e === "todas" ? e : "esta";
}

export async function editarLancamento(id: string, f: FormData) {
  const { supabase } = await exigirUsuario();
  const volta = `/lancamentos/${id}`;
  const linha = await carregar(supabase, id);
  if (!linha) voltar("/lancamentos", { erro: "Lançamento não encontrado." });

  const descricao = texto(f, "descricao");
  const valor = lerValor(texto(f, "valor"));
  const data = texto(f, "data");
  const escopo = lerEscopo(f);
  if (!descricao) voltar(volta, { erro: "Informe a descrição." });
  if (!valor) voltar(volta, { erro: "Valor inválido." });
  if (!ehData(data)) voltar(volta, { erro: "Data inválida." });

  // Mantém o sinal: despesa continua negativa, receita/estorno positivos.
  const sinal = Number(linha.valor_centavos) < 0 ? -1 : 1;
  const categoria_id = texto(f, "categoria_id") || null;
  const { error } = await filtrarEscopo(
    supabase.from("lancamentos").update({ descricao, valor_centavos: sinal * valor, data, categoria_id }),
    linha,
    escopo,
  );
  if (error) voltar(volta, { erro: `Não foi possível salvar: ${error.message}` });

  // Fatura: vale só para esta linha. Na fatura escolhida à mão, o banco mantém o mês
  // e ajusta o dia ao vencimento do cartão.
  if (linha.cartao_id) {
    const fatura = texto(f, "fatura");
    const mudanca =
      fatura === "auto"
        ? { fatura_manual: false }
        : ehMes(fatura)
          ? { fatura_manual: true, vencimento_fatura: `${fatura}-01` }
          : null;
    if (mudanca) {
      const r = await supabase.from("lancamentos").update(mudanca).eq("id", id);
      if (r.error) voltar(volta, { erro: `Não foi possível mudar a fatura: ${r.error.message}` });
    }
  }

  // Mesma categoria nos outros lançamentos sem categoria com a mesma descrição.
  let outros = 0;
  if (categoria_id && texto(f, "mesma_descricao") === "sim") {
    const r = await supabase
      .from("lancamentos")
      .update({ categoria_id })
      .eq("descricao", descricao)
      .is("categoria_id", null)
      .select("id");
    if (r.error) voltar(volta, { erro: `Salvei este, mas não os outros: ${r.error.message}` });
    outros = r.data?.length ?? 0;
  }

  revalidatePath("/", "layout");
  voltar(volta, { ok: outros ? `Lançamento salvo. A categoria também foi para outros ${outros}.` : "Lançamento salvo." });
}

/** Categoria escolhida na lista; numa compra parcelada vale para todas as parcelas. */
export async function definirCategoria(id: string, categoriaId: string | null) {
  const { supabase } = await exigirUsuario();
  const compraPrevista = compraDaPrevista(id);
  if (compraPrevista) {
    if (categoriaId !== null && !UUID.test(categoriaId)) throw new Error("Categoria inválida.");
    const { error } = await supabase.from("lancamentos").update({ categoria_id: categoriaId }).eq("compra_id", compraPrevista);
    if (error) throw new Error(`Não foi possível salvar a categoria: ${error.message}`);
    revalidatePath("/", "layout");
    return;
  }
  const linha = await carregar(supabase, id);
  if (!linha) return;
  const q = supabase.from("lancamentos").update({ categoria_id: categoriaId });
  const { error } = await (linha.compra_id ? q.eq("compra_id", linha.compra_id) : q.eq("id", id));
  if (error) throw new Error(`Não foi possível salvar a categoria: ${error.message}`);
  revalidatePath("/", "layout");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Parcela prevista ("prevista:<compra>:<n>", não gravada): a compra dela, para classificar. */
function compraDaPrevista(id: string): string | null {
  const m = /^prevista:([0-9a-f-]{36}):\d+$/i.exec(id);
  return m && UUID.test(m[1]) ? m[1] : null;
}

/**
 * Categoria em lote: grava nos lançamentos marcados; compra parcelada leva todas as parcelas
 * (como no seletor de cada linha). Devolve quantos lançamentos marcados foram alterados.
 */
export async function definirCategoriaEmLote(ids: string[], categoriaId: string | null): Promise<number> {
  return gravarCategoria(ids, categoriaId, false);
}

/**
 * Aceita as categorias sugeridas (`sugestoes.ts`). Só preenche o que continua sem categoria:
 * se ela foi escolhida nesse meio-tempo (outra aba), fica a escolhida.
 */
export async function confirmarSugestoes(sugestoes: { id: string; categoriaId: string }[]): Promise<void> {
  const porCategoria = new Map<string, string[]>();
  for (const s of sugestoes) porCategoria.set(s.categoriaId, [...(porCategoria.get(s.categoriaId) ?? []), s.id]);
  for (const [categoriaId, ids] of porCategoria) await gravarCategoria(ids, categoriaId, true);
}

async function gravarCategoria(ids: string[], categoriaId: string | null, soVazias: boolean): Promise<number> {
  const { supabase } = await exigirUsuario();
  const unicos = [...new Set(ids)];
  const validos = unicos.filter((id) => UUID.test(id));
  const dePrevistas = unicos.map(compraDaPrevista).filter((c): c is string => !!c);
  if (!validos.length && !dePrevistas.length) return 0;
  if (validos.length > 5000) throw new Error("Selecione no máximo 5.000 lançamentos de uma vez.");
  if (categoriaId !== null && !UUID.test(categoriaId)) throw new Error("Categoria inválida.");
  const BLOCO = 200; // ids por chamada, para a URL não ficar grande demais
  const compras = new Set<string>(dePrevistas);
  let alterados = dePrevistas.length;
  for (let i = 0; i < validos.length; i += BLOCO) {
    const bloco = validos.slice(i, i + BLOCO);
    const q = supabase.from("lancamentos").update({ categoria_id: categoriaId }).in("id", bloco);
    const { data, error } = await (soVazias ? q.is("categoria_id", null) : q).select("compra_id");
    if (error) throw new Error(`Não foi possível salvar a categoria: ${error.message}`);
    alterados += data?.length ?? 0;
    for (const l of data ?? []) if (l.compra_id) compras.add(l.compra_id);
  }
  const listaCompras = [...compras];
  for (let i = 0; i < listaCompras.length; i += BLOCO) {
    const q = supabase
      .from("lancamentos")
      .update({ categoria_id: categoriaId })
      .in("compra_id", listaCompras.slice(i, i + BLOCO));
    const { error } = await (soVazias ? q.is("categoria_id", null) : q);
    if (error) throw new Error(`Não foi possível salvar a categoria nas parcelas: ${error.message}`);
  }
  revalidatePath("/", "layout");
  return alterados;
}

export async function excluirLancamento(id: string, f: FormData) {
  const { supabase } = await exigirUsuario();
  const linha = await carregar(supabase, id);
  if (!linha) voltar("/lancamentos", { erro: "Lançamento não encontrado." });
  const { error } = await filtrarEscopo(supabase.from("lancamentos").delete(), linha, lerEscopo(f));
  if (error) voltar(`/lancamentos/${id}`, { erro: `Não foi possível excluir: ${error.message}` });
  revalidatePath("/", "layout");
  voltar(`/lancamentos?mes=${texto(f, "mes")}`, { ok: "Lançamento excluído." });
}
