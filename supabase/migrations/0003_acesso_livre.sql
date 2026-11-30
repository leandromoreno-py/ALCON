-- ALCON — uso livre, sem login, multiusuário em tempo real
-- ATENÇÃO: com estas regras, qualquer pessoa com o link do site pode ver e editar a lista.

drop policy if exists "logados leem" on public.pacientes;
drop policy if exists "logados admitem" on public.pacientes;
drop policy if exists "logados atualizam" on public.pacientes;

drop policy if exists "uso livre: ler" on public.pacientes;
create policy "uso livre: ler" on public.pacientes
  for select to anon, authenticated using (true);

drop policy if exists "uso livre: admitir" on public.pacientes;
create policy "uso livre: admitir" on public.pacientes
  for insert to anon, authenticated with check (true);

drop policy if exists "uso livre: atualizar" on public.pacientes;
create policy "uso livre: atualizar" on public.pacientes
  for update to anon, authenticated using (true) with check (true);

grant select, insert, update on public.pacientes to anon, authenticated;

-- Sem DELETE: pacientes saem da lista com ativo = false.

-- Atualização ao vivo entre os usuários (Supabase Realtime)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pacientes'
  ) then
    alter publication supabase_realtime add table public.pacientes;
  end if;
end $$;
