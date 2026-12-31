// Tela Mês: quanto ainda dá para gastar no mês das faturas que estou formando agora.
//
//   ainda posso gastar = receitas previstas − aporte (a meta, até o que sobra: aporteQueCabe)
//                        − fixos (maior entre previsto e já consumido; conta única que já chegou: o consumido)
//                        − variáveis já consumidos − parcelas − gastos sem categoria
//
// É igual à soma das sobras das categorias variáveis (limite − consumido) mais o
// "Livre" (o que não foi orçado). Regime de caixa: tudo pelo `mes_caixa`
// (compra no cartão conta no mês do vencimento da fatura). Pagamento de fatura e
// transferência ficam fora (contaNoResultado). Parcelas (compra_id) ficam no bloco
// Parcelas; a de categoria de despesa com orçamento no mês gasta esse orçamento
// (soma na categoria) e no bloco aparece marcada "no orçamento", sem somar de novo.
import { contaNoResultado } from "./lancamentos.ts";
import { arvore, comprometidoDaCategoria, folhas, type Categoria } from "./categorias.ts";
import { ehMes, mesDe, somarMeses } from "./datas.ts";

/** Dia em que as compras do mês passam a cair na fatura do mês seguinte (cartão principal). */
export const DIA_DA_VIRADA = 25;

/** Mês padrão da tela: o seguinte; a partir do dia 25, o depois dele. */
export function mesPadrao(hoje: string): string {
  const mes = hoje.slice(0, 7);
  return somarMeses(mes, Number(hoje.slice(8, 10)) >= DIA_DA_VIRADA ? 2 : 1);
}

/**
 * Data sugerida em "Novo lançamento": hoje, a não ser que a tela esteja num mês já encerrado ou
 * mais à frente (a compra de hoje no cartão conta até o mês da tela Mês); aí, o dia 1 dele.
 */
export function dataSugerida(mesDaTela: string | null, hoje: string): string {
  const andamento = !ehMes(mesDaTela) || (mesDaTela >= mesDe(hoje) && mesDaTela <= mesPadrao(hoje));
  return andamento ? hoje : `${mesDaTela}-01`;
}

export type LancMes = {
  id?: string;
  descricao?: string;
  valor_centavos: number;
  mes_caixa: string; // YYYY-MM-01
  data: string;
  tipo: string;
  categoria_id: string | null;
  cartao_id: string | null;
  conta_id: string | null;
  compra_id?: string | null;
  parcela_numero?: number | null;
  parcela_total?: number | null;
};

export type LinhaCategoria = {
  id: string;
  nome: string;
  previsto: number; // limite (variável) ou valor previsto (fixa)
  consumido: number;
  sobra: number; // variável: previsto − consumido; fixa: 0 (já reservado)
  reservado: number; // fixa: quanto compromete no mês (comprometidoDaCategoria); variável: 0
  fixa?: boolean; // fixo/variável é só uma classificação: a linha fica no seu grupo
};

export type BlocoGrupo = LinhaCategoria & {
  cor: string | null;
  subs: LinhaCategoria[];
};

export type Parcela = {
  id: string;
  descricao: string;
  numero: number | null;
  total: number | null;
  cartao_id: string | null;
  categoria_id: string | null;
  valor: number;
  /** Já conta no orçamento da categoria (não soma no total do bloco). */
  noOrcamento?: boolean;
};

/** Parcelas do mês de uma categoria (id null = sem categoria). `noOrcamento`: já contam no orçamento dela. */
export type ParcelasDaCategoria = {
  id: string | null;
  nome: string;
  cor: string | null;
  total: number;
  itens: Parcela[];
  noOrcamento: boolean;
};

export type VisaoDoMes = {
  receitas: number; // previstas (ou recebidas, se maior)
  receitasRecebidas: number;
  aporte: number; // o que cabe no mês (aporteQueCabe)
  metaAporte: number;
  fixos: { previsto: number; consumido: number; comprometido: number; grupos: BlocoGrupo[] };
  variaveis: BlocoGrupo[];
  /** Cada grupo com todas as subcategorias (fixas e variáveis juntas), para a tela. */
  grupos: BlocoGrupo[];
  /** total = o que soma (fora dos orçamentos); noOrcamento = parcelas que já contam nas categorias. */
  parcelas: { total: number; noOrcamento: number; itens: Parcela[]; porCategoria: ParcelasDaCategoria[] };
  semCategoria: number;
  livre: number; // receitas − aporte − fixos − limites variáveis − parcelas − sem categoria
  disponivel: number; // livre + soma das sobras variáveis
};

/** O aporte só sai do que sobra: mês que passou da receita não tem aporte; sobra menor, aporte menor. */
export const aporteQueCabe = (meta: number, sobra: number) => Math.min(meta, Math.max(0, sobra));

const somaDe = <T>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);

export function visaoDoMes(p: {
  mes: string; // YYYY-MM
  categorias: Categoria[];
  lancamentos: LancMes[]; // pode ter outros meses; só os do mês contam
  orcado: Map<string, number>; // categoria -> previsto no mês
  meta: number;
}): VisaoDoMes {
  const porId = new Map(p.categorias.map((c) => [c.id, c]));
  const doMes = p.lancamentos.filter((l) => l.mes_caixa.startsWith(p.mes) && contaNoResultado(l));

  let receitasReal = 0; // receitas sem categoria ou acima do previsto entram pelo realizado
  let semCategoria = 0;
  const consumo = new Map<string, number>(); // categoria -> consumido (despesa positiva; receita positiva)
  const parcelas: Parcela[] = [];

  for (const l of doMes) {
    const v = Number(l.valor_centavos);
    const cat = l.categoria_id ? porId.get(l.categoria_id) : undefined;
    if (l.compra_id) {
      const noOrcamento = cat?.tipo === "despesa" && (p.orcado.get(cat.id) ?? 0) > 0;
      parcelas.push({
        id: l.id ?? `${l.compra_id}-${l.parcela_numero}`,
        descricao: l.descricao ?? "Parcela",
        numero: l.parcela_numero ?? null,
        total: l.parcela_total ?? null,
        cartao_id: l.cartao_id,
        categoria_id: cat ? cat.id : null,
        valor: -v,
        ...(noOrcamento ? { noOrcamento: true } : {}),
      });
      if (!noOrcamento) continue;
      // Categoria com orçamento no mês: a parcela gasta esse orçamento (cai no consumo abaixo).
    }
    if (!cat) {
      if (v > 0 && !l.cartao_id) receitasReal += v; // entrada na conta sem categoria
      else semCategoria -= v; // gasto sem categoria (estorno no cartão abate)
      continue;
    }
    consumo.set(cat.id, (consumo.get(cat.id) ?? 0) + (cat.tipo === "despesa" ? -v : v));
  }

  // Receitas: o maior entre previsto e recebido, por categoria.
  const ehFolha = new Set(folhas(p.categorias).map((c) => c.id));
  let receitas = receitasReal;
  let receitasRecebidas = receitasReal;
  for (const c of p.categorias) {
    if (c.tipo !== "receita") continue;
    const recebido = consumo.get(c.id) ?? 0;
    receitasRecebidas += recebido;
    receitas += ehFolha.has(c.id) ? Math.max(p.orcado.get(c.id) ?? 0, recebido) : recebido;
  }

  // Despesas por grupo, separando fixas e variáveis.
  const linha = (c: Categoria): LinhaCategoria => {
    const previsto = p.orcado.get(c.id) ?? 0;
    const consumido = consumo.get(c.id) ?? 0;
    return {
      id: c.id,
      nome: c.nome,
      previsto,
      consumido,
      sobra: c.fixa ? 0 : previsto - consumido,
      reservado: c.fixa ? comprometidoDaCategoria(c, previsto, consumido) : 0,
      fixa: !!c.fixa,
    };
  };
  const bloco = (g: Categoria, subs: LinhaCategoria[]): BlocoGrupo => ({
    id: g.id,
    nome: g.nome,
    cor: g.cor,
    subs,
    previsto: somaDe(subs, (s) => s.previsto),
    consumido: somaDe(subs, (s) => s.consumido),
    sobra: somaDe(subs, (s) => s.sobra),
    reservado: somaDe(subs, (s) => s.reservado),
  });

  const fixos: BlocoGrupo[] = [];
  const variaveis: BlocoGrupo[] = [];
  const grupos: BlocoGrupo[] = [];
  for (const g of arvore(p.categorias.filter((c) => c.tipo === "despesa"))) {
    const itens: Categoria[] = g.subcategorias.length ? g.subcategorias : [g];
    const fix = itens.filter((c) => c.fixa).map(linha);
    const vari = itens.filter((c) => !c.fixa).map(linha);
    // Lançado direto num grupo que tem subcategorias: conta como variável sem limite.
    const direto = g.subcategorias.length ? (consumo.get(g.id) ?? 0) : 0;
    if (direto) vari.push({ id: g.id, nome: `${g.nome} (sem subcategoria)`, previsto: 0, consumido: direto, sobra: -direto, reservado: 0 });
    if (fix.length) fixos.push(bloco(g, fix));
    if (vari.length) variaveis.push(bloco(g, vari));
    // Na tela, a ordem das subcategorias é a do cadastro (fixas e variáveis misturadas).
    const ordem = new Map(itens.map((c, i) => [c.id, i]));
    const todas = [...fix, ...vari].sort((a, b) => (ordem.get(a.id) ?? itens.length) - (ordem.get(b.id) ?? itens.length));
    if (todas.length) grupos.push(bloco(g, todas));
  }

  const fixoPrevisto = somaDe(fixos, (g) => g.previsto);
  const fixoConsumido = somaDe(fixos, (g) => g.consumido);
  const fixoComprometido = somaDe(fixos, (g) => g.reservado);
  const limites = somaDe(variaveis, (g) => g.previsto);
  const totalParcelas = somaDe(parcelas, (x) => (x.noOrcamento ? 0 : x.valor));
  const consumidoVariaveis = somaDe(variaveis, (g) => g.consumido);
  const aporte = aporteQueCabe(p.meta, receitas - fixoComprometido - consumidoVariaveis - totalParcelas - semCategoria);
  const livre = receitas - aporte - fixoComprometido - limites - totalParcelas - semCategoria;
  const disponivel = livre + somaDe(variaveis, (g) => g.sobra);

  return {
    receitas,
    receitasRecebidas,
    aporte,
    metaAporte: p.meta,
    fixos: { previsto: fixoPrevisto, consumido: fixoConsumido, comprometido: fixoComprometido, grupos: fixos },
    variaveis,
    grupos,
    parcelas: {
      total: totalParcelas,
      noOrcamento: somaDe(parcelas, (x) => (x.noOrcamento ? x.valor : 0)),
      itens: parcelas.sort((a, b) => b.valor - a.valor),
      porCategoria: parcelasPorCategoria(parcelas, porId),
    },
    semCategoria,
    livre,
    disponivel,
  };
}

/** Agrupa as parcelas por categoria: maior valor primeiro, "Sem categoria" por último. */
function parcelasPorCategoria(parcelas: Parcela[], porId: Map<string, Categoria>): ParcelasDaCategoria[] {
  const grupos = new Map<string | null, ParcelasDaCategoria>();
  for (const x of parcelas) {
    const cat = x.categoria_id ? porId.get(x.categoria_id) : undefined;
    const pai = cat?.grupo_id ? porId.get(cat.grupo_id) : undefined;
    const chave = cat?.id ?? null;
    let g = grupos.get(chave);
    if (!g) {
      g = { id: chave, nome: cat?.nome ?? "Sem categoria", cor: pai?.cor ?? cat?.cor ?? null, total: 0, itens: [], noOrcamento: !!x.noOrcamento };
      grupos.set(chave, g);
    }
    g.total += x.valor;
    g.itens.push(x);
  }
  // Fora do orçamento primeiro (maior valor antes); depois as que já estão nos orçamentos; "Sem categoria" por último.
  const peso = (g: ParcelasDaCategoria) => (g.id === null ? 2 : g.noOrcamento ? 1 : 0);
  return [...grupos.values()].sort((a, b) => peso(a) - peso(b) || b.total - a.total);
}

/**
 * Para onde vai a receita do mês (barra do destaque). Fecha a conta:
 *   gasto + fixos a pagar + aporte + ainda posso gastar = receitas
 * e "ainda posso gastar" = sobra das variáveis + livre. Se o mês passou da receita,
 * `passou` > 0 e "ainda posso gastar" é zero.
 */
export function composicaoDoMes(v: VisaoDoMes) {
  const limites = somaDe(v.variaveis, (g) => g.previsto);
  const gasto = v.fixos.consumido + somaDe(v.variaveis, (g) => g.consumido) + v.parcelas.total + v.semCategoria;
  const fixosAPagar = v.fixos.comprometido - v.fixos.consumido;
  const sobraVariaveis = somaDe(v.variaveis, (g) => g.sobra);
  return {
    receitas: v.receitas,
    gasto,
    fixosAPagar,
    aporte: v.aporte,
    aindaPossoGastar: Math.max(0, v.disponivel),
    sobraVariaveis,
    livre: v.livre,
    passou: Math.max(0, -v.disponivel),
    /** Peças do "Livre": receitas − aporte − fixos − limites das variáveis − parcelas − sem categoria. */
    contaDoLivre: {
      receitas: v.receitas,
      aporte: v.aporte,
      fixos: v.fixos.comprometido,
      limites,
      parcelas: v.parcelas.total,
      semCategoria: v.semCategoria,
    },
  };
}

/** Quanto ainda falta entrar e sair num mês em andamento (para o saldo previsto no fim do mês). */
export function restanteDoMes(v: VisaoDoMes) {
  return {
    receitas: Math.max(0, v.receitas - v.receitasRecebidas),
    fixos: somaDe(v.fixos.grupos, (g) => somaDe(g.subs, (s) => Math.max(0, s.reservado - s.consumido))),
  };
}

/** Tudo o que já sai no mês: fixos (previsto ou mais), variáveis consumidos, parcelas e sem categoria. */
export function comprometidoNoMes(v: VisaoDoMes): number {
  return v.fixos.comprometido + somaDe(v.variaveis, (g) => g.consumido) + v.parcelas.total + v.semCategoria;
}

/**
 * Saldo previsto das contas, mês a mês: cada mês começa com o saldo em que o anterior fecha.
 * Mês que fecha no negativo é coberto pela reserva (`cobrir`): o seguinte começa em zero.
 * Aporte: até o que sobra (`aporteQueCabe`).
 * No primeiro (o atual), receitas e saídas são só o que ainda falta, a partir do saldo de hoje.
 */
export function previsaoDeSaldo(saldoHoje: number, meses: { receitas: number; saidas: number; meta: number }[]) {
  let saldo = saldoHoje;
  return meses.map((m) => {
    const inicio = saldo;
    const antesDoAporte = inicio + m.receitas - m.saidas;
    const aporte = aporteQueCabe(m.meta, antesDoAporte);
    const fim = antesDoAporte - aporte;
    saldo = Math.max(0, fim);
    return { ...m, inicio, antesDoAporte, aporte, fim, cobrir: Math.max(0, -fim) };
  });
}
