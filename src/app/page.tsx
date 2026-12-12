import { Suspense } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseEnv } from "@/lib/supabase/env";
import { AvisoConfig } from "./aviso-config";
import { sair } from "./login/actions";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 p-8">
      <h1 className="text-2xl font-semibold">Finanças</h1>
      <Suspense fallback={<p className="text-sm text-neutral-500">Carregando…</p>}>
        <Painel />
      </Suspense>
    </main>
  );
}

async function Painel() {
  // Roda a cada requisição (sessão do usuário), nunca no build.
  await connection();
  if (!supabaseEnv()) return <AvisoConfig />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // A segurança por linha (RLS) garante que só voltam os registros deste usuário.
  const [contas, cartoes] = await Promise.all([
    supabase.from("contas").select("id, nome, tipo").order("nome"),
    supabase
      .from("cartoes")
      .select("id, nome, dia_fechamento, dia_vencimento")
      .order("nome"),
  ]);
  const erro = contas.error ?? cartoes.error;

  return (
    <div className="space-y-8">
      <form action={sair} className="flex items-center justify-end gap-3 text-sm">
        <span className="text-neutral-500">{user?.email}</span>
        <button type="submit" className="underline">
          Sair
        </button>
      </form>

      {erro && (
        <p className="rounded border border-red-400 p-3 text-sm text-red-600">
          Não consegui ler o banco: {erro.message}. Já rodou o SQL de
          supabase/migrations no Supabase?
        </p>
      )}

      <section>
        <h2 className="mb-2 font-medium">Contas</h2>
        {contas.data?.length ? (
          <ul className="list-disc pl-5">
            {contas.data.map((c) => (
              <li key={c.id}>
                {c.nome} <span className="text-neutral-500">({c.tipo})</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-neutral-500">Nenhuma conta cadastrada.</p>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-medium">Cartões</h2>
        {cartoes.data?.length ? (
          <ul className="list-disc pl-5">
            {cartoes.data.map((c) => (
              <li key={c.id}>
                {c.nome}{" "}
                <span className="text-neutral-500">
                  (fecha dia {c.dia_fechamento}, vence dia {c.dia_vencimento})
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-neutral-500">Nenhum cartão cadastrado.</p>
        )}
      </section>
    </div>
  );
}
