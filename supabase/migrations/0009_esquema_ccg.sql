-- Login unificado — o CCG passa a morar no banco do ALCON, no esquema "ccg".
-- Mesmas tabelas do projeto próprio do CCG (0001_ccg + 0002_categorias), já fechadas:
-- só quem tem conta confirmada e não bloqueada (public.acesso_ok()) lê ou grava.
-- Os dados são copiados do projeto antigo na hora da troca.

create schema if not exists ccg;
grant usage on schema ccg to authenticated, service_role;

create table if not exists ccg.categorias (
  id        uuid primary key default gen_random_uuid(),
  nome      text not null check (char_length(nome) between 1 and 80),
  curto     text not null check (char_length(curto) between 1 and 20),
  cor       text not null check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  ordem     int  not null default 0,
  alta      boolean not null default false,
  criado_em timestamptz not null default now()
);

create table if not exists ccg.pacientes (
  id              uuid primary key default gen_random_uuid(),
  leito           text not null,
  prontuario      text not null unique,
  nome            text not null,
  ativo           boolean not null default true,
  admitido_em     timestamptz not null default now(),
  alta_em         timestamptz,
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid default auth.uid(),
  data_internacao date,
  alta_dados      jsonb,
  alta_emitida_em timestamptz,
  controle        jsonb,
  dados_extras    jsonb,
  categoria_id    uuid references ccg.categorias(id) on delete set null
);
create index if not exists pacientes_ativo_idx on ccg.pacientes (ativo);
create index if not exists pacientes_categoria_idx on ccg.pacientes (categoria_id);

create table if not exists ccg.responsaveis (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 40),
  cor  text not null check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  criado_em timestamptz not null default now()
);
create table if not exists ccg.divisao_leitos (
  leito text primary key,
  responsavel_id uuid not null references ccg.responsaveis(id) on delete cascade,
  atualizado_em timestamptz not null default now()
);
create index if not exists divisao_leitos_resp_idx on ccg.divisao_leitos (responsavel_id);

-- atualizado_em / atualizado_por (mesma função do ALCON)
drop trigger if exists pacientes_touch on ccg.pacientes;
create trigger pacientes_touch before update on ccg.pacientes
  for each row execute function public.pacientes_touch();

-- Histórico por gatilho
drop trigger if exists auditar on ccg.pacientes;
create trigger auditar after insert or update or delete on ccg.pacientes for each row execute function public.auditar('ccg');
drop trigger if exists auditar on ccg.responsaveis;
create trigger auditar after insert or update or delete on ccg.responsaveis for each row execute function public.auditar('ccg');
drop trigger if exists auditar on ccg.divisao_leitos;
create trigger auditar after insert or update or delete on ccg.divisao_leitos for each row execute function public.auditar('ccg');
drop trigger if exists auditar on ccg.categorias;
create trigger auditar after insert or update or delete on ccg.categorias for each row execute function public.auditar('ccg');

-- Acesso: só a equipe com conta
alter table ccg.pacientes enable row level security;
alter table ccg.responsaveis enable row level security;
alter table ccg.divisao_leitos enable row level security;
alter table ccg.categorias enable row level security;
create policy "equipe: ler" on ccg.pacientes for select to authenticated using (public.acesso_ok());
create policy "equipe: admitir" on ccg.pacientes for insert to authenticated with check (public.acesso_ok());
create policy "equipe: atualizar" on ccg.pacientes for update to authenticated using (public.acesso_ok()) with check (public.acesso_ok());
create policy "equipe" on ccg.responsaveis for all to authenticated using (public.acesso_ok()) with check (public.acesso_ok());
create policy "equipe" on ccg.divisao_leitos for all to authenticated using (public.acesso_ok()) with check (public.acesso_ok());
create policy "equipe" on ccg.categorias for all to authenticated using (public.acesso_ok()) with check (public.acesso_ok());
revoke all on all tables in schema ccg from anon, public;
grant select, insert, update on ccg.pacientes to authenticated;
grant select, insert, update, delete on ccg.responsaveis, ccg.divisao_leitos, ccg.categorias to authenticated;
grant all on all tables in schema ccg to service_role;

-- Controle de papéis do CCG
create or replace function ccg.ccg_controle(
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
  select coalesce(controle,'{}'::jsonb) into c from ccg.pacientes where id = p_id for update;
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
  update ccg.pacientes set controle = c where id = p_id;
  return c;
end; $$;
revoke all on function ccg.ccg_controle(uuid,text,text,text,text) from public, anon;
grant execute on function ccg.ccg_controle(uuid,text,text,text,text) to authenticated;

alter publication supabase_realtime add table ccg.pacientes, ccg.responsaveis, ccg.divisao_leitos, ccg.categorias;

-- Retenção de 7 dias também no CCG
create or replace function public.aplicar_retencao()
returns integer language plpgsql security definer set search_path = '' as $$
declare ids text[]; n integer; total integer := 0;
begin
  perform set_config('alcon.retencao', '1', true);

  -- ALCON
  with alvo as (
    update public.pacientes
       set nome = 'Paciente removida', prontuario = 'removida-' || replace(id::text, '-', ''),
           data_internacao = null, alta_dados = null, controle = null, dados_extras = null
     where not ativo and nome <> 'Paciente removida'
       and atualizado_em < now() - interval '7 days'
       and coalesce(alta_em, atualizado_em) < now() - interval '7 days'
    returning id::text)
  select array_agg(id) into ids from alvo;
  if ids is not null then
    n := array_length(ids, 1); total := total + n;
    update public.auditoria_geral set paciente_ref = 'Paciente removida', mudancas = null
     where app = 'alcon' and tabela = 'pacientes' and registro_id = any(ids);
    insert into public.auditoria_geral (app, tabela, acao, paciente_ref, usuario_nome)
    values ('alcon', 'pacientes', 'retenção', n || ' paciente(s) removida(s)', 'Sistema (rotina diária)');
  end if;

  -- CCG
  ids := null;
  with alvo as (
    update ccg.pacientes
       set nome = 'Paciente removida', prontuario = 'removida-' || replace(id::text, '-', ''),
           data_internacao = null, alta_dados = null, controle = null, dados_extras = null
     where not ativo and nome <> 'Paciente removida'
       and atualizado_em < now() - interval '7 days'
       and coalesce(alta_em, atualizado_em) < now() - interval '7 days'
    returning id::text)
  select array_agg(id) into ids from alvo;
  if ids is not null then
    n := array_length(ids, 1); total := total + n;
    update public.auditoria_geral set paciente_ref = 'Paciente removida', mudancas = null
     where app = 'ccg' and tabela = 'pacientes' and registro_id = any(ids);
    insert into public.auditoria_geral (app, tabela, acao, paciente_ref, usuario_nome)
    values ('ccg', 'pacientes', 'retenção', n || ' paciente(s) removida(s)', 'Sistema (rotina diária)');
  end if;

  return total;
end; $$;
revoke all on function public.aplicar_retencao() from public, anon, authenticated;
