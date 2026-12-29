-- Agendamentos do Surf sem Fronteira.
-- O público só envia agendamentos; apenas administradores leem, alteram e excluem.

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now()
);

create table public.agendamentos (
  id bigint generated always as identity primary key,
  modalidade text not null check (modalidade in ('instrutor', 'aluno', 'berolas')),
  nome text not null check (char_length(btrim(nome)) between 2 and 120),
  email text not null check (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telefone text not null check (telefone ~ '^[0-9+() .-]{8,25}$'),
  tipo_deficiencia text check (
    tipo_deficiencia is null
    or (modalidade = 'aluno'
        and tipo_deficiencia in ('Física', 'Visual', 'Auditiva', 'Intelectual', 'Múltipla', 'Outra'))
  ),
  data date not null,
  horario time not null check (horario in ('08:30', '09:30', '10:30')),
  status text not null default 'Pendente' check (status in ('Pendente', 'Confirmado', 'Cancelado')),
  consentimento boolean not null check (consentimento),
  criado_em timestamptz not null default now()
);

-- A mesma pessoa não repete o mesmo horário. O nome entra na regra porque
-- uma família pode usar um único e-mail.
create unique index agendamentos_sem_repeticao
  on public.agendamentos (lower(btrim(email)), lower(btrim(nome)), data, horario)
  where status <> 'Cancelado';

create index agendamentos_data_horario on public.agendamentos (data, horario);

create function public.validar_data_agendamento()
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
  return new;
end;
$$;

revoke execute on function public.validar_data_agendamento() from public, anon, authenticated;

create trigger validar_data_agendamento
  before insert on public.agendamentos
  for each row execute function public.validar_data_agendamento();

alter table public.admins enable row level security;
alter table public.agendamentos enable row level security;

revoke all on public.admins, public.agendamentos from anon, authenticated;

-- status, id e criado_em ficam de fora: quem envia não pode defini-los.
grant insert (modalidade, nome, email, telefone, tipo_deficiencia, data, horario, consentimento)
  on public.agendamentos to anon, authenticated;
grant select, delete on public.agendamentos to authenticated;
grant update (status) on public.agendamentos to authenticated;
grant select on public.admins to authenticated;

create policy "ver o proprio cadastro de admin" on public.admins
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "qualquer pessoa agenda" on public.agendamentos
  for insert to anon, authenticated
  with check (status = 'Pendente');

create policy "admin le" on public.agendamentos
  for select to authenticated
  using (exists (select 1 from public.admins where user_id = (select auth.uid())));

create policy "admin altera" on public.agendamentos
  for update to authenticated
  using (exists (select 1 from public.admins where user_id = (select auth.uid())))
  with check (exists (select 1 from public.admins where user_id = (select auth.uid())));

create policy "admin exclui" on public.agendamentos
  for delete to authenticated
  using (exists (select 1 from public.admins where user_id = (select auth.uid())));
