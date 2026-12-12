import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { dataBr, ehMes, mesDe, nomeDoMes, somarMeses } from "@/lib/datas";
import { COLUNAS_LANCAMENTO, type LancamentoLinha } from "@/lib/lancamentos";
import { AvisoConfig } from "../../../aviso-config";
import { Campo, Mensagens, Valor, botao, botaoPerigo, campo, cartaoUi } from "@/components/ui";
import { editarLancamento, excluirLancamento } from "../acoes";

export default function Pagina(props: PageProps<"/lancamentos/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-neutral-500">Carregando…</p>}>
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
  const { data: onde } = await supabase
    .from(l.conta_id ? "contas" : "cartoes")
    .select("nome")
    .eq("id", ondeId)
    .maybeSingle();

  const mesVolta = ehMes(sp.mes) ? sp.mes : mesDe(l.vencimento_fatura ?? l.data);
  const parcelado = !!l.compra_id;
  const valorAbs = (Math.abs(Number(l.valor_centavos)) / 100).toFixed(2).replace(".", ",");
  const mesFatura = l.vencimento_fatura ? mesDe(l.vencimento_fatura) : null;
  const opcoesFatura = mesFatura ? Array.from({ length: 13 }, (_, i) => somarMeses(mesFatura, i - 6)) : [];

  return (
    <>
      <Link href={`/lancamentos?mes=${mesVolta}`} className="text-sm hover:underline">
        ← Voltar para {nomeDoMes(mesVolta)}
      </Link>
      <h1 className="text-2xl font-semibold">{l.descricao}</h1>
      <Mensagens erro={sp.erro} ok={sp.ok} />

      <div className={`${cartaoUi} grid gap-1 text-sm`}>
        <div>
          <Valor centavos={Number(l.valor_centavos)} className="text-lg" />
        </div>
        <div className="text-neutral-600 dark:text-neutral-400">
          {onde?.nome} · compra em {dataBr(l.data)}
          {parcelado && ` · parcela ${l.parcela_numero} de ${l.parcela_total}`}
          {l.tipo === "estorno" && " · estorno"}
          {l.tipo === "pagamento_fatura" && " · pagamento de fatura"}
        </div>
        {l.cartao_id && l.vencimento_fatura && (
          <div className="text-neutral-600 dark:text-neutral-400">
            Fatura com vencimento em {dataBr(l.vencimento_fatura)}
            {l.fatura_manual ? " (escolhida à mão)" : " (calculada pela data da compra)"}
          </div>
        )}
      </div>

      <form action={editarLancamento.bind(null, l.id)} className={`${cartaoUi} grid gap-3 sm:grid-cols-3`}>
        <h2 className="font-medium sm:col-span-3">Editar</h2>
        <Campo rotulo="Descrição">
          <input name="descricao" required defaultValue={l.descricao} className={campo} />
        </Campo>
        <Campo rotulo="Valor (R$)">
          <input name="valor" required defaultValue={valorAbs} className={campo} inputMode="decimal" />
        </Campo>
        <Campo rotulo="Data da compra">
          <input name="data" type="date" required defaultValue={l.data} className={campo} />
        </Campo>
        {l.cartao_id && (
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
        )}
        {parcelado && <Escopo />}
        <div className="flex items-end sm:col-span-3">
          <button className={botao}>Salvar</button>
        </div>
      </form>

      <form action={excluirLancamento.bind(null, l.id)} className={`${cartaoUi} grid gap-3 sm:grid-cols-3`}>
        <h2 className="font-medium sm:col-span-3">Excluir</h2>
        <input type="hidden" name="mes" value={mesVolta} />
        {parcelado && <Escopo />}
        <div className="flex items-end">
          <button className={botaoPerigo}>Excluir</button>
        </div>
      </form>
    </>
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
