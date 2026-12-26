// Orçamento e visão do ano. Regras (ver CLAUDE.md):
// - Regime de caixa: cada lançamento conta no mês de `mes_caixa`.
// - O previsto por categoria é o gasto NOVO do mês (à vista). Parcelas de compras
//   (compra_id) ficam num bloco à parte, agrupadas pela categoria da compra (grupo →
//   subcategoria). Exceção: parcela de categoria de despesa com orçamento no mês gasta
//   esse orçamento (soma na categoria); no bloco Parcelas ela segue visível, marcada
//   "no orçamento", e não soma de novo.
// - Pagamento de fatura e transferência ficam fora (contaNoResultado).
// - Meses passados: realizado. Mês atual e futuros: o maior entre previsto e realizado.
import { contaNoResultado } from "./lancamentos.ts";
import { somarMeses } from "./datas.ts";
import { arvore, comprometidoDaCategoria, type Categoria, type TipoCategoria } from "./categorias.ts";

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

/** Orçado: mês (YYYY-MM) -> categoria -> centavos. */
export type OrcadoPorMes = Map<string, Map<string, number>>;

/** Parcela de categoria de despesa que tem orçamento no mês: conta no orçamento dela, não no bloco Parcelas. */
export function parcelaNoOrcamento(
  l: Pick<LancOrc, "compra_id" | "categoria_id" | "mes_caixa">,
  tipoDe: Map<string, TipoCategoria>,
  orc: OrcadoPorMes | undefined,
): boolean {
  if (!ehParcela(l) || !l.categoria_id || tipoDe.get(l.categoria_id) !== "despesa") return false;
  return (orc?.get(mesDaLinha(l.mes_caixa))?.get(l.categoria_id) ?? 0) > 0;
}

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

/**
 * Realizado à vista: mês (YYYY-MM) -> categoria -> centavos. Com `orc`, entram também as
 * parcelas de categorias com orçamento no mês (parcelaNoOrcamento).
 */
export function realizadoAVista(lancs: LancOrc[], tipoDe: Map<string, TipoCategoria>, orc?: OrcadoPorMes) {
  const r = new Map<string, Map<string, number>>();
  for (const l of lancs) {
    if (!contaNoResultado(l) || (ehParcela(l) && !parcelaNoOrcamento(l, tipoDe, orc))) continue;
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

/**
 * Parcelas do ano por grupo → subcategoria (só linhas com valor), "Sem categoria" por último.
 * `valores` mostra todas as parcelas; `noOrcamento` é a parte que já conta no orçamento da
 * categoria (com `orc`) e não deve somar de novo no bloco.
 */
export function parcelasPorCategoria(
  lancs: LancOrc[],
  categorias: Categoria[],
  meses: string[],
  orc?: OrcadoPorMes,
): LinhaAno[] {
  const despesas = categorias.filter((c) => c.tipo === "despesa");
  const ids = new Set(despesas.map((c) => c.id));
  const tipoDe = new Map(categorias.map((c) => [c.id, c.tipo]));
  const porCat = new Map<string, Map<string, number>>(); // categoria -> mês -> centavos (positivo)
  const noOrc = new Map<string, Map<string, number>>(); // parte que já está no orçamento
  const somar = (alvo: Map<string, Map<string, number>>, chave: string, mes: string, v: number) => {
    const m = alvo.get(chave) ?? new Map<string, number>();
    m.set(mes, (m.get(mes) ?? 0) + v);
    alvo.set(chave, m);
  };
  for (const l of lancs) {
    if (!contaNoResultado(l) || !ehParcela(l)) continue;
    const chave = l.categoria_id && ids.has(l.categoria_id) ? l.categoria_id : SEM_DESPESA;
    const mes = mesDaLinha(l.mes_caixa);
    somar(porCat, chave, mes, -Number(l.valor_centavos));
    if (parcelaNoOrcamento(l, tipoDe, orc)) somar(noOrc, chave, mes, -Number(l.valor_centavos));
  }
  const valores = (id: string) => meses.map((mes) => porCat.get(id)?.get(mes) ?? 0);
  const noOrcamento = (id: string) => meses.map((mes) => noOrc.get(id)?.get(mes) ?? 0);
  const temValor = (xs: number[]) => xs.some((x) => x !== 0);
  const somaLinhas = (base: number[], xs: number[][]) => xs.reduce((t, x) => soma(t, x), base);
  const linhas: LinhaAno[] = arvore(despesas)
    .map((g) => {
      const subs = g.subcategorias
        .map((s) => ({ id: s.id, nome: s.nome, cor: g.cor, valores: valores(s.id), noOrcamento: noOrcamento(s.id), subs: [] }))
        .filter((s) => temValor(s.valores));
      return {
        id: g.id,
        nome: g.nome,
        cor: g.cor,
        valores: somaLinhas(valores(g.id), subs.map((s) => s.valores)),
        noOrcamento: somaLinhas(noOrcamento(g.id), subs.map((s) => s.noOrcamento)),
        subs,
      };
    })
    .filter((g) => temValor(g.valores));
  const sem = valores(SEM_DESPESA);
  if (temValor(sem)) linhas.push({ id: SEM_DESPESA, nome: "Sem categoria", cor: null, valores: sem, subs: [] });
  return linhas;
}

/** Quanto do bloco Parcelas soma no mês `i` (o que já está nos orçamentos fica fora). */
export const parcelasQueSomam = (ps: LinhaAno[], i: number) =>
  ps.reduce((s, p) => s + p.valores[i] - (p.noOrcamento?.[i] ?? 0), 0);

/** Quanto do bloco Parcelas já conta nos orçamentos das categorias, no mês `i`. */
export const parcelasNosOrcamentos = (ps: LinhaAno[], i: number) => ps.reduce((s, p) => s + (p.noOrcamento?.[i] ?? 0), 0);

/** Orçado: mês (YYYY-MM) -> categoria -> centavos. */
export function orcadoPorMes(orcs: Orc[]): OrcadoPorMes {
  const r: OrcadoPorMes = new Map();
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

/** Orçamento do destino somado ao das categorias excluídas, só nos meses em que elas têm valor. */
export function orcamentoSomado(orcs: Orc[], ids: string[], destino: string): Orc[] {
  const somas = new Map<string, number>();
  for (const o of orcs) if (ids.includes(o.categoria_id)) somas.set(o.mes, (somas.get(o.mes) ?? 0) + Number(o.valor_centavos));
  for (const o of orcs) {
    if (o.categoria_id === destino && somas.has(o.mes)) somas.set(o.mes, somas.get(o.mes)! + Number(o.valor_centavos));
  }
  return [...somas].map(([mes, valor_centavos]) => ({ categoria_id: destino, mes, valor_centavos }));
}

export type Situacao = "realizado" | "atual" | "previsto";

/**
 * "atual" = em andamento: do mês do calendário (`mesAtual`) até `mesAte` (o mês da tela Mês,
 * cuja fatura já está correndo). Antes: realizado; depois: previsto.
 */
export function situacaoDoMes(mes: string, mesAtual: string, mesAte: string = mesAtual): Situacao {
  return mes < mesAtual ? "realizado" : mes <= mesAte ? "atual" : "previsto";
}

/**
 * Valor do mês numa categoria: realizado no passado; depois, o que ela compromete
 * (comprometidoDaCategoria). Despesa variável em mês em andamento: só o que já foi gasto, para
 * o saldo mostrar o que ainda dá para poupar (mesma conta das telas Mês e Lançamentos).
 */
export function valorDoMes(situacao: Situacao, realizado: number, orcado: number | undefined, categoria?: Categoria): number {
  if (situacao === "realizado") return realizado;
  if (situacao === "atual" && categoria?.tipo === "despesa" && !categoria.fixa) return realizado;
  return comprometidoDaCategoria(categoria, orcado ?? 0, realizado);
}

export type LinhaAno = {
  id: string;
  nome: string;
  cor: string | null;
  valores: number[]; // 12 meses
  subs: LinhaAno[];
  /** Bloco Parcelas: parte de cada mês que já conta no orçamento da categoria (não soma de novo). */
  noOrcamento?: number[];
  /** Despesa variável em mês em andamento: quanto já foi gasto (o que soma) e quanto está previsto. */
  andamento?: ({ real: number; previsto: number } | null)[];
  /** Categoria que se orça (sem subcategorias): previsto e realizado de cada mês, para editar na tela. */
  orcavel?: { previsto: number[]; realizado: number[] };
};

export type VisaoDoAno = {
  meses: { mes: string; situacao: Situacao }[];
  receitas: LinhaAno[];
  despesas: LinhaAno[];
  /** Parcelas por grupo → subcategoria da compra; "Sem categoria" por último. As que já estão num orçamento vêm em `noOrcamento`. */
  parcelas: LinhaAno[];
  totais: { receitas: number[]; despesas: number[]; saldo: number[]; acumulado: number[] };
};

const soma = (a: number[], b: number[]) => a.map((v, i) => v + b[i]);
const zeros = () => Array<number>(12).fill(0);

export function visaoDoAno(p: {
  ano: number;
  mesAtual: string; // YYYY-MM
  /** Último mês em andamento (o da tela Mês); padrão: o próprio mesAtual. */
  mesAte?: string;
  categorias: Categoria[];
  lancamentos: LancOrc[];
  orcamentos: Orc[];
}): VisaoDoAno {
  const meses = mesesDoAno(p.ano).map((mes) => ({ mes, situacao: situacaoDoMes(mes, p.mesAtual, p.mesAte) }));
  const tipoDe = new Map(p.categorias.map((c) => [c.id, c.tipo]));
  const orc = orcadoPorMes(p.orcamentos);
  const real = realizadoAVista(p.lancamentos, tipoDe, orc);

  const porId = new Map(p.categorias.map((c) => [c.id, c]));
  const valores = (chave: string) =>
    meses.map(({ mes, situacao }) => valorDoMes(situacao, real.get(mes)?.get(chave) ?? 0, orc.get(mes)?.get(chave), porId.get(chave)));

  // Variável em mês em andamento: o que já foi gasto e o previsto, para a tela mostrar os dois.
  const andamento = (chave: string) =>
    meses.map(({ mes, situacao }) =>
      situacao === "atual" ? { real: real.get(mes)?.get(chave) ?? 0, previsto: orc.get(mes)?.get(chave) ?? 0 } : null,
    );

  const orcavel = (chave: string) => ({
    previsto: meses.map(({ mes }) => orc.get(mes)?.get(chave) ?? 0),
    realizado: meses.map(({ mes }) => real.get(mes)?.get(chave) ?? 0),
  });

  const linhas = (tipo: TipoCategoria): LinhaAno[] => {
    const grupos = arvore(p.categorias.filter((c) => c.tipo === tipo));
    const resultado: LinhaAno[] = grupos.map((g) => {
      const subs = g.subcategorias.map((s) => ({
        id: s.id,
        nome: s.nome,
        cor: g.cor,
        valores: valores(s.id),
        subs: [],
        orcavel: orcavel(s.id),
        ...(tipo === "despesa" && !s.fixa ? { andamento: andamento(s.id) } : {}),
      }));
      // Grupo com subcategorias: só o lançado direto nele. Orçamento de antes de ter subcategorias não
      // conta, como na tela Mês (o que se orça são as folhas).
      const proprio = subs.length ? meses.map(({ mes }) => real.get(mes)?.get(g.id) ?? 0) : valores(g.id);
      return {
        id: g.id,
        nome: g.nome,
        cor: g.cor,
        valores: subs.reduce((t, s) => soma(t, s.valores), proprio),
        subs,
        ...(subs.length ? {} : { orcavel: orcavel(g.id) }),
        ...(tipo === "despesa" && !g.fixa && !subs.length ? { andamento: andamento(g.id) } : {}),
      };
    });
    const sem = valores(tipo === "despesa" ? SEM_DESPESA : SEM_RECEITA);
    if (sem.some((v) => v !== 0)) {
      resultado.push({ id: tipo === "despesa" ? SEM_DESPESA : SEM_RECEITA, nome: "Sem categoria", cor: null, valores: sem, subs: [] });
    }
    return resultado;
  };

  const receitas = linhas("receita");
  const despesas = linhas("despesa");
  const parcelas = parcelasPorCategoria(p.lancamentos, p.categorias, meses.map((m) => m.mes), orc);

  const totalReceitas = receitas.reduce((t, l) => soma(t, l.valores), zeros());
  const totalDespesas = despesas
    .reduce((t, l) => soma(t, l.valores), zeros())
    .map((v, i) => v + parcelasQueSomam(parcelas, i));
  const saldo = totalReceitas.map((r, i) => r - totalDespesas[i]);
  let acc = 0;
  const acumulado = saldo.map((s) => (acc += s));

  return { meses, receitas, despesas, parcelas, totais: { receitas: totalReceitas, despesas: totalDespesas, saldo, acumulado } };
}
