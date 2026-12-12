// Lê as variáveis do Supabase do .env.local (nunca coloque os valores no código).
export function supabaseEnv(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return { url, key };
}

export function supabaseEnvOrThrow(): { url: string; key: string } {
  const env = supabaseEnv();
  if (!env) {
    throw new Error(
      "Supabase não configurado: crie o .env.local a partir do .env.example.",
    );
  }
  return env;
}
