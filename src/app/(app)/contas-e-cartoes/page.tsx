import { Suspense } from "react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { AvisoConfig } from "../../aviso-config";
import { Campo, Mensagens, Valor, botao, botaoSecundario, campo, cartaoUi } from "@/components/ui";
import { atualizarCartao, criarCartao, criarConta } from "./acoes";

const TIPOS = [
  ["corrente", "Conta corrente"],
  ["poupanca", "Poupança"],
  ["investimento", "Investimento"],
  ["dinheiro", "Dinheiro"],
  ["outro", "Outro"],
] as const;

export default function Pagina(props: PageProps<"/contas-e-cartoes">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Contas e cartões</h1>
      <Suspense fallback={<p className="text-sm text-neutral-500">Carregando…</p>}>
        <Conteudo searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

type Conta = { id: string; nome: string; tipo: string; saldo_inicial_centavos: number };
type Cartao = {
  id: string;
  nome: string;
  dia_fechamento: number;
  dia_vencimento: number;
  conta_pagamento_id: string | null;
  limite_centavos: number | null;
};

async function Conteudo({ searchParams }: Pick<PageProps<"/contas-e-cartoes">, "searchParams">) {
  const { erro, ok } = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();

  const [contasR, cartoesR, movR] = await Promise.all([
    supabase.from("contas").select("id, nome, tipo, saldo_inicial_centavos").order("nome"),
    supabase
      .from("cartoes")
      .select("id, nome, dia_fechamento, dia_vencimento, conta_pagamento_id, limite_centavos")
      .order("nome"),
    supabase.from("lancamentos").select("conta_id, valor_centavos").not("conta_id", "is", null),
  ]);
  const contas = (contasR.data ?? []) as Conta[];
  const cartoes = (cartoesR.data ?? []) as Cartao[];
  const movimento = new Map<string, number>();
  for (const l of (movR.data ?? []) as { conta_id: string; valor_centavos: number }[]) {
    movimento.set(l.conta_id, (movimento.get(l.conta_id) ?? 0) + Number(l.valor_centavos));
  }

  return (
    <div className="space-y-8">
      <Mensagens erro={erro} ok={ok} />
      {(contasR.error || cartoesR.error) && (
        <Mensagens erro={`Não consegui ler o banco: ${(contasR.error ?? cartoesR.error)?.message}`} />
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Contas</h2>
        {contas.length ? (
          <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {contas.map((c) => (
              <li key={c.id} className="flex justify-between py-2 text-sm">
                <span>
                  {c.nome}{" "}
                  <span className="text-neutral-500">({TIPOS.find((t) => t[0] === c.tipo)?.[1]})</span>
                </span>
                <Valor centavos={Number(c.saldo_inicial_centavos) + (movimento.get(c.id) ?? 0)} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-neutral-500">Nenhuma conta cadastrada.</p>
        )}
        <form action={criarConta} className={`${cartaoUi} grid gap-3 sm:grid-cols-4`}>
          <Campo rotulo="Nome">
            <input name="nome" required className={campo} placeholder="Itaú" />
          </Campo>
          <Campo rotulo="Tipo">
            <select name="tipo" className={campo} defaultValue="corrente">
              {TIPOS.map(([v, t]) => (
                <option key={v} value={v}>
                  {t}
                </option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Saldo inicial (R$)">
            <input name="saldo_inicial" className={campo} placeholder="0,00" inputMode="decimal" />
          </Campo>
          <div className="flex items-end">
            <button className={botao}>Adicionar conta</button>
          </div>
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Cartões de crédito</h2>
        <p className="text-sm text-neutral-500">
          Compra até o dia do fechamento (inclusive) entra na fatura que fecha naquele mês. Ao mudar os
          dias, as faturas das compras são recalculadas, menos as que você moveu à mão.
        </p>
        {cartoes.map((c) => (
          <FormCartao key={c.id} cartao={c} contas={contas} />
        ))}
        <FormCartao contas={contas} />
      </section>
    </div>
  );
}

function FormCartao({ cartao, contas }: { cartao?: Cartao; contas: Conta[] }) {
  const acao = cartao ? atualizarCartao.bind(null, cartao.id) : criarCartao;
  const limite =
    cartao?.limite_centavos != null ? (Number(cartao.limite_centavos) / 100).toFixed(2).replace(".", ",") : "";
  return (
    <form action={acao} className={`${cartaoUi} grid gap-3 sm:grid-cols-6`}>
      <Campo rotulo="Nome">
        <input name="nome" required defaultValue={cartao?.nome} className={campo} placeholder="Nubank" />
      </Campo>
      <Campo rotulo="Fecha dia">
        <input name="dia_fechamento" type="number" min={1} max={31} required defaultValue={cartao?.dia_fechamento} className={campo} />
      </Campo>
      <Campo rotulo="Vence dia">
        <input name="dia_vencimento" type="number" min={1} max={31} required defaultValue={cartao?.dia_vencimento} className={campo} />
      </Campo>
      <Campo rotulo="Paga pela conta">
        <select name="conta_pagamento_id" defaultValue={cartao?.conta_pagamento_id ?? ""} className={campo}>
          <option value="">—</option>
          {contas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </Campo>
      <Campo rotulo="Limite (R$)">
        <input name="limite" defaultValue={limite} className={campo} inputMode="decimal" />
      </Campo>
      <div className="flex items-end">
        <button className={cartao ? botaoSecundario : botao}>{cartao ? "Salvar" : "Adicionar cartão"}</button>
      </div>
    </form>
  );
}
