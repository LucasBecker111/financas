import { createBrowserClient } from "@supabase/ssr";
import { supabaseEnvOrThrow } from "./env";

// Cliente para componentes que rodam no navegador ("use client").
export function createClient() {
  const { url, key } = supabaseEnvOrThrow();
  return createBrowserClient(url, key);
}
