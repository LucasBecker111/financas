import { Suspense } from "react";
import { supabaseEnv } from "@/lib/supabase/env";
import { AvisoConfig } from "../aviso-config";
import { entrar } from "./actions";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto w-full max-w-sm p-8">
      <h1 className="mb-6 text-2xl font-semibold">Finanças</h1>
      <Suspense>
        <FormLogin searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function FormLogin({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  // Ler searchParams primeiro faz este trecho rodar a cada requisição, não no build.
  const { erro } = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;

  return (
    <form action={entrar} className="space-y-4">
      <label className="block">
        <span className="text-sm">E-mail</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          className="mt-1 w-full rounded border border-neutral-400 bg-transparent px-3 py-2"
        />
      </label>
      <label className="block">
        <span className="text-sm">Senha</span>
        <input
          name="senha"
          type="password"
          autoComplete="current-password"
          required
          className="mt-1 w-full rounded border border-neutral-400 bg-transparent px-3 py-2"
        />
      </label>
      {erro && <p className="text-sm text-red-600">E-mail ou senha incorretos.</p>}
      <button
        type="submit"
        className="w-full rounded bg-neutral-900 px-3 py-2 text-white dark:bg-neutral-100 dark:text-neutral-900"
      >
        Entrar
      </button>
    </form>
  );
}
