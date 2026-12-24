// Detalhe da fatura, no formato de cartões do Securo (AGPL-3.0) — ver THIRD_PARTY_NOTICES.md.
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckIcon, ChevronLeftIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { dataBr, ehData, hoje } from "@/lib/datas";
import { faturaComVencimentoEm } from "@/lib/fatura";
import { comSituacaoGrupo, COLUNAS_FATURA, type FaturaLinha } from "@/lib/faturas";
import { COLUNAS_LANCAMENTO, type LancamentoLinha } from "@/lib/lancamentos";
import { AvisoConfig } from "../../../../aviso-config";
import { Cabecalho, CartaoPainel, Campo, Etiqueta, Mensagens, Selo, botao, campo, tituloDoMes } from "@/components/comum";
import { formatarReais } from "@/lib/dinheiro";
import { cn } from "@/lib/utils";
import { pagarFatura } from "../../acoes";
import { ConferenciaComBanco } from "../../conferencia";

export default function Pagina(props: PageProps<"/faturas/[cartao]/[vencimento]">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <Conteudo params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Conteudo({
  params,
  searchParams,
}: Pick<PageProps<"/faturas/[cartao]/[vencimento]">, "params" | "searchParams">) {
  const [{ cartao: cartaoId, vencimento }, sp] = await Promise.all([params, searchParams]);
  if (!supabaseEnv()) return <AvisoConfig />;
  if (!ehData(vencimento)) notFound();
  const { supabase } = await exigirUsuario();

  const [cartaoR, faturaR, comprasR, pagamentosR, contasR] = await Promise.all([
    supabase
      .from("cartoes")
      .select("id, nome, dia_fechamento, dia_vencimento, conta_pagamento_id, titular_id, final")
      .eq("id", cartaoId)
      .maybeSingle(),
    // Todas as linhas deste vencimento: titular e adicionais são uma fatura só no banco.
    supabase.from("faturas").select(COLUNAS_FATURA).eq("vencimento", vencimento),
    supabase
      .from("lancamentos")
      .select(COLUNAS_LANCAMENTO)
      .eq("cartao_id", cartaoId)
      .eq("vencimento_fatura", vencimento)
      .order("data"),
    supabase
      .from("lancamentos")
      .select(COLUNAS_LANCAMENTO)
      .eq("fatura_cartao_id", cartaoId)
      .eq("vencimento_fatura", vencimento)
      .order("data"),
    supabase.from("contas").select("id, nome").order("nome"),
  ]);
  const cartao = cartaoR.data as
    | {
        id: string;
        nome: string;
        dia_fechamento: number;
        dia_vencimento: number;
        conta_pagamento_id: string | null;
        titular_id: string | null;
        final: string | null;
      }
    | null;
  if (!cartao) notFound();

  const dataHoje = hoje();
  const calc = faturaComVencimentoEm(vencimento.slice(0, 7), {
    diaFechamento: cartao.dia_fechamento,
    diaVencimento: cartao.dia_vencimento,
  });
  const grupoId = cartao.titular_id ?? cartao.id;
  const linhas = ((faturaR.data ?? []) as FaturaLinha[]).filter((f) => f.cartao_id === grupoId || f.titular_id === grupoId);
  if (!linhas.some((f) => f.cartao_id === cartao.id)) {
    linhas.push({
      cartao_id: cartao.id,
      cartao_nome: cartao.nome,
      fechamento: calc.fechamento,
      vencimento,
      mes_caixa: `${vencimento.slice(0, 7)}-01`,
      total_centavos: 0,
      pago_centavos: 0,
      lancamentos: 0,
      titular_id: cartao.titular_id,
    });
  }
  const doGrupo = comSituacaoGrupo(linhas, dataHoje);
  const fatura = doGrupo.find((f) => f.cartao_id === cartao.id)!;
  const outros = doGrupo.filter((f) => f.cartao_id !== cartao.id);
  const totalDoBanco = doGrupo.reduce((s, f) => s - f.total_centavos, 0);
  const compras = (comprasR.data ?? []) as LancamentoLinha[];
  const pagamentos = (pagamentosR.data ?? []) as LancamentoLinha[];
  const contas = (contasR.data ?? []) as { id: string; nome: string }[];
  const nomeConta = new Map(contas.map((c) => [c.id, c.nome]));
  const falta = (fatura.faltaCentavos / 100).toFixed(2).replace(".", ",");
  const faltaMostrada = fatura.faltaPropriaCentavos;

  const totalCompras = Math.max(0, -fatura.total_centavos);

  return (
    <>
      <Link
        href={`/faturas?cartao=${cartao.id}`}
        className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <ChevronLeftIcon className="size-3.5" /> Faturas do {cartao.nome}
      </Link>
      <Cabecalho
        secao={cartao.nome}
        titulo={`Fatura de ${tituloDoMes(vencimento.slice(0, 7))}`}
        acao={<Selo situacao={fatura.situacao} />}
      />
      <div className="space-y-5">
        <Mensagens erro={sp.erro} ok={sp.ok} />

        <div className="@container rounded-xl border border-border bg-card px-5 py-4 shadow-sm">
          <div className="grid grid-cols-2 gap-x-5 gap-y-4 @xl:grid-cols-4">
            <Info rotulo="Fechamento">
              <span className="tabular-nums">{dataBr(fatura.fechamento)}</span>
            </Info>
            <Info rotulo="Vencimento" divisoria>
              <span className="tabular-nums">{dataBr(vencimento)}</span>
            </Info>
            <Info rotulo="Total da fatura" divisoria>
              <span className="tabular-nums">{formatarReais(totalCompras)}</span>
              {fatura.pago_centavos > 0 && (
                <span className="mt-1 block text-xs font-normal text-muted-foreground">
                  pago {formatarReais(fatura.pago_centavos)}
                </span>
              )}
              {outros.length > 0 && (
                <span className="mt-1 block text-xs font-normal text-muted-foreground">
                  fatura do banco (com {outros.map((o) => o.cartao_nome).join(", ")}): {formatarReais(totalDoBanco)}
                </span>
              )}
            </Info>
            <Info rotulo="Falta pagar" divisoria>
              <span className={cn("tabular-nums", faltaMostrada > 0 ? "text-rose-500" : "text-emerald-600 dark:text-emerald-400")}>
                {formatarReais(faltaMostrada)}
              </span>
            </Info>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="self-start overflow-hidden rounded-xl border border-border bg-card shadow-sm lg:col-span-7">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <p className="text-sm font-semibold">Compras e estornos</p>
              <span className="text-xs text-muted-foreground tabular-nums">{compras.length}</span>
            </div>
            {compras.length ? (
              <ul>
                {compras.map((l) => (
                  <li key={l.id} className="relative flex items-center gap-3 border-b border-border px-5 py-2.5 transition-colors last:border-0 hover:bg-muted">
                    <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums">{dataBr(l.data).slice(0, 5)}</span>
                    <div className="min-w-0 flex-1">
                      <Link href={`/lancamentos/${l.id}`} className="block truncate text-sm font-semibold after:absolute after:inset-0">
                        {l.descricao}
                      </Link>
                      {(l.parcela_total || l.fatura_manual || l.tipo === "estorno") && (
                        <div className="mt-0.5 flex flex-wrap gap-1.5">
                          {l.parcela_total && (
                            <Etiqueta cor="ambar">
                              {l.parcela_numero}/{l.parcela_total}
                            </Etiqueta>
                          )}
                          {l.tipo === "estorno" && <Etiqueta cor="verde">estorno</Etiqueta>}
                          {l.fatura_manual && <Etiqueta cor="violeta">movida à mão</Etiqueta>}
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
              </ul>
            ) : (
              <p className="py-12 text-center text-sm text-muted-foreground">Nenhuma compra nesta fatura.</p>
            )}
          </div>

          <div className="space-y-5 lg:col-span-5">
            {fatura.situacao !== "aberta" && (
              <ConferenciaComBanco supabase={supabase} titularId={grupoId} mes={vencimento.slice(0, 7)} hoje={dataHoje} />
            )}
            {cartao.titular_id ? (
              <CartaoPainel titulo="Pagamento">
                <p className="text-sm text-muted-foreground">
                  Cartão adicional (••{cartao.final}). O banco cobra uma fatura só, junto com o titular: o pagamento fica
                  registrado na{" "}
                  <Link href={`/faturas/${cartao.titular_id}/${vencimento}`} className="font-medium text-primary hover:underline">
                    fatura do titular
                  </Link>
                  .
                </p>
              </CartaoPainel>
            ) : (
              <>
              <CartaoPainel titulo="Pagamentos">
                {pagamentos.length ? (
                  <ul className="space-y-2.5">
                    {pagamentos.map((p) => (
                      <li key={p.id} className="flex items-center gap-2.5">
                        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                          <CheckIcon className="size-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <Link href={`/lancamentos/${p.id}`} className="block truncate text-sm font-medium hover:underline">
                            {p.descricao}
                          </Link>
                          <span className="block text-xs text-muted-foreground">
                            {dataBr(p.data)} · {nomeConta.get(p.conta_id ?? "")}
                          </span>
                        </div>
                        <span className="text-sm font-semibold tabular-nums">{formatarReais(-Number(p.valor_centavos))}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">Nenhum pagamento registrado.</p>
                )}
              </CartaoPainel>

              <CartaoPainel titulo="Registrar pagamento">
                {contas.length ? (
                  <form action={pagarFatura.bind(null, cartao.id, vencimento)} className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <Campo rotulo="Conta">
                        <select name="conta_id" defaultValue={cartao.conta_pagamento_id ?? contas[0].id} className={campo}>
                          {contas.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nome}
                            </option>
                          ))}
                        </select>
                      </Campo>
                    </div>
                    <Campo rotulo="Valor (R$)">
                      <input name="valor" required defaultValue={fatura.faltaCentavos ? falta : ""} className={campo} inputMode="decimal" />
                    </Campo>
                    <Campo rotulo="Data do pagamento">
                      <input name="data" type="date" required defaultValue={dataHoje} className={campo} />
                    </Campo>
                    <div className="flex justify-end sm:col-span-2">
                      <button className={botao}>Registrar pagamento</button>
                    </div>
                  </form>
                ) : (
                  <p className="text-sm text-muted-foreground">Cadastre uma conta para registrar pagamentos.</p>
                )}
              </CartaoPainel>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function Info({ rotulo, divisoria, children }: { rotulo: string; divisoria?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "relative min-w-0",
        divisoria &&
          "before:absolute before:-start-2.5 before:top-1.5 before:bottom-1.5 before:hidden before:w-px before:bg-border before:content-[''] @xl:before:block",
      )}
    >
      <p className="mb-1 text-xs font-medium text-muted-foreground">{rotulo}</p>
      <p className="text-xl font-bold">{children}</p>
    </div>
  );
}
