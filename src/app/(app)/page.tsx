// Mês: quanto ainda dá para gastar no mês das faturas que estou formando agora,
// e o compilado por categoria. Regras e contas em src/lib/mes.ts (com testes).
import { Suspense } from "react";
import Link from "next/link";
import { ChevronDownIcon, CreditCardIcon, LockIcon, TagIcon, WalletIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { ehMes, hoje, saudacao, somarMeses } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";
import { buscarTudo } from "@/lib/contas";
import { COLUNAS_CATEGORIA, type Categoria } from "@/lib/categorias";
import { orcadoPorMes, type Orc } from "@/lib/orcamento";
import { mesPadrao, visaoDoMes, type BlocoGrupo, type LancMes, type LinhaCategoria } from "@/lib/mes";
import { faturaDaCompra } from "@/lib/fatura";
import { parcelasPrevistas, type ParcelaConhecida } from "@/lib/parcelas-previstas";
import { AvisoConfig } from "../aviso-config";
import { Cabecalho, Mensagens, SeletorDeMes, tituloDoMes } from "@/components/comum";
import { cn } from "@/lib/utils";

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
    supabase.from("cartoes").select("id, nome, dia_fechamento, dia_vencimento"),
    buscarTudo<ParcelaConhecida>((i, f) =>
      supabase
        .from("lancamentos")
        .select("id, compra_id, cartao_id, descricao, data, parcela_numero, parcela_total, valor_centavos, vencimento_fatura, categoria_id")
        .not("compra_id", "is", null)
        .gte("vencimento_fatura", `${somarMeses(mes, -24)}-01`)
        .order("id")
        .range(i, f),
    ),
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
  const [lancamentosDoMes, catR, orcR, metaR, cartoesR, parcelasConhecidas] = dados;
  const cartoes = (cartoesR.data ?? []) as { id: string; nome: string; dia_fechamento: number; dia_vencimento: number }[];

  // Parcelas futuras previstas (o banco só manda as já lançadas) que caem neste mês.
  const dataHoje = hoje();
  const previstas = cartoes.flatMap((c) => {
    const regra = { diaFechamento: c.dia_fechamento, diaVencimento: c.dia_vencimento };
    return parcelasPrevistas(
      parcelasConhecidas.filter((l) => l.cartao_id === c.id),
      new Map([[c.id, regra]]),
      faturaDaCompra(dataHoje, regra).mesCaixa,
    );
  });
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
  const semPlano = v.receitas === 0 && v.aporte === 0 && v.fixos.previsto === 0 && v.variaveis.every((g) => g.previsto === 0);
  const negativo = v.disponivel < 0;
  const configurar = `/orcamento/mes?mes=${mes}`;

  return (
    <>
      {cabecalho}
      <div className="space-y-5">
        <Mensagens erro={sp.erro} ok={sp.ok} />
        {falha && <Mensagens erro={`Falta atualizar o banco (rode a migração nova no SQL Editor do Supabase): ${falha}`} />}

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
          <p className="mt-1 text-5xl font-bold tracking-tight tabular-nums sm:text-6xl">
            {negativo ? "−" : ""}
            {formatarReais(Math.abs(v.disponivel))}
          </p>
        </section>

        {semPlano && (
          <p className="rounded-xl border border-dashed border-border bg-card px-5 py-4 text-sm text-muted-foreground">
            Ainda não há receitas, aporte nem orçamento para {tituloDoMes(mes).toLowerCase()}.{" "}
            <Link href={configurar} className="font-medium text-primary hover:underline">
              Configurar o mês
            </Link>
          </p>
        )}

        {/* Compilado por categoria */}
        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <p className="font-semibold">Por categoria</p>
            <Link href={configurar} className="text-xs font-medium text-primary hover:underline">
              Ajustar orçamento
            </Link>
          </div>

          {/* Fixo/variável é só classificação: cada subcategoria fica no seu grupo. */}
          {v.grupos.map((g) => (
            <Grupo key={g.id} grupo={g} />
          ))}

          {v.parcelas.itens.length > 0 && (
            <Bloco
              icone={<CreditCardIcon className="size-4" />}
              titulo="Parcelas"
              direita={formatarReais(v.parcelas.total)}
              rodape={`${v.parcelas.itens.length} ${v.parcelas.itens.length === 1 ? "parcela" : "parcelas"} nas faturas`}
            >
              {/* Por categoria só para ver: cada parcela conta uma vez, aqui no bloco. */}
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
                        </span>
                      </span>
                      <span className="font-medium tabular-nums">{formatarReais(g.total)}</span>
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

          <div className="flex items-center gap-3 border-t border-border bg-muted/30 px-5 py-3.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              <WalletIcon className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">Livre (sem orçamento)</span>
              <span className="block text-xs text-muted-foreground">O que sobra fora dos limites das categorias</span>
            </span>
            <span className={cn("text-sm font-bold tabular-nums", v.livre < 0 && "text-rose-500")}>{formatarReais(v.livre)}</span>
          </div>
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
        {fixo ? "reservado" : <Sobra linha={s} />}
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
