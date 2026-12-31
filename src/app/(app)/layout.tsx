// Moldura das telas com login: menu lateral fixo, barra superior translúcida e conteúdo centrado.
// Formato adaptado do Securo (AGPL-3.0), frontend/src/components/app-layout.tsx — ver THIRD_PARTY_NOTICES.md.
import { Suspense } from "react";
import { LogOutIcon } from "lucide-react";
import { BotaoTema } from "@/components/tema";
import { NovoLancamento } from "@/components/novo-lancamento";
import { supabaseEnv } from "@/lib/supabase/env";
import { sair } from "../login/actions";
import { Logo, MenuLateral } from "./menu-lateral";
import { EscolhasLancamento } from "./escolhas-lancamento";
import { MenuCelular } from "./menu-celular";
import { BarraCelular } from "./barra-celular";
import { BotaoAtualizar, Sincronizacao } from "./sincronizacao";

const botaoRedondo =
  "inline-flex size-9 items-center justify-center rounded-full border border-border/60 text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground";

function Acoes() {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <BotaoAtualizar className={botaoRedondo} />
      <BotaoTema className={botaoRedondo} />
      <form action={sair}>
        <button type="submit" title="Sair" aria-label="Sair" className={botaoRedondo}>
          <LogOutIcon size={16} />
        </button>
      </form>
    </div>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Sincronizacao>
    <NovoLancamento
      escolhas={
        supabaseEnv() && (
          <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando contas e categorias…</p>}>
            <EscolhasLancamento />
          </Suspense>
        )
      }
    >
    <div className="min-h-dvh bg-background">
      {/* Celular: topo com o botão do menu (gaveta) */}
      <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-sidebar-border bg-sidebar px-4 lg:hidden">
        <MenuCelular>
          <MenuLateral />
        </MenuCelular>
        <Logo />
        <div className="ms-auto">
          <Acoes />
        </div>
      </header>

      <aside className="fixed inset-y-0 start-0 z-50 hidden w-60 flex-col border-e border-sidebar-border bg-sidebar lg:flex">
        <MenuLateral />
      </aside>

      <main className="min-h-dvh min-w-0 overflow-x-clip lg:ms-60">
        <div className="z-30 hidden border-b border-border/60 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/65 lg:sticky lg:top-0 lg:block">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-end gap-3 px-6">
            <Acoes />
          </div>
        </div>
        <div className="mx-auto max-w-7xl p-4 pb-28 sm:p-6 sm:pb-28 lg:pb-6">{children}</div>
      </main>
      <BarraCelular />
    </div>
    </NovoLancamento>
    </Sincronizacao>
  );
}
