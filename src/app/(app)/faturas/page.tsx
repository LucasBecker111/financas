// Faturas por cartão, mês a mês (passadas e futuras), com as parcelas já previstas.
// Formato adaptado do Securo (AGPL-3.0): abas e cartões de frontend/src/pages/account-detail.tsx
// (uso do limite) — ver THIRD_PARTY_NOTICES.md. Previsão de parcelas em src/lib/parcelas-previstas.ts.
import { Suspense } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon, CreditCardIcon, ReceiptTextIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { dataBr, ehMes, hoje, somarMeses } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";
import { buscarTudo } from "@/lib/contas";
import { faturaComVencimentoEm, faturaDaCompra } from "@/lib/fatura";
import { COLUNAS_FATURA, comSituacaoGrupo, type FaturaLinha } from "@/lib/faturas";
import { COLUNAS_LANCAMENTO, type LancamentoLinha } from "@/lib/lancamentos";
import { parcelasPrevistas, previstoPorMes, type ParcelaConhecida } from "@/lib/parcelas-previstas";
import { AvisoConfig } from "../../aviso-config";
import { Cabecalho, Etiqueta, Mensagens, Selo, tituloDoMes } from "@/components/comum";
import { cn } from "@/lib/utils";

export default function Pagina(props: PageProps<"/faturas">) {
  return (
    <>
      <Cabecalho secao="Cartões de crédito" titulo="Faturas" />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <Conteudo searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

type Cartao = {
  id: string;
  nome: string;
  limite_centavos: number | null;
  dia_fechamento: number;
  dia_vencimento: number;
  titular_id: string | null;
  final: string | null;
};

/** Titulares em ordem de nome, cada um seguido dos seus adicionais. */
function emOrdem(cartoes: Cartao[]): Cartao[] {
  const ids = new Set(cartoes.map((c) => c.id));
  const titulares = cartoes.filter((c) => !c.titular_id || !ids.has(c.titular_id));
  return titulares.flatMap((t) => [t, ...cartoes.filter((c) => c.titular_id === t.id)]);
}

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloMes = (mes: string) => `${MESES_CURTOS[Number(mes.slice(5, 7)) - 1]}/${mes.slice(2, 4)}`;
const compacto = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const reaisCurto = (c: number) => (c >= 100000 ? compacto.format(c / 100) : Math.round(c / 100).toString());

async function Conteudo({ searchParams }: Pick<PageProps<"/faturas">, "searchParams">) {
  const sp = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const dataHoje = hoje();

  const cartoesR = await supabase
    .from("cartoes")
    .select("id, nome, limite_centavos, dia_fechamento, dia_vencimento, titular_id, final")
    .order("nome");
  const cartoes = emOrdem((cartoesR.data ?? []) as Cartao[]);
  const cartao = cartoes.find((c) => c.id === sp.cartao) ?? cartoes[0];

  if (!cartao) {
    return (
      <div className="rounded-xl border border-border bg-card py-16 text-center shadow-sm">
        <CreditCardIcon className="mx-auto mb-3 size-8 text-muted-foreground/60" />
        <p className="text-sm text-muted-foreground">
          Nenhum cartão cadastrado. Cadastre em{" "}
          <Link href="/contas-e-cartoes" className="text-primary hover:underline">
            Contas e cartões
          </Link>{" "}
          ou conecte um banco.
        </p>
      </div>
    );
  }
  const regra = { diaFechamento: cartao.dia_fechamento, diaVencimento: cartao.dia_vencimento };
  // Titular e adicionais: no banco é uma fatura só (a situação e o pagamento são do grupo).
  const grupoId = cartao.titular_id ?? cartao.id;
  const adicionais = cartoes.filter((c) => c.titular_id === cartao.id);
  const titular = cartao.titular_id ? cartoes.find((c) => c.id === cartao.titular_id) : undefined;

  const [faturasR, parcelas] = await Promise.all([
    supabase
      .from("faturas")
      .select(COLUNAS_FATURA)
      .or(`cartao_id.eq.${grupoId},titular_id.eq.${grupoId}`)
      .order("vencimento"),
    buscarTudo<ParcelaConhecida>((de, ate) =>
      supabase
        .from("lancamentos")
        .select("id, compra_id, cartao_id, descricao, data, parcela_numero, parcela_total, valor_centavos, vencimento_fatura")
        .eq("cartao_id", cartao.id)
        .not("compra_id", "is", null)
        .order("id")
        .range(de, ate),
    ),
  ]);
  const faturasDoGrupo = comSituacaoGrupo((faturasR.data ?? []) as FaturaLinha[], dataHoje);
  const faturas = faturasDoGrupo.filter((f) => f.cartao_id === cartao.id);
  // Fatura do banco (titular + adicionais) por vencimento, para mostrar no titular e no adicional.
  const totalDoBanco = new Map<string, number>();
  for (const f of faturasDoGrupo) totalDoBanco.set(f.vencimento, (totalDoBanco.get(f.vencimento) ?? 0) - f.total_centavos);
  // Prevê só da fatura que ainda não fechou em diante.
  const previstas = parcelasPrevistas(parcelas, new Map([[cartao.id, regra]]), faturaDaCompra(dataHoje, regra).mesCaixa);
  const porMesPrevisto = previstoPorMes(previstas);
  const faturaDoMes = new Map(faturas.map((f) => [f.vencimento.slice(0, 7), f]));

  // Mês escolhido: o da URL; senão a fatura aberta; senão a da compra feita hoje.
  const aberta = faturas.find((f) => f.situacao === "aberta");
  const mesHoje = faturaDaCompra(dataHoje, regra).mesCaixa;
  const mes = ehMes(sp.mes) ? sp.mes : (aberta?.vencimento.slice(0, 7) ?? mesHoje);

  // Faixa de 12 meses ao redor do escolhido (6 no celular).
  const janela = Array.from({ length: 12 }, (_, i) => somarMeses(mes, i - 4));
  const totalDoMes = (m: string) => {
    const real = Math.max(0, -(faturaDoMes.get(m)?.total_centavos ?? 0));
    const prev = porMesPrevisto.get(m) ?? 0;
    return { real, prev, total: real + prev };
  };
  const maior = Math.max(1, ...janela.map((m) => totalDoMes(m).total));

  // Fatura do mês escolhido.
  const real = faturaDoMes.get(mes);
  const calculada = faturaComVencimentoEm(mes, regra);
  const vencimento = real?.vencimento ?? calculada.vencimento;
  const fechamento = real?.fechamento ?? calculada.fechamento;
  const comprasR = await supabase
    .from("lancamentos")
    .select(COLUNAS_LANCAMENTO)
    .eq("cartao_id", cartao.id)
    .eq("vencimento_fatura", vencimento)
    .order("data");
  const compras = (comprasR.data ?? []) as LancamentoLinha[];
  const previstasDoMes = previstas.filter((p) => p.vencimento.startsWith(mes));
  const { real: totalReal, prev: totalPrevisto, total } = totalDoMes(mes);
  const parcelasDoMes =
    compras.filter((l) => l.parcela_total).reduce((s, l) => s - Number(l.valor_centavos), 0) + totalPrevisto;

  // Resumo do cartão.
  const faltaPagar = faturas
    .filter((f) => f.situacao !== "aberta" && f.situacao !== "paga")
    .reduce((s, f) => s + f.faltaPropriaCentavos, 0);
  const comprometidoFuturo = previstas.filter((p) => p.vencimento > dataHoje).reduce((s, p) => s - p.valor_centavos, 0);
  const usado = faltaPagar + Math.max(0, -(aberta?.total_centavos ?? 0)) + comprometidoFuturo;
  const limite = cartao.limite_centavos ? Number(cartao.limite_centavos) : null;
  const uso = limite ? Math.min(100, (usado / limite) * 100) : null;
  const href = (m: string) => `/faturas?cartao=${cartao.id}&mes=${m}`;

  return (
    <div className="space-y-5">
      <Mensagens erro={sp.erro} ok={sp.ok} />
      {faturasR.error && <Mensagens erro={`Não consegui ler o banco: ${faturasR.error.message}`} />}

      {cartoes.length > 1 && (
        <div className="inline-flex max-w-full flex-wrap gap-1 rounded-lg bg-muted p-1">
          {cartoes.map((c) => (
            <Link
              key={c.id}
              href={`/faturas?cartao=${c.id}`}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium transition-all",
                c.id === cartao.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {c.titular_id ? `↳ ${c.nome}` : c.nome}
            </Link>
          ))}
        </div>
      )}

      {/* Resumo do cartão */}
      <div className="@container rounded-xl border border-border bg-card px-5 pt-5 pb-4 shadow-sm">
        <div className="mb-4 flex items-center gap-3 border-b border-border pb-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <CreditCardIcon className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-base font-bold">{cartao.nome}</p>
            <p className="text-xs text-muted-foreground">
              Fecha dia {cartao.dia_fechamento} · vence dia {cartao.dia_vencimento}
              {titular && ` · adicional ••${cartao.final} do ${titular.nome}`}
              {adicionais.length > 0 && ` · sem os adicionais (${adicionais.map((a) => a.nome).join(", ")})`}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-5 gap-y-4 @xl:grid-cols-4">
          <Resumo
            rotulo="Fatura aberta"
            valor={Math.max(0, -(aberta?.total_centavos ?? 0))}
            nota={aberta && `fecha ${dataBr(aberta.fechamento)}`}
          />
          <Resumo rotulo="Falta pagar (fechadas)" valor={faltaPagar} alerta={faltaPagar > 0} />
          <Resumo
            rotulo="Parcelas futuras previstas"
            valor={comprometidoFuturo}
            nota={`${previstas.length} ${previstas.length === 1 ? "parcela" : "parcelas"}`}
          />
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">Limite</p>
            {limite && uso != null ? (
              <>
                <p className="text-sm font-semibold tabular-nums">
                  {formatarReais(usado)} <span className="font-normal text-muted-foreground">de {formatarReais(limite)}</span>
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <div
                    className={cn("h-full min-w-0.5 rounded-full", uso >= 80 ? "bg-amber-500" : "bg-primary")}
                    style={{ width: `${uso}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">{Math.round(uso)}% usado, com parcelas futuras</p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">não informado</p>
            )}
          </div>
        </div>
      </div>

      {/* Mês a mês */}
      <div className="rounded-xl border border-border bg-card px-3 pt-4 pb-3 shadow-sm sm:px-4">
        <div className="mb-3 flex items-center justify-between gap-3 px-1">
          <p className="text-sm font-semibold">Mês a mês</p>
          <span className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="size-2.5 rounded-sm bg-primary" /> lançado
            </span>
            <span className="flex items-center gap-1">
              <span className="size-2.5 rounded-sm bg-primary/30" /> parcelas previstas
            </span>
          </span>
        </div>
        <div className="flex items-stretch gap-1">
          <Link
            href={href(somarMeses(mes, -1))}
            aria-label="Mês anterior"
            className="grid w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ChevronLeftIcon className="size-4" />
          </Link>
          <ol className="grid flex-1 grid-cols-6 gap-1 sm:grid-cols-12">
            {janela.map((m, i) => {
              const t = totalDoMes(m);
              const escolhido = m === mes;
              const f = faturaDoMes.get(m);
              return (
                <li key={m} className={cn(i < 2 || i > 7 ? "hidden sm:block" : "")}>
                  <Link
                    href={href(m)}
                    aria-current={escolhido ? "true" : undefined}
                    title={`${tituloDoMes(m)}: ${formatarReais(t.total)}${t.prev ? ` (previsto ${formatarReais(t.prev)})` : ""}`}
                    className={cn(
                      "flex h-full flex-col items-center gap-1 rounded-lg px-0.5 pt-1 pb-1.5 transition-colors",
                      escolhido ? "bg-primary/10 ring-1 ring-primary/40" : "hover:bg-muted",
                    )}
                  >
                    <span className="text-[10px] font-medium text-muted-foreground tabular-nums">
                      {t.total ? reaisCurto(t.total) : "—"}
                    </span>
                    <span className="flex h-20 w-full max-w-7 flex-col justify-end gap-px overflow-hidden rounded-t">
                      {t.prev > 0 && <span className="block w-full bg-primary/30" style={{ height: `${(t.prev / maior) * 100}%` }} />}
                      {t.real > 0 && (
                        <span
                          className={cn("block w-full", f?.situacao === "atrasada" ? "bg-rose-500" : "bg-primary")}
                          style={{ height: `${(t.real / maior) * 100}%` }}
                        />
                      )}
                    </span>
                    <span className={cn("text-[11px] tabular-nums", escolhido ? "font-bold text-foreground" : "text-muted-foreground")}>
                      {rotuloMes(m)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
          <Link
            href={href(somarMeses(mes, 1))}
            aria-label="Próximo mês"
            className="grid w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ChevronRightIcon className="size-4" />
          </Link>
        </div>
      </div>

      {/* Fatura do mês escolhido */}
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <p className="flex items-center gap-2 text-base font-bold">
              Fatura de {tituloDoMes(mes)}
              {real ? <Selo situacao={real.situacao} /> : <Etiqueta cor="violeta">prevista</Etiqueta>}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              fecha {dataBr(fechamento)} · vence {dataBr(vencimento)}
            </p>
          </div>
          <div className="text-end">
            <p className="text-2xl font-bold tabular-nums">{formatarReais(total)}</p>
            {totalPrevisto > 0 && (
              <p className="text-xs text-muted-foreground tabular-nums">
                {formatarReais(totalReal)} lançado + {formatarReais(totalPrevisto)} previsto
              </p>
            )}
            {(adicionais.length > 0 || titular) && real && (
              <p className="text-xs text-muted-foreground tabular-nums">
                fatura do banco (com {titular ? titular.nome : adicionais.map((a) => a.nome).join(", ")}):{" "}
                {formatarReais(totalDoBanco.get(vencimento) ?? 0)}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 border-b border-border bg-muted/30 px-5 py-3 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted-foreground">Parcelas</p>
            <p className="font-semibold tabular-nums">{formatarReais(parcelasDoMes)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Compras à vista</p>
            <p className="font-semibold tabular-nums">{formatarReais(Math.max(0, total - parcelasDoMes))}</p>
          </div>
          {real && (
            <Link
              href={`/faturas/${cartao.id}/${vencimento}`}
              className="col-span-2 flex items-center justify-start gap-1.5 self-center text-xs font-medium text-primary hover:underline sm:col-span-1 sm:justify-end"
            >
              <ReceiptTextIcon className="size-3.5" /> Pagamentos e detalhes
            </Link>
          )}
        </div>

        {compras.length + previstasDoMes.length ? (
          <ul>
            {compras.map((l) => (
              <li
                key={l.id}
                className="relative flex items-center gap-3 border-b border-border px-5 py-2.5 transition-colors last:border-0 hover:bg-muted"
              >
                <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums">{dataBr(l.data).slice(0, 5)}</span>
                <div className="min-w-0 flex-1">
                  <Link href={`/lancamentos/${l.id}`} className="block truncate text-sm font-semibold after:absolute after:inset-0">
                    {l.descricao}
                  </Link>
                  {(l.parcela_total || l.tipo === "estorno") && (
                    <div className="mt-0.5 flex flex-wrap gap-1.5">
                      {l.parcela_total && (
                        <Etiqueta cor="ambar">
                          {l.parcela_numero}/{l.parcela_total}
                        </Etiqueta>
                      )}
                      {l.tipo === "estorno" && <Etiqueta cor="verde">estorno</Etiqueta>}
                    </div>
                  )}
                </div>
                <span
                  className={cn(
                    "shrink-0 text-sm font-bold tabular-nums",
                    Number(l.valor_centavos) > 0 && "text-emerald-600 dark:text-emerald-400",
                  )}
                >
                  {Number(l.valor_centavos) > 0 ? "+" : ""}
                  {formatarReais(Number(l.valor_centavos))}
                </span>
              </li>
            ))}
            {previstasDoMes.map((p) => (
              <li key={p.id} className="flex items-center gap-3 border-b border-dashed border-border px-5 py-2.5 text-muted-foreground last:border-0">
                <span className="w-12 shrink-0 text-xs tabular-nums">{dataBr(p.data).slice(0, 5)}</span>
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground/80">{p.descricao}</span>
                  <div className="mt-0.5 flex flex-wrap gap-1.5">
                    <Etiqueta cor="violeta">
                      prevista {p.numero}/{p.total}
                    </Etiqueta>
                  </div>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{formatarReais(p.valor_centavos)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-12 text-center text-sm text-muted-foreground">Nada lançado nem previsto para esta fatura.</p>
        )}
      </div>

      <p className="text-[11px] text-muted-foreground">
        Parcelas previstas: o banco só informa as parcelas já lançadas; as que faltam são projetadas a partir da última
        parcela conhecida de cada compra, com o mesmo valor. Quando a parcela real chega, ela substitui a prevista.
      </p>
    </div>
  );
}

function Resumo({ rotulo, valor, nota, alerta }: { rotulo: string; valor: number; nota?: string | false; alerta?: boolean }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted-foreground">{rotulo}</p>
      <p className={cn("text-xl font-bold tabular-nums", alerta && "text-rose-500")}>{formatarReais(valor)}</p>
      {nota && <p className="mt-1 text-xs text-muted-foreground">{nota}</p>}
    </div>
  );
}
