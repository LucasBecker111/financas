-- Como cada categoria costuma ser paga e a meta de economia de cada mês.
-- Usados na tela Mês para calcular quanto ainda dá para gastar no cartão.

-- 'cartao' ou 'conta' (débito em conta). Vazio = automático pelo histórico.
alter table public.categorias
  add column pagamento text check (pagamento is null or pagamento in ('cartao', 'conta'));

-- =========================================================================
-- Metas: quanto se quer economizar em cada mês (regime de caixa).
-- =========================================================================
create table public.metas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  economia_centavos bigint not null check (economia_centavos >= 0),
  created_at timestamptz not null default now(),
  unique (user_id, mes)
);

alter table public.metas enable row level security;

create policy "dono acessa suas metas" on public.metas
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.metas to authenticated;
revoke all on public.metas from anon;
