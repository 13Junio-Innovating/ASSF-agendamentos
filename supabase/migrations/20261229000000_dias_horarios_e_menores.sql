-- Aulas às quintas e sábados, de 40 em 40 minutos, e autorização do responsável por menores.

-- O dia e o horário passam a ser conferidos só na criação (no gatilho abaixo). Assim, a equipe
-- ainda consegue confirmar ou cancelar agendamentos feitos com os horários antigos.
alter table public.agendamentos drop constraint agendamentos_horario_check;

alter table public.agendamentos
  add column menor boolean not null default false,
  add column responsavel text,
  add constraint agendamentos_responsavel_check check (
    case when menor
      then responsavel is not null and char_length(btrim(responsavel)) between 2 and 120
      else responsavel is null
    end
  );

grant insert (menor, responsavel) on public.agendamentos to anon, authenticated;

create or replace function public.validar_data_agendamento()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  agora timestamp := now() at time zone 'America/Sao_Paulo';
begin
  if new.data + new.horario <= agora then
    raise exception 'DATA_PASSADA' using errcode = 'P0001';
  end if;
  if new.data > agora::date + 365 then
    raise exception 'DATA_DISTANTE' using errcode = 'P0001';
  end if;
  -- 4 = quinta-feira, 6 = sábado
  if extract(isodow from new.data) not in (4, 6)
    or new.horario not in ('08:30', '09:10', '09:50', '10:30', '11:10') then
    raise exception 'DIA_OU_HORARIO_INVALIDO' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
