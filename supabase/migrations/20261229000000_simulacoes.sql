-- Planejamento: simulações de projetos e mudanças de custo. Não alteram o orçamento nem os
-- lançamentos; a conta fica em src/lib/planejamento.ts. Regras no CLAUDE.md.
create table public.simulacoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 80),
  tipo text not null check (tipo in ('gasto', 'receita', 'ajuste', 'corte')),
  -- Categoria apagada: a simulação fica sem categoria (ajuste e corte deixam de ter efeito).
  categoria_id uuid,
  forma text check (forma in ('unica', 'parcelada', 'mensal')),
  valor_centavos bigint,   -- gasto/receita: total (única, parcelada) ou por mês (mensal); ajuste: por mês, com sinal
  percentual integer check (percentual between -100 and 1000 and percentual <> 0),
  parcelas smallint check (parcelas between 2 and 48),
  mes_inicio date not null check (extract(day from mes_inicio) = 1),
  mes_fim date check (extract(day from mes_fim) = 1),
  ativa boolean not null default true,
  created_at timestamptz not null default now(),
  foreign key (categoria_id, user_id) references public.categorias (id, user_id) on delete set null (categoria_id),
  constraint simulacoes_periodo check (mes_fim is null or mes_fim >= mes_inicio),
  constraint simulacoes_campos_do_tipo check (
    case tipo
      when 'ajuste' then forma is null and parcelas is null and mes_fim is not null
        and num_nonnulls(valor_centavos, percentual) = 1 and coalesce(valor_centavos, 1) <> 0
      when 'corte' then forma is null and parcelas is null and mes_fim is not null
        and valor_centavos is null and percentual is null
      else forma is not null and percentual is null and valor_centavos is not null and valor_centavos > 0
        and (forma = 'parcelada') = (parcelas is not null)
        and (forma = 'mensal') = (mes_fim is not null)
    end
  )
);

create index simulacoes_usuario_idx on public.simulacoes (user_id);

alter table public.simulacoes enable row level security;
create policy "dono acessa suas simulacoes" on public.simulacoes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.simulacoes to authenticated;
revoke all on public.simulacoes from anon;
