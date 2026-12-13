-- Permissões explícitas para o usuário logado (papel authenticated).
-- Projetos novos do Supabase não dão mais acesso automático às tabelas novas; sem isto
-- o app recebe "permission denied". Quem limita cada usuário às próprias linhas continua
-- sendo a segurança por linha (RLS). O visitante (anon) segue sem acesso nenhum.

grant usage on schema public to authenticated;

grant select, insert, update, delete
  on public.contas, public.cartoes, public.categorias, public.lancamentos, public.conexoes
  to authenticated;

grant select on public.faturas to authenticated;

-- Funções usadas pelos gatilhos (rodam com o papel de quem grava).
grant execute on function public.dia_no_mes(date, int) to authenticated;
grant execute on function public.vencimento_fatura(date, int, int, int) to authenticated;
grant execute on function public.fechamento_da_fatura(date, int, int) to authenticated;
grant execute on function public.lancamentos_definir_mes_caixa() to authenticated;
grant execute on function public.cartoes_recalcular_faturas() to authenticated;

revoke all on public.contas, public.cartoes, public.categorias, public.lancamentos,
  public.conexoes, public.faturas from anon;
