// Sugestão de categoria para o que ainda não foi classificado, pelo que o dono já classificou.
// Nunca grava sozinha: até ser confirmada, a linha continua "sem categoria" em todas as contas.
import { contaNoResultado } from "./lancamentos.ts";
import { chaveDaDescricao } from "./previstos-orcamento.ts";

type Linha = {
  id: string;
  descricao: string;
  valor_centavos: number;
  tipo: string;
  categoria_id?: string | null;
  compra_id?: string | null;
};
export type Classificado = Omit<Linha, "id"> & { categoria_id: string };

/** Fatia mínima das compras com a mesma descrição que precisa estar na categoria sugerida. */
export const CONCORDANCIA = 0.6;

// Descrição só com estas palavras não diz quem recebeu ("Pix enviado"): não serve para sugerir.
const GENERICAS = new Set(
  "pix enviado recebido enviada recebida pagamento pagto compra debito credito cartao conta boleto ted doc transferencia qr code dinamico estatico automatico de do da no na em para via com e a o".split(" "),
);

/** Mesma descrição (fora números e meses), mesmo sinal e tipo (estorno não se mistura com compra). */
function chave(l: Omit<Linha, "id">): string | null {
  const d = chaveDaDescricao(l.descricao);
  if (!d || d.split(" ").every((p) => GENERICAS.has(p))) return null;
  return `${Number(l.valor_centavos) < 0 ? "-" : "+"}|${l.tipo}|${d}`;
}

/**
 * Categoria sugerida (id da linha -> id da categoria): a mais usada na mesma descrição, se tiver
 * pelo menos CONCORDANCIA delas. Compra parcelada conta uma vez só, não uma por parcela.
 */
export function sugerirCategorias(linhas: Linha[], classificados: Classificado[]): Map<string, string> {
  const usos = new Map<string, Map<string, number>>();
  const compras = new Set<string>();
  for (const c of classificados) {
    if (!contaNoResultado(c)) continue;
    const k = chave(c);
    if (!k) continue;
    if (c.compra_id) {
      if (compras.has(c.compra_id)) continue;
      compras.add(c.compra_id);
    }
    const m = usos.get(k) ?? new Map<string, number>();
    m.set(c.categoria_id, (m.get(c.categoria_id) ?? 0) + 1);
    usos.set(k, m);
  }
  const r = new Map<string, string>();
  for (const l of linhas) {
    if (l.categoria_id || !contaNoResultado(l)) continue;
    const m = usos.get(chave(l) ?? "");
    if (!m) continue;
    const total = [...m.values()].reduce((s, n) => s + n, 0);
    const [categoria, n] = [...m].sort((a, b) => b[1] - a[1])[0];
    if (n / total >= CONCORDANCIA) r.set(l.id, categoria);
  }
  return r;
}
