// Conferência da fatura fechada com o total informado pelo banco (regras em src/lib/conferencia.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { CartaoPainel } from "@/components/comum";
import { conferirParcelas, ehDiferenca } from "@/lib/conferencia";
import { buscarTudo } from "@/lib/contas";
import { formatarReais } from "@/lib/dinheiro";
import type { ParcelaConhecida } from "@/lib/parcelas-previstas";
import { carregarPrevistas } from "@/lib/parcelas-previstas-dados";
import { cn } from "@/lib/utils";

type Linha = ParcelaConhecida & { pluggy_transaction_id: string | null };

/** `titularId`: a fatura do banco é a do titular, com os adicionais. Só para fatura já fechada. */
export async function ConferenciaComBanco({
  supabase,
  titularId,
  mes,
  hoje,
}: {
  supabase: SupabaseClient;
  titularId: string;
  mes: string;
  hoje: string;
}) {
  const [oficialR, cartoesR] = await Promise.all([
    supabase.from("faturas_banco").select("total_centavos").eq("cartao_id", titularId).eq("mes", `${mes}-01`).maybeSingle(),
    supabase.from("cartoes").select("id, dia_fechamento, dia_vencimento").or(`id.eq.${titularId},titular_id.eq.${titularId}`),
  ]);
  const cartoes = new Map(
    ((cartoesR.data ?? []) as { id: string; dia_fechamento: number; dia_vencimento: number }[]).map((c) => [
      c.id,
      { diaFechamento: c.dia_fechamento, diaVencimento: c.dia_vencimento },
    ]),
  );
  const ids = [...cartoes.keys()];
  const colunas =
    "id, compra_id, cartao_id, descricao, data, parcela_numero, parcela_total, valor_centavos, vencimento_fatura, pluggy_transaction_id";
  const [daFatura, parcelas] = await Promise.all([
    buscarTudo<Linha>((de, ate) =>
      supabase.from("lancamentos").select(colunas).in("cartao_id", ids).eq("mes_caixa", `${mes}-01`).order("id").range(de, ate),
    ),
    buscarTudo<Linha>((de, ate) =>
      supabase
        .from("lancamentos")
        .select(colunas)
        .in("cartao_id", ids)
        .not("compra_id", "is", null)
        .lte("mes_caixa", `${mes}-01`)
        .order("id")
        .range(de, ate),
    ),
  ]);
  const lancado = -daFatura
    .filter((l) => !ehDiferenca(l.pluggy_transaction_id))
    .reduce((s, l) => s + Number(l.valor_centavos), 0);

  if (!oficialR.data) {
    const previstas = (await carregarPrevistas(supabase, hoje)).filter(
      (p) => ids.includes(p.cartao_id) && p.vencimento.startsWith(mes),
    );
    const previsto = previstas.reduce((s, p) => s - p.valor_centavos, 0);
    return (
      <CartaoPainel titulo="Conferência com o banco">
        <p className="text-sm text-muted-foreground">A fatura fechou, mas o banco ainda não informou o total oficial.</p>
        {previstas.length > 0 && (
          <dl className="mt-3 space-y-1.5 text-sm">
            <Valor nome="Já lançado" valor={lancado} />
            <Valor nome={`Parcelas previstas que ainda não chegaram (${previstas.length})`} valor={previsto} />
            <Valor nome="Total esperado" valor={lancado + previsto} forte />
          </dl>
        )}
      </CartaoPainel>
    );
  }

  const oficial = Number(oficialR.data.total_centavos);
  const diferenca = oficial - lancado;
  const c = conferirParcelas(parcelas, cartoes, mes);
  return (
    <CartaoPainel titulo="Conferência com o banco">
      <p className={cn("text-sm font-semibold", diferenca ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400")}>
        {diferenca ? `Diferença de ${formatarReais(Math.abs(diferenca))}` : "Confere com o banco"}
      </p>
      <dl className="mt-3 space-y-1.5 text-sm">
        <Valor nome="Total informado pelo banco" valor={oficial} />
        <Valor nome="Soma dos lançamentos" valor={lancado} />
        {diferenca !== 0 && <Valor nome={diferenca > 0 ? "Falta lançar" : "Lançado a mais"} valor={Math.abs(diferenca)} forte />}
      </dl>
      {c.previstas > 0 && (
        <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
          Chegaram {c.chegaram} das {c.previstas} parcelas previstas.
        </p>
      )}
      <Lista titulo="Previstas que não chegaram" itens={c.faltaram.map((p) => [p.id, `${p.descricao} ${p.numero}/${p.total}`, formatarReais(-p.valor_centavos)])} />
      <Lista
        titulo="Chegaram com outro valor"
        itens={c.outroValor.map(({ prevista: p, real }) => [
          p.id,
          `${p.descricao} ${p.numero}/${p.total}`,
          `${formatarReais(-p.valor_centavos)} → ${formatarReais(-Number(real.valor_centavos))}`,
        ])}
      />
      <Lista
        titulo="Chegaram sem estar previstas"
        itens={c.naoPrevistas.map((l) => [l.id, `${l.descricao} ${l.parcela_numero}/${l.parcela_total}`, formatarReais(-Number(l.valor_centavos))])}
      />
    </CartaoPainel>
  );
}

function Valor({ nome, valor, forte }: { nome: string; valor: number; forte?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3", forte && "border-t border-border pt-1.5 font-semibold")}>
      <dt className={forte ? "" : "text-muted-foreground"}>{nome}</dt>
      <dd className="shrink-0 tabular-nums">{formatarReais(valor)}</dd>
    </div>
  );
}

function Lista({ titulo, itens }: { titulo: string; itens: [id: string, nome: string, valor: string][] }) {
  if (!itens.length) return null;
  return (
    <div className="mt-3">
      <p className="text-xs font-semibold">
        {titulo} ({itens.length})
      </p>
      <ul className="mt-1 space-y-1">
        {itens.map(([id, nome, valor]) => (
          <li key={id} className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
            <span className="truncate">{nome}</span>
            <span className="shrink-0 tabular-nums">{valor}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
