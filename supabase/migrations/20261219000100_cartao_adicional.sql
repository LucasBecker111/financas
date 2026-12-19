-- Cartão adicional: um cartão do app ligado ao titular (mesma fatura no banco), identificado
-- pelo final do cartão físico/virtual. As compras importadas com esse final vão para ele.
-- O adicional sempre usa os dias de fechamento/vencimento (e a conta de pagamento) do titular.
alter table public.cartoes
  add column titular_id uuid,
  add column final text check (final ~ '^[0-9]{4}$'),
  add constraint cartoes_titular_fk foreign key (titular_id, user_id)
    references public.cartoes (id, user_id) on delete cascade,
  add constraint cartoes_titular_nao_e_ele check (titular_id <> id),
  add constraint cartoes_adicional_tem_final check (titular_id is null or final is not null);

create unique index cartoes_final_do_adicional on public.cartoes (titular_id, final) where titular_id is not null;

-- Adicional: um nível só, e dias/conta sempre iguais aos do titular.
create function public.cartoes_adicional_copia_titular()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  t record;
begin
  if new.titular_id is null then
    return new;
  end if;
  if exists (select 1 from public.cartoes where titular_id = new.id) then
    raise exception 'Um cartão que tem adicionais não pode virar adicional.';
  end if;
  select titular_id, dia_fechamento, dia_vencimento, conta_pagamento_id into t
    from public.cartoes where id = new.titular_id;
  if t.titular_id is not null then
    raise exception 'O titular escolhido já é um cartão adicional.';
  end if;
  new.dia_fechamento := t.dia_fechamento;
  new.dia_vencimento := t.dia_vencimento;
  new.conta_pagamento_id := t.conta_pagamento_id;
  return new;
end;
$$;

create trigger cartoes_adicional_copia_titular
  before insert or update on public.cartoes
  for each row execute function public.cartoes_adicional_copia_titular();

-- Mudou o titular: os adicionais acompanham (e o recálculo de faturas roda para eles também).
create function public.cartoes_titular_propaga()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.cartoes
     set dia_fechamento = new.dia_fechamento,
         dia_vencimento = new.dia_vencimento,
         conta_pagamento_id = new.conta_pagamento_id
   where titular_id = new.id
     and (dia_fechamento, dia_vencimento, conta_pagamento_id)
         is distinct from (new.dia_fechamento, new.dia_vencimento, new.conta_pagamento_id);
  return null;
end;
$$;

create trigger cartoes_titular_propaga
  after update of dia_fechamento, dia_vencimento, conta_pagamento_id on public.cartoes
  for each row when (new.titular_id is null)
  execute function public.cartoes_titular_propaga();

-- Visão de faturas: mesma de antes, com o titular de cada cartão no fim
-- (a situação de titular + adicionais é calculada junto no app: src/lib/faturas.ts).
create or replace view public.faturas with (security_invoker = true) as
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
       j.qtd::int as lancamentos,
       k.titular_id
  from juntas j
  join public.cartoes k on k.id = j.cartao_id;

revoke all on public.faturas from anon;
grant select on public.faturas to authenticated;
