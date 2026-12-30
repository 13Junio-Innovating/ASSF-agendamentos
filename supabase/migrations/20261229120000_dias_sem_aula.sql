-- Dias sem aula (feriados, recessos, mar ruim), controlados pela equipe no painel.

create table public.bloqueios (
  data date primary key,
  motivo text check (char_length(btrim(motivo)) between 1 and 60),
  criado_em timestamptz not null default now()
);

alter table public.bloqueios enable row level security;
revoke all on public.bloqueios from anon, authenticated;

-- O site precisa ler as datas e o motivo; só administradores criam e removem.
grant select (data, motivo) on public.bloqueios to anon, authenticated;
grant insert (data, motivo) on public.bloqueios to authenticated;
grant delete on public.bloqueios to authenticated;

create policy "todos veem os dias sem aula" on public.bloqueios
  for select to anon, authenticated
  using (true);

create policy "admin bloqueia" on public.bloqueios
  for insert to authenticated
  with check (exists (select 1 from public.admins where user_id = (select auth.uid())));

create policy "admin libera" on public.bloqueios
  for delete to authenticated
  using (exists (select 1 from public.admins where user_id = (select auth.uid())));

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
  if exists (select 1 from public.bloqueios where data = new.data) then
    raise exception 'DIA_SEM_AULA' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
