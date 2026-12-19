// Conexões com bancos (Meu Pluggy). Formato adaptado das conexões do Securo (AGPL-3.0),
// frontend/src/pages/accounts.tsx e components/connection-settings-dialog.tsx — ver THIRD_PARTY_NOTICES.md.
import { Suspense } from "react";
import { AlertCircleIcon, CheckCircle2Icon, ChevronDownIcon, CreditCardIcon, LandmarkIcon, RefreshCwIcon, Trash2Icon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { pluggyConfigurado } from "@/lib/pluggy/api";
import { venceEmAte } from "@/lib/datas";
import { AvisoConfig } from "../../aviso-config";
import { Cabecalho, Campo, Etiqueta, Mensagens, botaoSecundario, campo } from "@/components/comum";
import { cn } from "@/lib/utils";
import { adicionarConexao, removerConexao, sincronizarTudo } from "./acoes";

// Sincronizar todos os bancos leva de 30 a 90 s: na hospedagem (Vercel), as Server Actions
// desta página podem rodar até 5 min (teto do plano gratuito).
export const maxDuration = 300;
import { ConectarBanco } from "./conectar-banco";

export default function Pagina(props: PageProps<"/conexoes">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <Conteudo searchParams={props.searchParams} />
    </Suspense>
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
  const [{ data, error }, contasR, cartoesR] = await Promise.all([
    supabase
      .from("conexoes")
      .select("id, pluggy_item_id, nome, status, erro, consentimento_expira_em, atualizado_no_banco_em, sincronizado_em")
      .order("created_at"),
    supabase.from("contas").select("nome, conexao_id").not("conexao_id", "is", null).order("nome"),
    supabase.from("cartoes").select("nome, conexao_id").not("conexao_id", "is", null).order("nome"),
  ]);
  const conexoes = (data ?? []) as Conexao[];
  const contas = (contasR.data ?? []) as { nome: string; conexao_id: string }[];
  const cartoes = (cartoesR.data ?? []) as { nome: string; conexao_id: string }[];

  return (
    <>
      <Cabecalho
        secao="Configurar"
        titulo="Conexões com bancos"
        acao={
          <div className="flex flex-wrap items-start gap-2">
            <form action={sincronizarTudo}>
              <button className={botaoSecundario} disabled={!conexoes.length}>
                <RefreshCwIcon className="size-4" /> Sincronizar agora
              </button>
            </form>
            <ConectarBanco />
          </div>
        }
      />
      <div className="space-y-5">
        <Mensagens erro={sp.erro} ok={sp.ok} />
        {error && <Mensagens erro={`Não consegui ler o banco: ${error.message}. Já rodou o SQL 20261212000200_pluggy.sql?`} />}
        {!pluggyConfigurado() && (
          <Mensagens erro="Credenciais do Pluggy ausentes: preencha PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET no .env.local e reinicie o app." />
        )}

        <div className="rounded-lg border border-primary/15 bg-accent px-4 py-3 text-sm text-accent-foreground">
          Os dados vêm do <strong>Meu Pluggy</strong> e se atualizam no banco a cada 24 horas; <em>Sincronizar agora</em>{" "}
          traz o que mudou para o app. Para um banco novo: ligue-o em meu.pluggy.ai (aprovação no app do banco), marque-o em{" "}
          <strong>Acesso à API</strong> e cole aqui o itemId que aparece em <em>Conexões na API</em>.
        </div>

        {conexoes.length ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {conexoes.map((c) => {
              const vencendo = !!c.consentimento_expira_em && venceEmAte(c.consentimento_expira_em, 30);
              const ok = !c.erro && (c.status ?? "").toUpperCase() === "UPDATED";
              const dela = [
                ...contas.filter((x) => x.conexao_id === c.id).map((x) => ({ nome: x.nome, Icone: LandmarkIcon })),
                ...cartoes.filter((x) => x.conexao_id === c.id).map((x) => ({ nome: x.nome, Icone: CreditCardIcon })),
              ];
              return (
                <div key={c.id} className="flex flex-col rounded-xl border border-border bg-card shadow-sm">
                  <div className="flex items-center gap-3 border-b border-border px-5 py-4">
                    <span
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-lg",
                        ok ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/10 text-amber-600 dark:text-amber-400",
                      )}
                    >
                      {ok ? <CheckCircle2Icon className="size-4" /> : <AlertCircleIcon className="size-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{dela[0]?.nome.split(" ")[0] ?? c.nome ?? "Banco"}</p>
                      <p className="text-xs text-muted-foreground">via {c.nome ?? "Pluggy"}</p>
                    </div>
                    <Etiqueta cor={ok ? "verde" : "ambar"}>{c.status ?? "sem status"}</Etiqueta>
                  </div>
                  <div className="flex flex-1 flex-col gap-3 p-5 text-sm">
                    {dela.length ? (
                      <ul className="space-y-1.5">
                        {dela.map(({ nome, Icone }) => (
                          <li key={nome} className="flex items-center gap-2 text-muted-foreground">
                            <Icone className="size-3.5 shrink-0" />
                            <span className="truncate text-foreground">{nome}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-muted-foreground">Ainda não sincronizado.</p>
                    )}
                    <dl className="space-y-0.5 text-xs text-muted-foreground">
                      <div>Atualizado no banco: {quando(c.atualizado_no_banco_em)}</div>
                      <div>Trazido para o app: {quando(c.sincronizado_em)}</div>
                    </dl>
                    {vencendo && (
                      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                        A autorização vence em {quando(c.consentimento_expira_em)}. Renove com o botão Conectar banco.
                      </p>
                    )}
                    {c.erro && <p className="text-xs text-rose-500">{c.erro}</p>}
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">
                    <code className="truncate text-[10px] text-muted-foreground/70" title="itemId do Pluggy">
                      {c.pluggy_item_id}
                    </code>
                    <form action={removerConexao.bind(null, c.id)}>
                      <button
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-rose-500 transition-colors hover:bg-rose-500/10"
                        title="Remover conexão"
                      >
                        <Trash2Icon className="size-3.5" /> Remover
                      </button>
                    </form>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card py-16 text-center shadow-sm">
            <LandmarkIcon className="mx-auto mb-3 size-8 text-muted-foreground/60" />
            <p className="text-sm text-muted-foreground">Nenhum banco conectado ainda.</p>
          </div>
        )}

        <details className="group rounded-xl border border-border bg-card shadow-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            Colar o itemId à mão (alternativa ao botão)
            <ChevronDownIcon className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
          </summary>
          <form action={adicionarConexao} className="grid gap-3 border-t border-border p-5 sm:grid-cols-4">
            <div className="sm:col-span-3">
              <Campo rotulo="itemId do Pluggy">
                <input name="item_id" required className={campo} placeholder="1a2b3c4d-0000-0000-0000-000000000000" />
              </Campo>
            </div>
            <div className="flex items-end">
              <button className={`${botaoSecundario} w-full`}>Adicionar banco</button>
            </div>
          </form>
        </details>
      </div>
    </>
  );
}
