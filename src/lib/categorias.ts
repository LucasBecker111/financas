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
};

export type Grupo = Categoria & { subcategorias: Categoria[] };

export const COLUNAS_CATEGORIA = "id, nome, tipo, grupo_id, cor, ordem, ativa, fixa";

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
