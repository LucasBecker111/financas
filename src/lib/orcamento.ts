// Orçamento e visão do ano. Regras (ver CLAUDE.md):
// - Regime de caixa: cada lançamento conta no mês de `mes_caixa`.
// - O previsto por categoria é o gasto NOVO do mês (à vista). Parcelas de compras
//   (compra_id) ficam num bloco à parte, por cartão, e não entram nas categorias.
// - Pagamento de fatura e transferência ficam fora (contaNoResultado).
// - Meses passados: realizado. Mês atual e futuros: o maior entre previsto e realizado.
import { contaNoResultado } from "./lancamentos.ts";
import { somarMeses } from "./datas.ts";
import { arvore, type Categoria, type TipoCategoria } from "./categorias.ts";

export type LancOrc = {
  valor_centavos: number;
  mes_caixa: string; // YYYY-MM-01
  tipo: string;
  categoria_id: string | null;
  compra_id: string | null;
  cartao_id: string | null;
};

export type Orc = { categoria_id: string; mes: string; valor_centavos: number }; // mes: YYYY-MM-01

export const SEM_DESPESA = "sem:despesa";
export const SEM_RECEITA = "sem:receita";

export const mesesDoAno = (ano: number) =>
  Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`);

const mesDaLinha = (iso: string) => iso.slice(0, 7);
const ehParcela = (l: Pick<LancOrc, "compra_id">) => !!l.compra_id;

/** Em qual categoria e com que valor (positivo = conta a favor do tipo) entra um lançamento. */
export function valorNaCategoria(
  l: Pick<LancOrc, "valor_centavos" | "categoria_id">,
  tipoDe: Map<string, TipoCategoria>,
): { chave: string; centavos: number } {
  const valor = Number(l.valor_centavos);
  const tipo = l.categoria_id ? tipoDe.get(l.categoria_id) : undefined;
  if (!tipo) return valor < 0 ? { chave: SEM_DESPESA, centavos: -valor } : { chave: SEM_RECEITA, centavos: valor };
  return { chave: l.categoria_id!, centavos: tipo === "despesa" ? -valor : valor };
}

/** Realizado à vista: mês (YYYY-MM) -> categoria -> centavos. */
export function realizadoAVista(lancs: LancOrc[], tipoDe: Map<string, TipoCategoria>) {
  const r = new Map<string, Map<string, number>>();
  for (const l of lancs) {
    if (!contaNoResultado(l) || ehParcela(l)) continue;
    const { chave, centavos } = valorNaCategoria(l, tipoDe);
    const mes = mesDaLinha(l.mes_caixa);
    const m = r.get(mes) ?? new Map<string, number>();
    m.set(chave, (m.get(chave) ?? 0) + centavos);
    r.set(mes, m);
  }
  return r;
}

/** Parcelas: cartão -> mês (YYYY-MM) -> centavos a pagar (positivo). */
export function parcelasPorCartao(lancs: LancOrc[]) {
  const r = new Map<string, Map<string, number>>();
  for (const l of lancs) {
    if (!contaNoResultado(l) || !ehParcela(l)) continue;
    const chave = l.cartao_id ?? "outros";
    const mes = mesDaLinha(l.mes_caixa);
    const m = r.get(chave) ?? new Map<string, number>();
    m.set(mes, (m.get(mes) ?? 0) - Number(l.valor_centavos));
    r.set(chave, m);
  }
  return r;
}

/** Orçado: mês (YYYY-MM) -> categoria -> centavos. */
export function orcadoPorMes(orcs: Orc[]) {
  const r = new Map<string, Map<string, number>>();
  for (const o of orcs) {
    const mes = mesDaLinha(o.mes);
    const m = r.get(mes) ?? new Map<string, number>();
    m.set(o.categoria_id, Number(o.valor_centavos));
    r.set(mes, m);
  }
  return r;
}

/**
 * Média mensal à vista nos `n` meses fechados antes de `mes`, contando só meses
 * a partir de `primeiroMes` (o primeiro com dados), para não diluir com meses vazios.
 */
export function mediaRecente(
  realizado: Map<string, Map<string, number>>,
  chave: string,
  mes: string,
  primeiroMes: string | null,
  n = 6,
): number {
  if (!primeiroMes) return 0;
  let soma = 0;
  let meses = 0;
  for (let i = 1; i <= n; i++) {
    const m = somarMeses(mes, -i);
    if (m < primeiroMes) break;
    soma += realizado.get(m)?.get(chave) ?? 0;
    meses++;
  }
  return meses ? Math.round(soma / meses) : 0;
}

export type Situacao = "realizado" | "atual" | "previsto";

export function situacaoDoMes(mes: string, mesAtual: string): Situacao {
  return mes < mesAtual ? "realizado" : mes === mesAtual ? "atual" : "previsto";
}

/** Valor do mês numa categoria: realizado no passado; depois, o maior entre previsto e realizado. */
export function valorDoMes(situacao: Situacao, realizado: number, orcado: number | undefined): number {
  if (situacao === "realizado") return realizado;
  return Math.max(realizado, orcado ?? 0);
}

export type LinhaAno = {
  id: string;
  nome: string;
  cor: string | null;
  valores: number[]; // 12 meses
  subs: LinhaAno[];
};

export type VisaoDoAno = {
  meses: { mes: string; situacao: Situacao }[];
  receitas: LinhaAno[];
  despesas: LinhaAno[];
  parcelas: { id: string; valores: number[] }[];
  totais: { receitas: number[]; despesas: number[]; saldo: number[]; acumulado: number[] };
};

const soma = (a: number[], b: number[]) => a.map((v, i) => v + b[i]);
const zeros = () => Array<number>(12).fill(0);

export function visaoDoAno(p: {
  ano: number;
  mesAtual: string; // YYYY-MM
  categorias: Categoria[];
  lancamentos: LancOrc[];
  orcamentos: Orc[];
}): VisaoDoAno {
  const meses = mesesDoAno(p.ano).map((mes) => ({ mes, situacao: situacaoDoMes(mes, p.mesAtual) }));
  const tipoDe = new Map(p.categorias.map((c) => [c.id, c.tipo]));
  const real = realizadoAVista(p.lancamentos, tipoDe);
  const orc = orcadoPorMes(p.orcamentos);

  const valores = (chave: string) =>
    meses.map(({ mes, situacao }) => valorDoMes(situacao, real.get(mes)?.get(chave) ?? 0, orc.get(mes)?.get(chave)));

  const linhas = (tipo: TipoCategoria): LinhaAno[] => {
    const grupos = arvore(p.categorias.filter((c) => c.tipo === tipo));
    const resultado: LinhaAno[] = grupos.map((g) => {
      const subs = g.subcategorias.map((s) => ({ id: s.id, nome: s.nome, cor: g.cor, valores: valores(s.id), subs: [] }));
      const proprio = valores(g.id); // lançado direto no grupo
      return { id: g.id, nome: g.nome, cor: g.cor, valores: subs.reduce((t, s) => soma(t, s.valores), proprio), subs };
    });
    const sem = valores(tipo === "despesa" ? SEM_DESPESA : SEM_RECEITA);
    if (sem.some((v) => v !== 0)) {
      resultado.push({ id: tipo === "despesa" ? SEM_DESPESA : SEM_RECEITA, nome: "Sem categoria", cor: null, valores: sem, subs: [] });
    }
    return resultado;
  };

  const receitas = linhas("receita");
  const despesas = linhas("despesa");
  const parcelas = [...parcelasPorCartao(p.lancamentos)].map(([id, porMes]) => ({
    id,
    valores: meses.map(({ mes }) => porMes.get(mes) ?? 0),
  }));

  const totalReceitas = receitas.reduce((t, l) => soma(t, l.valores), zeros());
  const totalDespesas = parcelas.reduce((t, l) => soma(t, l.valores), despesas.reduce((t, l) => soma(t, l.valores), zeros()));
  const saldo = totalReceitas.map((r, i) => r - totalDespesas[i]);
  let acc = 0;
  const acumulado = saldo.map((s) => (acc += s));

  return { meses, receitas, despesas, parcelas, totais: { receitas: totalReceitas, despesas: totalDespesas, saldo, acumulado } };
}
