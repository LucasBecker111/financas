"use client";

// Links do menu lateral, com a tela atual destacada.
// Formato adaptado do Securo (AGPL-3.0), frontend/src/components/app-layout.tsx — ver THIRD_PARTY_NOTICES.md.
import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRightIcon, CalendarDaysIcon, CreditCardIcon, LandmarkIcon, LineChartIcon, PiggyBankIcon, PlugIcon, PlusIcon, TagsIcon, TelescopeIcon, WalletIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Item = { href: string; texto: string; Icone: typeof WalletIcon; novo?: string };

const SECOES: { titulo: string | null; itens: Item[] }[] = [
  {
    titulo: null,
    itens: [
      { href: "/", texto: "Mês", Icone: CalendarDaysIcon },
      { href: "/lancamentos", texto: "Lançamentos", Icone: ArrowLeftRightIcon, novo: "/lancamentos#novo" },
      { href: "/faturas", texto: "Faturas", Icone: CreditCardIcon },
      { href: "/orcamento", texto: "Orçamento", Icone: PiggyBankIcon },
      { href: "/planejamento", texto: "Planejamento", Icone: TelescopeIcon },
      { href: "/fluxo-de-caixa", texto: "Fluxo de caixa", Icone: LineChartIcon },
      { href: "/patrimonio", texto: "Patrimônio", Icone: LandmarkIcon },
    ],
  },
  {
    titulo: "Configurar",
    itens: [
      { href: "/contas-e-cartoes", texto: "Contas e cartões", Icone: WalletIcon },
      { href: "/categorias", texto: "Categorias", Icone: TagsIcon },
      { href: "/conexoes", texto: "Conexões", Icone: PlugIcon },
    ],
  },
];

// O endereço atual só é conhecido no navegador (em telas como /lancamentos/[id]); até lá,
// os mesmos links aparecem sem destaque. Ver docs de usePathname com cacheComponents.
export function Navegacao() {
  return (
    <Suspense fallback={<Links caminho={null} />}>
      <LinksComDestaque />
    </Suspense>
  );
}

function LinksComDestaque() {
  return <Links caminho={usePathname()} />;
}

function Links({ caminho }: { caminho: string | null }) {
  return (
    <nav className="flex flex-col gap-0.5 px-3 pt-3 pb-3">
      {SECOES.map((secao, i) => (
        <div key={i} className="flex flex-col gap-0.5">
          {secao.titulo && (
            <div className="px-3 pt-3 pb-1">
              <span className="text-[10px] font-semibold tracking-[0.12em] text-sidebar-muted/70 uppercase">
                {secao.titulo}
              </span>
            </div>
          )}
          {secao.itens.map(({ href, texto, Icone, novo }) => {
            const ativo = caminho != null && (href === "/" ? caminho === "/" : caminho.startsWith(href));
            return (
              <div key={href} className="relative flex items-center">
                <Link
                  href={href}
                  aria-current={ativo ? "page" : undefined}
                  className={cn(
                    "flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-all",
                    ativo
                      ? "border-s-[3px] border-primary bg-primary/[0.08] ps-[9px] text-primary"
                      : "text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground",
                  )}
                >
                  <Icone size={17} className={cn("shrink-0", ativo ? "text-primary" : "text-sidebar-muted")} />
                  {texto}
                </Link>
                {novo && (
                  <Link
                    href={novo}
                    title="Novo lançamento"
                    aria-label="Novo lançamento"
                    className="absolute end-2 flex size-6 items-center justify-center rounded-md border border-sidebar-border bg-sidebar text-sidebar-muted transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
                  >
                    <PlusIcon size={14} />
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
