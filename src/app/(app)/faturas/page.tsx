// Faturas por cartão. Formato adaptado do Securo (AGPL-3.0): abas e cartões de
// frontend/src/pages/account-detail.tsx (uso do limite) e a tabela de pages/transactions.tsx —
// ver THIRD_PARTY_NOTICES.md.
import { Suspense } from "react";
import Link from "next/link";
import { ChevronRightIcon, CreditCardIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { dataBr, hoje } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";
import { COLUNAS_FATURA, comSituacao, type FaturaLinha } from "@/lib/faturas";
import { AvisoConfig } from "../../aviso-config";
import { Cabecalho, Mensagens, Selo } from "@/components/comum";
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

type Cartao = { id: string; nome: string; limite_centavos: number | null; dia_fechamento: number; dia_vencimento: number };

async function Conteudo({ searchParams }: Pick<PageProps<"/faturas">, "searchParams">) {
  const sp = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const dataHoje = hoje();

  const [cartoesR, faturasR] = await Promise.all([
    supabase.from("cartoes").select("id, nome, limite_centavos, dia_fechamento, dia_vencimento").order("nome"),
    supabase.from("faturas").select(COLUNAS_FATURA).order("vencimento", { ascending: false }),
  ]);
  const cartoes = (cartoesR.data ?? []) as Cartao[];
  const faturas = ((faturasR.data ?? []) as FaturaLinha[]).map((f) => comSituacao(f, dataHoje));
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

  const doCartao = faturas.filter((f) => f.cartao_id === cartao.id);
  const aberta = doCartao.find((f) => f.situacao === "aberta");
  const faltaPagar = doCartao
    .filter((f) => f.situacao !== "aberta" && f.situacao !== "paga")
    .reduce((s, f) => s + f.faltaCentavos, 0);
  const usado = faltaPagar + Math.max(0, -(aberta?.total_centavos ?? 0));
  const limite = cartao.limite_centavos ? Number(cartao.limite_centavos) : null;
  const uso = limite ? Math.min(100, (usado / limite) * 100) : null;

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
              {c.nome}
            </Link>
          ))}
        </div>
      )}

      <div className="@container rounded-xl border border-border bg-card px-5 pt-5 pb-4 shadow-sm">
        <div className="mb-4 flex items-center gap-3 border-b border-border pb-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <CreditCardIcon className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-base font-bold">{cartao.nome}</p>
            <p className="text-xs text-muted-foreground">
              Fecha dia {cartao.dia_fechamento} · vence dia {cartao.dia_vencimento}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-5 gap-y-4 @xl:grid-cols-3">
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">Fatura aberta</p>
            <p className="text-xl font-bold tabular-nums">{formatarReais(Math.max(0, -(aberta?.total_centavos ?? 0)))}</p>
            {aberta && <p className="mt-1 text-xs text-muted-foreground">fecha {dataBr(aberta.fechamento)}</p>}
          </div>
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">Falta pagar (fechadas)</p>
            <p className={cn("text-xl font-bold tabular-nums", faltaPagar > 0 ? "text-rose-500" : "text-foreground")}>
              {formatarReais(faltaPagar)}
            </p>
          </div>
          <div className="col-span-2 @xl:col-span-1">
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
                <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">{Math.round(uso)}% usado no app</p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">não informado</p>
            )}
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <p className="text-sm font-semibold">Faturas</p>
          <span className="text-xs text-muted-foreground tabular-nums">{doCartao.length}</span>
        </div>
        {doCartao.length ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-3 ps-5 text-start font-medium">Vencimento</th>
                <th className="hidden py-3 text-start font-medium sm:table-cell">Fechamento</th>
                <th className="py-3 text-start font-medium">Situação</th>
                <th className="hidden py-3 text-end font-medium sm:table-cell">Total</th>
                <th className="py-3 pe-5 text-end font-medium">Falta pagar</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {doCartao.map((f) => (
                <tr key={f.vencimento} className="relative border-b border-border transition-colors last:border-0 hover:bg-muted">
                  <td className="py-3 ps-5">
                    <Link
                      href={`/faturas/${f.cartao_id}/${f.vencimento}`}
                      className="font-semibold tabular-nums after:absolute after:inset-0"
                    >
                      {dataBr(f.vencimento)}
                    </Link>
                  </td>
                  <td className="hidden py-3 text-muted-foreground tabular-nums sm:table-cell">{dataBr(f.fechamento)}</td>
                  <td className="py-3">
                    <Selo situacao={f.situacao} />
                  </td>
                  <td className="hidden py-3 text-end font-medium tabular-nums sm:table-cell">
                    {formatarReais(Math.max(0, -f.total_centavos))}
                  </td>
                  <td className="py-3 pe-5 text-end font-bold tabular-nums">
                    {f.faltaCentavos ? formatarReais(f.faltaCentavos) : <span className="text-muted-foreground">—</span>}
                  </td>
                  <td className="pe-3 text-muted-foreground">
                    <ChevronRightIcon className="size-4" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="py-16 text-center text-sm text-muted-foreground">Nenhuma compra neste cartão ainda.</p>
        )}
      </div>
    </div>
  );
}
