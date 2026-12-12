-- Fase 1: fatura calculada pelo banco, compra movida à mão, recálculo ao mudar
-- os dias do cartão e pagamento de fatura. Regras no CLAUDE.md.
-- As funções vencimento_fatura/fechamento_da_fatura espelham src/lib/fatura.ts
-- (o teste supabase/tests/fatura-sql.test.ts compara as duas).

-- Dia `dia` do mês de `mes`; se não existir (ex.: 31 em abril), o último dia.
create function public.dia_no_mes(mes date, dia int)
returns date language sql immutable set search_path = '' as $$
  select date_trunc('month', mes)::date
         + (least(dia, extract(day from (date_trunc('month', mes) + interval '1 month - 1 day'))::int) - 1)
$$;

-- Vencimento da fatura em que cai a parcela `parcela` de uma compra feita em `data`.
-- Compra até o dia de fechamento (inclusive) entra na fatura que fecha no mesmo mês.
create function public.vencimento_fatura(data date, dia_fechamento int, dia_vencimento int, parcela int default 1)
returns date language plpgsql immutable set search_path = '' as $$
declare
  mes_fecha date := date_trunc('month', data)::date;
begin
  if data > public.dia_no_mes(mes_fecha, dia_fechamento) then
    mes_fecha := (mes_fecha + interval '1 month')::date;
  end if;
  mes_fecha := (mes_fecha + make_interval(months => parcela - 1))::date;
  if dia_vencimento > dia_fechamento then
    return public.dia_no_mes(mes_fecha, dia_vencimento);
  end if;
  return public.dia_no_mes((mes_fecha + interval '1 month')::date, dia_vencimento);
end $$;

-- Data de fechamento da fatura que vence em `vencimento`.
create function public.fechamento_da_fatura(vencimento date, dia_fechamento int, dia_vencimento int)
returns date language sql immutable set search_path = '' as $$
  select public.dia_no_mes(
    case when dia_vencimento > dia_fechamento then vencimento
         else (vencimento - interval '1 month')::date end,
    dia_fechamento)
$$;

-- =========================================================================
-- Novas colunas em lancamentos
-- =========================================================================
alter table public.lancamentos
  -- Compra cuja fatura você escolheu à mão: o recálculo automático não mexe nela.
  add column fatura_manual boolean not null default false,
  -- Em pagamento de fatura: o cartão pago (vencimento_fatura = fatura paga).
  add column fatura_cartao_id uuid,
  add foreign key (fatura_cartao_id, user_id) references public.cartoes (id, user_id),
  add constraint fatura_manual_so_no_cartao check (not fatura_manual or cartao_id is not null),
  add constraint pagamento_fatura_consistente check (
    (tipo = 'pagamento_fatura') = (fatura_cartao_id is not null)
    and (tipo <> 'pagamento_fatura'
         or (conta_id is not null and vencimento_fatura is not null and valor_centavos < 0))
  );

create index lancamentos_fatura_paga_idx on public.lancamentos (fatura_cartao_id, vencimento_fatura)
  where fatura_cartao_id is not null;

-- =========================================================================
-- Mês de caixa e fatura definidos pelo banco a cada inclusão/alteração
-- =========================================================================
create function public.lancamentos_definir_mes_caixa()
returns trigger language plpgsql set search_path = '' as $$
declare
  c record;
begin
  if new.cartao_id is null then
    -- Conta: regime de caixa = mês da própria data.
    new.mes_caixa := date_trunc('month', new.data)::date;
    if new.tipo <> 'pagamento_fatura' then
      new.vencimento_fatura := null;
    end if;
    return new;
  end if;

  select dia_fechamento, dia_vencimento into c from public.cartoes where id = new.cartao_id;
  if not found then
    raise exception 'Cartão não encontrado';
  end if;

  if new.fatura_manual then
    if new.vencimento_fatura is null then
      raise exception 'Escolha a fatura (vencimento) da compra movida à mão';
    end if;
    -- Mantém o mês escolhido, no dia de vencimento do cartão.
    new.vencimento_fatura := public.dia_no_mes(new.vencimento_fatura, c.dia_vencimento);
  else
    new.vencimento_fatura := public.vencimento_fatura(
      new.data, c.dia_fechamento, c.dia_vencimento, coalesce(new.parcela_numero, 1));
  end if;
  new.mes_caixa := date_trunc('month', new.vencimento_fatura)::date;
  return new;
end $$;

create trigger lancamentos_definir_mes_caixa
  before insert or update on public.lancamentos
  for each row execute function public.lancamentos_definir_mes_caixa();

-- =========================================================================
-- Mudou o dia de fechamento/vencimento do cartão: recalcula as faturas
-- =========================================================================
create function public.cartoes_recalcular_faturas()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Compras: o gatilho acima recalcula (as movidas à mão só ajustam o dia).
  update public.lancamentos set data = data where cartao_id = new.id;
  -- Pagamentos: continuam na mesma fatura (mês), no novo dia de vencimento.
  update public.lancamentos
     set vencimento_fatura = public.dia_no_mes(vencimento_fatura, new.dia_vencimento)
   where fatura_cartao_id = new.id;
  return null;
end $$;

create trigger cartoes_recalcular_faturas
  after update of dia_fechamento, dia_vencimento on public.cartoes
  for each row
  when (old.dia_fechamento is distinct from new.dia_fechamento
        or old.dia_vencimento is distinct from new.dia_vencimento)
  execute function public.cartoes_recalcular_faturas();

-- =========================================================================
-- Faturas: total das compras e quanto já foi pago, por cartão e vencimento.
-- security_invoker: a visão respeita a segurança por linha das tabelas.
-- total_centavos negativo = valor a pagar.
-- =========================================================================
create view public.faturas with (security_invoker = true) as
with compras as (
  select user_id, cartao_id, vencimento_fatura as vencimento,
         sum(valor_centavos) as total, count(*) as qtd
    from public.lancamentos
   where cartao_id is not null
   group by user_id, cartao_id, vencimento_fatura
), pagamentos as (
  select user_id, fatura_cartao_id as cartao_id, vencimento_fatura as vencimento,
         -sum(valor_centavos) as pago
    from public.lancamentos
   where tipo = 'pagamento_fatura'
   group by user_id, fatura_cartao_id, vencimento_fatura
), juntas as (
  select coalesce(c.user_id, p.user_id) as user_id,
         coalesce(c.cartao_id, p.cartao_id) as cartao_id,
         coalesce(c.vencimento, p.vencimento) as vencimento,
         coalesce(c.total, 0) as total, coalesce(p.pago, 0) as pago, coalesce(c.qtd, 0) as qtd
    from compras c
    full join pagamentos p
      on p.cartao_id = c.cartao_id and p.vencimento = c.vencimento
)
select j.user_id,
       j.cartao_id,
       k.nome as cartao_nome,
       public.fechamento_da_fatura(j.vencimento, k.dia_fechamento, k.dia_vencimento) as fechamento,
       j.vencimento,
       date_trunc('month', j.vencimento)::date as mes_caixa,
       j.total::bigint as total_centavos,
       j.pago::bigint as pago_centavos,
       j.qtd::int as lancamentos
  from juntas j
  join public.cartoes k on k.id = j.cartao_id;

revoke all on public.faturas from anon;
grant select on public.faturas to authenticated;
