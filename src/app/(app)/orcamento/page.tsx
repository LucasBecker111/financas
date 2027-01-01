// Visão do ano: receitas, despesas e parcelas de janeiro a dezembro, com o saldo
// de cada mês e o acumulado. Meses passados = realizado; os demais = previsto.
import { Suspense } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { hoje, mesDe, nomeDoMes } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";
import { carregarDadosOrcamento } from "@/lib/orcamento-dados";
import { parcelasNosOrcamentos, parcelasQueSomam, visaoDoAno, type LinhaAno, type Situacao } from "@/lib/orcamento";
import { arvore } from "@/lib/categorias";
import { EditarCategoria, JanelaCategoria } from "@/components/janela-categoria";
import { AvisoConfig } from "../../aviso-config";
import { Cabecalho, Mensagens } from "@/components/comum";
import { cn } from "@/lib/utils";
import { Abas } from "./abas";
import { CelulaPrevisto, EditorDoPrevisto } from "./editar-previsto";
import { GruposRecolhiveis, LinhaDoGrupo, Seta } from "./grupos-recolhiveis";
import { MesNoCelular } from "./mes-no-celular";
import { mesPadrao } from "@/lib/mes";

export default function Pagina(props: PageProps<"/orcamento">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <Conteudo searchParams={props.searchParams} />
    </Suspense>
  );
}

const divisoria =
  "relative min-w-0 before:absolute before:-start-2.5 before:top-1.5 before:bottom-1.5 before:w-px before:bg-border before:content-['']";

/** Valor compacto para a tabela: sem centavos. */
const curto = (centavos: number) =>
  centavos === 0
    ? "—"
    : (centavos / 100).toLocaleString("pt-BR", { maximumFractionDigits: 0, minimumFractionDigits: 0 });

async function Conteudo({ searchParams }: Pick<PageProps<"/orcamento">, "searchParams">) {
  const sp = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const mesAtual = mesDe(hoje());
  const anoPedido = Number(sp.ano);
  // Sem ano escolhido, abre no ano do mês da tela Mês (em dezembro já é o seguinte).
  const ano = Number.isInteger(anoPedido) && anoPedido >= 2000 && anoPedido <= 2100 ? anoPedido : Number(mesPadrao(hoje()).slice(0, 4));
  const mesDoAno = mesAtual.startsWith(String(ano)) ? mesAtual : `${ano}-01`;

  const cabecalho = (
    <Cabecalho
      secao="Orçamento"
      titulo={`Visão de ${ano}`}
      acao={
        <div className="flex flex-wrap items-center gap-2">
          <Abas atual="ano" ano={ano} mes={mesDoAno} />
          <div className="flex items-center gap-1">
            <Link href={`/orcamento?ano=${ano - 1}`} className="grid size-9 place-items-center rounded-md border border-border bg-card hover:bg-muted" aria-label="Ano anterior">
              <ChevronLeftIcon className="size-4" />
            </Link>
            <span className="inline-flex h-9 items-center rounded-md border border-border bg-card px-4 text-sm font-medium tabular-nums">{ano}</span>
            <Link href={`/orcamento?ano=${ano + 1}`} className="grid size-9 place-items-center rounded-md border border-border bg-card hover:bg-muted" aria-label="Próximo ano">
              <ChevronRightIcon className="size-4" />
            </Link>
          </div>
        </div>
      }
    />
  );

  const carregado = await carregarDadosOrcamento(supabase, `${ano}-01`, `${ano}-12`, hoje()).catch((e: Error) => e);
  if (carregado instanceof Error) {
    return (
      <>
        {cabecalho}
        <Mensagens erro={`Não consegui ler o orçamento: ${carregado.message}`} />
      </>
    );
  }
  // Em andamento: do mês atual até o da tela Mês (a fatura dele já está correndo).
  const v = visaoDoAno({ ano, mesAtual, mesAte: mesPadrao(hoje()), ...carregado });
  const somaAno = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
  // Grupos que dá para abrir (têm subcategoria), com o bloco no id: o mesmo grupo aparece em despesas e parcelas.
  const idsDosGrupos = (criterio: (l: LinhaAno) => boolean) => (
    [
      ["r", v.receitas],
      ["d", v.despesas],
      ["p", v.parcelas],
    ] as const
  ).flatMap(([pre, ls]) => ls.filter(criterio).map((l) => `${pre}:${l.id}`));
  const receitasAno = somaAno(v.totais.receitas);
  const despesasAno = somaAno(v.totais.despesas);
  const economia = v.totais.acumulado[11];
  const passados = v.meses.filter((m) => m.situacao === "realizado").length;
  // No celular, um mês por vez: abre no da tela Mês (em outro ano, em janeiro).
  const mesInicial = Math.max(0, v.meses.findIndex((m) => m.mes === mesPadrao(hoje())));
  const ateAgora = passados ? v.totais.acumulado[passados - 1] : 0;

  return (
    <>
      {cabecalho}
      <div className="space-y-5">
        <Mensagens erro={sp.erro} ok={sp.ok} />

        <div className="rounded-xl border border-border bg-card px-5 py-4 shadow-sm">
          <div className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-4">
            <Indicador rotulo={`Receitas em ${ano}`} valor={receitasAno} className="text-emerald-600 dark:text-emerald-400" />
            <Indicador rotulo={`Despesas em ${ano}`} valor={despesasAno} divisoria />
            <Indicador
              rotulo="Economia no ano"
              valor={economia}
              className={economia < 0 ? "text-rose-500" : "text-primary"}
              divisoria
              nota="realizado + previsto; mês em andamento, só o já gasto nas variáveis"
            />
            <Indicador
              rotulo="Economizado até agora"
              valor={ateAgora}
              className={ateAgora < 0 ? "text-rose-500" : ""}
              divisoria
              nota={passados ? `meses fechados (${passados})` : "nenhum mês fechado neste ano"}
            />
          </div>
        </div>

        {!carregado.categorias.length && (
          <p className="text-sm text-muted-foreground">
            Cadastre suas categorias em{" "}
            <Link href="/categorias" className="text-primary hover:underline">
              Categorias
            </Link>{" "}
            e defina os valores em{" "}
            <Link href={`/orcamento/mes?mes=${mesDoAno}`} className="text-primary hover:underline">
              Configurar mês
            </Link>
            .
          </p>
        )}

        <MesNoCelular
          key={ano}
          inicial={mesInicial}
          meses={v.meses.map((m, i) => ({
            ...m,
            receitas: v.totais.receitas[i],
            despesas: v.totais.despesas[i],
            saldo: v.totais.saldo[i],
            acumulado: v.totais.acumulado[i],
          }))}
        >
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <JanelaCategoria grupos={arvore(carregado.categorias)}>
          <EditorDoPrevisto>
          <GruposRecolhiveis ids={idsDosGrupos((l) => l.subs.length > 0)} comVazias={idsDosGrupos((l) => l.subs.some((s) => escondida(l, s)))}>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-xs max-lg:text-sm max-lg:[&_td]:px-2 max-lg:[&_td]:py-2.5 max-lg:[&_td:last-child]:pe-3 max-lg:[&_th]:px-2 max-lg:[&_th:last-child]:pe-3 max-lg:[&_:is(td,th):first-child]:ps-3 max-lg:[&_[data-grupo]_td:first-child]:ps-7 lg:min-w-[1100px] tabular-nums">
              <thead>
                <tr>
                  <th className="sticky start-0 z-10 lg:w-52 border-b border-border bg-card px-4 py-3 text-start text-xs font-medium text-muted-foreground">
                    Em R$
                  </th>
                  {v.meses.map(({ mes, situacao }, i) => (
                    <th key={mes} data-m={i} className={cn("border-b border-border px-2 py-2 text-end font-medium", fundo(situacao))}>
                      <Link href={`/orcamento/mes?mes=${mes}`} className="block hover:text-primary" title="Configurar este mês">
                        <span className="block capitalize">{nomeDoMes(mes).slice(0, 3)}</span>
                        <span className="block text-[9px] font-semibold tracking-wide text-muted-foreground uppercase">
                          {situacao === "realizado" ? "real" : situacao === "atual" ? "andamento" : "previsto"}
                        </span>
                      </Link>
                    </th>
                  ))}
                  <th className="border-b border-border px-4 py-2 text-end font-semibold">
                    <span className="lg:hidden">Ano</span>
                    <span className="hidden lg:inline">Total</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <Secao titulo="Receitas" valores={v.totais.receitas} meses={v.meses} cor="text-emerald-600 dark:text-emerald-400" />
                {v.receitas.map((l) => (
                  <Linhas key={l.id} linha={l} meses={v.meses} prefixo="r" />
                ))}
                <Secao titulo="Despesas" valores={v.totais.despesas.map((t, i) => t - parcelasQueSomam(v.parcelas, i))} meses={v.meses} />
                {v.despesas.map((l) => (
                  <Linhas key={l.id} linha={l} meses={v.meses} prefixo="d" />
                ))}
                {v.parcelas.length > 0 && (
                  <>
                    <Secao
                      titulo="Parcelas no cartão"
                      valores={v.meses.map((_, i) => parcelasQueSomam(v.parcelas, i))}
                      meses={v.meses}
                    />
                    {v.parcelas.map((l) => (
                      <Linhas key={l.id} linha={l} meses={v.meses} prefixo="p" />
                    ))}
                    {v.meses.some((_, i) => parcelasNosOrcamentos(v.parcelas, i)) && (
                      <JaNosOrcamentos valores={v.meses.map((_, i) => parcelasNosOrcamentos(v.parcelas, i))} meses={v.meses} />
                    )}
                  </>
                )}
              </tbody>
              {/* No celular, estes totais ficam no resumo do mês, em cima. */}
              <tfoot className="max-lg:hidden">
                <Rodape titulo="Receitas" valores={v.totais.receitas} meses={v.meses} />
                <Rodape titulo="Despesas" valores={v.totais.despesas} meses={v.meses} />
                <Rodape titulo="Saldo do mês" valores={v.totais.saldo} meses={v.meses} sinal />
                <Rodape titulo="Saldo acumulado" valores={v.totais.acumulado} meses={v.meses} sinal destaque />
              </tfoot>
            </table>
          </div>
          </GruposRecolhiveis>
          </EditorDoPrevisto>
          </JanelaCategoria>
        </div>
        </MesNoCelular>
        <p className="px-1 text-xs text-muted-foreground">
          Clique num valor previsto (do mês atual em diante) para mudar o orçamento, e no nome da categoria (ou no lápis) para renomear ou excluir. Regime de caixa: compras no cartão contam no mês do vencimento da fatura. Categorias mostram o gasto à vista;
          parcelas de compras já feitas (inclusive as previstas, que o banco ainda não lançou) ficam no bloco Parcelas
          no cartão, pela categoria da compra; parcela de categoria com orçamento no mês gasta esse orçamento e aparece
          no bloco entre parênteses, sem somar de novo. Nos meses à frente vale o previsto, ou o
          realizado quando já passou dele. Nos meses em andamento, as despesas variáveis mostram gasto/previsto e só o
          gasto soma; salário e fixos entram pelo previsto até acontecerem. Pagamentos de fatura, transferências e aportes ficam de fora.
        </p>
      </div>
    </>
  );
}

const fundo = (s: Situacao) => (s === "atual" ? "bg-primary/[0.06]" : "");

function Indicador({
  rotulo,
  valor,
  className,
  divisoria: comDivisoria,
  nota,
}: {
  rotulo: string;
  valor: number;
  className?: string;
  divisoria?: boolean;
  nota?: string;
}) {
  return (
    <div className={cn("min-w-0", comDivisoria && divisoria)}>
      <p className="mb-1 text-xs font-medium text-muted-foreground">{rotulo}</p>
      <p className={cn("text-lg font-bold tabular-nums sm:text-xl", className)}>{formatarReais(valor)}</p>
      {nota && <p className="mt-0.5 text-[11px] text-muted-foreground">{nota}</p>}
    </div>
  );
}

type Meses = { mes: string; situacao: Situacao }[];

function Secao({ titulo, valores, meses, cor }: { titulo: string; valores: number[]; meses: Meses; cor?: string }) {
  return (
    <tr className="bg-muted/50">
      <td className="sticky start-0 z-10 border-y border-border bg-muted px-4 py-2 text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
        {titulo}
      </td>
      {valores.map((x, i) => (
        <td key={i} data-m={i} className={cn("border-y border-border px-2 py-2 text-end font-bold", cor, fundo(meses[i].situacao))}>
          {curto(x)}
        </td>
      ))}
      <td className={cn("border-y border-border px-4 py-2 text-end font-bold", cor)}>{curto(valores.reduce((s, x) => s + x, 0))}</td>
    </tr>
  );
}

const temValor = (s: LinhaAno) => s.valores.some((x) => x !== 0) || !!s.andamento?.some((a) => a && a.previsto > 0);
/** Subcategoria sem valor no ano fica escondida; se todas do grupo estão assim, abrir o grupo mostra todas. */
const escondida = (grupo: LinhaAno, s: LinhaAno) => !temValor(s) && grupo.subs.some(temValor);

function Linhas({ linha, meses, prefixo }: { linha: LinhaAno; meses: Meses; prefixo: string }) {
  const { subs } = linha;
  const grupo = subs.length ? `${prefixo}:${linha.id}` : null;
  return (
    <>
      <Linha nome={linha.nome} cor={linha.cor} valores={linha.valores} noOrcamento={linha.noOrcamento} andamento={linha.andamento} orcavel={linha.orcavel} id={linha.id} receita={prefixo === "r"} meses={meses} editavel={prefixo !== "p" && (!!linha.orcavel || subs.length > 0)} forte abre={grupo} />
      {subs.map((s) => (
        <Linha
          key={s.id}
          nome={s.nome}
          valores={s.valores}
          noOrcamento={s.noOrcamento}
          andamento={s.andamento}
          orcavel={s.orcavel}
          id={s.id}
          receita={prefixo === "r"}
          meses={meses}
          recuo
          editavel={prefixo !== "p"}
          vazia={escondida(linha, s)}
          grupo={grupo}
        />
      ))}
    </>
  );
}

function Linha({
  nome,
  cor,
  valores,
  noOrcamento,
  andamento,
  orcavel,
  id,
  receita,
  editavel,
  meses,
  forte,
  recuo,
  vazia,
  abre,
  grupo,
}: {
  nome: string;
  cor?: string | null;
  valores: number[];
  /** Parcelas: parte que já conta no orçamento da categoria. */
  noOrcamento?: number[];
  andamento?: LinhaAno["andamento"];
  orcavel?: LinhaAno["orcavel"];
  id: string;
  receita: boolean;
  /** O nome abre a edição da categoria (no bloco Parcelas e em "Sem categoria", não). */
  editavel: boolean;
  meses: Meses;
  forte?: boolean;
  recuo?: boolean;
  /** Subcategoria sem valor no ano: só aparece com "Mostrar categorias sem valor". */
  vazia?: boolean;
  /** Linha de grupo que abre/fecha (id do grupo no bloco). */
  abre?: string | null;
  /** Subcategoria: some quando o grupo está fechado. */
  grupo?: string | null;
}) {
  const celulas = (
    <>
      <td className={cn("sticky start-0 z-10 border-b border-border/60 bg-card px-4 py-1.5 group-hover:bg-muted", recuo && "ps-9")}>
        <span className={cn("flex items-center gap-2 truncate", forte ? "font-semibold" : "text-muted-foreground")}>
          {forte && <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: cor ?? "var(--border)" }} />}
          {editavel && !abre ? (
            <EditarCategoria id={id} nome={nome}>
              {nome}
            </EditarCategoria>
          ) : (
            nome
          )}
          {abre && <Seta id={abre} />}
          {editavel && abre && <EditarCategoria id={id} nome={nome} />}
        </span>
      </td>
      {valores.map((x, i) => (
        <td
          key={i}
          data-m={i}
          className={cn(
            "border-b border-border/60 px-2 py-1.5 text-end",
            fundo(meses[i].situacao),
            forte ? "font-medium" : "text-muted-foreground",
            meses[i].situacao === "previsto" && "italic",
          )}
        >
          {noOrcamento?.[i] ? (
            <ParcelaNoOrcamento valor={x} noOrcamento={noOrcamento[i]} />
          ) : orcavel && meses[i].situacao !== "realizado" ? (
            <CelulaPrevisto
              celula={{ categoriaId: id, nome, mes: meses[i].mes, previsto: orcavel.previsto[i], realizado: orcavel.realizado[i], receita }}
            >
              <ValorDaCelula valor={x} andamento={andamento?.[i] ?? null} />
            </CelulaPrevisto>
          ) : (
            <ValorDaCelula valor={x} andamento={andamento?.[i] ?? null} />
          )}
        </td>
      ))}
      <td className={cn("border-b border-border/60 px-4 py-1.5 text-end", forte ? "font-semibold" : "text-muted-foreground")}>
        {noOrcamento?.some((x) => x) ? (
          <ParcelaNoOrcamento
            valor={valores.reduce((s, x) => s + x, 0)}
            noOrcamento={noOrcamento.reduce((s, x) => s + x, 0)}
          />
        ) : (
          curto(valores.reduce((s, x) => s + x, 0))
        )}
      </td>
    </>
  );
  if (forte) {
    return (
      <LinhaDoGrupo id={abre ?? null} className="group hover:bg-muted/40">
        {celulas}
      </LinhaDoGrupo>
    );
  }
  return (
    <tr className="group hover:bg-muted/40" data-grupo={grupo ?? undefined} data-vazia={vazia ? "" : undefined}>
      {celulas}
    </tr>
  );
}

/**
 * Parcela que já conta no orçamento da categoria: aparece entre parênteses e apagada (não soma no bloco).
 * Se só parte está no orçamento (grupo com subcategorias diferentes), mostra o que soma e, ao lado, o resto.
 */
function ParcelaNoOrcamento({ valor, noOrcamento }: { valor: number; noOrcamento: number }) {
  const somando = valor - noOrcamento;
  const titulo = `${formatarReais(noOrcamento)} já contam no orçamento da categoria (não somam aqui)`;
  return (
    <span title={titulo}>
      {somando !== 0 && <span>{curto(somando)} </span>}
      <span className="text-muted-foreground/60">({curto(noOrcamento)})</span>
    </span>
  );
}

/** Linha de rodapé do bloco Parcelas: quanto das parcelas já está nos orçamentos das categorias. */
function JaNosOrcamentos({ valores, meses }: { valores: number[]; meses: Meses }) {
  return (
    <tr>
      <td className="sticky start-0 z-10 border-b border-border/60 bg-card px-4 py-1.5 text-muted-foreground italic">
        Já nos orçamentos das categorias
      </td>
      {valores.map((x, i) => (
        <td key={i} data-m={i} className={cn("border-b border-border/60 px-2 py-1.5 text-end text-muted-foreground/70", fundo(meses[i].situacao))}>
          {x ? `(${curto(x)})` : "—"}
        </td>
      ))}
      <td className="border-b border-border/60 px-4 py-1.5 text-end text-muted-foreground/70">
        ({curto(valores.reduce((s, x) => s + x, 0))})
      </td>
    </tr>
  );
}

/** Variável em mês em andamento: "gasto / previsto"; passou do previsto, só o gasto em vermelho. */
function ValorDaCelula({ valor, andamento: a }: { valor: number; andamento: { real: number; previsto: number } | null }) {
  if (!a || a.previsto <= 0) return <>{curto(valor)}</>;
  if (a.real > a.previsto) {
    return (
      <span className="text-rose-500" title={`Gasto ${formatarReais(a.real)}, acima do previsto de ${formatarReais(a.previsto)}`}>
        {curto(a.real)}
      </span>
    );
  }
  return (
    <span title={`Já gasto ${formatarReais(a.real)} de ${formatarReais(a.previsto)} previstos (soma só o já gasto)`}>
      <span className="text-foreground">{a.real ? curto(a.real) : "0"}</span>
      <span className="text-[10px] text-muted-foreground">/{curto(a.previsto)}</span>
    </span>
  );
}

function Rodape({
  titulo,
  valores,
  meses,
  sinal,
  destaque,
}: {
  titulo: string;
  valores: number[];
  meses: Meses;
  sinal?: boolean;
  destaque?: boolean;
}) {
  const cor = (x: number) => (!sinal ? "" : x < 0 ? "text-rose-500" : destaque ? "text-primary" : "text-emerald-600 dark:text-emerald-400");
  const total = destaque ? valores[11] : valores.reduce((s, x) => s + x, 0);
  return (
    <tr className={cn(destaque && "bg-primary/[0.04]")}>
      <td className={cn("sticky start-0 z-10 border-t border-border bg-card px-4 py-2 font-semibold", destaque && "bg-primary/[0.04]")}>
        {titulo}
      </td>
      {valores.map((x, i) => (
        <td key={i} data-m={i} className={cn("border-t border-border px-2 py-2 text-end font-semibold", fundo(meses[i].situacao), cor(x))}>
          {curto(x)}
        </td>
      ))}
      <td className={cn("border-t border-border px-4 py-2 text-end font-bold", cor(total))}>{curto(total)}</td>
    </tr>
  );
}
