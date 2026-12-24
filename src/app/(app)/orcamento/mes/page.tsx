// Configurar o orçamento do mês. Formato adaptado da tela de orçamentos do Securo
// (AGPL-3.0), frontend/src/pages/budgets.tsx — ver THIRD_PARTY_NOTICES.md.
import { Suspense } from "react";
import Link from "next/link";
import { CopyIcon, PiggyBankIcon, RepeatIcon, SparklesIcon, TagIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { ehMes, hoje, mesDe, somarMeses } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";
import { arvore, type Categoria, type Grupo, type TipoCategoria } from "@/lib/categorias";
import { carregarDadosOrcamento } from "@/lib/orcamento-dados";
import { mediaRecente, orcadoPorMes, parcelaNoOrcamento, realizadoAVista } from "@/lib/orcamento";
import { contaNoResultado } from "@/lib/lancamentos";
import { AvisoConfig } from "../../../aviso-config";
import { Cabecalho, Mensagens, SeletorDeMes, botao, botaoSecundario, tituloDoMes } from "@/components/comum";
import { cn } from "@/lib/utils";
import { Abas } from "../abas";
import { copiarMesAnterior, salvarOrcamento, sugerirPeloHistorico } from "../acoes";

export default function Pagina(props: PageProps<"/orcamento/mes">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <Conteudo searchParams={props.searchParams} />
    </Suspense>
  );
}

type Dados = {
  real: (cat: string, mes: string) => number;
  orcado: Map<string, number>;
  historico: string[]; // 6 meses anteriores, do mais antigo ao mais recente
  media: (cat: string) => number;
};

async function Conteudo({ searchParams }: Pick<PageProps<"/orcamento/mes">, "searchParams">) {
  const sp = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const mes = ehMes(sp.mes) ? sp.mes : mesDe(hoje());
  const ano = Number(mes.slice(0, 4));

  const [carregado, metaR] = await Promise.all([
    carregarDadosOrcamento(supabase, somarMeses(mes, -6), mes, hoje()).catch((e: Error) => e),
    supabase.from("metas").select("economia_centavos").eq("mes", `${mes}-01`).maybeSingle(),
  ]);
  const meta = Number(metaR.data?.economia_centavos ?? 0);
  const cabecalho = (
    <Cabecalho
      secao="Orçamento"
      titulo={`Configurar ${tituloDoMes(mes).toLowerCase()}`}
      acao={
        <div className="flex flex-wrap items-center gap-2">
          <Abas atual="mes" ano={ano} mes={mes} />
          <SeletorDeMes mes={mes} href={(m) => `/orcamento/mes?mes=${m}`} />
        </div>
      }
    />
  );
  if (carregado instanceof Error) {
    return (
      <>
        {cabecalho}
        <Mensagens erro={`Não consegui ler o orçamento: ${carregado.message}`} />
      </>
    );
  }

  const { categorias, lancamentos, orcamentos, primeiroMes } = carregado;
  const tipoDe = new Map(categorias.map((c) => [c.id, c.tipo]));
  const orcadoTodos = orcadoPorMes(orcamentos);
  // Parcela de categoria com orçamento no mês gasta o orçamento dela (entra no realizado e sai das parcelas).
  const realizado = realizadoAVista(lancamentos, tipoDe, orcadoTodos);
  const orcado = orcadoTodos.get(mes) ?? new Map<string, number>();
  const parcelasDoMes = lancamentos
    .filter((l) => l.compra_id && l.mes_caixa.startsWith(mes) && contaNoResultado(l) && !parcelaNoOrcamento(l, tipoDe, orcadoTodos))
    .reduce((s, l) => s - Number(l.valor_centavos), 0);
  const dados: Dados = {
    real: (cat, m) => realizado.get(m)?.get(cat) ?? 0,
    orcado,
    historico: Array.from({ length: 6 }, (_, i) => somarMeses(mes, i - 6)),
    media: (cat) => mediaRecente(realizado, cat, mes, primeiroMes),
  };
  const grupos = arvore(categorias);
  const totalDo = (tipo: TipoCategoria) =>
    categorias.filter((c) => c.tipo === tipo).reduce((s, c) => s + (orcado.get(c.id) ?? 0), 0);
  const receitas = totalDo("receita");
  const despesas = totalDo("despesa");
  const sobra = receitas - despesas - parcelasDoMes;

  return (
    <>
      {cabecalho}
      <div className="space-y-5">
        <Mensagens erro={sp.erro} ok={sp.ok} />
        {!categorias.length ? (
          <p className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
            Cadastre suas categorias em{" "}
            <Link href="/categorias" className="text-primary hover:underline">
              Categorias
            </Link>{" "}
            para montar o orçamento.
          </p>
        ) : (
          <form id="orcamento" action={salvarOrcamento.bind(null, mes)} className="space-y-5 pb-24">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-xl text-xs text-muted-foreground">
                O valor de cada categoria é o gasto <strong>novo</strong> do mês. Parcelas de compras já feitas entram
                sozinhas na visão do ano, no bloco dos cartões. <strong>Fixo</strong> é valor certo todo mês (aluguel,
                assinaturas); <strong>Fixo, 1 conta</strong> vem de uma vez só (luz, condomínio): quando chega, o previsto
                zera, mesmo se o valor for menor; <strong>Variável</strong> é o limite para gastar (mercado, ifood). “Normalmente” é a média à vista
                dos últimos 6 meses.
              </p>
              <div className="flex flex-wrap gap-2">
                <button formAction={copiarMesAnterior.bind(null, mes)} formNoValidate className={botaoSecundario}>
                  <CopyIcon className="size-4" /> Copiar mês anterior
                </button>
                <button formAction={sugerirPeloHistorico.bind(null, mes)} formNoValidate className={botaoSecundario}>
                  <SparklesIcon className="size-4" /> Sugerir pelo histórico
                </button>
              </div>
            </div>

            <section className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card px-5 py-4 shadow-sm">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
                <PiggyBankIcon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">Aporte (meta de economia) de {tituloDoMes(mes).toLowerCase()}</span>
                <span className="block text-xs text-muted-foreground">
                  Quanto vai para investimento no mês. Já sai do “Ainda posso gastar” da tela Mês.
                </span>
              </span>
              <label
                className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted has-[:checked]:bg-primary/10 has-[:checked]:text-primary"
                title="Repetir esta meta até dezembro"
              >
                <input type="checkbox" name="meta_repetir" value="sim" className="sr-only" />
                <RepeatIcon className="size-4" />
              </label>
              <span className="flex h-9 w-36 shrink-0 items-center rounded-md border border-input bg-transparent px-2.5 shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30">
                <span className="text-xs text-muted-foreground">R$</span>
                <input
                  name="meta"
                  defaultValue={paraCampo(meta)}
                  inputMode="decimal"
                  placeholder="0"
                  aria-label="Meta de economia"
                  className="w-full min-w-0 bg-transparent text-end text-sm font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-muted-foreground/60"
                />
              </span>
            </section>

            {(["despesa", "receita"] as const).map((tipo) => {
              const doTipo = grupos.filter((g) => g.tipo === tipo);
              if (!doTipo.length) return null;
              return (
                <section key={tipo} className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                  <div className="flex items-center justify-between border-b border-border px-5 py-4">
                    <p className="text-sm font-semibold">
                      {tipo === "despesa" ? "Despesas" : "Receitas"} de {tituloDoMes(mes).toLowerCase()}
                    </p>
                    <p className="text-sm font-bold tabular-nums">{formatarReais(totalDo(tipo))}</p>
                  </div>
                  {doTipo.map((g) => (
                    <BlocoGrupo key={g.id} grupo={g} mes={mes} dados={dados} />
                  ))}
                </section>
              );
            })}

            <div className="sticky bottom-24 z-20 flex lg:bottom-4 flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 px-5 py-3 shadow-lg backdrop-blur">
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <Total rotulo="Receitas" valor={receitas} className="text-emerald-600 dark:text-emerald-400" />
                <Total rotulo="Despesas" valor={despesas} />
                <Total rotulo="Parcelas já compradas" valor={parcelasDoMes} />
                <Total
                  rotulo="Sobra prevista"
                  valor={sobra}
                  className={sobra < meta ? "text-rose-500" : "text-primary"}
                />
                {meta > 0 && <Total rotulo="Meta" valor={meta} />}
              </div>
              <button className={botao}>Salvar</button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}

function Total({ rotulo, valor, className }: { rotulo: string; valor: number; className?: string }) {
  return (
    <span>
      <span className="text-muted-foreground">{rotulo} </span>
      <strong className={cn("tabular-nums", className)}>{formatarReais(valor)}</strong>
    </span>
  );
}

function BlocoGrupo({ grupo, mes, dados }: { grupo: Grupo; mes: string; dados: Dados }) {
  const cor = grupo.cor ?? "#64748b";
  const itens: Categoria[] = grupo.subcategorias.length ? grupo.subcategorias : [grupo];
  return (
    <div className="border-b border-border last:border-0">
      {grupo.subcategorias.length > 0 && (
        <p className="flex items-center gap-2 bg-muted/40 px-5 py-2 text-xs font-semibold text-muted-foreground">
          <span className="size-2 rounded-full" style={{ backgroundColor: cor }} />
          {grupo.nome}
        </p>
      )}
      <ul>
        {itens.map((c) => (
          <LinhaCategoria key={c.id} categoria={c} cor={cor} mes={mes} dados={dados} />
        ))}
      </ul>
    </div>
  );
}

const paraCampo = (centavos: number | undefined) =>
  !centavos ? "" : centavos % 100 === 0 ? String(centavos / 100) : (centavos / 100).toFixed(2).replace(".", ",");

function LinhaCategoria({ categoria: c, cor, mes, dados }: { categoria: Categoria; cor: string; mes: string; dados: Dados }) {
  const gasto = dados.real(c.id, mes);
  const orcado = dados.orcado.get(c.id);
  const media = dados.media(c.id);
  const hist = dados.historico.map((m) => dados.real(c.id, m));
  const maior = Math.max(...hist, 1);
  const proporcao = orcado ? gasto / orcado : 0;
  const receita = c.tipo === "receita";

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border/60 px-5 py-3 last:border-0 sm:flex-nowrap">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg text-white" style={{ backgroundColor: cor }}>
        <TagIcon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{c.nome}</span>
        <span className="block text-xs text-muted-foreground">
          {media > 0 ? `normalmente ${formatarReais(media)}` : "sem histórico"}
        </span>
      </span>

      <span className="hidden h-7 items-end gap-0.5 md:flex" title="Últimos 6 meses (à vista)">
        {hist.map((v, i) => (
          <span
            key={i}
            className="w-1.5 rounded-sm bg-muted-foreground/30"
            style={{ height: `${Math.max(8, (v / maior) * 100)}%`, opacity: v > 0 ? 1 : 0.4 }}
          />
        ))}
      </span>

      <span className="w-40 shrink-0">
        <span className="block text-xs text-muted-foreground">
          {receita ? "Recebido" : "Gasto"}{" "}
          <strong className="text-sm text-foreground tabular-nums">{formatarReais(gasto)}</strong>
        </span>
        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
          <span
            className={cn(
              "block h-full rounded-full",
              receita ? "bg-emerald-500" : proporcao > 1 ? "bg-rose-500" : "bg-amber-400",
            )}
            style={{ width: `${Math.min(100, proporcao * 100)}%` }}
          />
        </span>
      </span>

      {!receita && (
        <select
          name={`f:${c.id}`}
          defaultValue={!c.fixa ? "variavel" : c.conta_unica ? "unica" : "fixa"}
          aria-label={`${c.nome}: fixo ou variável`}
          title="Variável: limite para gastar (mercado, ifood). Fixo: valor previsto todo mês; se vier menos, a diferença continua prevista. Fixo, 1 conta: vem numa conta só (luz, aluguel); quando ela chega, o previsto zera."
          className="h-8 w-32 shrink-0 cursor-pointer rounded-md border border-input bg-transparent px-1.5 text-xs outline-none focus-visible:border-ring dark:bg-input/30"
        >
          <option value="variavel">Variável</option>
          <option value="fixa">Fixo</option>
          <option value="unica">Fixo, 1 conta</option>
        </select>
      )}

      <label
        className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted has-[:checked]:bg-primary/10 has-[:checked]:text-primary"
        title="Repetir este valor até dezembro"
      >
        <input type="checkbox" name={`r:${c.id}`} value="sim" className="sr-only" />
        <RepeatIcon className="size-4" />
      </label>

      <span className="flex h-9 w-36 shrink-0 items-center rounded-md border border-input bg-transparent px-2.5 shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30">
        <span className="text-xs text-muted-foreground">R$</span>
        <input
          name={`v:${c.id}`}
          defaultValue={paraCampo(orcado)}
          inputMode="decimal"
          placeholder="0"
          aria-label={`Valor previsto para ${c.nome}`}
          className="w-full min-w-0 bg-transparent text-end text-sm font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-muted-foreground/60"
        />
      </span>
    </li>
  );
}
