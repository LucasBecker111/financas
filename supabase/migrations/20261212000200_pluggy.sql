-- Integração com o Pluggy (Meu Pluggy): conexões, IDs externos e fatura informada pelo banco.
-- Regras no CLAUDE.md.

-- =========================================================================
-- Conexões (um item do Pluggy por banco conectado no Meu Pluggy)
-- =========================================================================
create table public.conexoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  pluggy_item_id text not null check (length(trim(pluggy_item_id)) > 0),
  nome text,                              -- nome do banco (conector)
  status text,                            -- status do item no Pluggy (UPDATED, LOGIN_ERROR...)
  erro text,                              -- última mensagem de erro, se houver
  consentimento_expira_em timestamptz,    -- a autorização do Meu Pluggy vence em 1 ano
  atualizado_no_banco_em timestamptz,     -- lastUpdatedAt do item
  sincronizado_em timestamptz,            -- última sincronização feita por este app
  created_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, pluggy_item_id)
);

alter table public.conexoes enable row level security;
create policy "dono acessa suas conexoes" on public.conexoes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on public.conexoes from anon;

-- =========================================================================
-- IDs do Pluggy em contas, cartões e lançamentos
-- =========================================================================
alter table public.contas
  add column conexao_id uuid,
  add column pluggy_account_id text,
  add foreign key (conexao_id, user_id) references public.conexoes (id, user_id) on delete set null (conexao_id),
  add constraint contas_pluggy_unico unique (user_id, pluggy_account_id);

alter table public.cartoes
  add column conexao_id uuid,
  add column pluggy_account_id text,
  add foreign key (conexao_id, user_id) references public.conexoes (id, user_id) on delete set null (conexao_id),
  add constraint cartoes_pluggy_unico unique (user_id, pluggy_account_id);

alter table public.lancamentos
  add column pluggy_transaction_id text,
  add column pendente boolean not null default false,
  -- Fatura informada pelo banco: vale sobre o nosso cálculo (decisão do dono).
  add column fatura_do_banco boolean not null default false,
  add constraint lancamentos_pluggy_unico unique (user_id, pluggy_transaction_id),
  add constraint fatura_do_banco_so_no_cartao check (not fatura_do_banco or cartao_id is not null);

-- =========================================================================
-- Gatilho do mês de caixa: fatura escolhida à mão ou informada pelo banco é mantida
-- (prioridade: à mão > banco > cálculo pela data da compra).
-- =========================================================================
create or replace function public.lancamentos_definir_mes_caixa()
returns trigger language plpgsql set search_path = '' as $$
declare
  c record;
begin
  if new.cartao_id is null then
    new.mes_caixa := date_trunc('month', new.data)::date;
    new.fatura_do_banco := false;
    if new.tipo <> 'pagamento_fatura' then
      new.vencimento_fatura := null;
    end if;
    return new;
  end if;

  select dia_fechamento, dia_vencimento into c from public.cartoes where id = new.cartao_id;
  if not found then
    raise exception 'Cartão não encontrado';
  end if;

  if new.fatura_manual or new.fatura_do_banco then
    if new.vencimento_fatura is null then
      raise exception 'Informe a fatura (vencimento) da compra';
    end if;
    -- Mantém o mês escolhido/informado, no dia de vencimento do cartão.
    new.vencimento_fatura := public.dia_no_mes(new.vencimento_fatura, c.dia_vencimento);
  else
    new.vencimento_fatura := public.vencimento_fatura(
      new.data, c.dia_fechamento, c.dia_vencimento, coalesce(new.parcela_numero, 1));
  end if;
  new.mes_caixa := date_trunc('month', new.vencimento_fatura)::date;
  return new;
end $$;
