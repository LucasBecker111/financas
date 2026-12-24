// "Como o mês deve fechar" e "A pagar" do mês escolhido (do mês atual em diante).
import Link from "next/link";
import { CreditCardIcon, LockIcon } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dataBr, hoje, mesDe, nomeDoMes, somarMeses } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";
import { buscarTudo, carregarContas } from "@/lib/contas";
import { COLUNAS_FATURA, comPrevistas, comSituacaoGrupo, type FaturaLinha } from "@/lib/faturas";
import { COLUNAS_CATEGORIA, type Categoria } from "@/lib/categorias";
import { orcadoPorMes, type Orc } from "@/lib/orcamento";
import { comprometidoNoMes, previsaoDeSaldo, restanteDoMes, visaoDoMes, type LancMes } from "@/lib/mes";
import { carregarPrevistas } from "@/lib/parcelas-previstas-dados";
import { Mensagens } from "@/components/comum";
import { cn } from "@/lib/utils";

const COLUNAS =
  "id, descricao, valor_centavos, mes_caixa, data, tipo, categoria_id, cartao_id, conta_id, compra_id, parcela_numero, parcela_total";

/** `mes`: do mês atual em diante (mês passado não tem o que prever). */
export async function PrevisaoEAPagar({ supabase, mes }: { supabase: SupabaseClient; mes: string }) {
  const dataHoje = hoje();
  const mesAtual = mesDe(dataHoje);
  // O saldo de um mês futuro depende de como fecham os meses até ele.
  const meses: string[] = [];
  for (let m = mesAtual; m <= mes; m = somarMeses(m, 1)) meses.push(m);
  const [de, ate] = [`${mesAtual}-01`, `${mes}-01`];

  const dados = await Promise.all([
    buscarTudo<LancMes>((i, f) =>
      supabase.from("lancamentos").select(COLUNAS).gte("mes_caixa", de).lte("mes_caixa", ate).order("id").range(i, f),
    ),
    supabase.from("categorias").select(COLUNAS_CATEGORIA),
    buscarTudo<Orc>((i, f) =>
      supabase.from("orcamentos").select("categoria_id, mes, valor_centavos").gte("mes", de).lte("mes", ate).order("id").range(i, f),
    ),
    supabase.from("metas").select("mes, economia_centavos").gte("mes", de).lte("mes", ate),
    carregarContas(supabase, dataHoje),
    supabase.from("faturas").select(COLUNAS_FATURA).order("vencimento"),
    carregarPrevistas(supabase, dataHoje),
  ]).catch((e: Error) => e);
  if (dados instanceof Error) return <Mensagens erro={`Não consegui calcular a previsão: ${dados.message}`} />;
  const [gravados, catR, orcamentos, metasR, { contas }, faturasR, previstas] = dados;
  const falha = catR.error ?? metasR.error ?? faturasR.error;
  if (falha) return <Mensagens erro={`Não consegui calcular a previsão: ${falha.message}`} />;

  // Parcelas que o banco ainda não lançou também saem no mês (como nas telas Mês e Lançamentos).
  const lancamentos: LancMes[] = [...gravados, ...previstas.map((p) => ({ ...p, tipo: "normal", conta_id: null }))];
  const categorias = (catR.data ?? []) as Categoria[];
  const orcados = orcadoPorMes(orcamentos);
  const metas = new Map(((metasR.data ?? []) as { mes: string; economia_centavos: number }[]).map((m) => [m.mes.slice(0, 7), Number(m.economia_centavos)]));
  const visoes = new Map(
    meses.map((m) => [m, visaoDoMes({ mes: m, categorias, lancamentos, orcado: orcados.get(m) ?? new Map(), meta: metas.get(m) ?? 0 })]),
  );

  // A pagar no mês: faturas que vencem nele (no mês atual, também as atrasadas) e fixos que faltam.
  const faturas = comSituacaoGrupo(comPrevistas((faturasR.data ?? []) as FaturaLinha[], previstas), dataHoje);
  const aPagarEm = (m: string) => [
    ...faturas
      .filter((f) => f.situacao !== "paga" && (f.vencimento.startsWith(m) || (m === mesAtual && f.vencimento < de)))
      .map((f) => ({
        chave: `${f.cartao_id}${f.vencimento}`,
        nome: `Fatura ${f.cartao_nome}`,
        detalhe: `vence ${dataBr(f.vencimento)}${f.situacao === "aberta" ? " · aberta" : f.situacao === "atrasada" ? " · atrasada" : ""}`,
        valor: f.situacao === "aberta" ? f.devidoCentavos : f.faltaCentavos,
        // Aberta: a tela Faturas mostra também as parcelas previstas; o detalhe, só o que o banco lançou.
        href: f.situacao === "aberta" ? `/faturas?cartao=${f.cartao_id}&mes=${m}` : `/faturas/${f.cartao_id}/${f.vencimento}`,
        cartao: true,
      })),
    ...visoes.get(m)!.fixos.grupos.flatMap((g) =>
      g.subs.map((s) => ({
        chave: s.id,
        nome: s.nome,
        detalhe: "fixo previsto",
        valor: s.reservado - s.consumido,
        href: `/orcamento/mes?mes=${m}`,
        cartao: false,
      })),
    ),
  ].filter((x) => x.valor > 0);

  // Mês atual: do saldo de hoje, só o que falta. Lançamento na conta com data futura ainda não está no saldo.
  const agendados = gravados.filter((l) => l.conta_id && l.data > dataHoje && l.mes_caixa === de).map((l) => Number(l.valor_centavos));
  const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
  const previsoes = previsaoDeSaldo(
    soma(contas.map((c) => c.saldo)),
    meses.map((m) => {
      const v = visoes.get(m)!;
      return m === mesAtual
        ? {
            receitas: restanteDoMes(v).receitas + soma(agendados.filter((x) => x > 0)),
            saidas: soma(aPagarEm(m).map((x) => x.valor)) - soma(agendados.filter((x) => x < 0)),
            meta: v.metaAporte,
          }
        : { receitas: v.receitas, saidas: comprometidoNoMes(v), meta: v.metaAporte };
    }),
  );
  const p = previsoes[previsoes.length - 1];
  const anterior = previsoes[previsoes.length - 2];
  const doAtual = mes === mesAtual;
  const semOrcamento = meses.filter((m) => m !== mesAtual && !orcados.get(m)?.size);
  const aPagar = aPagarEm(mes);
  const totalAPagar = soma(aPagar.map((x) => x.valor));

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <section className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-sm">
        <p className="font-semibold">Como {nomeDoMes(mes)} deve fechar</p>
        <dl className="mt-4 space-y-2 text-sm">
          <Conta rotulo={doAtual ? "Saldo das contas hoje" : "Saldo previsto no começo do mês"} valor={p.inicio} />
          <Conta rotulo={doAtual ? "+ Receitas que faltam" : "+ Receitas previstas"} valor={p.receitas} />
          <Conta rotulo={doAtual ? "− Contas e faturas que faltam" : "− Saídas já comprometidas"} valor={p.saidas} />
          {p.aporte > 0 && (
            <>
              <Conta rotulo="= Saldo antes do aporte" valor={p.antesDoAporte} total />
              <Conta rotulo={doAtual ? "− Aporte (se ainda não fez)" : "− Aporte"} valor={p.aporte} />
            </>
          )}
        </dl>
        {anterior && anterior.cobrir > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            Começa em zero: {nomeDoMes(meses[meses.length - 2])} deve fechar em {formatarReais(anterior.fim)}, coberto com a reserva.
          </p>
        )}
        <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-border pt-3">
          <p className="text-sm font-semibold">Saldo previsto no fim do mês</p>
          <p className={cn("text-xl font-bold tabular-nums", p.fim < 0 ? "text-rose-500" : "text-emerald-600 dark:text-emerald-400")}>
            {formatarReais(p.fim)}
          </p>
        </div>
        {p.cobrir > 0 ? (
          <p className="mt-1 text-xs text-muted-foreground">
            A cobrir com a reserva{p.meta > 0 && ` · sem o aporte de ${formatarReais(p.meta)}`}
          </p>
        ) : (
          p.aporte < p.meta && (
            <p className="mt-1 text-xs text-muted-foreground">
              O que sobra não chega à meta de aporte de {formatarReais(p.meta)}
            </p>
          )
        )}
        {semOrcamento.length > 0 && (
          <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">
            Sem orçamento em {nomeDoMes(semOrcamento[0])}
            {semOrcamento.length > 1 && ` e em mais ${semOrcamento.length - 1}`}: faltam receitas e fixos nesta conta.
          </p>
        )}
        <p className="mt-auto pt-4 text-[11px] text-muted-foreground">
          Saídas = compras e parcelas das faturas do mês (as previstas também), gastos lançados e fixos do orçamento. Os
          gastos variáveis que você ainda vai fazer não entram.
        </p>
      </section>

      <section className="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-semibold">A pagar</p>
          <p className="text-xl font-bold tabular-nums">{formatarReais(totalAPagar)}</p>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Faturas que vencem em {nomeDoMes(mes)} (com as parcelas previstas) e fixos que faltam
        </p>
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
          <p className="mt-4 text-sm text-muted-foreground">Nada a pagar em {nomeDoMes(mes)}.</p>
        )}
      </section>
    </div>
  );
}

function Conta({ rotulo, valor, total }: { rotulo: string; valor: number; total?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-3", total && "border-t border-border/60 pt-2")}>
      <dt className={total ? "font-medium" : "text-muted-foreground"}>{rotulo}</dt>
      <dd className={cn("font-semibold tabular-nums", valor < 0 && "text-rose-500")}>{formatarReais(valor)}</dd>
    </div>
  );
}
