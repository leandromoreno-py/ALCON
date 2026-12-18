-- ALCON · Login unificado — parte B: fecha o acesso sem login.
-- Aplicar SÓ depois que o site com a tela de login estiver no ar e a conta do
-- administrador (leandro.cruz) estiver criada e confirmada.

-- Pacientes
drop policy if exists "uso livre: ler" on public.pacientes;
drop policy if exists "uso livre: admitir" on public.pacientes;
drop policy if exists "uso livre: atualizar" on public.pacientes;
create policy "equipe: ler" on public.pacientes for select to authenticated using (public.acesso_ok());
create policy "equipe: admitir" on public.pacientes for insert to authenticated with check (public.acesso_ok());
create policy "equipe: atualizar" on public.pacientes for update to authenticated using (public.acesso_ok()) with check (public.acesso_ok());
-- (continua sem DELETE: nada é apagado de pacientes pelo app)

-- Divisão dos leitos
drop policy if exists "uso livre" on public.responsaveis;
drop policy if exists "uso livre" on public.divisao_leitos;
create policy "equipe" on public.responsaveis for all to authenticated using (public.acesso_ok()) with check (public.acesso_ok());
create policy "equipe" on public.divisao_leitos for all to authenticated using (public.acesso_ok()) with check (public.acesso_ok());

-- Ninguém sem login fala com as tabelas; TRUNCATE ignora RLS, então sai de todos.
revoke all on public.pacientes, public.responsaveis, public.divisao_leitos from anon;
revoke truncate, references, trigger on public.pacientes, public.responsaveis, public.divisao_leitos from authenticated;
grant select, insert, update on public.pacientes to authenticated;
grant select, insert, update, delete on public.responsaveis, public.divisao_leitos to authenticated;

-- Controle de papéis: só para quem tem acesso.
revoke execute on function public.alcon_controle(uuid, text, text, text, text) from anon, public;
grant execute on function public.alcon_controle(uuid, text, text, text, text) to authenticated;
create or replace function public.alcon_controle(
  p_id uuid, p_situacao text default null, p_papel text default null,
  p_estado text default null, p_texto text default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  hoje text := to_char((now() at time zone 'America/Fortaleza')::date, 'YYYY-MM-DD');
  c jsonb;
begin
  if not public.acesso_ok() then raise exception 'sem acesso'; end if;
  if p_situacao is not null and p_situacao not in ('internado','alta') then
    raise exception 'situação inválida: %', p_situacao; end if;
  if p_papel is not null and p_papel not in ('evolucao','prescricao','papeis_alta','sumario_cardex') then
    raise exception 'papel inválido: %', p_papel; end if;
  if p_estado is not null and p_estado not in ('pendente','impresso','finalizado','outro') then
    raise exception 'estado inválido: %', p_estado; end if;

  select coalesce(controle,'{}'::jsonb) into c from public.pacientes where id = p_id for update;
  if not found then return null; end if;

  if coalesce(c->>'dia','') <> hoje then
    c := jsonb_build_object('situacao', coalesce(c->>'situacao','internado'), 'dia', hoje, 'papeis','{}'::jsonb);
  end if;
  c := c || jsonb_build_object('papeis', coalesce(c->'papeis','{}'::jsonb));
  if p_situacao is not null then c := jsonb_set(c,'{situacao}',to_jsonb(p_situacao)); end if;
  if p_papel is not null then
    if p_estado is null or p_estado = 'pendente' then
      c := c #- array['papeis', p_papel];
    else
      c := jsonb_set(c, array['papeis', p_papel],
           jsonb_build_object('estado', p_estado, 'texto', left(coalesce(p_texto,''),60)));
    end if;
  end if;
  update public.pacientes set controle = c where id = p_id;
  return c;
end; $$;
