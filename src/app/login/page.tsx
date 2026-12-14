// Login. Formato adaptado do Securo (AGPL-3.0), frontend/src/pages/login.tsx — ver THIRD_PARTY_NOTICES.md.
import { Suspense } from "react";
import { WalletIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { Campo, botao, campo } from "@/components/comum";
import { AvisoConfig } from "../aviso-config";
import { entrar } from "./actions";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4">
      <div className="w-full max-w-[380px] rounded-xl border border-border bg-card shadow-sm">
        <div className="flex flex-col items-center px-8 pt-8 pb-2">
          <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-primary/10">
            <WalletIcon className="size-5 text-primary" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Entrar</h1>
          <p className="mt-1 text-sm text-muted-foreground">Suas finanças, num lugar só.</p>
        </div>
        <div className="px-8 pt-4 pb-8">
          <Suspense>
            <FormLogin searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function FormLogin({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  // Ler searchParams primeiro faz este trecho rodar a cada requisição, não no build.
  const { erro } = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;

  return (
    <form action={entrar} className="space-y-4">
      {erro && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">E-mail ou senha incorretos.</div>}
      <Campo rotulo="E-mail">
        <input name="email" type="email" autoComplete="email" required className={campo} />
      </Campo>
      <Campo rotulo="Senha">
        <input name="senha" type="password" autoComplete="current-password" required className={campo} />
      </Campo>
      <button type="submit" className={`${botao} w-full`}>
        Entrar
      </button>
    </form>
  );
}
