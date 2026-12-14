// Saldos das contas e evolução diária. As contas somam o saldo inicial com os lançamentos
// até a data (regime de caixa: a data do lançamento na conta é quando o dinheiro mexeu).
import type { SupabaseClient } from "@supabase/supabase-js";

export type ContaComSaldo = { id: string; nome: string; tipo: string; saldo: number };
export type Movimento = { conta_id: string; data: string; valor_centavos: number };
export type PontoDeSaldo = { data: string; saldo: number };

const PAGINA = 1000; // o Supabase devolve no máximo 1000 linhas por consulta

/** Lê todas as linhas de uma consulta, página por página (sem isso, passa de 1000 e corta). */
export async function buscarTudo<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const tudo: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1);
    if (error) throw new Error(error.message);
    tudo.push(...(data ?? []));
    if (!data || data.length < PAGINA) return tudo;
  }
}

/** Contas ativas com saldo na data `ate` e os movimentos usados no cálculo. */
export async function carregarContas(supabase: SupabaseClient, ate: string) {
  const [contasR, movimentos] = await Promise.all([
    supabase.from("contas").select("id, nome, tipo, saldo_inicial_centavos").eq("ativa", true).order("nome"),
    buscarTudo<Movimento>((de, fim) =>
      supabase
        .from("lancamentos")
        .select("conta_id, data, valor_centavos")
        .not("conta_id", "is", null)
        .lte("data", ate)
        .order("id")
        .range(de, fim),
    ),
  ]);
  if (contasR.error) throw new Error(contasR.error.message);
  const contas = (contasR.data ?? []) as { id: string; nome: string; tipo: string; saldo_inicial_centavos: number }[];
  return {
    contas: saldosNaData(contas, movimentos, ate),
    saldoInicialTotal: contas.reduce((s, c) => s + Number(c.saldo_inicial_centavos), 0),
    movimentos: movimentos.filter((m) => contas.some((c) => c.id === m.conta_id)),
  };
}

export function saldosNaData(
  contas: { id: string; nome: string; tipo: string; saldo_inicial_centavos: number }[],
  movimentos: Movimento[],
  ate: string,
): ContaComSaldo[] {
  const soma = new Map<string, number>();
  for (const m of movimentos) {
    if (m.data > ate) continue;
    soma.set(m.conta_id, (soma.get(m.conta_id) ?? 0) + Number(m.valor_centavos));
  }
  return contas.map((c) => ({
    id: c.id,
    nome: c.nome,
    tipo: c.tipo,
    saldo: Number(c.saldo_inicial_centavos) + (soma.get(c.id) ?? 0),
  }));
}

/**
 * Saldo somado das contas no fim de cada dia, de `inicio` até `fim` (inclusive).
 * `saldoInicialTotal` é a soma dos saldos iniciais; movimentos antes de `inicio` entram no ponto de partida.
 */
export function serieDeSaldo(
  saldoInicialTotal: number,
  movimentos: Pick<Movimento, "data" | "valor_centavos">[],
  inicio: string,
  fim: string,
): PontoDeSaldo[] {
  let saldo = saldoInicialTotal;
  const porDia = new Map<string, number>();
  for (const m of movimentos) {
    const v = Number(m.valor_centavos);
    if (m.data < inicio) saldo += v;
    else if (m.data <= fim) porDia.set(m.data, (porDia.get(m.data) ?? 0) + v);
  }
  const pontos: PontoDeSaldo[] = [];
  for (let d = inicio; d <= fim; d = proximoDia(d)) {
    saldo += porDia.get(d) ?? 0;
    pontos.push({ data: d, saldo });
  }
  return pontos;
}

export function proximoDia(data: string): string {
  const d = new Date(`${data}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Último dia do mês "YYYY-MM" -> "YYYY-MM-DD". */
export function fimDoMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}
