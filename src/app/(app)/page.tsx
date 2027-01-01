// Mês: quanto ainda dá para gastar no mês das faturas que estou formando agora,
// e o compilado por categoria. Regras e contas em src/lib/mes.ts (com testes).
import { Suspense } from "react";
import Link from "next/link";
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, ChevronRightIcon, CreditCardIcon, LockIcon, RefreshCwIcon, TagIcon, WalletIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { dataBr, ehMes, hoje, saudacao } from "@/lib/datas";
import { formatarReais, formatarReaisInteiros } from "@/lib/dinheiro";
import { ritmoDoMes, type Ritmo } from "@/lib/ritmo";
import { buscarTudo } from "@/lib/contas";
import { arvore, COLUNAS_CATEGORIA, type Categoria } from "@/lib/categorias";
import { orcadoPorMes, type Orc } from "@/lib/orcamento";
import { composicaoDoMes, mesPadrao, visaoDoMes, type BlocoGrupo, type LancMes, type LinhaCategoria } from "@/lib/mes";
import { moverParaGrupo, subirOuDescer } from "./categorias/acoes";
import { LinkAtualizar } from "./sincronizacao";
import { carregarPrevistas } from "@/lib/parcelas-previstas-dados";
import { AvisoConfig } from "../aviso-config";
import { Cabecalho, Mensagens, SeletorDeMes, botaoSecundario, tituloDoMes } from "@/components/comum";
import { cn } from "@/lib/utils";
import { contaNoResultado } from "@/lib/lancamentos";
import { carregarSugestoes } from "@/lib/sugestoes-dados";
import { haQuanto, HORAS_DESATUALIZADO, ultimaSincronizacao } from "@/lib/sincronizacao-auto";

export default function Mes(props: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <Painel searchParams={props.searchParams} />
    </Suspense>
  );
}

const COLUNAS =
  "id, descricao, valor_centavos, mes_caixa, data, tipo, categoria_id, cartao_id, conta_id, compra_id, parcela_numero, parcela_total";

async function Painel({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const sp = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const mes = ehMes(sp.mes) ? sp.mes : mesPadrao(hoje());

  const dados = await Promise.all([
    buscarTudo<LancMes>((i, f) =>
      supabase.from("lancamentos").select(COLUNAS).eq("mes_caixa", `${mes}-01`).order("id").range(i, f),
    ),
    supabase.from("categorias").select(COLUNAS_CATEGORIA),
    supabase.from("orcamentos").select("categoria_id, mes, valor_centavos").eq("mes", `${mes}-01`),
    supabase.from("metas").select("economia_centavos").eq("mes", `${mes}-01`).maybeSingle(),
    supabase.from("cartoes").select("id, nome"),
    carregarPrevistas(supabase, hoje()),
    supabase.from("conexoes").select("sincronizado_em"),
  ]).catch((e: Error) => e);

  const cabecalho = (
    <Cabecalho secao={saudacao()} titulo={tituloDoMes(mes)} acao={<SeletorDeMes mes={mes} href={(m) => `/?mes=${m}`} />} />
  );
  if (dados instanceof Error) {
    return (
      <>
        {cabecalho}
        <Mensagens erro={`Não consegui ler o banco: ${dados.message}`} />
      </>
    );
  }
  const [lancamentosDoMes, catR, orcR, metaR, cartoesR, previstas, conexoesR] = dados;
  const datasSinc = ((conexoesR.data ?? []) as { sincronizado_em: string | null }[]).map((c) => c.sincronizado_em);
  const cartoes = (cartoesR.data ?? []) as { id: string; nome: string }[];

  // Parcelas futuras previstas (o banco só manda as já lançadas) que caem neste mês.
  const lancamentos: LancMes[] = [
    ...lancamentosDoMes,
    ...previstas
      .filter((p) => p.mes_caixa === `${mes}-01`)
      .map((p) => ({
        id: p.id,
        descricao: `${p.descricao} (prevista)`,
        valor_centavos: p.valor_centavos,
        mes_caixa: p.mes_caixa,
        data: p.data,
        tipo: "normal",
        categoria_id: p.categoria_id,
        cartao_id: p.cartao_id,
        conta_id: null,
        compra_id: p.compra_id,
        parcela_numero: p.numero,
        parcela_total: p.total,
      })),
  ];
  const semCategoria = lancamentos
    .filter((l) => !l.categoria_id && contaNoResultado(l))
    .map((l) => ({ ...l, id: l.id ?? "", descricao: (l.descricao ?? "").replace(/ \(prevista\)$/, "") }));
  const sugeridas = (await carregarSugestoes(supabase, semCategoria)).size;
  const falha = catR.error?.message ?? orcR.error?.message ?? metaR.error?.message;

  const categorias = (catR.data ?? []) as Categoria[];
  const v = visaoDoMes({
    mes,
    categorias,
    lancamentos,
    orcado: orcadoPorMes((orcR.data ?? []) as Orc[]).get(mes) ?? new Map(),
    meta: Number(metaR.data?.economia_centavos ?? 0),
  });
  const nomeCartao = new Map(cartoes.map((c) => [c.id, c.nome]));
  const semPlano = v.receitas === 0 && v.metaAporte === 0 && v.fixos.previsto === 0 && v.variaveis.every((g) => g.previsto === 0);
  const negativo = v.disponivel < 0;
  const configurar = `/orcamento/mes?mes=${mes}`;
  const organizando = sp.organizar === "1";
  const comp = composicaoDoMes(v);
  const ritmo = semPlano ? null : ritmoDoMes({ visao: v, lancamentos, mes, hoje: hoje() });

  return (
    <>
      {cabecalho}
      <div className="space-y-5">
        <Mensagens erro={sp.erro} ok={sp.ok} />
        {falha && <Mensagens erro={`Falta atualizar o banco (rode a migração nova no SQL Editor do Supabase): ${falha}`} />}

        {datasSinc.length > 0 && <StatusDoBanco datas={datasSinc} />}

        {/* Destaque */}
        <section
          className={cn(
            "relative overflow-hidden rounded-2xl p-6 text-white shadow-lg sm:p-8",
            negativo
              ? "bg-gradient-to-br from-rose-600 via-rose-500 to-orange-500 shadow-rose-500/20"
              : "bg-gradient-to-br from-indigo-600 via-indigo-500 to-violet-500 shadow-indigo-500/20",
          )}
        >
          <div className="pointer-events-none absolute -end-16 -top-16 size-56 rounded-full bg-white/10 blur-2xl" />
          <p className="text-sm font-medium text-white/80">Ainda posso gastar:</p>
          <p className="mt-1 text-4xl min-[430px]:text-5xl font-bold tracking-tight tabular-nums sm:text-6xl">
            {negativo ? "−" : ""}
            {formatarReais(Math.abs(v.disponivel))}
          </p>
          {ritmo && (
            <p className="mt-1.5 text-sm text-white/85 tabular-nums">
              {/* Na última semana, o valor por dia diz mais. */}
              {ritmo.porSemana > 0 &&
                (ritmo.diasRestantes > 7
                  ? `≈ ${formatarReaisInteiros(ritmo.porSemana)} por semana · `
                  : `≈ ${formatarReaisInteiros(ritmo.porDia)} por dia · `)}
              {ritmo.diasRestantes === 1
                ? "a fatura fecha hoje"
                : `${ritmo.diasRestantes} dias até a fatura fechar (${dataBr(ritmo.fecha).slice(0, 5)})`}
            </p>
          )}
          {!semPlano && <Composicao c={comp} />}
          {v.aporte < v.metaAporte && (
            <p className="mt-4 text-xs text-white/80">
              {v.aporte > 0
                ? `Aporte menor que a meta de ${formatarReais(v.metaAporte)}: é o que sobra no mês.`
                : `Sem aporte neste mês (meta de ${formatarReais(v.metaAporte)}): não sobra receita.`}
            </p>
          )}
        </section>

        {semCategoria.length > 0 && (
          <Link
            href={`/lancamentos?mes=${mes}&categoria=sem`}
            className="flex items-center gap-3 rounded-xl border border-amber-300/60 bg-amber-50 px-5 py-3 text-sm transition-colors hover:bg-amber-100/70 dark:border-amber-500/30 dark:bg-amber-500/10 dark:hover:bg-amber-500/15"
          >
            <TagIcon className="size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
            <span className="min-w-0 flex-1">
              <strong>{semCategoria.length} para classificar</strong>
              {sugeridas > 0 && <span className="text-muted-foreground"> · {sugeridas} com sugestão</span>}
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        )}

        {semPlano && (
          <p className="rounded-xl border border-dashed border-border bg-card px-5 py-4 text-sm text-muted-foreground">
            Ainda não há receitas, aporte nem orçamento para {tituloDoMes(mes).toLowerCase()}.{" "}
            <Link href={configurar} className="font-medium text-primary hover:underline">
              Configurar o mês
            </Link>
          </p>
        )}

        {!organizando && ritmo && ritmo.atencao.length > 0 && <Atencao r={ritmo} />}

        {/* Compilado por categoria */}
        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <p className="font-semibold">{organizando ? "Organizar categorias" : "Por categoria"}</p>
            <span className="flex items-center gap-4">
              {!organizando && (
                <Link href={configurar} className="text-xs font-medium text-primary hover:underline">
                  Ajustar orçamento
                </Link>
              )}
              <Link
                href={organizando ? `/?mes=${mes}` : `/?mes=${mes}&organizar=1`}
                className={organizando ? botaoSecundario : "text-xs font-medium text-primary hover:underline"}
              >
                {organizando ? "Concluir" : "Organizar"}
              </Link>
            </span>
          </div>

          {organizando ? (
            <Organizar categorias={categorias} volta={`/?mes=${mes}&organizar=1`} />
          ) : (
          <>
          {/* Fixo/variável é só classificação: cada subcategoria fica no seu grupo. */}
          {/* Grupo sem gasto e sem orçamento no mês não aparece (em Organizar, aparecem todos). */}
          {v.grupos.filter((g) => [g, ...g.subs].some((x) => x.consumido || x.previsto)).map((g) => (
            <Grupo key={g.id} grupo={g} />
          ))}

          {v.parcelas.itens.length > 0 && (
            <Bloco
              icone={<CreditCardIcon className="size-4" />}
              titulo="Parcelas"
              direita={formatarReais(v.parcelas.total)}
              rodape={
                `${v.parcelas.itens.length} ${v.parcelas.itens.length === 1 ? "parcela" : "parcelas"} nas faturas` +
                (v.parcelas.noOrcamento ? ` · ${formatarReais(v.parcelas.noOrcamento)} já nos orçamentos das categorias` : "")
              }
            >
              {/* Cada parcela conta uma vez: aqui no bloco ou, se a categoria tem orçamento no mês, no orçamento dela. */}
              {v.parcelas.porCategoria.map((g) => (
                <li key={g.id ?? "sem"}>
                  <details className="group/cat">
                    <summary className="flex cursor-pointer list-none items-center gap-3 py-2 ps-14 pe-5 text-sm transition-colors hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
                      <span
                        className={`size-2 shrink-0 rounded-full ${g.id ? "" : "bg-amber-500"}`}
                        style={g.id ? { backgroundColor: g.cor ?? "#64748b" } : undefined}
                      />
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate ${g.id ? "" : "text-amber-600"}`}>{g.nome}</span>
                        <span className="block text-xs text-muted-foreground">
                          {g.itens.length} {g.itens.length === 1 ? "parcela" : "parcelas"}
                          {g.noOrcamento && " · no orçamento da categoria"}
                        </span>
                      </span>
                      {g.noOrcamento ? (
                        <span className="tabular-nums text-muted-foreground/70" title="Já conta no orçamento da categoria (não soma aqui)">
                          ({formatarReais(g.total)})
                        </span>
                      ) : (
                        <span className="font-medium tabular-nums">{formatarReais(g.total)}</span>
                      )}
                      <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open/cat:rotate-180" />
                    </summary>
                    <ul className="pb-1">
                      {g.itens.map((p) => (
                        <li key={p.id} className="flex items-center gap-3 py-1.5 ps-[4.5rem] pe-[2.6rem] text-sm">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{p.descricao}</span>
                            <span className="block text-xs text-muted-foreground">
                              {p.numero && p.total ? `${p.numero}/${p.total}` : "parcela"}
                              {p.cartao_id && nomeCartao.get(p.cartao_id) ? ` · ${nomeCartao.get(p.cartao_id)}` : ""}
                            </span>
                          </span>
                          <span className="tabular-nums text-muted-foreground">{formatarReais(p.valor)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </Bloco>
          )}

          {v.semCategoria !== 0 && (
            <div className="flex items-center gap-3 border-t border-border px-5 py-3.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-500/10 text-amber-600">
                <TagIcon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">Sem categoria</span>
                <Link href={`/lancamentos?mes=${mes}&categoria=sem`} className="text-xs text-primary hover:underline">
                  Categorizar em Lançamentos
                </Link>
              </span>
              <span className="text-sm font-semibold tabular-nums">{formatarReais(v.semCategoria)}</span>
            </div>
          )}

          <details className="group border-t border-border bg-muted/30">
            <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3.5 transition-colors hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <WalletIcon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">Livre (sem orçamento)</span>
                <span className="block text-xs text-muted-foreground">O que sobra fora dos limites das categorias · ver a conta</span>
              </span>
              <span className={cn("text-sm font-bold tabular-nums", v.livre < 0 && "text-rose-500")}>{formatarReais(v.livre)}</span>
              <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <ContaDoLivre c={comp} configurar={configurar} />
          </details>
          </>
          )}
        </section>
      </div>
    </>
  );
}

/** Verde até 80%, amarelo até 100%, vermelho acima. Fixo: cor do tema. */
function corDaBarra(razao: number, fixo?: boolean) {
  if (fixo) return "bg-primary";
  return razao > 1 ? "bg-rose-500" : razao >= 0.8 ? "bg-amber-400" : "bg-emerald-500";
}

function Barra({ razao, fixo, fina }: { razao: number; fixo?: boolean; fina?: boolean }) {
  return (
    <span className={cn("block overflow-hidden rounded-full bg-muted", fina ? "h-1" : "h-1.5")}>
      <span
        className={cn("block h-full rounded-full", corDaBarra(razao, fixo))}
        style={{ width: `${Math.min(100, Math.max(0, razao) * 100)}%` }}
      />
    </span>
  );
}

function Sobra({ linha }: { linha: LinhaCategoria }) {
  if (linha.sobra < 0) return <span className="text-rose-500">passou {formatarReais(-linha.sobra)}</span>;
  return <span>sobra {formatarReais(linha.sobra)}</span>;
}

function Grupo({ grupo: g }: { grupo: BlocoGrupo }) {
  const razao = g.previsto ? g.consumido / g.previsto : g.consumido > 0 ? 2 : 0;
  return (
    <details className="group border-t border-border first-of-type:border-t-0">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3.5 transition-colors hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg text-white" style={{ backgroundColor: g.cor ?? "#64748b" }}>
          <TagIcon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className="truncate text-sm font-semibold">{g.nome}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              <strong className="text-sm text-foreground">{formatarReais(g.consumido)}</strong> de {formatarReais(g.previsto)}
            </span>
          </span>
          <span className="mt-1.5 block">
            <Barra razao={razao} />
          </span>
          <span className="mt-1 block text-end text-[11px] text-muted-foreground tabular-nums">
            {g.subs.some((s) => !s.fixa) && <Sobra linha={g} />}
            {g.reservado > 0 && (
              <span>
                {g.subs.some((s) => !s.fixa) ? " · " : ""}fixos {formatarReais(g.reservado)} reservados
              </span>
            )}
          </span>
        </span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <ul className="border-t border-border/60 bg-muted/20 pb-1">
        {g.subs.map((s) => (
          <Linha key={s.id} linha={s} cor={g.cor} />
        ))}
      </ul>
    </details>
  );
}

function Linha({ linha: s, cor }: { linha: LinhaCategoria; cor: string | null }) {
  const fixo = s.fixa;
  const razao = s.previsto ? s.consumido / s.previsto : s.consumido > 0 ? 2 : 0;
  return (
    <li className="py-2 ps-14 pe-5">
      <span className="flex items-baseline justify-between gap-3 text-sm">
        <span className="flex min-w-0 items-center gap-2">
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: cor ?? "#64748b" }} />
          <span className="truncate">{s.nome}</span>
          {fixo && (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              <LockIcon className="size-2.5" aria-hidden />
              fixo
            </span>
          )}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          <strong className="text-foreground">{formatarReais(s.consumido)}</strong> de {formatarReais(s.previsto)}
        </span>
      </span>
      <span className="mt-1.5 block">
        <Barra razao={razao} fixo={fixo} fina />
      </span>
      <span className="mt-0.5 block text-end text-[11px] text-muted-foreground tabular-nums">
        {!fixo ? <Sobra linha={s} /> : s.consumido > 0 && s.reservado <= s.consumido ? "pago" : "reservado"}
      </span>
    </li>
  );
}

function Bloco({
  icone,
  titulo,
  direita,
  razao,
  fixo,
  rodape,
  children,
}: {
  icone: React.ReactNode;
  titulo: string;
  direita: string;
  razao?: number;
  fixo?: boolean;
  rodape?: string;
  children: React.ReactNode;
}) {
  return (
    <details className="group border-t border-border">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3.5 transition-colors hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">{icone}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-semibold">{titulo}</span>
            <span className="shrink-0 text-sm font-semibold tabular-nums">{direita}</span>
          </span>
          {razao != null && (
            <span className="mt-1.5 block">
              <Barra razao={razao} fixo={fixo} />
            </span>
          )}
          {rodape && <span className="mt-1 block text-end text-[11px] text-muted-foreground">{rodape}</span>}
        </span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <ul className="border-t border-border/60 bg-muted/20 pb-1">{children}</ul>
    </details>
  );
}

type Comp = ReturnType<typeof composicaoDoMes>;

/** Barra do destaque: para onde vai a receita do mês. As partes somam a receita (ou passam dela). */
function Composicao({ c }: { c: Comp }) {
  const partes = [
    { nome: "Já gasto", valor: c.gasto, cor: "bg-white" },
    { nome: "Fixos a pagar", valor: c.fixosAPagar, cor: "bg-amber-400" },
    { nome: "Aporte", valor: c.aporte, cor: "bg-emerald-400" },
    // "Ainda posso gastar" dividido em sobra das variáveis e livre, quando os dois são positivos.
    ...(c.sobraVariaveis >= 0 && c.livre >= 0
      ? [
          { nome: "Sobra das variáveis", valor: c.sobraVariaveis, cor: "bg-sky-400" },
          { nome: "Livre", valor: c.livre, cor: "bg-sky-200" },
        ]
      : [{ nome: "Ainda posso gastar", valor: c.aindaPossoGastar, cor: "bg-sky-300" }]),
  ].filter((p) => p.valor > 0);
  const escala = Math.max(c.receitas, c.gasto + c.fixosAPagar + c.aporte);
  if (escala <= 0) return null;
  const pct = (x: number) => `${(x / escala) * 100}%`;
  const passou = c.passou > 0;
  const corte = c.receitas / escala;
  // "passou" cabe acima da barra, à direita da linha? Se não (ou no celular), vai para a legenda.
  const cabePassou = corte <= 0.75;
  return (
    <div className="mt-6">
      {passou && (
        <div className="relative mb-3 h-6 text-xs">
          <span
            className={cn(
              "absolute top-0 rounded-md bg-slate-900 px-2 py-1 leading-4 font-semibold whitespace-nowrap tabular-nums",
              corte > 0.5 && "-translate-x-full",
            )}
            style={{ left: pct(c.receitas) }}
          >
            Receita {formatarReais(c.receitas)}
          </span>
          {cabePassou && (
            <span className="absolute end-0 top-0 hidden py-1 leading-4 font-semibold tabular-nums sm:block">
              passou {formatarReais(c.passou)}
            </span>
          )}
        </div>
      )}
      <div className="rounded-lg bg-black/60 p-1">
        <div className="relative">
          <div className="flex h-4.5 gap-[3px] overflow-hidden rounded" role="img" aria-label="Para onde vai a receita do mês">
            {partes.map((p) => (
              <span key={p.nome} className={cn("h-full", p.cor)} style={{ width: pct(p.valor) }} title={`${p.nome}: ${formatarReais(p.valor)}`} />
            ))}
          </div>
          {passou && (
            // Linha de corte: o que fica à direita dela passou do que entra.
            <span
              className="absolute -top-4 -bottom-2 w-1 -translate-x-1/2 rounded-sm bg-slate-900 ring-1 ring-white"
              style={{ left: pct(c.receitas) }}
              title="Receita do mês"
            />
          )}
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-2 text-xs sm:grid-cols-3 lg:grid-cols-6">
        {!passou && (
          <div>
            <dt className="text-white/80">Receita</dt>
            <dd className="font-semibold tabular-nums">{formatarReais(c.receitas)}</dd>
          </div>
        )}
        {partes.map((p) => (
          <div key={p.nome}>
            <dt className="flex items-center gap-1.5 text-white/80">
              <span className={cn("size-2.5 shrink-0 rounded-[3px]", p.cor)} />
              {p.nome}
            </dt>
            <dd className="font-semibold tabular-nums">{formatarReais(p.valor)}</dd>
          </div>
        ))}
        {passou && (
          <div className={cn(cabePassou && "sm:hidden")}>
            <dt className="text-white/80">Passou da receita</dt>
            <dd className="font-semibold tabular-nums">{formatarReais(c.passou)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

/** A conta do "Livre", linha a linha. */
function ContaDoLivre({ c, configurar }: { c: Comp; configurar: string }) {
  const k = c.contaDoLivre;
  // A primeira linha soma; as outras saem dela.
  const linhas: [string, number][] = [
    ["Receitas previstas (ou recebidas, se maior)", k.receitas],
    ["Aporte (a meta do mês, até o que sobra)", k.aporte],
    ["Fixos (previsto ou gasto, o maior)", k.fixos],
    ["Orçado nas variáveis (limites)", k.limites],
    ["Parcelas fora dos orçamentos", k.parcelas],
    ["Gastos sem categoria", k.semCategoria],
  ];
  return (
    <div className="border-t border-border/60 px-5 py-3 ps-[4.25rem] text-sm">
      <dl className="space-y-1.5">
        {linhas.map(([nome, valor], i) => (
          <div key={nome} className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">
              {i ? "− " : ""}
              {nome}
            </dt>
            <dd className="tabular-nums">{formatarReais(valor)}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-3 border-t border-border pt-1.5 font-semibold">
          <dt>= Livre</dt>
          <dd className={cn("tabular-nums", c.livre < 0 && "text-rose-500")}>{formatarReais(c.livre)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        Ainda posso gastar = Livre {formatarReais(c.livre)}{" "}
        {c.sobraVariaveis >= 0
          ? `+ sobra das variáveis ${formatarReais(c.sobraVariaveis)}`
          : `− o que passou nas variáveis ${formatarReais(-c.sobraVariaveis)}`}
        .{" "}
        <Link href={configurar} className="font-medium text-primary hover:underline">
          Ajustar meta e orçamento
        </Link>
      </p>
    </div>
  );
}

const porcento = (f: number) => `${Math.round(f * 100)}%`;

/** Categorias variáveis que passaram do limite ou gastam bem mais rápido que o tempo (ritmo.ts). */
function Atencao({ r }: { r: Ritmo }) {
  return (
    <section className="rounded-2xl border border-border bg-card px-5 py-4 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="font-semibold">Atenção</p>
        <p className="text-xs text-muted-foreground">passaram {porcento(r.decorrido)} do período da fatura</p>
      </div>
      <ul className="mt-3 space-y-3">
        {r.atencao.map((c) => (
          <li key={c.id}>
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: c.cor ?? "#64748b" }} />
                <span className="truncate">{c.nome}</span>
              </span>
              <strong className="shrink-0 tabular-nums">usou {porcento(c.usado)}</strong>
            </span>
            {/* O risco marca quanto do período já passou. */}
            <span className="relative mt-1.5 block h-1.5 rounded-full bg-muted">
              <span
                className={cn("block h-full rounded-full", c.sobra < 0 ? "bg-rose-500" : "bg-amber-500")}
                style={{ width: porcento(Math.min(1, c.usado)) }}
              />
              <span className="absolute -inset-y-0.5 w-0.5 rounded bg-foreground/60" style={{ left: porcento(r.decorrido) }} />
            </span>
            <span className="mt-1 block text-[11px] text-muted-foreground tabular-nums">
              {c.sobra < 0 ? (
                <span className="text-rose-500">passou {formatarReais(-c.sobra)}</span>
              ) : r.diasRestantes > 7 ? (
                `restam ${formatarReais(c.sobra)} · ≈ ${formatarReaisInteiros(c.porSemana)} por semana`
              ) : (
                `restam ${formatarReais(c.sobra)}`
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Modo Organizar: subir/descer grupos e subcategorias de despesa e mover subcategorias de grupo. */
function Organizar({ categorias, volta }: { categorias: Categoria[]; volta: string }) {
  const grupos = arvore(categorias.filter((c) => c.tipo === "despesa"));
  return (
    <ul>
      {grupos.map((g, gi) => (
        <li key={g.id} className="border-t border-border first:border-t-0">
          <div className="flex items-center gap-3 px-5 py-2.5">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: g.cor ?? "#64748b" }} />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{g.nome}</span>
            {!g.subcategorias.length && <MoverPara c={g} grupos={grupos} volta={volta} />}
            <Setas id={g.id} primeiro={gi === 0} ultimo={gi === grupos.length - 1} volta={volta} nome={g.nome} />
          </div>
          {g.subcategorias.length > 0 && (
            <ul className="bg-muted/20 pb-1">
              {g.subcategorias.map((s, si) => (
                <li key={s.id} className="flex items-center gap-3 py-1.5 ps-11 pe-5 text-sm">
                  <span className="min-w-0 flex-1 truncate">{s.nome}</span>
                  <MoverPara c={s} grupos={grupos} volta={volta} />
                  <Setas id={s.id} primeiro={si === 0} ultimo={si === g.subcategorias.length - 1} volta={volta} nome={s.nome} />
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

const botaoSeta =
  "grid size-7 place-items-center rounded-md border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30";

function Setas({ id, primeiro, ultimo, volta, nome }: { id: string; primeiro: boolean; ultimo: boolean; volta: string; nome: string }) {
  return (
    <span className="flex shrink-0 gap-1">
      <form action={subirOuDescer.bind(null, id, -1, volta)}>
        <button className={botaoSeta} disabled={primeiro} aria-label={`Subir ${nome}`} title="Subir">
          <ArrowUpIcon className="size-3.5" />
        </button>
      </form>
      <form action={subirOuDescer.bind(null, id, 1, volta)}>
        <button className={botaoSeta} disabled={ultimo} aria-label={`Descer ${nome}`} title="Descer">
          <ArrowDownIcon className="size-3.5" />
        </button>
      </form>
    </span>
  );
}

/** "Mover para…": outro grupo ou virar grupo (subcategoria), ou entrar num grupo (grupo sem subcategorias). */
function MoverPara({ c, grupos, volta }: { c: Categoria; grupos: { id: string; nome: string }[]; volta: string }) {
  const ehGrupo = !c.grupo_id;
  return (
    <form action={moverParaGrupo.bind(null, c.id, volta)} className="flex shrink-0 items-center gap-1">
      <select
        name="destino"
        defaultValue={c.grupo_id ?? ""}
        aria-label={`Mover ${c.nome} para`}
        className="h-7 max-w-36 rounded-md border border-input bg-transparent px-1.5 text-xs dark:bg-input/30"
      >
        <option value="">{ehGrupo ? "— é um grupo" : "Virar grupo"}</option>
        {grupos
          .filter((g) => g.id !== c.id)
          .map((g) => (
            <option key={g.id} value={g.id}>
              {g.nome}
            </option>
          ))}
      </select>
      <button className="h-7 rounded-md border border-border bg-card px-2 text-xs font-medium hover:bg-muted">Mover</button>
    </form>
  );
}

/** Quando os lançamentos do banco foram trazidos pela última vez (a sincronização automática roda ao abrir o app). */
function StatusDoBanco({ datas }: { datas: (string | null)[] }) {
  const ultima = ultimaSincronizacao(datas);
  const agora = new Date();
  const velho = !ultima || agora.getTime() - ultima.getTime() > HORAS_DESATUALIZADO * 60 * 60 * 1000;
  return (
    <p className={cn("-mt-2 flex items-center gap-1.5 text-xs", velho ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
      <RefreshCwIcon className="size-3" aria-hidden />
      {ultima ? `Lançamentos do banco atualizados ${haQuanto(ultima, agora)}` : "Há banco ainda não sincronizado"}
      {" · "}
      <LinkAtualizar />
    </p>
  );
}
