"use client";

// Barra inferior no celular: Mês, Lançamentos, novo lançamento, Orçamento e Faturas.
import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRightIcon, CalendarDaysIcon, CreditCardIcon, PiggyBankIcon, PlusIcon } from "lucide-react";
import { BotaoNovoLancamento } from "@/components/novo-lancamento";
import { cn } from "@/lib/utils";

const ITENS = [
  { href: "/", texto: "Mês", Icone: CalendarDaysIcon },
  { href: "/lancamentos", texto: "Lançamentos", Icone: ArrowLeftRightIcon },
  null, // botão +
  { href: "/orcamento", texto: "Orçamento", Icone: PiggyBankIcon },
  { href: "/faturas", texto: "Faturas", Icone: CreditCardIcon },
];

export function BarraCelular() {
  return (
    <Suspense fallback={<Barra caminho={null} />}>
      <ComDestaque />
    </Suspense>
  );
}

function ComDestaque() {
  return <Barra caminho={usePathname()} />;
}

function Barra({ caminho }: { caminho: string | null }) {
  return (
    <nav
      aria-label="Navegação"
      className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-around rounded-2xl bg-zinc-900/95 px-2 py-2 shadow-xl backdrop-blur pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden dark:bg-zinc-800/95"
    >
      {ITENS.map((item) =>
        item ? (
          <Link
            key={item.href}
            href={item.href}
            aria-label={item.texto}
            className={cn(
              "grid size-11 place-items-center rounded-full transition-colors",
              caminho != null && (item.href === "/" ? caminho === "/" : caminho.startsWith(item.href))
                ? "bg-white text-zinc-900"
                : "text-zinc-400 hover:text-white",
            )}
          >
            <item.Icone className="size-5" />
          </Link>
        ) : (
          <BotaoNovoLancamento
            key="novo"
            className="grid size-12 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30"
          >
            <PlusIcon className="size-5" />
          </BotaoNovoLancamento>
        ),
      )}
    </nav>
  );
}
