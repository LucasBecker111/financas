-- Esquema inicial do app Finanças.
-- Regras (ver CLAUDE.md): regime de caixa; toda tabela tem user_id e RLS.
-- Valores em centavos (bigint). Positivo = entra; negativo = sai.

-- =========================================================================
-- Contas (corrente, poupança, dinheiro...)
-- =========================================================================
create table public.contas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  tipo text not null default 'corrente'
    check (tipo in ('corrente', 'poupanca', 'investimento', 'dinheiro', 'outro')),
  saldo_inicial_centavos bigint not null default 0,
  ativa boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, nome)
);

-- =========================================================================
-- Cartões de crédito
-- =========================================================================
create table public.cartoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  dia_fechamento smallint not null check (dia_fechamento between 1 and 31),
  dia_vencimento smallint not null check (dia_vencimento between 1 and 31),
  conta_pagamento_id uuid, -- conta de onde a fatura é paga
  limite_centavos bigint check (limite_centavos is null or limite_centavos >= 0),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, nome),
  foreign key (conta_pagamento_id, user_id) references public.contas (id, user_id)
);

-- =========================================================================
-- Categorias
-- =========================================================================
create table public.categorias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  tipo text not null check (tipo in ('receita', 'despesa')),
  created_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, nome, tipo)
);

-- =========================================================================
-- Lançamentos
-- Em conta: mes_caixa = mês da data.
-- Em cartão: mes_caixa = mês do vencimento da fatura (calculado em src/lib/fatura.ts).
-- Parcelas: uma linha por parcela/fatura, agrupadas por compra_id.
-- =========================================================================
create table public.lancamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  descricao text not null check (length(trim(descricao)) > 0),
  valor_centavos bigint not null check (valor_centavos <> 0),
  data date not null,                 -- data da transação / compra
  mes_caixa date not null,            -- 1º dia do mês em que conta no caixa
  conta_id uuid,
  cartao_id uuid,
  categoria_id uuid,
  tipo text not null default 'normal'
    check (tipo in ('normal', 'estorno', 'transferencia', 'pagamento_fatura')),
  vencimento_fatura date,             -- só para cartão
  compra_id uuid,                     -- agrupa as parcelas da mesma compra
  parcela_numero smallint,
  parcela_total smallint,
  observacao text,
  created_at timestamptz not null default now(),

  foreign key (conta_id, user_id) references public.contas (id, user_id),
  foreign key (cartao_id, user_id) references public.cartoes (id, user_id),
  foreign key (categoria_id, user_id) references public.categorias (id, user_id),

  -- Exatamente um: conta ou cartão.
  constraint lancamento_conta_ou_cartao check (num_nonnulls(conta_id, cartao_id) = 1),
  -- mes_caixa sempre no dia 1.
  constraint mes_caixa_dia_1 check (extract(day from mes_caixa) = 1),
  -- Regime de caixa em conta: conta no mês da própria data.
  constraint conta_no_mes_da_data check (
    cartao_id is not null or mes_caixa = date_trunc('month', data)::date
  ),
  -- Cartão sempre tem vencimento da fatura, no mês de caixa.
  constraint cartao_tem_vencimento check (
    cartao_id is null
    or (vencimento_fatura is not null
        and mes_caixa = date_trunc('month', vencimento_fatura)::date)
  ),
  -- Estorno é lançamento positivo no cartão.
  constraint estorno_positivo_no_cartao check (
    tipo <> 'estorno' or (valor_centavos > 0 and cartao_id is not null)
  ),
  -- Parcelas: os três campos juntos, uma parcela por fatura.
  constraint parcela_consistente check (
    (parcela_numero is null and parcela_total is null and compra_id is null)
    or (parcela_numero between 1 and parcela_total
        and parcela_total >= 1
        and compra_id is not null
        and cartao_id is not null)
  ),
  unique (compra_id, parcela_numero)
);

create index lancamentos_user_mes_idx on public.lancamentos (user_id, mes_caixa);
create index lancamentos_conta_idx on public.lancamentos (conta_id) where conta_id is not null;
create index lancamentos_cartao_idx on public.lancamentos (cartao_id, mes_caixa) where cartao_id is not null;
create index lancamentos_categoria_idx on public.lancamentos (categoria_id) where categoria_id is not null;
create index cartoes_conta_pagamento_idx on public.cartoes (conta_pagamento_id) where conta_pagamento_id is not null;

-- =========================================================================
-- Segurança por linha: cada usuário só vê e altera as próprias linhas.
-- =========================================================================
alter table public.contas enable row level security;
alter table public.cartoes enable row level security;
alter table public.categorias enable row level security;
alter table public.lancamentos enable row level security;

create policy "dono acessa suas contas" on public.contas
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "dono acessa seus cartoes" on public.cartoes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "dono acessa suas categorias" on public.categorias
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "dono acessa seus lancamentos" on public.lancamentos
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Visitantes não logados não acessam nada.
revoke all on public.contas, public.cartoes, public.categorias, public.lancamentos from anon;
