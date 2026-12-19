// Detalhe do lançamento, no formato de cartões do Securo (AGPL-3.0) — ver THIRD_PARTY_NOTICES.md.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { ChevronLeftIcon } from "lucide-react";
import { dataBr, ehMes, mesDe, nomeDoMes, somarMeses } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";
import { cn } from "@/lib/utils";
import { COLUNAS_LANCAMENTO, type LancamentoLinha } from "@/lib/lancamentos";
import { AvisoConfig } from "../../../aviso-config";
import { Cabecalho, CartaoPainel, Campo, Etiqueta, Mensagens, botao, botaoPerigo, campo, tituloDoMes } from "@/components/comum";
import { arvore, COLUNAS_CATEGORIA, nomeCompleto, type Categoria } from "@/lib/categorias";
import { OpcoesCategoria } from "@/components/categorias";
import { editarLancamento, excluirLancamento } from "../acoes";

export default function Pagina(props: PageProps<"/lancamentos/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <Conteudo params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Conteudo({
  params,
  searchParams,
}: Pick<PageProps<"/lancamentos/[id]">, "params" | "searchParams">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();

  const { data } = await supabase.from("lancamentos").select(COLUNAS_LANCAMENTO).eq("id", id).maybeSingle();
  if (!data) notFound();
  const l = data as LancamentoLinha;

  const ondeId = l.conta_id ?? l.cartao_id;
  const [{ data: onde }, catR] = await Promise.all([
    supabase.from(l.conta_id ? "contas" : "cartoes").select("nome").eq("id", ondeId).maybeSingle(),
    supabase.from("categorias").select(COLUNAS_CATEGORIA),
  ]);
  const categorias = (catR.data ?? []) as Categoria[];
  const grupos = arvore(categorias);
  const porId = new Map(categorias.map((c) => [c.id, c]));
  const categoria = l.categoria_id ? porId.get(l.categoria_id) : undefined;

  const mesVolta = ehMes(sp.mes) ? sp.mes : mesDe(l.cartao_id && l.vencimento_fatura ? l.vencimento_fatura : l.data);
  const parcelado = !!l.compra_id;
  const valorAbs = (Math.abs(Number(l.valor_centavos)) / 100).toFixed(2).replace(".", ",");
  const mesFatura = l.vencimento_fatura ? mesDe(l.vencimento_fatura) : null;
  const opcoesFatura = mesFatura ? Array.from({ length: 13 }, (_, i) => somarMeses(mesFatura, i - 6)) : [];

  const valor = Number(l.valor_centavos);
  const tipo =
    l.tipo === "estorno"
      ? "Estorno"
      : l.tipo === "pagamento_fatura"
        ? "Pagamento de fatura"
        : l.tipo === "transferencia"
          ? "Transferência"
          : valor >= 0
            ? "Receita"
            : "Despesa";

  return (
    <>
      <Link
        href={`/lancamentos?mes=${mesVolta}`}
        className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <ChevronLeftIcon className="size-3.5" /> {tituloDoMes(mesVolta)}
      </Link>
      <Cabecalho secao="Lançamento" titulo={l.descricao} />
      <div className="space-y-5">
        <Mensagens erro={sp.erro} ok={sp.ok} />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <CartaoPainel titulo="Resumo" className="self-start lg:col-span-5">
            <p className="text-xs font-semibold text-muted-foreground">Valor</p>
            <p
              className={cn(
                "text-3xl leading-tight font-bold tabular-nums",
                valor < 0 ? "text-foreground" : "text-emerald-600 dark:text-emerald-400",
              )}
            >
              {valor > 0 ? "+" : ""}
              {formatarReais(valor)}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Etiqueta cor={valor >= 0 ? "verde" : "neutra"}>{tipo}</Etiqueta>
              {parcelado && (
                <Etiqueta cor="ambar">
                  parcela {l.parcela_numero}/{l.parcela_total}
                </Etiqueta>
              )}
              {l.fatura_manual && <Etiqueta cor="violeta">fatura movida</Etiqueta>}
              {l.pendente && <Etiqueta cor="ambar">pendente</Etiqueta>}
            </div>
            <dl className="mt-5 divide-y divide-border border-t border-border text-sm">
              <Dado rotulo={l.conta_id ? "Conta" : "Cartão"}>{onde?.nome ?? "—"}</Dado>
              <Dado rotulo="Categoria">{categoria ? nomeCompleto(categoria, porId) : "—"}</Dado>
              <Dado rotulo="Data da compra">{dataBr(l.data)}</Dado>
              {l.cartao_id && l.vencimento_fatura && (
                <Dado rotulo="Fatura">
                  vence {dataBr(l.vencimento_fatura)}
                  <span className="block text-xs text-muted-foreground">
                    {l.fatura_manual ? "escolhida à mão" : "calculada pela data da compra"}
                  </span>
                </Dado>
              )}
              {l.tipo === "pagamento_fatura" && l.fatura_cartao_id && l.vencimento_fatura && (
                <Dado rotulo="Paga a fatura">
                  <Link
                    href={`/faturas/${l.fatura_cartao_id}/${l.vencimento_fatura}`}
                    className="text-primary hover:underline"
                  >
                    vence {dataBr(l.vencimento_fatura)}
                  </Link>
                </Dado>
              )}
              <Dado rotulo="Conta no mês">{tituloDoMes(mesDe(l.cartao_id && l.vencimento_fatura ? l.vencimento_fatura : l.data))}</Dado>
            </dl>
          </CartaoPainel>

          <div className="space-y-5 lg:col-span-7">
            <CartaoPainel titulo="Editar">
              <form action={editarLancamento.bind(null, l.id)} className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Campo rotulo="Descrição">
                    <input name="descricao" required defaultValue={l.descricao} className={campo} />
                  </Campo>
                </div>
                <Campo rotulo="Valor (R$)">
                  <input name="valor" required defaultValue={valorAbs} className={campo} inputMode="decimal" />
                </Campo>
                <Campo rotulo="Data da compra">
                  <input name="data" type="date" required defaultValue={l.data} className={campo} />
                </Campo>
                {l.cartao_id && (
                  <div className="sm:col-span-2">
                    <Campo rotulo="Fatura (só desta linha)">
                      <select name="fatura" defaultValue={l.fatura_manual ? (mesFatura ?? "auto") : "auto"} className={campo}>
                        <option value="auto">Automática (pela data da compra)</option>
                        {opcoesFatura.map((m) => (
                          <option key={m} value={m}>
                            Mover para a fatura de {nomeDoMes(m)}
                          </option>
                        ))}
                      </select>
                    </Campo>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <Campo rotulo="Categoria">
                    <select name="categoria_id" defaultValue={l.categoria_id ?? ""} className={campo}>
                      <OpcoesCategoria grupos={grupos} />
                    </select>
                  </Campo>
                  <label className="mt-2 flex items-start gap-2 text-xs text-muted-foreground">
                    <input type="checkbox" name="mesma_descricao" value="sim" className="mt-0.5 accent-primary" />
                    Usar esta categoria também nos lançamentos sem categoria com a mesma descrição
                  </label>
                </div>
                {parcelado && <Escopo />}
                <div className="flex items-end justify-end sm:col-span-2">
                  <button className={botao}>Salvar alterações</button>
                </div>
              </form>
            </CartaoPainel>

            <div className="rounded-xl border border-rose-200 bg-card shadow-sm dark:border-rose-500/30">
              <div className="border-b border-rose-200 px-5 py-4 dark:border-rose-500/30">
                <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">Excluir</p>
              </div>
              <form action={excluirLancamento.bind(null, l.id)} className="flex flex-wrap items-end gap-3 p-5">
                <input type="hidden" name="mes" value={mesVolta} />
                <p className="min-w-48 flex-1 text-sm text-muted-foreground">
                  Some do app. {l.pluggy_transaction_id ? "Como veio do banco, volta na próxima sincronização." : "Não dá para desfazer."}
                </p>
                {parcelado && (
                  <div className="w-56">
                    <Escopo />
                  </div>
                )}
                <button className={botaoPerigo}>Excluir</button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="text-muted-foreground">{rotulo}</dt>
      <dd className="text-end font-medium">{children}</dd>
    </div>
  );
}

function Escopo() {
  return (
    <Campo rotulo="Aplicar a">
      <select name="escopo" defaultValue="esta" className={campo}>
        <option value="esta">Só esta parcela</option>
        <option value="proximas">Esta e as próximas</option>
        <option value="todas">Todas as parcelas</option>
      </select>
    </Campo>
  );
}
