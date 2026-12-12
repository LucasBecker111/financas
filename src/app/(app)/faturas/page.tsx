import { Suspense } from "react";
import Link from "next/link";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { dataBr, hoje } from "@/lib/datas";
import { COLUNAS_FATURA, comSituacao, type FaturaLinha } from "@/lib/faturas";
import { AvisoConfig } from "../../aviso-config";
import { Mensagens, Selo, Valor } from "@/components/ui";

export default function Pagina(props: PageProps<"/faturas">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Faturas</h1>
      <Suspense fallback={<p className="text-sm text-neutral-500">Carregando…</p>}>
        <Conteudo searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

async function Conteudo({ searchParams }: Pick<PageProps<"/faturas">, "searchParams">) {
  const sp = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const dataHoje = hoje();

  const [cartoesR, faturasR] = await Promise.all([
    supabase.from("cartoes").select("id, nome").order("nome"),
    supabase.from("faturas").select(COLUNAS_FATURA).order("vencimento", { ascending: false }),
  ]);
  const cartoes = (cartoesR.data ?? []) as { id: string; nome: string }[];
  const faturas = ((faturasR.data ?? []) as FaturaLinha[]).map((f) => comSituacao(f, dataHoje));
  const selecionado = typeof sp.cartao === "string" ? sp.cartao : cartoes[0]?.id;
  const doCartao = faturas.filter((f) => f.cartao_id === selecionado);

  if (!cartoes.length) {
    return (
      <p className="text-sm">
        Nenhum cartão cadastrado. Cadastre em{" "}
        <Link href="/contas-e-cartoes" className="underline">
          Contas e cartões
        </Link>
        .
      </p>
    );
  }

  return (
    <>
      <Mensagens erro={sp.erro} ok={sp.ok} />
      {faturasR.error && <Mensagens erro={`Não consegui ler o banco: ${faturasR.error.message}`} />}
      <div className="flex flex-wrap gap-2 text-sm">
        {cartoes.map((c) => (
          <Link
            key={c.id}
            href={`/faturas?cartao=${c.id}`}
            className={`rounded px-3 py-1 ${c.id === selecionado ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900" : "border border-neutral-300 dark:border-neutral-700"}`}
          >
            {c.nome}
          </Link>
        ))}
      </div>

      {doCartao.length ? (
        <table className="w-full text-sm">
          <thead className="text-left text-neutral-500">
            <tr>
              <th className="py-2 font-normal">Vencimento</th>
              <th className="font-normal">Fechamento</th>
              <th className="font-normal">Situação</th>
              <th className="text-right font-normal">Total</th>
              <th className="text-right font-normal">Falta pagar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {doCartao.map((f) => (
              <tr key={f.vencimento}>
                <td className="py-2">
                  <Link href={`/faturas/${f.cartao_id}/${f.vencimento}`} className="tabular-nums hover:underline">
                    {dataBr(f.vencimento)}
                  </Link>
                </td>
                <td className="tabular-nums text-neutral-500">{dataBr(f.fechamento)}</td>
                <td>
                  <Selo situacao={f.situacao} />
                </td>
                <td className="text-right">
                  <Valor centavos={f.total_centavos} />
                </td>
                <td className="text-right tabular-nums">
                  {f.faltaCentavos ? <Valor centavos={-f.faltaCentavos} /> : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-neutral-500">Nenhuma compra neste cartão ainda.</p>
      )}
    </>
  );
}
