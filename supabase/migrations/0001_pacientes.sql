-- ALCON — tabela de pacientes admitidos
-- Rode no Supabase: SQL Editor → cole este arquivo → Run.

create table if not exists public.pacientes (
  id            uuid primary key default gen_random_uuid(),
  leito         text not null,
  prontuario    text not null unique,
  nome          text not null,
  ativo         boolean not null default true,
  admitido_em   timestamptz not null default now(),
  alta_em       timestamptz,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id) default auth.uid()
);

create index if not exists pacientes_ativo_idx on public.pacientes (ativo);

-- Mantém atualizado_em / atualizado_por em cada alteração
create or replace function public.pacientes_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := auth.uid();
  return new;
end;
$$;

drop trigger if exists pacientes_touch on public.pacientes;
create trigger pacientes_touch
  before update on public.pacientes
  for each row execute function public.pacientes_touch();

-- Segurança: só usuários logados acessam os dados (nada é público)
alter table public.pacientes enable row level security;

drop policy if exists "logados leem" on public.pacientes;
create policy "logados leem" on public.pacientes
  for select to authenticated using (true);

drop policy if exists "logados admitem" on public.pacientes;
create policy "logados admitem" on public.pacientes
  for insert to authenticated with check (true);

drop policy if exists "logados atualizam" on public.pacientes;
create policy "logados atualizam" on public.pacientes
  for update to authenticated using (true) with check (true);

-- Sem policy de DELETE: pacientes recebem "alta" (ativo = false), não são apagados.
