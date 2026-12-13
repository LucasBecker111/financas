import { Suspense } from "react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { pluggyConfigurado } from "@/lib/pluggy/api";
import { venceEmAte } from "@/lib/datas";
import { AvisoConfig } from "../../aviso-config";
import { Campo, Mensagens, botao, botaoPerigo, botaoSecundario, campo, cartaoUi } from "@/components/ui";
import { adicionarConexao, removerConexao, sincronizarTudo } from "./acoes";

export default function Pagina(props: PageProps<"/conexoes">) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Conexões com bancos</h1>
      <Suspense fallback={<p className="text-sm text-neutral-500">Carregando…</p>}>
        <Conteudo searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

type Conexao = {
  id: string;
  pluggy_item_id: string;
  nome: string | null;
  status: string | null;
  erro: string | null;
  consentimento_expira_em: string | null;
  atualizado_no_banco_em: string | null;
  sincronizado_em: string | null;
};

const quando = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(
        new Date(iso),
      )
    : "nunca";

async function Conteudo({ searchParams }: Pick<PageProps<"/conexoes">, "searchParams">) {
  const sp = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const { data, error } = await supabase
    .from("conexoes")
    .select("id, pluggy_item_id, nome, status, erro, consentimento_expira_em, atualizado_no_banco_em, sincronizado_em")
    .order("created_at");
  const conexoes = (data ?? []) as Conexao[];

  return (
    <>
      <Mensagens erro={sp.erro} ok={sp.ok} />
      {error && <Mensagens erro={`Não consegui ler o banco: ${error.message}. Já rodou o SQL 20261212000200_pluggy.sql?`} />}
      {!pluggyConfigurado() && (
        <Mensagens erro="Credenciais do Pluggy ausentes: preencha PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no .env.local e reinicie o app." />
      )}

      <div className={`${cartaoUi} space-y-2 text-sm`}>
        <p>
          Os dados vêm do <strong>Meu Pluggy</strong> e se atualizam no banco a cada 24 horas. Clique em{" "}
          <em>Sincronizar agora</em> para trazer o que mudou para o app.
        </p>
        <p className="text-neutral-500">
          Para conectar um banco: conecte-o em meu.pluggy.ai; no painel do Pluggy, vá em Applications → sua aplicação →
          Demo → Connect Account → <strong>MeuPluggy</strong>; copie o itemId em Connected Items e cole abaixo.
        </p>
      </div>

      <form action={sincronizarTudo}>
        <button className={botao} disabled={!conexoes.length}>
          Sincronizar agora
        </button>
      </form>

      {conexoes.length ? (
        <ul className="space-y-3">
          {conexoes.map((c) => {
            const vencendo = !!c.consentimento_expira_em && venceEmAte(c.consentimento_expira_em, 30);
            return (
              <li key={c.id} className={`${cartaoUi} space-y-1 text-sm`}>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium">{c.nome ?? "Banco (ainda não sincronizado)"}</span>
                  <form action={removerConexao.bind(null, c.id)}>
                    <button className={botaoPerigo}>Remover</button>
                  </form>
                </div>
                <div className="text-neutral-500">
                  itemId {c.pluggy_item_id} · status {c.status ?? "—"}
                </div>
                <div className="text-neutral-500">
                  Atualizado no banco: {quando(c.atualizado_no_banco_em)} · trazido para o app: {quando(c.sincronizado_em)}
                </div>
                {vencendo && (
                  <div className="text-amber-700 dark:text-amber-400">
                    A autorização vence em {quando(c.consentimento_expira_em)}. Renove no painel do Pluggy.
                  </div>
                )}
                {c.erro && <div className="text-red-600">{c.erro}</div>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-neutral-500">Nenhum banco conectado ainda.</p>
      )}

      <form action={adicionarConexao} className={`${cartaoUi} grid gap-3 sm:grid-cols-4`}>
        <div className="sm:col-span-3">
          <Campo rotulo="itemId do Pluggy">
            <input name="item_id" required className={campo} placeholder="1a2b3c4d-0000-0000-0000-000000000000" />
          </Campo>
        </div>
        <div className="flex items-end">
          <button className={botaoSecundario}>Adicionar banco</button>
        </div>
      </form>
    </>
  );
}
