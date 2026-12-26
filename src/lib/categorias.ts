// Categorias em dois níveis: grupo (sem pai) -> subcategorias.
// Regras do banco em supabase/migrations/20261214000000_categorias_e_orcamentos.sql.

export type TipoCategoria = "despesa" | "receita";

export type Categoria = {
  id: string;
  nome: string;
  tipo: TipoCategoria;
  grupo_id: string | null;
  cor: string | null;
  ordem: number;
  ativa: boolean;
  /** Fixa (aluguel, assinaturas: previsto todo mês) ou variável (limite a gastar). */
  fixa?: boolean;
  /** Fixa que vem numa conta só por mês (luz, aluguel): quando ela chega, o previsto zera. */
  conta_unica?: boolean;
};

/**
 * Quanto a categoria compromete no mês: o maior entre previsto e realizado. Na fixa de conta
 * única, depois que a conta chega vale só o realizado, mesmo que seja menor que o previsto.
 */
export function comprometidoDaCategoria(c: Pick<Categoria, "fixa" | "conta_unica"> | undefined, previsto: number, realizado: number): number {
  return c?.fixa && c.conta_unica && realizado > 0 ? realizado : Math.max(previsto, realizado);
}

export type Grupo = Categoria & { subcategorias: Categoria[] };

export const COLUNAS_CATEGORIA = "id, nome, tipo, grupo_id, cor, ordem, ativa, fixa, conta_unica";

/** Cores dos grupos, na ordem em que são criados (repetem depois da última). */
export const CORES_GRUPO = [
  "#6366f1", // índigo
  "#f59e0b", // âmbar
  "#ef4444", // vermelho
  "#10b981", // esmeralda
  "#0ea5e9", // céu
  "#ec4899", // rosa
  "#8b5cf6", // violeta
  "#14b8a6", // verde-água
  "#f97316", // laranja
  "#64748b", // ardósia
];

export const corDoGrupo = (indice: number) => CORES_GRUPO[((indice % CORES_GRUPO.length) + CORES_GRUPO.length) % CORES_GRUPO.length];

const porOrdemENome = (a: Categoria, b: Categoria) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, "pt-BR");

/** Monta a árvore grupo -> subcategorias, por ordem e nome. */
export function arvore(categorias: Categoria[]): Grupo[] {
  const grupos = new Map<string, Grupo>();
  for (const c of categorias) if (!c.grupo_id) grupos.set(c.id, { ...c, subcategorias: [] });
  for (const c of categorias) if (c.grupo_id) grupos.get(c.grupo_id)?.subcategorias.push(c);
  const lista = [...grupos.values()].sort(porOrdemENome);
  for (const g of lista) g.subcategorias.sort(porOrdemENome);
  return lista;
}

/** Irmãs de uma categoria (mesmo grupo e mesmo tipo), na ordem da tela. */
export function irmas(categorias: Categoria[], c: Pick<Categoria, "tipo" | "grupo_id">): Categoria[] {
  return categorias.filter((x) => x.tipo === c.tipo && (x.grupo_id ?? null) === (c.grupo_id ?? null)).sort(porOrdemENome);
}

/**
 * Sobe (-1) ou desce (+1) uma categoria entre as irmãs. Devolve as novas ordens (0, 1, 2…)
 * só das que mudaram; vazio se já está na ponta.
 */
export function reordenar(categorias: Categoria[], id: string, direcao: -1 | 1): { id: string; ordem: number }[] {
  const c = categorias.find((x) => x.id === id);
  if (!c) return [];
  const lista = irmas(categorias, c);
  const i = lista.findIndex((x) => x.id === id);
  const j = i + direcao;
  if (j < 0 || j >= lista.length) return [];
  [lista[i], lista[j]] = [lista[j], lista[i]];
  return lista.map((x, ordem) => ({ id: x.id, ordem, antes: x.ordem })).filter((x) => x.ordem !== x.antes).map(({ id, ordem }) => ({ id, ordem }));
}

/** Cor que nenhum grupo usa; se todas já estão em uso, segue a sequência. */
function corLivre(categorias: Categoria[]): string {
  const grupos = categorias.filter((x) => !x.grupo_id);
  const usadas = new Set(grupos.map((g) => g.cor?.toLowerCase()));
  return CORES_GRUPO.find((x) => !usadas.has(x)) ?? corDoGrupo(grupos.length);
}

/**
 * Leva uma categoria para outro grupo (`destino` = id do grupo) ou a transforma em grupo
 * (`destino` = null). Entra no fim da lista do destino. Só dois níveis: grupo com
 * subcategorias não vira subcategoria; e o destino precisa ser do mesmo tipo.
 */
export function moverPara(
  categorias: Categoria[],
  id: string,
  destino: string | null,
): { erro: string } | { grupo_id: string | null; ordem: number; cor?: string } {
  const c = categorias.find((x) => x.id === id);
  if (!c) return { erro: "Categoria não encontrada." };
  if ((c.grupo_id ?? null) === destino) return { erro: "A categoria já está aí." };
  if (destino === null) {
    return { grupo_id: null, ordem: irmas(categorias, { tipo: c.tipo, grupo_id: null }).length, cor: corLivre(categorias) };
  }
  const g = categorias.find((x) => x.id === destino);
  if (!g || g.grupo_id) return { erro: "Escolha um grupo." };
  if (g.id === c.id) return { erro: "Uma categoria não pode ficar dentro dela mesma." };
  if (g.tipo !== c.tipo) return { erro: "Despesa só vai para grupo de despesa, e receita para grupo de receita." };
  if (categorias.some((x) => x.grupo_id === c.id)) return { erro: `"${c.nome}" tem subcategorias: mova ou apague antes.` };
  return { grupo_id: g.id, ordem: irmas(categorias, { tipo: c.tipo, grupo_id: g.id }).length };
}

/**
 * Prepara uma categoria nova: grupo (`grupoId` null) ou subcategoria, que herda o tipo do grupo.
 * Entra no fim da lista das irmãs; grupo ganha uma cor livre. Nome repetido entre as irmãs não entra.
 */
export function novaCategoria(
  categorias: Categoria[],
  p: { nome: string; tipo: TipoCategoria | null; grupoId: string | null },
): { erro: string } | Pick<Categoria, "nome" | "tipo" | "grupo_id" | "ordem" | "cor"> {
  const nome = limpar(p.nome);
  if (!nome) return { erro: "Informe o nome da categoria." };
  const grupo = p.grupoId === null ? null : categorias.find((c) => c.id === p.grupoId && !c.grupo_id);
  if (grupo === undefined) return { erro: "Escolha em qual categoria a subcategoria entra." };
  const tipo = grupo?.tipo ?? p.tipo;
  if (!tipo) return { erro: "Escolha se é despesa ou receita." };
  const lista = irmas(categorias, { tipo, grupo_id: grupo?.id ?? null });
  const minusculas = (s: string) => s.trim().toLocaleLowerCase("pt-BR");
  if (lista.some((c) => minusculas(c.nome) === minusculas(nome))) {
    return { erro: grupo ? `Já existe "${nome}" em ${grupo.nome}.` : `Já existe uma categoria "${nome}".` };
  }
  const ordem = Math.max(-1, ...lista.map((c) => c.ordem)) + 1;
  return { nome, tipo, grupo_id: grupo?.id ?? null, ordem, cor: grupo ? null : corLivre(categorias) };
}

/**
 * O que sai ao excluir uma categoria: ela e, se for grupo, as subcategorias. `destino` (opcional) recebe
 * os lançamentos: precisa ser do mesmo tipo, continuar existindo e ser onde se lança (sem subcategorias).
 */
export function planoDeExclusao(categorias: Categoria[], id: string, destino: string | null): { erro: string } | { ids: string[] } {
  const c = categorias.find((x) => x.id === id);
  if (!c) return { erro: "Categoria não encontrada. Ela pode já ter sido excluída." };
  const ids = [c.id, ...categorias.filter((x) => x.grupo_id === c.id).map((x) => x.id)];
  if (destino === null) return { ids };
  const d = folhas(categorias).find((x) => x.id === destino);
  if (!d || ids.includes(d.id)) return { erro: "Escolha para qual categoria passar." };
  if (d.tipo !== c.tipo) return { erro: "Despesa só passa para despesa, e receita para receita." };
  return { ids };
}

/** Nome para mostrar: "Grupo › Subcategoria" (ou só o grupo). */
export function nomeCompleto(c: Pick<Categoria, "nome" | "grupo_id">, porId: Map<string, Pick<Categoria, "nome">>): string {
  const grupo = c.grupo_id ? porId.get(c.grupo_id) : undefined;
  return grupo ? `${grupo.nome} › ${c.nome}` : c.nome;
}

export type LinhaDoLote = { grupo: string; subcategorias: string[] };

/**
 * Lê o cadastro em lote: uma linha por grupo, "Grupo: sub1, sub2, sub3".
 * Linha sem ":" cria só o grupo. Ignora linhas vazias, espaços extras e nomes repetidos
 * (sem diferenciar maiúsculas); o mesmo grupo em duas linhas junta as subcategorias.
 */
export function lerLote(texto: string): LinhaDoLote[] {
  const grupos = new Map<string, LinhaDoLote>();
  for (const bruta of texto.split(/\r?\n/)) {
    const linha = bruta.trim();
    if (!linha) continue;
    const i = linha.indexOf(":");
    const grupo = limpar(i < 0 ? linha : linha.slice(0, i));
    if (!grupo) continue;
    const subs = i < 0 ? [] : linha.slice(i + 1).split(/[,;]/).map(limpar).filter(Boolean);
    const chave = grupo.toLocaleLowerCase("pt-BR");
    const atual = grupos.get(chave) ?? { grupo, subcategorias: [] };
    for (const s of subs) {
      if (!atual.subcategorias.some((x) => x.toLocaleLowerCase("pt-BR") === s.toLocaleLowerCase("pt-BR"))) {
        atual.subcategorias.push(s);
      }
    }
    grupos.set(chave, atual);
  }
  return [...grupos.values()];
}

const limpar = (s: string) => s.replace(/\s+/g, " ").trim();

/** Categorias onde se lança e se orça: subcategorias e grupos sem subcategoria. */
export function folhas(categorias: Categoria[]): Categoria[] {
  const temFilho = new Set(categorias.map((c) => c.grupo_id).filter(Boolean));
  return categorias.filter((c) => !temFilho.has(c.id));
}
