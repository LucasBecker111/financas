// "O mês seguinte está coberto?" e "A pagar" (vieram da tela Mês).
import Link from "next/link";
import { CheckIcon, CreditCardIcon, LockIcon, TriangleAlertIcon } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dataBr, hoje, mesDe, nomeDoMes, somarMeses } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";
import { buscarTudo, carregarContas } from "@/lib/contas";
import { COLUNAS_FATURA, comSituacao, type FaturaLinha } from "@/lib/faturas";
import { COLUNAS_CATEGORIA, type Categoria } from "@/lib/categorias";
import { orcadoPorMes, type Orc } from "@/lib/orcamento";
import { cobertura, comprometidoNoMes, restanteDoMes, visaoDoMes, type LancMes } from "@/lib/mes";
import { Mensagens } from "@/components/comum";
import { cn } from "@/lib/utils";

const COLUNAS =
  "id, descricao, valor_centavos, mes_caixa, data, tipo, categoria_id, cartao_id, conta_id, compra_id, parcela_numero, parcela_total";

const maiuscula = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

function fimDe(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  return `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

export async function CoberturaEAPagar({ supabase }: { supabase: SupabaseClient }) {
  const dataHoje = hoje();
  const mesAtual = mesDe(dataHoje);
  const proximo = somarMeses(mesAtual, 1);

  const dados = await Promise.all([
    buscarTudo<LancMes>((i, f) =>
      supabase
        .from("lancamentos")
        .select(COLUNAS)
        .in("mes_caixa", [`${mesAtual}-01`, `${proximo}-01`])
        .order("id")
        .range(i, f),
    ),
    supabase.from("categorias").select(COLUNAS_CATEGORIA),
    supabase.from("orcamentos").select("categoria_id, mes, valor_centavos").in("mes", [`${mesAtual}-01`, `${proximo}-01`]),
    carregarContas(supabase, dataHoje),
    supabase.from("faturas").select(COLUNAS_FATURA).gte("vencimento", `${mesAtual}-01`).order("vencimento"),
  ]).catch((e: Error) => e);
  if (dados instanceof Error) return <Mensagens erro={`Não consegui calcular a cobertura: ${dados.message}`} />;
  const [lancamentos, catR, orcR, { contas }, faturasR] = dados;
  if (catR.error) return <Mensagens erro={`Não consegui ler as categorias: ${catR.error.message}`} />;

  const categorias = (catR.data ?? []) as Categoria[];
  const orcados = orcadoPorMes((orcR.data ?? []) as Orc[]);
  const visao = (mes: string) =>
    visaoDoMes({ mes, categorias, lancamentos, orcado: orcados.get(mes) ?? new Map(), meta: 0 });
  const atual = visao(mesAtual);
  const seguinte = visao(proximo);

  const faturas = ((faturasR.data ?? []) as FaturaLinha[]).map((f) => comSituacao(f, dataHoje));
  const devido = (f: (typeof faturas)[number]) => (f.situacao === "aberta" ? f.devidoCentavos : f.faltaCentavos);
  const faltaFaturasMesAtual = faturas
    .filter((f) => f.vencimento.startsWith(mesAtual) && f.vencimento >= dataHoje && f.situacao !== "paga")
    .reduce((s, f) => s + devido(f), 0);

  const resto = restanteDoMes(atual);
  const saldoHoje = contas.reduce((s, c) => s + c.saldo, 0);
  const saldoFim = saldoHoje + resto.receitas - resto.fixos - faltaFaturasMesAtual;
  const saidas = comprometidoNoMes(seguinte);
  const cob = cobertura(saldoFim, saidas);

  const aPagar = [
    ...faturas
      .filter((f) => f.situacao !== "paga" && devido(f) > 0)
      .slice(0, 5)
      .map((f) => ({
        chave: `${f.cartao_id}${f.vencimento}`,
        nome: `Fatura ${f.cartao_nome}`,
        detalhe: `vence ${dataBr(f.vencimento)}${f.situacao === "aberta" ? " · aberta" : ""}`,
        valor: devido(f),
        href: `/faturas/${f.cartao_id}/${f.vencimento}`,
        cartao: true,
      })),
    ...atual.fixos.grupos.flatMap((g) =>
      g.subs
        .filter((s) => s.previsto > s.consumido)
        .map((s) => ({
          chave: s.id,
          nome: s.nome,
          detalhe: `fixo de ${nomeDoMes(mesAtual)}`,
          valor: s.previsto - s.consumido,
          href: `/orcamento/mes?mes=${mesAtual}`,
          cartao: false,
        })),
    ),
  ];
  const totalAPagar = aPagar.reduce((s, x) => s + x.valor, 0);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <section className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-sm">
        <p className="font-semibold">{maiuscula(nomeDoMes(proximo))} está coberto?</p>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Saldo previsto em {dataBr(fimDe(mesAtual))}</dt>
            <dd className="font-semibold tabular-nums">{formatarReais(saldoFim)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Saídas já comprometidas de {nomeDoMes(proximo)}</dt>
            <dd className="font-semibold tabular-nums">{formatarReais(saidas)}</dd>
          </div>
        </dl>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full", cob.coberto ? "bg-emerald-600" : "bg-rose-500")}
            style={{ width: `${Math.min(100, cob.percentual ?? 100)}%` }}
          />
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
              cob.coberto
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                : "bg-rose-500/10 text-rose-600 dark:text-rose-400",
            )}
          >
            {cob.coberto ? <CheckIcon className="size-3.5" /> : <TriangleAlertIcon className="size-3.5" />}
            {cob.coberto ? "Sobra" : "Falta"} {formatarReais(Math.abs(cob.sobra))}
          </span>
          {cob.percentual != null && <span className="text-xs text-muted-foreground">{cob.percentual}% coberto</span>}
        </div>
        <p className="mt-auto pt-4 text-[11px] text-muted-foreground">
          Saldo das contas hoje + receitas que faltam − fixos que faltam − faturas a pagar ainda neste mês, contra fixos,
          compras, parcelas e gastos que já caem em {nomeDoMes(proximo)}. Não conta as receitas de {nomeDoMes(proximo)}.
        </p>
      </section>

      <section className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-semibold">A pagar</p>
          <p className="text-xl font-bold tabular-nums">{formatarReais(totalAPagar)}</p>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">Faturas em aberto e fixos que faltam em {nomeDoMes(mesAtual)}</p>
        {aPagar.length ? (
          <ul className="mt-2">
            {aPagar.map((x) => (
              <li key={x.chave}>
                <Link href={x.href} className="flex items-center gap-3 rounded-lg px-1 py-2 transition-colors hover:bg-muted">
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-full",
                      x.cartao ? "bg-primary/10 text-primary" : "bg-amber-500/10 text-amber-600",
                    )}
                  >
                    {x.cartao ? <CreditCardIcon className="size-4" /> : <LockIcon className="size-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{x.nome}</span>
                    <span className="block text-xs text-muted-foreground">{x.detalhe}</span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{formatarReais(x.valor)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">Nada a pagar por enquanto.</p>
        )}
      </section>
    </div>
  );
}
