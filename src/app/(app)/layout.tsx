import Link from "next/link";
import { sair } from "../login/actions";

const links = [
  { href: "/", texto: "Início" },
  { href: "/lancamentos", texto: "Lançamentos" },
  { href: "/faturas", texto: "Faturas" },
  { href: "/contas-e-cartoes", texto: "Contas e cartões" },
  { href: "/conexoes", texto: "Conexões" },
] as const;

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b border-neutral-200 dark:border-neutral-800">
        <nav className="mx-auto flex w-full max-w-4xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 text-sm">
          <span className="font-semibold">Finanças</span>
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="hover:underline">
              {l.texto}
            </Link>
          ))}
          <form action={sair} className="ml-auto">
            <button type="submit" className="text-neutral-500 hover:underline">
              Sair
            </button>
          </form>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-4 py-6">{children}</main>
    </div>
  );
}
