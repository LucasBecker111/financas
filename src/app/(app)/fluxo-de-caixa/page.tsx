// Fluxo de caixa: saldo das contas, evolução no mês e cartões. Formato adaptado do painel do Securo (AGPL-3.0):
// pages/dashboard.tsx (visão geral, fluxo de saldo) e components/dashboard-widgets.tsx (cartões) —
// ver THIRD_PARTY_NOTICES.md.
import { Suspense } from "react";
import Link from "next/link";
import { CreditCardIcon, LandmarkIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { dataBr, ehMes, hoje, mesDe, nomeDoMes, somarMeses } from "@/lib/datas";
import { resumo } from "@/lib/lancamentos";
import { buscarTudo, carregarContas, fimDoMes, serieDeSaldo } from "@/lib/contas";
import { COLUNAS_FATURA, comSituacaoGrupo, type FaturaLinha } from "@/lib/faturas";
import { formatarReais } from "@/lib/dinheiro";
import { AvisoConfig } from "../../aviso-config";
import { Cabecalho, CartaoPainel, LinkCartao, Mensagens, SeletorDeMes, Selo, tituloDoMes } from "@/components/comum";
import { cn } from "@/lib/utils";
import { GraficoSaldo } from "../grafico-saldo";
import { PrevisaoEAPagar } from "./previsao";

export default function FluxoDeCaixa(props: PageProps<"/fluxo-de-caixa">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <Painel searchParams={props.searchParams} />
    </Suspense>
  );
}

const divisoria =
  "relative min-w-0 before:absolute before:-start-2.5 before:top-1.5 before:bottom-1.5 before:hidden before:w-px before:bg-border before:content-[''] @xl:before:block";

async function Painel({ searchParams }: Pick<PageProps<"/fluxo-de-caixa">, "searchParams">) {
  const sp = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const dataHoje = hoje();
  const mesAtual = mesDe(dataHoje);
  const mes = ehMes(sp.mes) ? sp.mes : mesAtual;
  const anterior = somarMeses(mes, -1);
  const inicio = `${mes}-01`;
  const fim = fimDoMes(mes);
  // Saldo: no fim do mês escolhido, ou hoje se o mês ainda não acabou.
  const ate = fim < dataHoje ? fim : dataHoje;

  const dados = await Promise.all([
    carregarContas(supabase, ate),
    buscarTudo<{ tipo: string; valor_centavos: number; mes_caixa: string }>((de, f) =>
      supabase
        .from("lancamentos")
        .select("tipo, valor_centavos, mes_caixa")
        .in("mes_caixa", [`${mes}-01`, `${anterior}-01`])
        .order("id")
        .range(de, f),
    ),
    supabase.from("faturas").select(COLUNAS_FATURA).order("vencimento"),
  ]).catch((e: Error) => e);
  if (dados instanceof Error) {
    return <Mensagens erro={`Não consegui ler o banco: ${dados.message}. Já rodou os SQL de supabase/migrations?`} />;
  }
  const [{ contas, saldoInicialTotal, movimentos }, doisMeses, faturasR] = dados;

  const totalContas = contas.reduce((s, c) => s + c.saldo, 0);
  const doMes = resumo(doisMeses.filter((l) => l.mes_caixa === `${mes}-01`));
  const doAnterior = resumo(doisMeses.filter((l) => l.mes_caixa === `${anterior}-01`));
  const poupanca = doMes.entradas > 0 ? doMes.resultado / doMes.entradas : null;
  const serie = inicio <= ate ? serieDeSaldo(saldoInicialTotal, movimentos, inicio, ate) : [];
  const variacao = serie.length ? serie[serie.length - 1].saldo - serie[0].saldo : 0;

  const faturas = comSituacaoGrupo((faturasR.data ?? []) as FaturaLinha[], dataHoje);
  const cartoes = resumoDosCartoes(faturas);
  const devido = cartoes.reduce((s, c) => s + c.devido, 0);

  return (
    <>
      <Cabecalho
        secao="Fluxo de caixa"
        titulo={tituloDoMes(mes)}
        acao={<SeletorDeMes mes={mes} href={(m) => `/fluxo-de-caixa?mes=${m}`} />}
      />
      <div className="space-y-5">
        <Mensagens erro={sp.erro} ok={sp.ok} />
        {mes >= mesAtual && <PrevisaoEAPagar supabase={supabase} mes={mes} />}

        {/* Visão geral: saldo disponível, contas e os números do mês */}
        <div className="@container rounded-xl border border-border bg-card px-5 pt-5 pb-4 shadow-sm">
          <div className="mb-4 border-b border-border pb-4">
            <p className="mb-1 text-xs font-semibold text-muted-foreground">
              Saldo disponível {ate === dataHoje ? "hoje" : `em ${dataBr(ate)}`}
            </p>
            <p className={cn("text-3xl leading-tight font-bold tabular-nums", totalContas < 0 ? "text-rose-500" : "text-foreground")}>
              {formatarReais(totalContas)}
            </p>
            {contas.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {[...contas]
                  .sort((a, b) => b.saldo - a.saldo)
                  .map((c) => (
                    <Link
                      key={c.id}
                      href="/contas-e-cartoes"
                      className="group inline-flex items-center gap-1 rounded-full border border-border bg-background py-0.5 ps-1 pe-2 text-[11px] transition-transform duration-150 ease-out hover:scale-105 hover:border-foreground/25"
                    >
                      <span className="grid size-4 place-items-center rounded-md bg-primary/10 text-primary">
                        <LandmarkIcon className="size-2.5" />
                      </span>
                      <span className="text-muted-foreground transition-colors group-hover:text-foreground">{c.nome}</span>
                      <span className={cn("font-semibold tabular-nums", c.saldo < 0 ? "text-rose-500" : "text-foreground")}>
                        {formatarReais(c.saldo)}
                      </span>
                    </Link>
                  ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                Nenhuma conta ainda.{" "}
                <Link href="/conexoes" className="text-primary hover:underline">
                  Conectar banco
                </Link>
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-x-5 gap-y-4 @xl:grid-cols-4">
            <Indicador rotulo="Entradas">
              <p className="text-xl font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                +{formatarReais(doMes.entradas)}
              </p>
              <Antes centavos={doAnterior.entradas} />
            </Indicador>
            <Indicador rotulo="Saídas" className={divisoria}>
              <p className="text-xl font-bold text-rose-500 tabular-nums">{formatarReais(doMes.saidas)}</p>
              <Antes centavos={doAnterior.saidas} />
            </Indicador>
            <Indicador rotulo="Resultado do mês" className={divisoria}>
              <p className={cn("text-xl font-bold tabular-nums", doMes.resultado < 0 ? "text-rose-500" : "text-foreground")}>
                {doMes.resultado > 0 ? "+" : ""}
                {formatarReais(doMes.resultado)}
              </p>
              <Antes centavos={doAnterior.resultado} />
            </Indicador>
            <Indicador rotulo="Taxa de poupança" className={divisoria}>
              <p
                className={cn(
                  "text-xl font-bold tabular-nums",
                  poupanca == null
                    ? "text-muted-foreground"
                    : poupanca > 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : poupanca < 0
                        ? "text-rose-500"
                        : "text-muted-foreground",
                )}
              >
                {poupanca == null ? "—" : `${Math.round(poupanca * 100)}%`}
              </p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">quanto das entradas sobrou</p>
            </Indicador>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Fluxo de saldo */}
          <div className="flex flex-col rounded-xl border border-border bg-card shadow-sm lg:col-span-8">
            <div className="flex items-start justify-between px-5 pt-5 pb-3">
              <div>
                <p className="text-base font-bold text-foreground">Evolução do saldo</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Soma das contas, dia a dia, em {nomeDoMes(mes)}</p>
              </div>
              {serie.length > 1 && (
                <div className="text-end">
                  <p className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">Variação no mês</p>
                  <span
                    className={cn(
                      "text-lg font-bold tabular-nums",
                      variacao >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500",
                    )}
                  >
                    {variacao > 0 ? "+" : ""}
                    {formatarReais(variacao)}
                  </span>
                </div>
              )}
            </div>
            <div className="flex-1 px-1 pb-4">
              {serie.length ? (
                <GraficoSaldo pontos={serie} />
              ) : (
                <p className="py-12 text-center text-sm text-muted-foreground">Este mês ainda não começou.</p>
              )}
            </div>
          </div>

          {/* Cartões de crédito */}
          <CartaoPainel
            titulo="Cartões de crédito"
            acao={<LinkCartao href="/faturas" texto="Ver faturas" />}
            className="lg:col-span-4"
          >
            {cartoes.length === 0 ? (
              <p className="flex flex-1 items-center justify-center py-6 text-center text-sm text-muted-foreground">
                Nenhum cartão com fatura.
              </p>
            ) : (
              <div className="flex flex-1 flex-col justify-between gap-4">
                <div>
                  <p className="text-xs text-muted-foreground">Total a pagar</p>
                  <p className="text-2xl font-bold tabular-nums">{formatarReais(devido)}</p>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    Depois de pagar, sobram {formatarReais(totalContas - devido)} nas contas
                  </p>
                </div>
                <ul className="space-y-3">
                  {cartoes.map((c) => (
                    <li key={c.id}>
                      <Link href={c.href} className="group flex items-center gap-2.5">
                        <span className="grid size-5 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
                          <CreditCardIcon className="size-3" />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm group-hover:underline" title={c.nome}>
                          {c.nome}
                        </span>
                        <span className="text-sm font-semibold tabular-nums">{formatarReais(c.devido)}</span>
                      </Link>
                      <div className="mt-1 flex items-center gap-2 ps-7.5 text-xs text-muted-foreground">
                        {c.situacao && <Selo situacao={c.situacao} />}
                        {c.vencimento && <span className="tabular-nums">vence {dataBr(c.vencimento)}</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CartaoPainel>
        </div>
      </div>
    </>
  );
}

function Indicador({ rotulo, className, children }: { rotulo: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0", className)}>
      <p className="mb-1 flex min-h-4 items-center text-xs font-medium text-muted-foreground">{rotulo}</p>
      {children}
    </div>
  );
}

/** O valor do mês anterior, por extenso (uma % sobre quase zero não diz nada). */
function Antes({ centavos }: { centavos: number }) {
  return <p className="mt-1 text-xs text-muted-foreground tabular-nums">mês anterior: {formatarReais(centavos)}</p>;
}

const PRIORIDADE = { atrasada: 0, fechada: 1, parcial: 2, aberta: 3, paga: 4 } as const;

/**
 * Por cartão: quanto falta pagar (faturas fechadas, atrasadas ou pagas em parte, mais a aberta)
 * e a fatura que pede atenção primeiro.
 */
function resumoDosCartoes(faturas: ReturnType<typeof comSituacaoGrupo>[number][]) {
  const porCartao = new Map<
    string,
    { id: string; nome: string; devido: number; situacao: string | null; vencimento: string | null; href: string; prioridade: number }
  >();
  for (const f of faturas) {
    // Adicional: o valor já está no titular (a fatura do banco é uma só).
    if (f.situacao === "paga" || f.titular_id) continue;
    const falta = f.situacao === "aberta" ? f.devidoCentavos : f.faltaCentavos;
    const c = porCartao.get(f.cartao_id) ?? {
      id: f.cartao_id,
      nome: f.cartao_nome,
      devido: 0,
      situacao: null,
      vencimento: null,
      href: "/faturas",
      prioridade: 99,
    };
    c.devido += falta;
    const p = PRIORIDADE[f.situacao];
    if (p < c.prioridade || (p === c.prioridade && c.vencimento && f.vencimento < c.vencimento)) {
      Object.assign(c, { prioridade: p, situacao: f.situacao, vencimento: f.vencimento, href: `/faturas/${f.cartao_id}/${f.vencimento}` });
    }
    porCartao.set(f.cartao_id, c);
  }
  return [...porCartao.values()].sort((a, b) => b.devido - a.devido);
}
