// Valores em centavos (inteiros). Ver CLAUDE.md.

const formato = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** 123456 -> "R$ 1.234,56" */
export function formatarReais(centavos: number): string {
  return formato.format(centavos / 100);
}

const formatoInteiro = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** Aproximado, sem centavos: 123456 -> "R$ 1.235" */
export function formatarReaisInteiros(centavos: number): string {
  return formatoInteiro.format(centavos / 100);
}

/**
 * Lê um valor digitado ("1.234,56", "1234.56", "50", "R$ 12,3") e devolve centavos positivos.
 * Devolve null se não for um valor válido.
 */
export function lerValor(texto: string): number | null {
  let t = texto.replace(/R\$|\s/g, "");
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const ultimaVirgula = t.lastIndexOf(",");
  const ultimoPonto = t.lastIndexOf(".");
  if (ultimaVirgula > ultimoPonto) {
    // Formato brasileiro: pontos são milhar, vírgula é decimal.
    t = t.replace(/\./g, "").replace(",", ".");
  } else if (ultimoPonto > -1 && t.length - ultimoPonto - 1 === 3 && ultimaVirgula === -1) {
    // "1.234" sem vírgula: ponto é milhar.
    t = t.replace(/\./g, "");
  } else {
    t = t.replace(/,/g, "");
  }
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [inteiro, decimal = ""] = t.split(".");
  return Number(inteiro) * 100 + Number(decimal.padEnd(2, "0"));
}
