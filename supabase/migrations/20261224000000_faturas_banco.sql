-- Total de cada fatura fechada, como o banco informa (Pluggy GET /bills). Serve para saber que a
-- fatura oficial chegou e conferir com a soma dos lançamentos. Fica no cartão titular (a fatura do
-- banco inclui os adicionais). Regras no CLAUDE.md.
create table public.faturas_banco (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  cartao_id uuid not null,
  mes date not null check (extract(day from mes) = 1),  -- mês do vencimento
  vencimento date not null,
  total_centavos bigint not null,                       -- positivo = a pagar
  atualizado_em timestamptz not null default now(),
  foreign key (cartao_id, user_id) references public.cartoes (id, user_id) on delete cascade,
  unique (cartao_id, mes)
);

alter table public.faturas_banco enable row level security;
create policy "dono acessa suas faturas do banco" on public.faturas_banco
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.faturas_banco to authenticated;
revoke all on public.faturas_banco from anon;
