// Datas como "YYYY-MM-DD" e meses como "YYYY-MM", no horário de Brasília.

const FUSO = "America/Sao_Paulo";

/** Hoje em Brasília, "YYYY-MM-DD". */
export function hoje(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(agora);
}

export function mesDe(data: string): string {
  return data.slice(0, 7);
}

export function ehMes(texto: unknown): texto is string {
  return typeof texto === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(texto);
}

export function ehData(texto: unknown): texto is string {
  if (typeof texto !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const d = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === texto;
}

/** "2026-12" + 1 -> "2027-01" */
export function somarMeses(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number);
  const i = a * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

const nomesMeses = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** "2026-12" -> "dezembro de 2026" */
export function nomeDoMes(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return `${nomesMeses[m - 1]} de ${a}`;
}

/** A data/hora `iso` cai nos próximos `dias` dias (ou já passou)? */
export function venceEmAte(iso: string, dias: number, agora: number = Date.now()): boolean {
  return Date.parse(iso) < agora + dias * 86400000;
}

/** "2026-12-05" -> "05/12/2026" */
export function dataBr(data: string): string {
  const [a, m, d] = data.split("-");
  return `${d}/${m}/${a}`;
}

/** "Bom dia", "Boa tarde" ou "Boa noite", pela hora de Brasília. */
export function saudacao(agora: Date = new Date()): string {
  const hora = Number(new Intl.DateTimeFormat("en-US", { timeZone: FUSO, hour: "numeric", hourCycle: "h23" }).format(agora));
  return hora < 5 ? "Boa noite" : hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
}
