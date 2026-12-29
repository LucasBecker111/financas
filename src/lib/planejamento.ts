// Planejamento: como o ano termina com o orçamento atual e com as simulações ligadas.
// Parte da visão do ano (orcamento.ts) com o orçamento variável inteiro; nada aqui é gravado.
import type { Categoria, TipoCategoria } from "./categorias.ts";
import { ehMes, nomeDoMes, somarMeses } from "./datas.ts";
import { formatarReais, lerValor } from "./dinheiro.ts";
import { parcelasQueSomam, type VisaoDoAno } from "./orcamento.ts";

/** `valor`: a categoria passa a custar X por mês; `ajuste`: mais ou menos X (ou %) sobre o orçado. */
export type TipoSimulacao = "gasto" | "receita" | "ajuste" | "valor" | "corte";
export type FormaSimulacao = "unica" | "parcelada" | "mensal";

export type Simulacao = {
  id: string;
  nome: string;
  tipo: TipoSimulacao;
  categoria_id: string | null;
  forma: FormaSimulacao | null;
  /** Gasto/receita: total (única, parcelada) ou por mês (mensal). Ajuste: por mês, com sinal. Valor: o novo valor por mês. */
  valor_centavos: number | null;
  percentual: number | null;
  parcelas: number | null;
  mes_inicio: string; // YYYY-MM-01
  mes_fim: string | null;
  ativa: boolean;
};

export const COLUNAS_SIMULACAO =
  "id, nome, tipo, categoria_id, forma, valor_centavos, percentual, parcelas, mes_inicio, mes_fim, ativa";

/** Valor de um projeto (ou receita extra) em cada mês em que ele acontece. */
export function mesesDoProjeto(s: Simulacao): { mes: string; centavos: number }[] {
  const inicio = s.mes_inicio.slice(0, 7);
  const valor = Number(s.valor_centavos ?? 0);
  if (s.forma === "unica") return [{ mes: inicio, centavos: valor }];
  if (s.forma === "parcelada") {
    // Centavos que sobram ficam na primeira parcela, como nas compras.
    const n = s.parcelas ?? 1;
    const cada = Math.floor(valor / n);
    return Array.from({ length: n }, (_, i) => ({ mes: somarMeses(inicio, i), centavos: i ? cada : valor - cada * (n - 1) }));
  }
  const r: { mes: string; centavos: number }[] = [];
  const fim = s.mes_fim?.slice(0, 7) ?? inicio;
  for (let m = inicio; m <= fim; m = somarMeses(m, 1)) r.push({ mes: m, centavos: valor });
  return r;
}

/** Categoria onde se orça (folha): valor de cada mês e o piso, o que já aconteceu e não dá para cortar. */
type Folha = { id: string; nome: string; grupo: string; valores: number[]; piso: number[] };
type Estado = { receita: Folha[]; despesa: Folha[]; extras: { tipo: TipoCategoria; grupo: string; valores: number[] }[]; efeitos: EfeitoNaLinha[] };
/** Quanto uma simulação muda uma linha no período (positivo = aumenta o valor). */
type EfeitoNaLinha = { linha: string; grupo: string; tipo: TipoCategoria; id: string; nome: string; valor: number };

/** Divide `total` na proporção dos `pesos`; o arredondamento fica no maior peso. */
function dividir(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((s, p) => s + p, 0);
  if (!soma) return pesos.map((_, i) => (i ? 0 : total));
  const partes = pesos.map((p) => Math.trunc((total * p) / soma));
  partes[pesos.indexOf(Math.max(...pesos))] += total - partes.reduce((s, p) => s + p, 0);
  return partes;
}

export const SEM_CATEGORIA = "projetos-sem-categoria";

function aplicar(base: Estado, simulacoes: Simulacao[], meses: string[], de: string, grupoDe: Map<string, string>, nomeDe: Map<string, string>): Estado {
  const copiar = (f: Folha) => ({ ...f, valores: [...f.valores] });
  const e: Estado = { receita: base.receita.map(copiar), despesa: base.despesa.map(copiar), extras: [], efeitos: [] };
  const alvo = (s: Simulacao) => [...e.receita, ...e.despesa].filter((f) => f.id === s.categoria_id || f.grupo === s.categoria_id);
  const noPeriodo = (s: Simulacao, mes: string) => mes >= de && mes >= s.mes_inicio.slice(0, 7) && mes <= (s.mes_fim ?? s.mes_inicio).slice(0, 7);

  for (const s of simulacoes) {
    if (s.tipo !== "gasto" && s.tipo !== "receita") continue;
    const valores = meses.map(() => 0);
    for (const { mes, centavos } of mesesDoProjeto(s)) if (mes >= de && meses.includes(mes)) valores[meses.indexOf(mes)] += centavos;
    const tipo = s.tipo === "gasto" ? "despesa" : "receita";
    const grupo = (s.categoria_id && grupoDe.get(s.categoria_id)) || SEM_CATEGORIA;
    e.extras.push({ tipo, grupo, valores });
    // No grupo inteiro (ou sem categoria), o projeto é uma linha própria.
    const folha = e[tipo].find((f) => f.id === s.categoria_id);
    e.efeitos.push({ linha: folha?.id ?? s.id, grupo, tipo, id: s.id, nome: s.nome, valor: valores.reduce((a, b) => a + b, 0) });
  }
  /** Aplica a mudança e anota quanto ela alterou em cada linha. */
  const anotar = (s: Simulacao, folhas: Folha[], mudar: () => void) => {
    const total = (f: Folha) => f.valores.reduce((a, b) => a + b, 0);
    const antes = folhas.map(total);
    mudar();
    // Sem nome próprio, a mudança leva o da categoria: o verbo diz o que ela faz.
    const mensal = formatarReais(Number(s.valor_centavos ?? 0)).replace(/,00$/, "");
    const verbo = s.tipo === "corte" ? "Cortar" : (s.percentual ?? s.valor_centavos ?? 0) > 0 ? "Aumentar" : "Reduzir";
    const nome = s.nome === nomeDe.get(s.categoria_id ?? "") ? (s.tipo === "valor" ? `${s.nome} a ${mensal}/mês` : `${verbo} ${s.nome}`) : s.nome;
    folhas.forEach((f, k) => {
      const valor = total(f) - antes[k];
      if (valor) e.efeitos.push({ linha: f.id, grupo: f.grupo, tipo: e.receita.includes(f) ? "receita" : "despesa", id: s.id, nome, valor });
    });
  };
  // Novos valores e ajustes sobre o orçamento, na ordem em que foram criados; cortes por último (valem sobre os ajustes).
  for (const s of simulacoes.filter((x) => (x.tipo === "ajuste" || x.tipo === "valor") && x.categoria_id)) {
    const folhas = alvo(s);
    // Grupo com subcategorias e sem valor nenhum: não há como dividir; o valor fica numa linha própria.
    const vazio = !folhas.some((f) => f.valores.some((v, i) => v && noPeriodo(s, meses[i])));
    if (vazio && folhas.length > 1 && s.percentual == null && Number(s.valor_centavos) > 0) {
      const { grupo } = folhas[0];
      const tipo = e.receita.includes(folhas[0]) ? "receita" : "despesa";
      const valores = meses.map((mes) => (noPeriodo(s, mes) ? Number(s.valor_centavos) : 0));
      e.extras.push({ tipo, grupo, valores });
      e.efeitos.push({ linha: s.id, grupo, tipo, id: s.id, nome: s.nome, valor: valores.reduce((a, b) => a + b, 0) });
      continue;
    }
    if (!folhas.length) continue;
    anotar(s, folhas, () => meses.forEach((mes, i) => {
      if (!noPeriodo(s, mes)) return;
      const valores = folhas.map((f) => f.valores[i]);
      const total = valores.reduce((a, b) => a + b, 0);
      const delta = s.tipo === "valor" ? Number(s.valor_centavos ?? 0) - total : s.percentual != null ? Math.round((total * s.percentual) / 100) : Number(s.valor_centavos ?? 0);
      if (delta >= 0) dividir(delta, total ? valores : folhas.map((f) => f.valores.reduce((a, b) => a + b, 0))).forEach((d, k) => (folhas[k].valores[i] += d));
      else {
        // Só dá para reduzir o que ainda não foi gasto.
        const livres = folhas.map((f) => Math.max(0, f.valores[i] - f.piso[i]));
        const corte = Math.min(-delta, livres.reduce((a, b) => a + b, 0));
        if (corte) dividir(corte, livres).forEach((d, k) => (folhas[k].valores[i] -= d));
      }
    }));
  }
  for (const s of simulacoes.filter((x) => x.tipo === "corte" && x.categoria_id)) {
    const folhas = alvo(s);
    anotar(s, folhas, () => {
      for (const f of folhas) meses.forEach((mes, i) => noPeriodo(s, mes) && (f.valores[i] = Math.min(f.valores[i], f.piso[i])));
    });
  }
  return e;
}

export type Efeito = { id: string; nome: string; valor: number };
/** `efeitos`: as simulações ligadas que mudam a linha; a soma deles é simulado − base. */
/**
 * Quanto a linha custa por mês, em texto: "R$ 1.500/mês" (igual em todos), "R$ 108/mês em 7 meses"
 * (igual, mas só em alguns) ou "média de R$ 6.731/mês" (varia). Vazio quando não há valor.
 */
export function textoPorMes(valores: { mes: string; centavos: number }[]): string {
  const com = valores.filter((v) => v.centavos !== 0);
  if (!com.length) return "";
  const reais = (c: number) => formatarReais(c).replace(/,00$/, "");
  const valor = com[0].centavos;
  if (com.every((v) => v.centavos === valor)) {
    if (com.length === valores.length) return `${reais(valor)}/mês`;
    return com.length === 1 ? `${reais(valor)}, só em ${nomeDoMes(com[0].mes).split(" ")[0]}` : `${reais(valor)}/mês em ${com.length} meses`;
  }
  const media = com.reduce((s, v) => s + v.centavos, 0) / valores.length;
  return `média de ${reais(Math.round(media / 100) * 100)}/mês`;
}

export type LinhaPlano = { id: string; nome: string; base: number; simulado: number; efeitos: Efeito[] };
/** Com `subs`, os efeitos ficam nelas (projeto no grupo inteiro é uma linha própria). */
export type GrupoPlano = LinhaPlano & { cor: string | null; subs: LinhaPlano[] };
export type Par = { base: number; simulado: number };
export type MesDoPlano = { mes: string; receitas: Par; gastos: Par; economia: Par; acumulada: Par };
export type Plano = {
  meses: MesDoPlano[];
  /** Gastos por grupo no período, do maior para o menor; parcelas já feitas à parte. */
  grupos: GrupoPlano[];
  parcelas: number;
  /** As mesmas parcelas por grupo da compra, na ordem da visão do ano. */
  parcelasPorGrupo: { id: string; nome: string; valor: number }[];
  /** Valor por mês no orçamento atual (sem simulações), em texto, por categoria e subcategoria. */
  porMes: Map<string, string>;
  /** Os mesmos valores, mês a mês no período. */
  valores: Map<string, { mes: string; centavos: number }[]>;
  receitas: Par;
  gastos: Par;
  economia: Par;
  /** Meses do ano antes do período: não mudam, mas entram no total do ano. */
  antes: { meses: string[]; economia: number };
  /** Efeito de cada simulação sozinha na economia do período e o que dela cai depois do fim do ano. */
  impactos: Map<string, { economia: number; depois: number }>;
};

/**
 * `visao`: a do ano com os meses à frente como previsto (orçamento variável inteiro).
 * `de`: primeiro mês do período (YYYY-MM); vai até dezembro.
 */
export function planejar(p: { visao: VisaoDoAno; de: string; simulacoes: Simulacao[] }): Plano {
  const { visao, de } = p;
  const meses = visao.meses.map((m) => m.mes);
  const inicio = Math.max(0, meses.findIndex((m) => m >= de));
  const doPeriodo = (xs: number[]) => xs.slice(inicio).reduce((s, x) => s + x, 0);

  const grupoDe = new Map<string, string>();
  const nomeDe = new Map<string, string>();
  const folhasDe = (linhas: VisaoDoAno["despesas"]): Folha[] =>
    linhas.flatMap((g) => {
      grupoDe.set(g.id, g.id);
      nomeDe.set(g.id, g.nome);
      if (!g.subs.length) return [{ id: g.id, nome: g.nome, grupo: g.id, valores: g.valores, piso: g.orcavel?.realizado ?? g.valores }];
      const subs = g.subs.map((s) => {
        grupoDe.set(s.id, g.id);
        nomeDe.set(s.id, s.nome);
        return { id: s.id, nome: s.nome, grupo: g.id, valores: s.valores, piso: s.orcavel?.realizado ?? s.valores };
      });
      // Lançado direto no grupo: já aconteceu, não muda.
      const proprio = g.valores.map((v, i) => v - subs.reduce((t, s) => t + s.valores[i], 0));
      return proprio.some((v) => v) ? [...subs, { id: `${g.id}:direto`, nome: `Direto em ${g.nome}`, grupo: g.id, valores: proprio, piso: proprio }] : subs;
    });
  const base: Estado = { receita: folhasDe(visao.receitas), despesa: folhasDe(visao.despesas), extras: [], efeitos: [] };
  const parcelas = meses.map((_, i) => parcelasQueSomam(visao.parcelas, i));

  const totais = (e: Estado) => {
    const somar = (t: TipoCategoria) =>
      meses.map((_, i) => [...e[t], ...e.extras.filter((x) => x.tipo === t)].reduce((s, f) => s + f.valores[i], 0));
    const receitas = somar("receita");
    const gastos = somar("despesa").map((v, i) => v + parcelas[i]);
    return { receitas, gastos, economia: receitas.map((r, i) => r - gastos[i]) };
  };
  const ativas = p.simulacoes.filter((s) => s.ativa);
  const simulado = aplicar(base, ativas, meses, de, grupoDe, nomeDe);
  const tb = totais(base);
  const ts = totais(simulado);

  const efeitos = simulado.efeitos.filter((x) => x.tipo === "despesa");
  const soma = (xs: { valor: number }[]) => xs.reduce((s, x) => s + x.valor, 0);
  const montarGrupo = (id: string, nome: string, cor: string | null): GrupoPlano => {
    const doGrupo = efeitos.filter((x) => x.grupo === id);
    const linhas = base.despesa
      .filter((f) => f.grupo === id)
      .map((f): LinhaPlano => {
        const seus = doGrupo.filter((x) => x.linha === f.id).map(({ id, nome, valor }) => ({ id, nome, valor }));
        const antes = doPeriodo(f.valores);
        return { id: f.id, nome: f.nome, base: antes, simulado: antes + soma(seus), efeitos: seus };
      });
    // Grupo sem subcategorias é a própria linha.
    const unica = linhas.length === 1 && linhas[0].id === id ? linhas[0] : null;
    const proprios = doGrupo.filter((x) => x.linha === x.id).map((x): LinhaPlano => ({ id: x.id, nome: x.nome, base: 0, simulado: x.valor, efeitos: [] }));
    const total = soma(doGrupo);
    const antes = linhas.reduce((s, l) => s + l.base, 0);
    return {
      id,
      nome,
      cor,
      base: antes,
      simulado: antes + total,
      efeitos: unica?.efeitos ?? [],
      subs: unica ? [] : [...linhas.filter((l) => l.base || l.simulado || l.efeitos.length).sort((a, b) => b.base - a.base), ...proprios],
    };
  };
  const grupos = [...visao.despesas.map((g) => montarGrupo(g.id, g.nome, g.cor)), montarGrupo(SEM_CATEGORIA, "Projetos sem categoria", null)]
    .filter((g) => g.base || g.simulado || g.subs.length)
    .sort((a, b) => b.base - a.base || b.simulado - a.simulado);
  const parcelasPorGrupo = visao.parcelas
    .map((g) => ({ id: g.id, nome: g.nome, valor: doPeriodo(meses.map((_, i) => parcelasQueSomam([g], i))) }))
    .filter((g) => g.valor);

  const valores = new Map(
    [...visao.receitas, ...visao.despesas]
      .flatMap((g) => [g, ...g.subs])
      .map((l) => [l.id, meses.slice(inicio).map((mes, k) => ({ mes, centavos: l.valores[inicio + k] }))]),
  );
  const porMes = new Map([...valores].map(([id, v]) => [id, textoPorMes(v)]));

  let acBase = 0;
  let acSim = 0;
  const linhas = meses.slice(inicio).map((mes, k): MesDoPlano => {
    const i = inicio + k;
    acBase += tb.economia[i];
    acSim += ts.economia[i];
    return {
      mes,
      receitas: { base: tb.receitas[i], simulado: ts.receitas[i] },
      gastos: { base: tb.gastos[i], simulado: ts.gastos[i] },
      economia: { base: tb.economia[i], simulado: ts.economia[i] },
      acumulada: { base: acBase, simulado: acSim },
    };
  });

  const ultimo = meses[meses.length - 1];
  const impactos = new Map(
    p.simulacoes.map((s) => {
      const so = totais(aplicar(base, [s], meses, de, grupoDe, nomeDe));
      const depois =
        s.tipo === "gasto" || s.tipo === "receita"
          ? mesesDoProjeto(s).filter((m) => m.mes > ultimo).reduce((t, m) => t + m.centavos, 0)
          : 0;
      return [s.id, { economia: doPeriodo(so.economia) - doPeriodo(tb.economia), depois }];
    }),
  );
  const antes = { meses: meses.slice(0, inicio), economia: tb.economia.slice(0, inicio).reduce((s, x) => s + x, 0) };
  const par = (x: "receitas" | "gastos" | "economia"): Par => ({ base: doPeriodo(tb[x]), simulado: doPeriodo(ts[x]) });
  return { meses: linhas, grupos, parcelas: doPeriodo(parcelas), parcelasPorGrupo, porMes, valores, receitas: par("receitas"), gastos: par("gastos"), economia: par("economia"), antes, impactos };
}

/**
 * Quanto o novo valor muda por mês: "R$ 200 a menos por mês". Compara com a média do que está orçado
 * entre `inicio` e `fim` (YYYY-MM); vazio se não há mês para comparar.
 */
export function diferencaPorMes(novo: number, valores: { mes: string; centavos: number }[], inicio: string, fim: string): string {
  const periodo = valores.filter((v) => v.mes >= inicio && v.mes <= fim);
  if (!periodo.length) return "";
  const media = periodo.reduce((s, v) => s + v.centavos, 0) / periodo.length;
  const varia = periodo.some((v) => v.centavos !== periodo[0].centavos);
  const d = Math.round(novo - media);
  if (!d) return "Igual ao orçamento atual";
  return `${formatarReais(Math.abs(d)).replace(/,00$/, "")} a ${d > 0 ? "mais" : "menos"} por mês${varia ? ", em média" : ""}`;
}

/** O que vem do formulário, ainda como texto. */
export type EntradaSimulacao = {
  tipo: string;
  nome: string;
  categoriaId: string;
  forma: string;
  valor: string;
  parcelas: string;
  /** Ajuste: "valor" (o novo valor por mês), "reduzir" ou "aumentar"; os dois últimos em "reais" (por mês) ou "percentual". */
  direcao: string;
  unidade: string;
  inicio: string;
  fim: string;
};

/** Confere o formulário e devolve a linha para gravar. */
export function lerSimulacao(e: EntradaSimulacao, categorias: Categoria[]): { erro: string } | Omit<Simulacao, "id" | "ativa"> {
  const tipo = e.tipo;
  if (tipo !== "gasto" && tipo !== "receita" && tipo !== "ajuste" && tipo !== "corte") return { erro: "Escolha o que simular." };
  const categoria = e.categoriaId ? categorias.find((c) => c.id === e.categoriaId) : undefined;
  if (e.categoriaId && !categoria) return { erro: "Categoria não encontrada." };
  const mudaCusto = tipo === "ajuste" || tipo === "corte";
  if (mudaCusto && !categoria) return { erro: "Escolha a categoria." };
  if (tipo === "gasto" && categoria && categoria.tipo !== "despesa") return { erro: "Escolha uma categoria de despesa." };
  if (tipo === "receita" && categoria && categoria.tipo !== "receita") return { erro: "Escolha uma categoria de receita." };
  const nome = (e.nome.replace(/\s+/g, " ").trim() || (mudaCusto ? categoria!.nome : "")).slice(0, 80);
  if (!nome) return { erro: "Dê um nome à simulação." };
  if (!ehMes(e.inicio)) return { erro: "Escolha o mês de início." };

  const linha: Omit<Simulacao, "id" | "ativa"> = {
    nome,
    tipo,
    categoria_id: categoria?.id ?? null,
    forma: null,
    valor_centavos: null,
    percentual: null,
    parcelas: null,
    mes_inicio: `${e.inicio}-01`,
    mes_fim: null,
  };
  const forma = e.forma;
  if (!mudaCusto) {
    if (forma !== "unica" && forma !== "parcelada" && forma !== "mensal") return { erro: "Escolha como o valor se repete." };
    linha.forma = forma;
  }
  if (mudaCusto || forma === "mensal") {
    if (!ehMes(e.fim)) return { erro: "Escolha o último mês." };
    if (e.fim < e.inicio) return { erro: "O último mês vem antes do início." };
    if (e.fim > somarMeses(e.inicio, 59)) return { erro: "O período pode ter até 5 anos." };
    linha.mes_fim = `${e.fim}-01`;
  }
  if (tipo === "corte") return linha;
  const novoValor = tipo === "ajuste" && e.direcao === "valor";
  if (tipo === "ajuste" && !novoValor && e.unidade === "percentual") {
    const n = /^\d{1,4}$/.test(e.valor.replace(/[%\s]/g, "")) ? Number(e.valor.replace(/[%\s]/g, "")) : 0;
    const max = e.direcao === "aumentar" ? 1000 : 100;
    if (!n || n > max) return { erro: `Use uma porcentagem inteira de 1 a ${max}.` };
    linha.percentual = e.direcao === "aumentar" ? n : -n;
    return linha;
  }
  const valor = lerValor(e.valor.trim());
  if (novoValor && valor === 0) return { erro: "Para zerar a categoria, use Cortar." };
  if (!valor) return { erro: "Informe um valor, por exemplo 1.234,56." };
  if (novoValor) return { ...linha, tipo: "valor", valor_centavos: valor };
  linha.valor_centavos = tipo === "ajuste" && e.direcao !== "aumentar" ? -valor : valor;
  if (forma === "parcelada" && !mudaCusto) {
    const n = Number(e.parcelas);
    if (!Number.isInteger(n) || n < 2 || n > 48) return { erro: "Parcelas devem ser de 2 a 48." };
    linha.parcelas = n;
  }
  return linha;
}
