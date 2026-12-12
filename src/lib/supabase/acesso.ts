import { redirect } from "next/navigation";
import { createClient } from "./server";

/**
 * Cliente do Supabase com o usuário logado. Sem login, vai para /login.
 * Use em toda página e Server Action: Server Actions são endereços públicos,
 * então cada uma confere o login (a segurança por linha do banco é a segunda barreira).
 */
export async function exigirUsuario() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/** Redireciona para `caminho` com uma mensagem de erro ou sucesso na URL. */
export function voltar(caminho: string, msg: { erro?: string; ok?: string } = {}): never {
  const [base, query = ""] = caminho.split("?");
  const params = new URLSearchParams(query);
  if (msg.erro) params.set("erro", msg.erro);
  if (msg.ok) params.set("ok", msg.ok);
  const qs = params.toString();
  redirect(qs ? `${base}?${qs}` : base);
}
