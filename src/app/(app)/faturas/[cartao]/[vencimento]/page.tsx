import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { dataBr, ehData, hoje } from "@/lib/datas";
import { faturaComVencimentoEm } from "@/lib/fatura";
import { comSituacao, COLUNAS_FATURA, type FaturaLinha } from "@/lib/faturas";
import { COLUNAS_LANCAMENTO, type LancamentoLinha } from "@/lib/lancamentos";
import { AvisoConfig } from "../../../../aviso-config";
import { Campo, Mensagens, Selo, Valor, botao, campo, cartaoUi } from "@/components/ui";
import { pagarFatura } from "../../acoes";

export default function Pagina(props: PageProps<"/faturas/[cartao]/[vencimento]">) {
  return (
    <Suspense fallback={<p className="text-sm text-neutral-500">Carregando…</p>}>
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
      .select("id, nome, dia_fechamento, dia_vencimento, conta_pagamento_id")
      .eq("id", cartaoId)
      .maybeSingle(),
    supabase.from("faturas").select(COLUNAS_FATURA).eq("cartao_id", cartaoId).eq("vencimento", vencimento).maybeSingle(),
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
    | { id: string; nome: string; dia_fechamento: number; dia_vencimento: number; conta_pagamento_id: string | null }
    | null;
  if (!cartao) notFound();

  const dataHoje = hoje();
  const calc = faturaComVencimentoEm(vencimento.slice(0, 7), {
    diaFechamento: cartao.dia_fechamento,
    diaVencimento: cartao.dia_vencimento,
  });
  const fatura = comSituacao(
    (faturaR.data as FaturaLinha | null) ?? {
      cartao_id: cartao.id,
      cartao_nome: cartao.nome,
      fechamento: calc.fechamento,
      vencimento,
      mes_caixa: `${vencimento.slice(0, 7)}-01`,
      total_centavos: 0,
      pago_centavos: 0,
      lancamentos: 0,
    },
    dataHoje,
  );
  const compras = (comprasR.data ?? []) as LancamentoLinha[];
  const pagamentos = (pagamentosR.data ?? []) as LancamentoLinha[];
  const contas = (contasR.data ?? []) as { id: string; nome: string }[];
  const nomeConta = new Map(contas.map((c) => [c.id, c.nome]));
  const falta = (fatura.faltaCentavos / 100).toFixed(2).replace(".", ",");

  return (
    <>
      <Link href={`/faturas?cartao=${cartao.id}`} className="text-sm hover:underline">
        ← Faturas do {cartao.nome}
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">
          {cartao.nome} · vence {dataBr(vencimento)}
        </h1>
        <Selo situacao={fatura.situacao} />
      </div>
      <Mensagens erro={sp.erro} ok={sp.ok} />

      <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <Info rotulo="Fechamento">{dataBr(fatura.fechamento)}</Info>
        <Info rotulo="Total">
          <Valor centavos={fatura.total_centavos} />
        </Info>
        <Info rotulo="Pago">
          <Valor centavos={fatura.pago_centavos} />
        </Info>
        <Info rotulo="Falta pagar">
          <Valor centavos={-fatura.faltaCentavos} />
        </Info>
      </div>

      <section className="space-y-2">
        <h2 className="font-medium">Compras e estornos</h2>
        {compras.length ? (
          <ul className="divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
            {compras.map((l) => (
              <li key={l.id} className="flex justify-between gap-3 py-2">
                <span>
                  <span className="tabular-nums text-neutral-500">{dataBr(l.data)}</span>{" "}
                  <Link href={`/lancamentos/${l.id}`} className="hover:underline">
                    {l.descricao}
                  </Link>
                  {l.parcela_total && (
                    <span className="text-neutral-500">
                      {" "}
                      ({l.parcela_numero}/{l.parcela_total})
                    </span>
                  )}
                  {l.fatura_manual && <span className="text-xs text-neutral-500"> movida à mão</span>}
                </span>
                <Valor centavos={Number(l.valor_centavos)} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-neutral-500">Nenhuma compra nesta fatura.</p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-medium">Pagamentos</h2>
        {pagamentos.length > 0 && (
          <ul className="divide-y divide-neutral-200 text-sm dark:divide-neutral-800">
            {pagamentos.map((p) => (
              <li key={p.id} className="flex justify-between gap-3 py-2">
                <span>
                  <span className="tabular-nums text-neutral-500">{dataBr(p.data)}</span>{" "}
                  <Link href={`/lancamentos/${p.id}`} className="hover:underline">
                    {p.descricao}
                  </Link>{" "}
                  <span className="text-neutral-500">({nomeConta.get(p.conta_id ?? "")})</span>
                </span>
                <Valor centavos={-Number(p.valor_centavos)} />
              </li>
            ))}
          </ul>
        )}
        {contas.length ? (
          <form
            action={pagarFatura.bind(null, cartao.id, vencimento)}
            className={`${cartaoUi} grid gap-3 sm:grid-cols-4`}
          >
            <Campo rotulo="Conta">
              <select name="conta_id" defaultValue={cartao.conta_pagamento_id ?? contas[0].id} className={campo}>
                {contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo rotulo="Valor (R$)">
              <input name="valor" required defaultValue={fatura.faltaCentavos ? falta : ""} className={campo} inputMode="decimal" />
            </Campo>
            <Campo rotulo="Data do pagamento">
              <input name="data" type="date" required defaultValue={dataHoje} className={campo} />
            </Campo>
            <div className="flex items-end">
              <button className={botao}>Registrar pagamento</button>
            </div>
          </form>
        ) : (
          <p className="text-sm text-neutral-500">Cadastre uma conta para registrar pagamentos.</p>
        )}
      </section>
    </>
  );
}

function Info({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className={cartaoUi}>
      <div className="text-neutral-500">{rotulo}</div>
      <div className="text-base">{children}</div>
    </div>
  );
}
