// Banco Postgres em memória (PGlite) com o mínimo do Supabase que as migrações usam:
// auth.users, auth.uid() e os papéis anon/authenticated. Só para testes.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const PASTA_MIGRACOES = join(import.meta.dirname, "..", "migrations");

const SUPABASE_FAKE = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  -- Como no Supabase: tabelas novas do schema public ficam acessíveis aos papéis da API,
  -- e quem filtra as linhas é a segurança por linha (RLS).
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`;

export const USUARIO_A = "00000000-0000-0000-0000-00000000000a";
export const USUARIO_B = "00000000-0000-0000-0000-00000000000b";

export async function criarBanco(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SUPABASE_FAKE);
  for (const arquivo of readdirSync(PASTA_MIGRACOES).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(PASTA_MIGRACOES, arquivo), "utf8"));
  }
  await db.exec(`insert into auth.users (id) values ('${USUARIO_A}'), ('${USUARIO_B}');`);
  return db;
}

/** Roda `fn` como um usuário logado (papel authenticated + auth.uid()). */
export async function comoUsuario<T>(
  db: PGlite,
  userId: string,
  fn: () => Promise<T>,
): Promise<T> {
  await db.exec(`select set_config('request.jwt.claim.sub', '${userId}', false); set role authenticated;`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

/** Roda `fn` como visitante não logado. */
export async function comoVisitante<T>(db: PGlite, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role anon;`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role;`);
  }
}
