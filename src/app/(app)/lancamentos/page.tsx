// Lançamentos do mês. Formato adaptado da lista de transações do Securo (AGPL-3.0),
// frontend/src/pages/transactions.tsx e components/mobile-transaction-row.tsx — ver THIRD_PARTY_NOTICES.md.
import { Suspense } from "react";
import Link from "next/link";
import { ArrowDownLeftIcon, ArrowLeftRightIcon, ArrowUpRightIcon, ClockIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { dataBr, ehMes, hoje, mesDe } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";
import { AvisoConfig } from "../../aviso-config";
import {
  Cabecalho,
  CartaoPainel,
  Campo,
  Etiqueta,
  Mensagens,
  SeletorDeMes,
  botao,
  campo,
  tituloDoMes,
} from "@/components/comum";
import {
  COLUNAS_LANCAMENTO,
  combinaBusca,
  combinaTipo,
  contaNoResultado,
  resumo,
  type FiltroTipo,
  type LancamentoLinha,
} from "@/lib/lancamentos";
import { buscarTudo } from "@/lib/contas";
import { carregarPrevistas } from "@/lib/parcelas-previstas-dados";
import { cn } from "@/lib/utils";
import { mesPadrao } from "@/lib/mes";
import { orcadoPorMes, type Orc } from "@/lib/orcamento";
import { previstosDoOrcamento } from "@/lib/previstos-orcamento";
import { arvore, COLUNAS_CATEGORIA, nomeCompleto, type Categoria } from "@/lib/categorias";
import { OpcoesCategoria } from "@/components/categorias";
import { BotaoNovaCategoria, NovaCategoria } from "@/components/nova-categoria";
import { criarLancamento } from "./acoes";
import { CategoriaRapida, FiltroCategoria } from "./categoria-rapida";
import { BarraLote, CaixaLinha, CaixaTodos, SelecaoLote } from "./selecao-lote";
import { BuscaLancamentos, FiltroDeTipo } from "./filtros";

export default function Pagina(props: PageProps<"/lancamentos">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <Conteudo searchParams={props.searchParams} />
    </Suspense>
  );
}

const divisoria =
  "relative min-w-0 before:absolute before:-start-2.5 before:top-1.5 before:bottom-1.5 before:w-px before:bg-border before:content-['']";

async function Conteudo({ searchParams }: Pick<PageProps<"/lancamentos">, "searchParams">) {
  const sp = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const dataHoje = hoje();
  // Abre no mês da tela Mês: o das compras feitas hoje no cartão.
  const mesInicial = mesPadrao(dataHoje);
  const mes = ehMes(sp.mes) ? sp.mes : mesInicial;

  const catR = await supabase.from("categorias").select(COLUNAS_CATEGORIA);
  const categorias = (catR.data ?? []) as Categoria[];
  const grupos = arvore(categorias);
  const porId = new Map(categorias.map((c) => [c.id, c]));

  // Filtro: "sem", um grupo (ele e as subcategorias) ou uma subcategoria.
  const filtro = typeof sp.categoria === "string" ? sp.categoria : "";
  const doFiltro = filtro && filtro !== "sem" ? [filtro, ...categorias.filter((c) => c.grupo_id === filtro).map((c) => c.id)] : [];

  // Busca (grafia semelhante: sem acento e sem maiúsculas, feita aqui) e tipo.
  const busca = typeof sp.busca === "string" ? sp.busca.slice(0, 100) : "";
  const todosMeses = sp.todos === "1" && busca.trim() !== "";
  const tipoFiltro: FiltroTipo =
    sp.tipo === "receitas" || sp.tipo === "despesas" || sp.tipo === "parcelas" ? sp.tipo : "todas";

  const consultar = () => {
    let q = supabase.from("lancamentos").select(COLUNAS_LANCAMENTO);
    if (!todosMeses) q = q.eq("mes_caixa", `${mes}-01`);
    if (filtro === "sem") q = q.is("categoria_id", null);
    else if (doFiltro.length) q = q.in("categoria_id", doFiltro);
    return q.order("data", { ascending: false }).order("created_at", { ascending: false }).order("id");
  };
  const lerLancamentos = async (): Promise<{ data: LancamentoLinha[]; error: { message: string } | null }> => {
    try {
      const data = await buscarTudo<LancamentoLinha>((de, ate) => consultar().range(de, ate));
      return { data, error: null };
    } catch (e) {
      return { data: [], error: { message: e instanceof Error ? e.message : String(e) } };
    }
  };

  const [lancR, contasR, cartoesR, semR, resumoR, previstasR, orcR] = await Promise.all([
    lerLancamentos(),
    supabase.from("contas").select("id, nome").order("nome"),
    supabase.from("cartoes").select("id, nome").order("nome"),
    supabase
      .from("lancamentos")
      .select("id", { count: "exact", head: true })
      .eq("mes_caixa", `${mes}-01`)
      .is("categoria_id", null)
      .not("tipo", "in", "(transferencia,pagamento_fatura)"),
    supabase
      .from("lancamentos")
      .select("categoria_id, valor_centavos, tipo, cartao_id, compra_id")
      .eq("mes_caixa", `${mes}-01`)
      .not("tipo", "in", "(transferencia,pagamento_fatura)"),
    // Parcelas que o banco ainda não lançou (faturas que não fecharam): entram no mês, marcadas.
    todosMeses ? Promise.resolve([]) : carregarPrevistas(supabase, dataHoje).catch(() => []),
    supabase.from("orcamentos").select("categoria_id, mes, valor_centavos").eq("mes", `${mes}-01`),
  ]);
  const previstas: LancamentoLinha[] = previstasR
    .filter((p) => p.mes_caixa === `${mes}-01`)
    .map((p) => ({
      id: p.id,
      descricao: p.descricao,
      valor_centavos: p.valor_centavos,
      data: p.data,
      tipo: "normal",
      conta_id: null,
      cartao_id: p.cartao_id,
      fatura_cartao_id: p.cartao_id,
      vencimento_fatura: p.vencimento,
      fatura_manual: false,
      parcela_numero: p.numero,
      parcela_total: p.total,
      compra_id: p.compra_id,
      categoria_id: p.categoria_id,
      prevista: true,
    }));
  const semCategoria = (semR.count ?? 0) + previstas.filter((p) => !p.categoria_id).length;
  const doMes = [
    ...((resumoR.data ?? []) as { categoria_id: string | null; valor_centavos: number; tipo: string; cartao_id: string | null; compra_id: string | null }[]),
    ...previstas.map((p) => ({
      categoria_id: p.categoria_id ?? null,
      valor_centavos: p.valor_centavos,
      tipo: p.tipo,
      cartao_id: p.cartao_id,
      compra_id: p.compra_id ?? null,
    })),
  ];
  // Receitas e fixos do orçamento que ainda não aconteceram (mês atual em diante). Sem os dados do
  // mês não dá para saber o que já aconteceu: melhor não prever do que contar em dobro.
  const doOrcamento: LancamentoLinha[] =
    todosMeses || mes < mesDe(dataHoje) || resumoR.error
      ? []
      : previstosDoOrcamento({
          categorias,
          orcado: orcadoPorMes((orcR.data ?? []) as Orc[]).get(mes) ?? new Map(),
          lancamentos: doMes,
        }).map(({ categoria, centavos }) => ({
          id: `orcamento:${categoria.id}`,
          descricao: categoria.nome,
          valor_centavos: centavos,
          data: `${mes}-01`,
          tipo: "normal",
          conta_id: null,
          cartao_id: null,
          fatura_cartao_id: null,
          vencimento_fatura: null,
          fatura_manual: false,
          parcela_numero: null,
          parcela_total: null,
          categoria_id: categoria.id,
          prevista: true,
          doOrcamento: true,
        }));
  const gastos = gastosPorGrupo(doMes, doOrcamento, porId);
  const maiorGasto = Math.max(1, ...gastos.map((g) => g.valor + g.previsto));
  const previstasDoFiltro = [...doOrcamento, ...previstas].filter((p) =>
    filtro === "sem" ? !p.categoria_id : doFiltro.length ? doFiltro.includes(p.categoria_id ?? "") : true,
  );
  const lancamentos = [...previstasDoFiltro, ...lancR.data]
    .filter((l) => combinaBusca(l.descricao, busca) && combinaTipo(l, tipoFiltro))
    .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
  const filtrando = !!filtro || busca.trim() !== "" || tipoFiltro !== "todas";
  // Parâmetros dos filtros, para mantê-los ao trocar de mês.
  const manter = new URLSearchParams();
  if (filtro) manter.set("categoria", filtro);
  if (busca) manter.set("busca", busca);
  if (todosMeses) manter.set("todos", "1");
  if (tipoFiltro !== "todas") manter.set("tipo", tipoFiltro);
  const extra = manter.size ? `&${manter}` : "";
  const contas = (contasR.data ?? []) as { id: string; nome: string }[];
  const cartoes = (cartoesR.data ?? []) as { id: string; nome: string }[];
  const nome = new Map([...contas, ...cartoes].map((c) => [c.id, c.nome]));

  // Topo: o que já está lançado e, ao lado, como o mês deve fechar com os previstos do orçamento.
  const { entradas, saidas } = resumo(lancamentos.filter((l) => !l.doOrcamento));
  const nPrevistos = lancamentos.filter((l) => l.doOrcamento).length;
  const previsto = nPrevistos ? resumo(lancamentos) : null;
  // Soma do filtro: o que entra no resultado (sem transferências e pagamentos de fatura).
  const lote = categorias.length > 0; // seleção em lote serve para trocar categoria
  const somaFiltro = lancamentos.filter(contaNoResultado).reduce((s, l) => s + Number(l.valor_centavos), 0);
  const nomeCategoriaFiltro =
    filtro === "sem" ? "Sem categoria" : filtro && porId.get(filtro) ? nomeCompleto(porId.get(filtro)!, porId) : null;
  const nomeFiltro = filtrando
    ? [
        busca.trim() && `"${busca.trim()}"`,
        nomeCategoriaFiltro,
        tipoFiltro === "todas" ? null : tipoFiltro,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;
  const periodo = todosMeses ? "todos os meses" : tituloDoMes(mes);
  const resultado = entradas + saidas;
  // Data sugerida: hoje, nos meses em andamento (a compra de hoje no cartão conta num mês à frente).
  const dataPadrao = mes >= mesDe(dataHoje) && mes <= mesInicial ? dataHoje : `${mes}-01`;

  return (
    <>
      <Cabecalho
        secao="Lançamentos"
        titulo={tituloDoMes(mes)}
        acao={<SeletorDeMes mes={mes} inicial={mesInicial} href={(m) => `/lancamentos?mes=${m}${extra}`} />}
      />
      <div className="space-y-5">
        <Mensagens erro={sp.erro} ok={sp.ok} />
        {lancR.error && <Mensagens erro={`Não consegui ler o banco: ${lancR.error.message}`} />}

        <div className="rounded-xl border border-border bg-card px-5 py-4 shadow-sm">
          <div className="grid grid-cols-3 gap-x-5">
            <div className="min-w-0">
              <p className="mb-1 text-xs font-medium text-muted-foreground">Entradas</p>
              <p className="text-lg font-bold text-emerald-600 tabular-nums sm:text-xl dark:text-emerald-400">
                +{formatarReais(entradas)}
              </p>
              {previsto && <PrevistoNoMes centavos={previsto.entradas} />}
            </div>
            <div className={divisoria}>
              <p className="mb-1 text-xs font-medium text-muted-foreground">Saídas</p>
              <p className="text-lg font-bold text-rose-500 tabular-nums sm:text-xl">{formatarReais(saidas)}</p>
              {previsto && <PrevistoNoMes centavos={previsto.saidas} />}
            </div>
            <div className={divisoria}>
              <p className="mb-1 text-xs font-medium text-muted-foreground">Resultado</p>
              <p className={cn("text-lg font-bold tabular-nums sm:text-xl", resultado < 0 ? "text-rose-500" : "text-foreground")}>
                {resultado > 0 ? "+" : ""}
                {formatarReais(resultado)}
              </p>
              {previsto && <PrevistoNoMes centavos={previsto.resultado} />}
            </div>
          </div>
          <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
            Regime de caixa: compras no cartão contam no mês do vencimento da fatura. Pagamentos de fatura e
            transferências aparecem na conta, mas não entram em entradas e saídas.
            {previsto &&
              " Previsto = o que já está lançado + receitas e fixos do orçamento que ainda não aconteceram (sem os gastos variáveis e sem o aporte)."}
          </p>
        </div>

        {gastos.length > 0 && (
          <div className="rounded-xl border border-border bg-card px-5 py-4 shadow-sm">
            <p className="mb-3 text-sm font-semibold">Gastos por categoria</p>
            <ul className="grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
              {gastos.map((g) => (
                <li key={g.id}>
                  <Link
                    href={`/lancamentos?mes=${mes}${g.id === "sem" ? "&categoria=sem" : `&categoria=${g.id}`}`}
                    className={cn("group block", filtro === g.id && "font-semibold")}
                  >
                    <span className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: g.cor }} />
                        <span className={cn("truncate group-hover:text-primary", g.id === "sem" && "text-amber-600")}>{g.nome}</span>
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {g.previsto > 0 && (
                          <span className="me-2 text-xs text-muted-foreground">+ {formatarReais(g.previsto)} previstos</span>
                        )}
                        {formatarReais(g.valor)}
                      </span>
                    </span>
                    <span className="mt-1 flex h-1 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full" style={{ width: `${(g.valor / maiorGasto) * 100}%`, backgroundColor: g.cor }} />
                      <span className="block h-full opacity-35" style={{ width: `${(g.previsto / maiorGasto) * 100}%`, backgroundColor: g.cor }} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {contas.length + cartoes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Cadastre uma conta ou cartão em{" "}
            <Link href="/contas-e-cartoes" className="text-primary hover:underline">
              Contas e cartões
            </Link>{" "}
            para lançar.
          </p>
        ) : (
          <div id="novo" className="scroll-mt-20">
            <CartaoPainel titulo="Novo lançamento">
              <form action={criarLancamento} className="grid gap-3 sm:grid-cols-6">
                <input type="hidden" name="mes" value={mes} />
                <Campo rotulo="Tipo">
                  <select name="natureza" className={campo} defaultValue="despesa">
                    <option value="despesa">Despesa</option>
                    <option value="receita">Receita</option>
                    <option value="estorno">Estorno (cartão)</option>
                  </select>
                </Campo>
                <div className="sm:col-span-2">
                  <Campo rotulo="Descrição">
                    <input name="descricao" required className={campo} />
                  </Campo>
                </div>
                <Campo rotulo="Valor (R$)">
                  <input name="valor" required className={campo} inputMode="decimal" placeholder="0,00" />
                </Campo>
                <Campo rotulo="Data da compra">
                  <input name="data" type="date" required defaultValue={dataPadrao} className={campo} />
                </Campo>
                <Campo rotulo="Parcelas">
                  <input name="parcelas" type="number" min={1} max={48} defaultValue={1} className={campo} />
                </Campo>
                <div className="sm:col-span-3">
                  <Campo rotulo="Conta ou cartão">
                    <select name="onde" required className={campo}>
                      {contas.length > 0 && (
                        <optgroup label="Contas">
                          {contas.map((c) => (
                            <option key={c.id} value={`conta:${c.id}`}>
                              {c.nome}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {cartoes.length > 0 && (
                        <optgroup label="Cartões">
                          {cartoes.map((c) => (
                            <option key={c.id} value={`cartao:${c.id}`}>
                              {c.nome}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </Campo>
                </div>
                <div className="sm:col-span-2">
                  <Campo rotulo="Categoria">
                    <select name="categoria_id" defaultValue="" className={campo}>
                      <OpcoesCategoria grupos={grupos} />
                    </select>
                  </Campo>
                </div>
                <div className="flex items-end">
                  <button className={`${botao} w-full`}>Lançar</button>
                </div>
              </form>
            </CartaoPainel>
          </div>
        )}

        <NovaCategoria grupos={grupos}>
        <SelecaoLote key={`${mes}|${filtro}|${busca}|${todosMeses}|${tipoFiltro}`}>
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
            <div className="flex min-w-0 items-center gap-3">
              <p className="text-sm font-semibold">{todosMeses ? "Resultado da busca" : "Lançamentos do mês"}</p>
              <span className="text-xs text-muted-foreground tabular-nums">
                {lancamentos.length - nPrevistos} {lancamentos.length - nPrevistos === 1 ? "lançamento" : "lançamentos"}
                {nPrevistos > 0 && ` + ${nPrevistos} ${nPrevistos === 1 ? "previsto" : "previstos"} do orçamento`}
                {todosMeses && " · todos os meses"}
              </span>
            </div>
            {nomeFiltro && (
                  <span
                    className="rounded-md bg-muted px-2.5 py-1 text-xs tabular-nums"
                    title={`Soma de ${nomeFiltro} em ${periodo} (sem transferências e pagamentos de fatura)`}
                  >
                    <span className="text-muted-foreground">Total:</span>{" "}
                    <span className={cn("font-bold", somaFiltro > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-foreground")}>
                      {somaFiltro > 0 ? "+" : ""}
                      {formatarReais(somaFiltro)}
                    </span>
                  </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
            <BuscaLancamentos busca={busca} todos={todosMeses} />
            <FiltroDeTipo key={tipoFiltro} atual={tipoFiltro} />
            {categorias.length > 0 && (
              <FiltroCategoria key={filtro} atual={filtro} grupos={grupos} semCategoria={semCategoria} />
            )}
            <BotaoNovaCategoria />
          </div>
          {lancamentos.length ? (
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  {lote && (
                    <th className="w-10 py-3 ps-5 text-start font-medium">
                      <CaixaTodos ids={lancamentos.filter((l) => !l.doOrcamento).map((l) => l.id)} />
                    </th>
                  )}
                  <th className={cn("hidden w-28 py-3 text-start font-medium sm:table-cell", lote ? "ps-2" : "ps-5")}>Data</th>
                  <th className={cn("py-3 text-start font-medium sm:ps-2", lote ? "ps-2" : "ps-5")}>Descrição</th>
                  {categorias.length > 0 && (
                    <th className="hidden w-48 py-3 pe-3 text-start font-medium md:table-cell">Categoria</th>
                  )}
                  <th className="hidden w-56 py-3 text-start font-medium lg:table-cell">Onde</th>
                  <th className="w-32 py-3 pe-5 text-end font-medium sm:w-36">Valor</th>
                </tr>
              </thead>
              <tbody>
                {lancamentos.map((l) => (
                  <Linha
                    key={l.id}
                    l={l}
                    mes={mes}
                    selecao={!lote ? null : l.doOrcamento ? <span /> : <CaixaLinha id={l.id} descricao={l.descricao} />}
                    onde={l.doOrcamento ? "Orçamento do mês" : (nome.get(l.conta_id ?? l.cartao_id ?? "") ?? "")}
                    categoria={
                      l.doOrcamento ? (
                        <span className="block truncate text-xs text-muted-foreground">
                          {nomeCompleto(porId.get(l.categoria_id!)!, porId)}
                        </span>
                      ) : categorias.length > 0 ? (
                        <CategoriaRapida
                          key={`${l.id}-${l.categoria_id ?? ""}`}
                          id={l.id}
                          categoriaId={l.categoria_id ?? null}
                          grupos={grupos}
                          cor={corDa(l.categoria_id, porId)}
                        />
                      ) : null
                    }
                    nomeCategoria={l.categoria_id && porId.get(l.categoria_id) ? nomeCompleto(porId.get(l.categoria_id)!, porId) : null}
                  />
                ))}
              </tbody>
            </table>
          ) : (
            <p className="py-16 text-center text-sm text-muted-foreground">
              {filtrando
                ? `Nenhum lançamento com esses filtros ${todosMeses ? "em nenhum mês" : "neste mês"}.`
                : "Nenhum lançamento neste mês."}
            </p>
          )}
        </div>
        {lote && <BarraLote grupos={grupos} />}
        </SelecaoLote>
        </NovaCategoria>
      </div>
    </>
  );
}

function PrevistoNoMes({ centavos }: { centavos: number }) {
  return (
    <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
      previsto {centavos > 0 ? "+" : ""}
      {formatarReais(centavos)}
    </p>
  );
}

/**
 * Gasto do mês por grupo (parcelas incluídas; estorno abate). Sem categoria vira "sem".
 * `previsto`: fixos do orçamento que ainda não aconteceram.
 */
function gastosPorGrupo(
  linhas: { categoria_id: string | null; valor_centavos: number; tipo: string; cartao_id: string | null }[],
  previstos: LancamentoLinha[],
  porId: Map<string, Categoria>,
) {
  const soma = new Map<string, { id: string; nome: string; cor: string; valor: number; previsto: number }>();
  const todas = [
    ...linhas.map((l) => ({ ...l, campo: "valor" as const })),
    ...previstos.map((l) => ({ ...l, categoria_id: l.categoria_id ?? null, campo: "previsto" as const })),
  ];
  for (const l of todas) {
    const v = Number(l.valor_centavos);
    const c = l.categoria_id ? porId.get(l.categoria_id) : undefined;
    if (c?.tipo === "receita" || (!c && v > 0 && !l.cartao_id)) continue;
    const grupo = c ? (c.grupo_id ? porId.get(c.grupo_id) ?? c : c) : null;
    const id = grupo?.id ?? "sem";
    const atual = soma.get(id) ?? { id, nome: grupo?.nome ?? "Sem categoria", cor: grupo?.cor ?? "#f59e0b", valor: 0, previsto: 0 };
    atual[l.campo] -= v;
    soma.set(id, atual);
  }
  return [...soma.values()].filter((g) => g.valor + g.previsto > 0).sort((a, b) => b.valor + b.previsto - a.valor - a.previsto);
}

/** Cor do grupo da categoria (subcategoria usa a cor do grupo). */
function corDa(id: string | null | undefined, porId: Map<string, Categoria>): string | null {
  const c = id ? porId.get(id) : undefined;
  if (!c) return null;
  return (c.grupo_id ? porId.get(c.grupo_id)?.cor : c.cor) ?? "#64748b";
}

function Linha({
  l,
  mes,
  selecao,
  onde,
  categoria,
  nomeCategoria,
}: {
  l: LancamentoLinha;
  mes: string;
  selecao: React.ReactNode;
  onde: string;
  categoria: React.ReactNode;
  nomeCategoria: string | null;
}) {
  const valor = Number(l.valor_centavos);
  const noResultado = contaNoResultado(l);
  const Icone = !noResultado ? ArrowLeftRightIcon : valor >= 0 ? ArrowDownLeftIcon : ArrowUpRightIcon;
  const corIcone = !noResultado
    ? "bg-sky-500/10 text-sky-600 dark:text-sky-400"
    : valor >= 0
      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      : "bg-rose-500/10 text-rose-500";
  const fatura = l.cartao_id && l.vencimento_fatura ? `fatura ${dataBr(l.vencimento_fatura).slice(3)}` : null;

  return (
    <tr className={cn("relative border-b border-border transition-colors last:border-0 hover:bg-muted", l.prevista && "bg-muted/30")}>
      {selecao && <td className="py-2.5 ps-5">{selecao}</td>}
      <td className={cn("hidden py-2.5 text-muted-foreground tabular-nums sm:table-cell", selecao ? "ps-2" : "ps-5")}>
        {l.doOrcamento ? dataBr(l.data).slice(3) : dataBr(l.data)}
      </td>
      <td className={cn("max-w-0 py-2.5 sm:ps-2", selecao ? "ps-2" : "ps-5")}>
        <div className="flex items-center gap-3">
          <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", corIcone)}>
            <Icone className="size-4" />
          </span>
          <div className="min-w-0">
            {l.prevista ? (
              <span
                className="block truncate leading-tight font-semibold text-foreground/70"
                title={
                  l.doOrcamento
                    ? "Previsto no orçamento: some quando o lançamento real entrar nesta categoria"
                    : "Parcela prevista: o banco lança quando a fatura fechar"
                }
              >
                {l.descricao}
              </span>
            ) : (
              <Link
                href={`/lancamentos/${l.id}?mes=${mes}`}
                className="block truncate leading-tight font-semibold text-foreground after:absolute after:inset-0"
              >
                {l.descricao}
              </Link>
            )}
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="truncate text-xs text-muted-foreground sm:hidden">{l.doOrcamento ? dataBr(l.data).slice(3) : dataBr(l.data)} ·</span>
              <span className="truncate text-xs text-muted-foreground lg:hidden">{onde}</span>
              {!categoria && nomeCategoria && <span className="truncate text-xs text-muted-foreground">· {nomeCategoria}</span>}
              {l.parcela_total && (
                <Etiqueta cor="ambar">
                  {l.parcela_numero}/{l.parcela_total}
                </Etiqueta>
              )}
              {l.prevista && <Etiqueta>prevista</Etiqueta>}
              {l.tipo === "estorno" && <Etiqueta cor="verde">estorno</Etiqueta>}
              {l.tipo === "transferencia" && <Etiqueta>transferência</Etiqueta>}
              {l.tipo === "pagamento_fatura" && <Etiqueta cor="primaria">pagamento de fatura</Etiqueta>}
              {l.fatura_manual && <Etiqueta cor="violeta">fatura movida</Etiqueta>}
              {categoria && <span className="w-full max-w-56 md:hidden">{categoria}</span>}
              {l.pendente && (
                <span
                  className="inline-flex items-center justify-center rounded-full border border-amber-200 bg-amber-50 p-0.5 dark:border-amber-500/30 dark:bg-amber-500/10"
                  title="Pendente"
                >
                  <ClockIcon size={12} className="text-amber-500" aria-label="Pendente" />
                </span>
              )}
            </div>
          </div>
        </div>
      </td>
      {categoria && <td className="hidden max-w-0 py-2.5 pe-3 md:table-cell">{categoria}</td>}
      <td className="hidden max-w-0 py-2.5 lg:table-cell">
        <span className="block truncate text-muted-foreground" title={onde}>
          {onde}
        </span>
        {fatura && <span className="block text-xs text-muted-foreground/70">{fatura}</span>}
      </td>
      <td className="py-2.5 pe-5 text-end">
        <span
          className={cn(
            "font-bold tabular-nums",
            !noResultado
              ? "text-muted-foreground"
              : valor < 0
                ? "text-foreground"
                : "text-emerald-600 dark:text-emerald-400",
          )}
        >
          {valor > 0 ? "+" : ""}
          {formatarReais(valor)}
        </span>
      </td>
    </tr>
  );
}
