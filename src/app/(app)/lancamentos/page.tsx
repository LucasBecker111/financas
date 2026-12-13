import { Suspense } from "react";
import Link from "next/link";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { dataBr, ehMes, hoje, mesDe, nomeDoMes, somarMeses } from "@/lib/datas";
import { AvisoConfig } from "../../aviso-config";
import { Campo, Mensagens, Valor, botao, campo, cartaoUi } from "@/components/ui";
import { COLUNAS_LANCAMENTO, contaNoResultado, resumo, type LancamentoLinha } from "@/lib/lancamentos";
import { criarLancamento } from "./acoes";

export default function Pagina(props: PageProps<"/lancamentos">) {
  return (
    <Suspense fallback={<p className="text-sm text-neutral-500">Carregando…</p>}>
      <Conteudo searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Conteudo({ searchParams }: Pick<PageProps<"/lancamentos">, "searchParams">) {
  const sp = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const dataHoje = hoje();
  const mes = ehMes(sp.mes) ? sp.mes : mesDe(dataHoje);

  const [lancR, contasR, cartoesR] = await Promise.all([
    supabase
      .from("lancamentos")
      .select(COLUNAS_LANCAMENTO)
      .eq("mes_caixa", `${mes}-01`)
      .order("data", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("contas").select("id, nome").order("nome"),
    supabase.from("cartoes").select("id, nome").order("nome"),
  ]);
  const lancamentos = (lancR.data ?? []) as LancamentoLinha[];
  const contas = (contasR.data ?? []) as { id: string; nome: string }[];
  const cartoes = (cartoesR.data ?? []) as { id: string; nome: string }[];
  const nome = new Map([...contas, ...cartoes].map((c) => [c.id, c.nome]));

  const { entradas, saidas } = resumo(lancamentos);
  const dataPadrao = mesDe(dataHoje) === mes ? dataHoje : `${mes}-01`;

  return (
    <>
      <div className="flex items-center justify-between">
        <Link href={`/lancamentos?mes=${somarMeses(mes, -1)}`} className="text-sm hover:underline">
          ← {nomeDoMes(somarMeses(mes, -1))}
        </Link>
        <h1 className="text-2xl font-semibold capitalize">{nomeDoMes(mes)}</h1>
        <Link href={`/lancamentos?mes=${somarMeses(mes, 1)}`} className="text-sm hover:underline">
          {nomeDoMes(somarMeses(mes, 1))} →
        </Link>
      </div>

      <Mensagens erro={sp.erro} ok={sp.ok} />
      {lancR.error && <Mensagens erro={`Não consegui ler o banco: ${lancR.error.message}`} />}

      <div className="grid grid-cols-3 gap-3 text-sm">
        <div className={cartaoUi}>
          <div className="text-neutral-500">Entradas</div>
          <Valor centavos={entradas} className="text-lg" />
        </div>
        <div className={cartaoUi}>
          <div className="text-neutral-500">Saídas</div>
          <Valor centavos={saidas} className="text-lg" />
        </div>
        <div className={cartaoUi}>
          <div className="text-neutral-500">Resultado</div>
          <Valor centavos={entradas + saidas} className="text-lg" />
        </div>
      </div>
      <p className="text-xs text-neutral-500">
        Regime de caixa: compras no cartão aparecem no mês do vencimento da fatura. Pagamentos de fatura
        aparecem na conta, mas não entram em saídas (as compras já contaram).
      </p>

      {contas.length + cartoes.length === 0 ? (
        <p className="text-sm">
          Cadastre uma conta ou cartão em <Link href="/contas-e-cartoes" className="underline">Contas e cartões</Link>{" "}
          para lançar.
        </p>
      ) : (
        <form action={criarLancamento} className={`${cartaoUi} grid gap-3 sm:grid-cols-6`}>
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
          <div className="flex items-end">
            <button className={botao}>Lançar</button>
          </div>
        </form>
      )}

      {lancamentos.length ? (
        <table className="w-full text-sm">
          <thead className="text-left text-neutral-500">
            <tr>
              <th className="py-2 font-normal">Data</th>
              <th className="font-normal">Descrição</th>
              <th className="font-normal">Onde</th>
              <th className="text-right font-normal">Valor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {lancamentos.map((l) => (
              <tr key={l.id} className={contaNoResultado(l) ? "" : "text-neutral-500"}>
                <td className="py-2 tabular-nums">{dataBr(l.data)}</td>
                <td>
                  <Link href={`/lancamentos/${l.id}?mes=${mes}`} className="hover:underline">
                    {l.descricao}
                  </Link>
                  {l.parcela_total && (
                    <span className="ml-1 text-neutral-500">
                      ({l.parcela_numero}/{l.parcela_total})
                    </span>
                  )}
                  {l.tipo === "estorno" && <span className="ml-1 text-xs text-neutral-500">estorno</span>}
                  {l.pendente && <span className="ml-1 text-xs text-amber-600">pendente</span>}
                  {l.tipo === "transferencia" && (
                    <span className="ml-1 text-xs text-neutral-500">transferência</span>
                  )}
                  {l.tipo === "pagamento_fatura" && (
                    <span className="ml-1 text-xs text-neutral-500">pagamento de fatura</span>
                  )}
                </td>
                <td className="text-neutral-600 dark:text-neutral-400">
                  {nome.get(l.conta_id ?? l.cartao_id ?? "")}
                  {l.cartao_id && l.vencimento_fatura && (
                    <span className="text-xs text-neutral-500">
                      {" "}
                      · fatura {dataBr(l.vencimento_fatura).slice(3)}
                      {l.fatura_manual && " (movida)"}
                    </span>
                  )}
                </td>
                <td className="text-right">
                  <Valor centavos={Number(l.valor_centavos)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-neutral-500">Nenhum lançamento neste mês.</p>
      )}
    </>
  );
}
