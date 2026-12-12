import { Suspense } from "react";
import Link from "next/link";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { dataBr, hoje, mesDe, nomeDoMes } from "@/lib/datas";
import { resumo } from "@/lib/lancamentos";
import { COLUNAS_FATURA, comSituacao, type FaturaLinha } from "@/lib/faturas";
import { AvisoConfig } from "../aviso-config";
import { Mensagens, Selo, Valor, cartaoUi } from "@/components/ui";

export default function Inicio(props: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="text-sm text-neutral-500">Carregando…</p>}>
      <Painel searchParams={props.searchParams} />
    </Suspense>
  );
}

const ORDEM = { atrasada: 0, fechada: 1, parcial: 2, aberta: 3, paga: 4 } as const;

async function Painel({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const sp = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const dataHoje = hoje();
  const mes = mesDe(dataHoje);

  // A segurança por linha (RLS) garante que só voltam os registros deste usuário.
  const [contasR, movR, mesR, faturasR] = await Promise.all([
    supabase.from("contas").select("id, nome, saldo_inicial_centavos").eq("ativa", true).order("nome"),
    supabase.from("lancamentos").select("conta_id, valor_centavos").not("conta_id", "is", null).lte("data", dataHoje),
    supabase.from("lancamentos").select("tipo, valor_centavos").eq("mes_caixa", `${mes}-01`),
    supabase.from("faturas").select(COLUNAS_FATURA).order("vencimento"),
  ]);
  const erro = contasR.error ?? movR.error ?? mesR.error ?? faturasR.error;

  const movimento = new Map<string, number>();
  for (const l of (movR.data ?? []) as { conta_id: string; valor_centavos: number }[]) {
    movimento.set(l.conta_id, (movimento.get(l.conta_id) ?? 0) + Number(l.valor_centavos));
  }
  const contas = ((contasR.data ?? []) as { id: string; nome: string; saldo_inicial_centavos: number }[]).map(
    (c) => ({ ...c, saldo: Number(c.saldo_inicial_centavos) + (movimento.get(c.id) ?? 0) }),
  );
  const totalContas = contas.reduce((s, c) => s + c.saldo, 0);
  const doMes = resumo((mesR.data ?? []) as { tipo: string; valor_centavos: number }[]);
  const pendentes = ((faturasR.data ?? []) as FaturaLinha[])
    .map((f) => comSituacao(f, dataHoje))
    .filter((f) => f.situacao !== "paga" && f.situacao !== "aberta")
    .sort((a, b) => ORDEM[a.situacao] - ORDEM[b.situacao] || a.vencimento.localeCompare(b.vencimento));

  return (
    <>
      <h1 className="text-2xl font-semibold">Início</h1>
      <Mensagens erro={sp.erro} ok={sp.ok} />
      {erro && (
        <Mensagens
          erro={`Não consegui ler o banco: ${erro.message}. Já rodou os SQL de supabase/migrations no Supabase?`}
        />
      )}

      <section className="space-y-2">
        <h2 className="font-medium capitalize">{nomeDoMes(mes)}</h2>
        <div className="grid grid-cols-3 gap-3 text-sm">
          <div className={cartaoUi}>
            <div className="text-neutral-500">Entradas</div>
            <Valor centavos={doMes.entradas} className="text-lg" />
          </div>
          <div className={cartaoUi}>
            <div className="text-neutral-500">Saídas</div>
            <Valor centavos={doMes.saidas} className="text-lg" />
          </div>
          <div className={cartaoUi}>
            <div className="text-neutral-500">Resultado</div>
            <Valor centavos={doMes.resultado} className="text-lg" />
          </div>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Faturas a pagar</h2>
        {pendentes.length ? (
          <ul className="divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
            {pendentes.map((f) => (
              <li key={`${f.cartao_id}-${f.vencimento}`} className="flex items-center justify-between gap-3 py-2">
                <span className="flex items-center gap-2">
                  <Link href={`/faturas/${f.cartao_id}/${f.vencimento}`} className="hover:underline">
                    {f.cartao_nome} · vence {dataBr(f.vencimento)}
                  </Link>
                  <Selo situacao={f.situacao} />
                </span>
                <Valor centavos={-f.faltaCentavos} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-neutral-500">Nenhuma fatura fechada esperando pagamento.</p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Contas</h2>
        {contas.length ? (
          <ul className="divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
            {contas.map((c) => (
              <li key={c.id} className="flex justify-between py-2">
                <span>{c.nome}</span>
                <Valor centavos={c.saldo} />
              </li>
            ))}
            <li className="flex justify-between py-2 font-medium">
              <span>Total</span>
              <Valor centavos={totalContas} />
            </li>
          </ul>
        ) : (
          <p className="text-sm text-neutral-500">
            Nenhuma conta cadastrada.{" "}
            <Link href="/contas-e-cartoes" className="underline">
              Cadastrar
            </Link>
          </p>
        )}
      </section>
    </>
  );
}
