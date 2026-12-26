// Parcelas futuras previstas. O banco (Pluggy) só manda as parcelas já lançadas em fatura;
// as que faltam são projetadas aqui, uma por fatura seguinte, com o valor da última parcela
// conhecida. Quando a parcela real chega na sincronização, ela passa a ser a "última
// conhecida" e a previsão daquele número some sozinha. Nada disso é gravado no banco.
import { faturaComVencimentoEm, faturaDaCompra, type Cartao } from "./fatura.ts";
import { somarMeses } from "./datas.ts";

export type ParcelaConhecida = {
  id: string;
  compra_id: string | null;
  cartao_id: string | null;
  descricao: string;
  data: string;
  parcela_numero: number | null;
  parcela_total: number | null;
  valor_centavos: number;
  vencimento_fatura: string | null;
  categoria_id?: string | null;
};

export type ParcelaPrevista = {
  id: string; // "prevista:<compra>:<n>"
  compra_id: string;
  cartao_id: string;
  descricao: string;
  data: string; // data da compra
  numero: number;
  total: number;
  valor_centavos: number; // negativo
  vencimento: string; // YYYY-MM-DD
  mes_caixa: string; // YYYY-MM-01
  categoria_id: string | null;
};

/**
 * Série de parcelas: cartão + descrição + nº de parcelas + mês em que a série começou
 * (vencimento da parcela − número). Alguns bancos mandam cada parcela com data própria
 * (ex.: anuidade), o que separaria a mesma série em várias compras.
 */
export function serie(
  l: Pick<ParcelaConhecida, "cartao_id" | "descricao" | "parcela_numero" | "parcela_total" | "vencimento_fatura">,
): string {
  const inicio = somarMeses(l.vencimento_fatura!.slice(0, 7), -l.parcela_numero!);
  const desc = l.descricao.toUpperCase().replace(/\s+/g, " ").trim();
  return `${l.cartao_id}|${desc}|${l.parcela_total}|${inicio}`;
}

/**
 * Primeira fatura ("YYYY-MM") que ainda recebe parcelas previstas. A que acabou de fechar continua
 * recebendo até o banco publicar a fatura oficial (`publicadas`: meses já informados). Sem essa
 * informação do cartão, até o vencimento.
 */
export function primeiraFaturaPrevista(hoje: string, cartao: Cartao, publicadas: Set<string> | null): string {
  const aberta = faturaDaCompra(hoje, cartao).mesCaixa;
  const fechada = faturaComVencimentoEm(somarMeses(aberta, -1), cartao);
  const oficialChegou = publicadas?.size ? publicadas.has(fechada.mesCaixa) : hoje > fechada.vencimento;
  return oficialChegou ? aberta : fechada.mesCaixa;
}

/**
 * Parcelas que faltam de cada série, nas faturas seguintes à última conhecida.
 * `aPartirDe` ("YYYY-MM"): só prevê faturas desse mês em diante (ver
 * primeiraFaturaPrevista); parcela que não veio numa fatura já publicada não existiu.
 * Mesmo número de parcela duas vezes na série = compras diferentes na mesma loja: prevê as duas.
 */
export function parcelasPrevistas(
  lancamentos: ParcelaConhecida[],
  cartoes: Map<string, Cartao>,
  aPartirDe?: string,
): ParcelaPrevista[] {
  const ultimas = new Map<string, ParcelaConhecida[]>();
  for (const l of lancamentos) {
    if (!l.compra_id || !l.cartao_id || !l.parcela_numero || !l.parcela_total || !l.vencimento_fatura) continue;
    const chave = serie(l);
    const atual = ultimas.get(chave)?.[0].parcela_numero ?? 0;
    if (l.parcela_numero > atual) ultimas.set(chave, [l]);
    else if (l.parcela_numero === atual) ultimas.get(chave)!.push(l);
  }

  const previstas: ParcelaPrevista[] = [];
  for (const l of [...ultimas.values()].flat()) {
    const compra = l.compra_id!;
    const cartao = cartoes.get(l.cartao_id!);
    if (!cartao) continue;
    const n = l.parcela_numero!;
    const total = l.parcela_total!;
    const mesBase = l.vencimento_fatura!.slice(0, 7);
    for (let k = n + 1; k <= total; k++) {
      const f = faturaComVencimentoEm(somarMeses(mesBase, k - n), cartao);
      if (aPartirDe && f.mesCaixa < aPartirDe) continue;
      previstas.push({
        id: `prevista:${compra}:${k}`,
        compra_id: compra,
        cartao_id: l.cartao_id!,
        descricao: l.descricao,
        data: l.data,
        numero: k,
        total,
        valor_centavos: Number(l.valor_centavos),
        vencimento: f.vencimento,
        mes_caixa: `${f.mesCaixa}-01`,
        categoria_id: l.categoria_id ?? null,
      });
    }
  }
  return previstas.sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.descricao.localeCompare(b.descricao));
}

/** Diferença de valor entre parcelas da mesma compra (arredondamento da divisão), em centavos. */
const ARREDONDAMENTO = 5;

/**
 * Parcelas sem categoria que herdam a de outra parcela da mesma série e do mesmo valor, quando o
 * `compra_id` não as liga (banco que manda cada parcela com uma data, ex.: anuidade). Vale a de
 * maior número já classificada; se duas compras iguais têm categorias diferentes, não escolhe.
 * Devolve categoria -> ids a preencher.
 */
export function categoriasDaSerie(parcelas: ParcelaConhecida[]): Map<string, string[]> {
  const series = new Map<string, ParcelaConhecida[]>();
  for (const p of parcelas) {
    if (!p.cartao_id || !p.parcela_numero || !p.parcela_total || !p.vencimento_fatura) continue;
    series.set(serie(p), [...(series.get(serie(p)) ?? []), p]);
  }
  const r = new Map<string, string[]>();
  for (const grupo of series.values()) {
    for (const p of grupo) {
      if (p.categoria_id) continue;
      const irmas = grupo.filter(
        (o) =>
          o.parcela_numero !== p.parcela_numero &&
          Math.abs(Number(o.valor_centavos) - Number(p.valor_centavos)) <= ARREDONDAMENTO,
      );
      const numero = Math.max(0, ...irmas.filter((o) => o.categoria_id).map((o) => o.parcela_numero!));
      const categorias = new Set(irmas.filter((o) => o.parcela_numero === numero).map((o) => o.categoria_id ?? null));
      const [categoria] = categorias;
      if (categorias.size === 1 && categoria) r.set(categoria, [...(r.get(categoria) ?? []), p.id]);
    }
  }
  return r;
}

/** Soma das parcelas previstas por mês de vencimento ("YYYY-MM" -> centavos positivos). */
export function previstoPorMes(previstas: ParcelaPrevista[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of previstas) {
    const mes = p.vencimento.slice(0, 7);
    m.set(mes, (m.get(mes) ?? 0) - p.valor_centavos);
  }
  return m;
}
