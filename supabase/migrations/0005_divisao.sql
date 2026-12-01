-- ALCON — divisão dos leitos entre os usuários (responsáveis)
-- A divisão fica no LEITO: se outra paciente ocupar o leito, ele continua com o mesmo responsável.

create table if not exists public.responsaveis (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 40),
  cor text not null check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  criado_em timestamptz not null default now()
);

create table if not exists public.divisao_leitos (
  leito text primary key,
  responsavel_id uuid not null references public.responsaveis (id) on delete cascade,
  atualizado_em timestamptz not null default now()
);

create index if not exists divisao_leitos_resp_idx on public.divisao_leitos (responsavel_id);

alter table public.responsaveis enable row level security;
alter table public.divisao_leitos enable row level security;

-- Uso livre (mesma regra do restante do ALCON)
drop policy if exists "uso livre" on public.responsaveis;
create policy "uso livre" on public.responsaveis for all to anon, authenticated using (true) with check (true);
drop policy if exists "uso livre" on public.divisao_leitos;
create policy "uso livre" on public.divisao_leitos for all to anon, authenticated using (true) with check (true);

grant select, insert, update, delete on public.responsaveis to anon, authenticated;
grant select, insert, update, delete on public.divisao_leitos to anon, authenticated;

-- Atualização ao vivo
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'responsaveis') then
    alter publication supabase_realtime add table public.responsaveis;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'divisao_leitos') then
    alter publication supabase_realtime add table public.divisao_leitos;
  end if;
end $$;
