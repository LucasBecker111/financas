// Previstos do orçamento na tela Lançamentos: receitas e despesas fixas orçadas que ainda não
// aconteceram no mês. Mesma conta da tela Mês (comprometidoDaCategoria):
// o lançamento real abate o previsto da categoria dele. Variáveis ficam fora (são limite).
import { comprometidoDaCategoria, folhas, type Categoria } from "./categorias.ts";
import { contaNoResultado, normalizar } from "./lancamentos.ts";

/** Quanto falta entrar (positivo) ou sair (negativo) por categoria. `lancamentos`: só os do mês. */
export function previstosDoOrcamento(p: {
  categorias: Categoria[];
  orcado: Map<string, number>;
  lancamentos: { tipo: string; valor_centavos: number; categoria_id: string | null; compra_id?: string | null }[];
}): { categoria: Categoria; centavos: number }[] {
  const real = new Map<string, number>();
  const tipoDe = new Map(p.categorias.map((c) => [c.id, c.tipo]));
  for (const l of p.lancamentos) {
    if (!l.categoria_id || !contaNoResultado(l)) continue;
    // Parcela só conta numa categoria de despesa (aqui todas têm orçamento no mês).
    if (l.compra_id && tipoDe.get(l.categoria_id) !== "despesa") continue;
    real.set(l.categoria_id, (real.get(l.categoria_id) ?? 0) + Number(l.valor_centavos));
  }
  return folhas(p.categorias)
    .filter((c) => c.tipo === "receita" || c.fixa)
    .map((categoria) => {
      const sinal = categoria.tipo === "receita" ? 1 : -1;
      const orcado = p.orcado.get(categoria.id) ?? 0;
      const realizado = sinal * (real.get(categoria.id) ?? 0);
      const falta = orcado > 0 ? comprometidoDaCategoria(categoria, orcado, realizado) - realizado : 0;
      return { categoria, centavos: falta ? sinal * falta : 0 };
    })
    .filter((x) => x.centavos !== 0);
}

/** Descrição sem o que muda de um mês para o outro (números, datas, pontuação). */
export const chaveDaDescricao = (s: string) =>
  normalizar(s)
    .replace(/\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b/g, " ")
    .replace(/[^a-z]+/g, " ")
    .trim();

type Recorrente = { id: string; descricao: string; valor_centavos: number; data: string };

/**
 * Lançamentos novos sem categoria que repetem um já classificado: mesma descrição (fora números e
 * meses), mesmo sinal e valor entre a metade e o dobro. Entre candidatos de valor parecido, vale o
 * mais próximo; no empate, o mais recente. Devolve categoria -> ids a preencher.
 */
export function categoriasRecorrentes(novos: Recorrente[], historico: (Recorrente & { categoria_id: string })[]): Map<string, string[]> {
  const porChave = new Map<string, (Recorrente & { categoria_id: string })[]>();
  for (const h of historico) {
    const k = chaveDaDescricao(h.descricao);
    if (k) porChave.set(k, [...(porChave.get(k) ?? []), h]);
  }
  const r = new Map<string, string[]>();
  for (const n of novos) {
    const valor = Number(n.valor_centavos);
    const melhor = (porChave.get(chaveDaDescricao(n.descricao)) ?? [])
      .map((h) => ({ h, razao: valor / Number(h.valor_centavos) }))
      .filter(({ razao }) => razao >= 0.5 && razao <= 2) // sinal trocado dá razão negativa
      .sort((a, b) => Math.abs(Math.log(a.razao)) - Math.abs(Math.log(b.razao)) || b.h.data.localeCompare(a.h.data))[0];
    if (melhor) r.set(melhor.h.categoria_id, [...(r.get(melhor.h.categoria_id) ?? []), n.id]);
  }
  return r;
}
