-- Planejamento: novo tipo de simulação 'valor' (a categoria passa a custar X por mês no período).
-- As simulações que já existem não mudam.
alter table public.simulacoes drop constraint simulacoes_tipo_check;
alter table public.simulacoes add constraint simulacoes_tipo_check
  check (tipo in ('gasto', 'receita', 'ajuste', 'valor', 'corte'));

alter table public.simulacoes drop constraint simulacoes_campos_do_tipo;
alter table public.simulacoes add constraint simulacoes_campos_do_tipo check (
  case tipo
    when 'ajuste' then forma is null and parcelas is null and mes_fim is not null
      and num_nonnulls(valor_centavos, percentual) = 1 and coalesce(valor_centavos, 1) <> 0
    when 'valor' then forma is null and parcelas is null and mes_fim is not null
      and percentual is null and valor_centavos is not null and valor_centavos > 0
    when 'corte' then forma is null and parcelas is null and mes_fim is not null
      and valor_centavos is null and percentual is null
    else forma is not null and percentual is null and valor_centavos is not null and valor_centavos > 0
      and (forma = 'parcelada') = (parcelas is not null)
      and (forma = 'mensal') = (mes_fim is not null)
  end
);
