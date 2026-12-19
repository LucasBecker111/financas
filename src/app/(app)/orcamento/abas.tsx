import Link from "next/link";
import { cn } from "@/lib/utils";

/** Alternância entre a visão do ano e a configuração do mês. */
export function Abas({ atual, ano, mes }: { atual: "ano" | "mes"; ano: number; mes: string }) {
  const item = (ativo: boolean) =>
    cn(
      "inline-flex h-8 items-center rounded-md px-3 text-sm font-medium transition-colors",
      ativo ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
    );
  return (
    <nav className="inline-flex rounded-lg border border-border bg-muted p-0.5">
      <Link href={`/orcamento?ano=${ano}`} className={item(atual === "ano")}>
        Visão do ano
      </Link>
      <Link href={`/orcamento/mes?mes=${mes}`} className={item(atual === "mes")}>
        Configurar mês
      </Link>
    </nav>
  );
}
