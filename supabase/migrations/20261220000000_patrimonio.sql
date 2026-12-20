-- Patrimônio: investimentos importados do Pluggy, bens e dívidas cadastrados à mão e uma
-- "foto" mensal do patrimônio (para o gráfico de evolução). Regras no CLAUDE.md.

-- =========================================================================
-- Investimentos (Pluggy GET /investments, um por aplicação)
-- =========================================================================
create table public.investimentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  conexao_id uuid,
  pluggy_investment_id text not null check (length(trim(pluggy_investment_id)) > 0),
  nome text not null,
  tipo text not null,                     -- FIXED_INCOME, MUTUAL_FUND, ETF, EQUITY...
  subtipo text,                           -- CDB, MULTIMARKET_FUND...
  instituicao text,                       -- banco da conexão (ex.: XP)
  saldo_centavos bigint not null,         -- valor bruto atual informado pelo banco
  vencimento date,
  situacao text,                          -- ACTIVE, TOTAL_WITHDRAWAL...
  atualizado_em timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (conexao_id, user_id) references public.conexoes (id, user_id) on delete set null (conexao_id),
  unique (user_id, pluggy_investment_id)
);

alter table public.investimentos enable row level security;
create policy "dono acessa seus investimentos" on public.investimentos
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.investimentos to authenticated;
revoke all on public.investimentos from anon;

-- =========================================================================
-- Bens e dívidas cadastrados à mão (imóvel, carro, previdência; financiamento...)
-- =========================================================================
create table public.bens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tipo text not null check (tipo in ('bem', 'divida')),
  nome text not null check (length(trim(nome)) > 0),
  valor_centavos bigint not null check (valor_centavos >= 0),  -- sempre positivo; o tipo diz o lado
  observacao text,
  atualizado_em date not null default current_date,
  created_at timestamptz not null default now()
);

alter table public.bens enable row level security;
create policy "dono acessa seus bens" on public.bens
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.bens to authenticated;
revoke all on public.bens from anon;

-- =========================================================================
-- Foto mensal do patrimônio: uma linha por mês, atualizada a cada sincronização
-- (fica a última do mês). O histórico começa quando esta tabela começa a ser usada.
-- =========================================================================
create table public.patrimonio_historico (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  contas_centavos bigint not null,
  investimentos_centavos bigint not null,
  bens_centavos bigint not null,
  dividas_centavos bigint not null check (dividas_centavos >= 0),
  liquido_centavos bigint not null,
  registrado_em timestamptz not null default now(),
  unique (user_id, mes)
);

alter table public.patrimonio_historico enable row level security;
create policy "dono acessa seu historico de patrimonio" on public.patrimonio_historico
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.patrimonio_historico to authenticated;
revoke all on public.patrimonio_historico from anon;
