// Planejamento: como o ano termina com o orçamento atual e com as simulações ligadas.
// Só leitura do orçamento; as simulações ficam em tabela própria. Regras em src/lib/planejamento.ts.
import { Suspense } from "react";
import { ChevronDownIcon, TriangleAlertIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { hoje, mesDe, nomeDoMes } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";
import { arvore } from "@/lib/categorias";
import { mesPadrao } from "@/lib/mes";
import { carregarDadosOrcamento } from "@/lib/orcamento-dados";
import { visaoDoAno } from "@/lib/orcamento";
import { COLUNAS_SIMULACAO, planejar, textoPorMes, type Efeito, type Par, type Simulacao } from "@/lib/planejamento";
import { AvisoConfig } from "../../aviso-config";
import { Cabecalho, CartaoPainel, Mensagens } from "@/components/comum";
import { cn } from "@/lib/utils";
import { GraficoEconomia } from "./grafico-economia";
import { Simulacoes } from "./simulacoes";

export default function Pagina() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <Conteudo />
    </Suspense>
  );
}

const nomeCurto = (mes: string) => nomeDoMes(mes).split(" ")[0];
const inteiro = (c: number) => (c / 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 }).replace("-", "−");
const comSinal = (c: number) => `${c > 0 ? "+" : c < 0 ? "−" : ""}${formatarReais(Math.abs(c))}`;
const BOM = "text-emerald-600 dark:text-emerald-400";
const RUIM = "text-rose-500";

async function Conteudo() {
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const dataHoje = hoje();
  const de = mesPadrao(dataHoje);
  const ano = Number(de.slice(0, 4));
  const ate = `${ano}-12`;
  const periodo = de === ate ? nomeDoMes(de) : `${nomeCurto(de)} a dezembro de ${ano}`;
  const cabecalho = <Cabecalho secao={`De ${periodo}`} titulo="Planejamento" />;

  const [dados, simR, metasR] = await Promise.all([
    carregarDadosOrcamento(supabase, `${ano}-01`, ate, dataHoje).catch((e: Error) => e),
    supabase.from("simulacoes").select(COLUNAS_SIMULACAO).order("created_at").order("id"),
    supabase.from("metas").select("mes, economia_centavos").gte("mes", `${de}-01`).lte("mes", `${ate}-01`),
  ]);
  const falha = dados instanceof Error ? dados : metasR.error;
  if (dados instanceof Error || falha) {
    return (
      <>
        {cabecalho}
        <Mensagens erro={`Não consegui ler o orçamento: ${falha?.message}`} />
      </>
    );
  }
  const simulacoes = (simR.data ?? []) as Simulacao[];
  const metas = new Map((metasR.data ?? []).map((m) => [String(m.mes).slice(0, 7), Number(m.economia_centavos)]));
  // Os meses à frente entram como previsto: aqui o orçamento variável conta inteiro, mesmo em andamento.
  const visao = visaoDoAno({ ano, mesAtual: mesDe(dataHoje), mesAte: "0000-00", ...dados });
  const p = planejar({ visao, de, simulacoes });
  const ligadas = simulacoes.filter((s) => s.ativa).length;
  const maior = Math.max(1, p.parcelas, ...p.grupos.flatMap((g) => [g.base, g.simulado]));
  const alertas = p.meses.flatMap((m) => {
    const e = m.economia.simulado;
    const meta = metas.get(m.mes) ?? 0;
    return e < 0 ? [{ mes: m.mes, texto: `fecha ${formatarReais(-e)} no negativo` }] : e < meta ? [{ mes: m.mes, texto: `sobra ${formatarReais(e)}, abaixo do aporte de ${formatarReais(meta)}` }] : [];
  });
  const emAlerta = new Set(alertas.map((a) => a.mes));

  return (
    <>
      {cabecalho}
      <div className="space-y-5">
        {simR.error && (
          <Mensagens
            erro={`Para simular, falta atualizar o banco: rode a migração 20261229000000_simulacoes.sql no SQL Editor do Supabase (${simR.error.message}).`}
          />
        )}

        <div className="grid gap-px overflow-hidden rounded-xl border border-border bg-border shadow-sm sm:grid-cols-3">
          <Indicador rotulo="Economia prevista" par={p.economia} ligadas={ligadas} subirEhBom destaque />
          <Indicador rotulo="Gastos previstos" par={p.gastos} ligadas={ligadas} subirEhBom={false} />
          <Indicador rotulo="Receitas previstas" par={p.receitas} ligadas={ligadas} subirEhBom />
        </div>
        {p.antes.meses.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {p.antes.meses.length === 1 ? nomeDoMes(p.antes.meses[0]).replace(/^./, (c) => c.toUpperCase()) : `De ${nomeCurto(p.antes.meses[0])} a ${nomeDoMes(p.antes.meses.at(-1)!)}`}
            , fora deste período, {p.antes.economia < 0 ? "fecha em" : "economiza"} {formatarReais(p.antes.economia)}, contando o orçamento inteiro. Com isso, {ano} inteiro termina com{" "}
            <span className="font-medium text-foreground">{formatarReais(p.antes.economia + p.economia.simulado)}</span> de economia.
          </p>
        )}

        <Simulacoes
          itens={simulacoes.map((s) => ({ ...s, impacto: p.impactos.get(s.id)!.economia, depois: p.impactos.get(s.id)!.depois }))}
          grupos={arvore(dados.categorias)}
          porMes={Object.fromEntries(p.porMes)}
          valores={Object.fromEntries(p.valores)}
          de={de}
          ate={ate}
          bloqueada={simR.error != null}
        />

        {alertas.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <p className="flex items-center gap-2 font-medium">
              <TriangleAlertIcon className="size-4 shrink-0" />
              {alertas.length === 1 ? "1 mês pede atenção" : `${alertas.length} meses pedem atenção`}
            </p>
            <ul className="mt-1 space-y-0.5 text-xs tabular-nums">
              {alertas.map((a) => (
                <li key={a.mes}>
                  <span className="font-medium capitalize">{nomeCurto(a.mes)}</span> {a.texto}
                </li>
              ))}
            </ul>
          </div>
        )}

        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <p className="border-b border-border px-5 py-4 text-sm font-semibold">Gastos por categoria</p>
          <ul className="divide-y divide-border">
            {p.grupos.map((g) => (
              <LinhaGasto key={g.id} nome={g.nome} cor={g.cor} par={g} porMes={p.porMes.get(g.id)} maior={maior} efeitos={g.efeitos}>
                {g.subs.map((s) => (
                  <Sub key={s.id} nome={s.nome} par={s} porMes={p.porMes.get(s.id)} efeitos={s.efeitos} />
                ))}
              </LinhaGasto>
            ))}
            {p.parcelas > 0 && (
              <LinhaGasto nome="Parcelas já feitas" nota="fora dos orçamentos das categorias" cor={null} par={{ base: p.parcelas, simulado: p.parcelas }} maior={maior}>
                {p.parcelasPorGrupo.map((g) => (
                  <Sub key={g.id} nome={g.nome} par={{ base: g.valor, simulado: g.valor }} />
                ))}
              </LinhaGasto>
            )}
          </ul>
          <div className="flex items-baseline justify-between gap-3 border-t border-border bg-muted/30 px-5 py-3 text-sm font-semibold tabular-nums">
            <span>
              Total
              <span className="block text-xs font-normal text-muted-foreground">
                {textoPorMes(p.meses.map((m) => ({ mes: m.mes, centavos: m.gastos.base })))}
              </span>
            </span>
            <span>
              {formatarReais(p.gastos.simulado)}
              <Diferenca par={p.gastos} subirEhBom={false} />
            </span>
          </div>
        </section>

        <CartaoPainel titulo="Economia acumulada">
          <GraficoEconomia
            comSimulacao={ligadas > 0}
            pontos={p.meses.map((m) => ({ mes: m.mes, base: m.acumulada.base, simulado: m.acumulada.simulado }))}
          />
          <table className="mt-5 w-full text-xs tabular-nums sm:text-sm">
            <thead>
              <tr className="text-end text-xs text-muted-foreground">
                <th className="pb-2 text-start font-medium">Em R$</th>
                <th className="pb-2 font-medium">Receitas</th>
                <th className="pb-2 font-medium">Gastos</th>
                <th className="pb-2 font-medium">Economia</th>
                <th className="pb-2 font-medium">Acumulada</th>
              </tr>
            </thead>
            <tbody>
              {p.meses.map((m) => (
                <tr key={m.mes} className={cn("border-t border-border align-top", emAlerta.has(m.mes) && "bg-amber-50 dark:bg-amber-500/10")}>
                  <td className="py-2 ps-1 text-start font-medium capitalize">
                    {nomeCurto(m.mes).slice(0, 3)}
                  </td>
                  <Celula par={m.receitas} />
                  <Celula par={m.gastos} />
                  <Celula par={m.economia} />
                  <Celula par={m.acumulada} forte />
                </tr>
              ))}
            </tbody>
          </table>
          {ligadas > 0 && <p className="mt-3 text-xs text-muted-foreground">O valor menor, embaixo, é o do orçamento atual, onde a simulação muda algo.</p>}
        </CartaoPainel>

        <p className="text-xs text-muted-foreground">
          Economia = receitas − gastos; o aporte faz parte dela. Aqui o orçamento variável conta inteiro, como se você fosse usar
          tudo; por isso o número pode ser menor que o da visão do ano, que nos meses em andamento soma só o já gasto.
        </p>
      </div>
    </>
  );
}

function Diferenca({ par, subirEhBom, bloco }: { par: Par; subirEhBom: boolean; bloco?: boolean }) {
  const d = par.simulado - par.base;
  if (!d) return null;
  return <span className={cn("text-xs font-medium", bloco ? "block" : "ms-2", d > 0 === subirEhBom ? BOM : RUIM)}>{comSinal(d)}</span>;
}

function Indicador({ rotulo, par, ligadas, subirEhBom, destaque }: { rotulo: string; par: Par; ligadas: number; subirEhBom: boolean; destaque?: boolean }) {
  return (
    <div className="bg-card px-5 py-4 tabular-nums">
      <p className="text-xs font-medium text-muted-foreground">{rotulo}</p>
      <p className={cn("mt-1 text-2xl font-bold tracking-tight", par.simulado < 0 ? RUIM : destaque && "text-primary")}>{formatarReais(par.simulado)}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {!ligadas ? (
          "pelo orçamento atual"
        ) : par.simulado === par.base ? (
          "igual ao orçamento atual"
        ) : (
          <>
            sem simular: {formatarReais(par.base)}
            <Diferenca par={par} subirEhBom={subirEhBom} />
          </>
        )}
      </p>
    </div>
  );
}

/** Categoria; clicar abre as subcategorias (e, na categoria sem elas, as simulações que a mudam). */
function LinhaGasto({
  nome,
  nota,
  cor,
  par,
  porMes,
  maior,
  efeitos = [],
  children,
}: {
  nome: string;
  nota?: string;
  cor: string | null;
  par: Par;
  /** Valor por mês no orçamento atual, já em texto. */
  porMes?: string;
  maior: number;
  efeitos?: Efeito[];
  children?: React.ReactNode[];
}) {
  const abre = Boolean(children?.length || efeitos.length);
  const cabeca = (
    <>
      <span className="flex items-start gap-2 text-sm">
        <ChevronDownIcon aria-hidden="true" className={cn("mt-0.5 size-4 shrink-0 -rotate-90 text-muted-foreground transition-transform group-open:rotate-0", !abre && "invisible")} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{nome}</span>
          {nota && <span className="block text-xs text-muted-foreground">{nota}</span>}
          <Base par={par} porMes={porMes} />
        </span>
        <span className="shrink-0 text-end font-semibold tabular-nums">
          {formatarReais(par.simulado)}
          <Diferenca par={par} subirEhBom={false} bloco />
        </span>
      </span>
      <span className="ms-6 mt-2 block h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span className="block h-full rounded-full" style={{ width: `${Math.max(0, (par.simulado / maior) * 100)}%`, background: cor ?? "var(--chart-muted)" }} />
      </span>
    </>
  );
  if (!abre) return <li className="px-5 py-3">{cabeca}</li>;
  return (
    <li>
      <details className="group">
        <summary className="block cursor-pointer list-none px-5 py-3 transition-colors hover:bg-muted/50 [&::-webkit-details-marker]:hidden">{cabeca}</summary>
        <div className="border-t border-border/60 bg-muted/20 py-1.5 ps-11 pe-5">
          <Efeitos efeitos={efeitos} />
          {children && children.length > 0 && <ul>{children}</ul>}
        </div>
      </details>
    </li>
  );
}

/** Linha de apoio: o valor por mês do orçamento e, se a simulação mudou algo, o total sem ela. */
function Base({ par, porMes }: { par: Par; porMes?: string }) {
  const partes = [porMes, par.base !== par.simulado && par.base !== 0 && `sem simular: ${formatarReais(par.base)}`].filter(Boolean);
  if (!partes.length) return null;
  return <span className="block text-xs font-normal text-muted-foreground tabular-nums">{partes.join(" · ")}</span>;
}

function Sub({ nome, par, porMes, efeitos = [] }: { nome: string; par: Par; porMes?: string; efeitos?: Efeito[] }) {
  return (
    <li className="py-1.5 text-sm">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block truncate">{nome}</span>
          <Base par={par} porMes={porMes} />
        </span>
        <span className="shrink-0 text-end font-medium tabular-nums">
          {formatarReais(par.simulado)}
          <Diferenca par={par} subirEhBom={false} bloco />
        </span>
      </div>
      <Efeitos efeitos={efeitos} />
    </li>
  );
}

/** Simulações ligadas que mudam a linha. */
function Efeitos({ efeitos }: { efeitos: Efeito[] }) {
  return efeitos.map((e) => (
    <p key={e.id} className="flex justify-between gap-3 py-0.5 text-xs text-muted-foreground tabular-nums">
      <span className="min-w-0 truncate">↳ {e.nome}</span>
      <span className="shrink-0">{comSinal(e.valor)}</span>
    </p>
  ));
}

function Celula({ par, forte }: { par: Par; forte?: boolean }) {
  return (
    <td className={cn("py-2 pe-1 text-end", forte && "font-semibold", par.simulado < 0 && RUIM)}>
      {inteiro(par.simulado)}
      {par.simulado !== par.base && <span className="block text-[10px] font-normal text-muted-foreground">{inteiro(par.base)}</span>}
    </td>
  );
}
