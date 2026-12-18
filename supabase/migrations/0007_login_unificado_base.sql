-- ALCON · Login unificado (ALCON, CCG, CPN) — parte A: base, sem mudar o acesso atual.
-- Perfis ligados às contas do Supabase Auth, login por "login" ou e-mail, histórico de
-- alterações gravado pelo banco e retenção de 7 dias para quem saiu do quadro.

-- 1. Perfis ---------------------------------------------------------------------------
create table if not exists public.perfis (
  id            uuid primary key references auth.users (id) on delete cascade,
  nome          text not null check (char_length(nome) between 3 and 80),
  funcao        text not null check (funcao in ('Interno','R1','R2','R3','Staff')),
  login         text not null unique check (login ~ '^[a-z0-9._-]{3,30}$'),
  email         text not null,
  admin         boolean not null default false,
  bloqueado     boolean not null default false,
  revisado      boolean not null default false,  -- o administrador já viu este cadastro
  criado_em     timestamptz not null default now(),
  ultimo_acesso timestamptz,
  apps          text[] not null default '{}'      -- apps em que a pessoa já entrou
);

-- Cria o perfil junto com a conta (dados vêm do formulário de cadastro).
create or replace function public.criar_perfil()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_login text := lower(trim(m->>'login'));
  e_admin boolean;
begin
  if v_login is null or v_login = '' or new.email is null then
    return new;  -- contas sem cadastro (ex.: anônimas antigas do CPN) não ganham perfil
  end if;
  -- Administrador reservado: e-mail e login combinados de antemão.
  e_admin := lower(new.email) = 'leandro.cruz@discente.ufma.br' and v_login = 'leandro.cruz';
  insert into public.perfis (id, nome, funcao, login, email, admin, revisado)
  values (new.id, trim(m->>'nome'), m->>'funcao', v_login, lower(new.email), e_admin, e_admin);
  return new;
end; $$;
revoke all on function public.criar_perfil() from public, anon, authenticated;

drop trigger if exists criar_perfil on auth.users;
create trigger criar_perfil after insert on auth.users
  for each row execute function public.criar_perfil();

-- Login livre? (consultado antes do cadastro)
create or replace function public.login_disponivel(p_login text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.perfis where login = lower(trim(p_login)));
$$;

-- Entrar com o login: devolve o e-mail da conta (ou o próprio texto, se já for e-mail).
create or replace function public.email_do_login(p_login text)
returns text language sql stable security definer set search_path = '' as $$
  select case when position('@' in p_login) > 0 then lower(trim(p_login))
              else (select email from public.perfis where login = lower(trim(p_login))) end;
$$;

-- Pode usar os apps: conta confirmada, com perfil e não bloqueada.
create or replace function public.acesso_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfis p join auth.users u on u.id = p.id
    where p.id = auth.uid() and not p.bloqueado and u.email_confirmed_at is not null);
$$;

create or replace function public.sou_admin_geral()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfis where id = auth.uid() and admin and not bloqueado);
$$;

-- Marca o acesso e em qual app; devolve o perfil.
create or replace function public.registrar_acesso(p_app text)
returns public.perfis language plpgsql security definer set search_path = '' as $$
declare r public.perfis;
begin
  update public.perfis
     set ultimo_acesso = now(),
         apps = case when p_app = any(apps) then apps else apps || p_app end
   where id = auth.uid()
  returning * into r;
  return r;
end; $$;

revoke all on function public.login_disponivel(text), public.email_do_login(text),
  public.acesso_ok(), public.sou_admin_geral(), public.registrar_acesso(text) from public;
grant execute on function public.login_disponivel(text), public.email_do_login(text) to anon, authenticated;
grant execute on function public.acesso_ok(), public.sou_admin_geral(), public.registrar_acesso(text) to authenticated;

alter table public.perfis enable row level security;
create policy "perfis: ver" on public.perfis for select to authenticated
  using (id = auth.uid() or public.acesso_ok());
create policy "perfis: administrador altera" on public.perfis for update to authenticated
  using (public.sou_admin_geral()) with check (public.sou_admin_geral());
revoke all on public.perfis from anon, authenticated;
grant select on public.perfis to authenticated;
grant update (admin, bloqueado, revisado) on public.perfis to authenticated;

-- 2. Histórico de alterações, gravado pelo banco ----------------------------------------
create table if not exists public.auditoria_geral (
  id             bigint generated always as identity primary key,
  em             timestamptz not null default now(),
  app            text not null,
  tabela         text not null,
  registro_id    text,
  acao           text not null,          -- inclusão | alteração | exclusão | retenção
  paciente_ref   text,                   -- "Leito 102 · NOME" (apagado pela retenção)
  mudancas       jsonb,                  -- {campo: {de, para}}
  usuario_id     uuid,
  usuario_nome   text,
  usuario_funcao text
);
create index if not exists auditoria_geral_em_idx on public.auditoria_geral (em desc);
create index if not exists auditoria_geral_reg_idx on public.auditoria_geral (app, tabela, registro_id);

-- Valor curto para o histórico (textos longos e HTML de edição não precisam ir inteiros).
create or replace function public.audit_valor(v jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when v is null then null
              when jsonb_typeof(v) in ('object','array') and length(v::text) > 300 then to_jsonb('(alterado)'::text)
              when jsonb_typeof(v) = 'string' and length(v #>> '{}') > 300 then to_jsonb(left(v #>> '{}', 300) || '…')
              else v end;
$$;

create or replace function public.auditar()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  ign text[] := array['atualizado_em','atualizado_por','updated_at'];
  d jsonb := '{}'::jsonb;
  k text; sub text;
  p public.perfis;
begin
  if current_setting('alcon.retencao', true) = '1' then
    return null;  -- a retenção registra um resumo próprio
  end if;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      continue when k = any(ign) or (o->k) is not distinct from (n->k);
      if jsonb_typeof(n->k) = 'object' and jsonb_typeof(o->k) = 'object' then
        -- JSON (rascunho da alta, controle, dados extras): só as chaves que mudaram
        for sub in select jsonb_object_keys((o->k) || (n->k)) loop
          continue when (o->k->sub) is not distinct from (n->k->sub);
          d := d || jsonb_build_object(k || '.' || sub, jsonb_build_object(
                 'de', public.audit_valor(o->k->sub), 'para', public.audit_valor(n->k->sub)));
        end loop;
      else
        d := d || jsonb_build_object(k, jsonb_build_object(
               'de', public.audit_valor(o->k), 'para', public.audit_valor(n->k)));
      end if;
    end loop;
    if d = '{}'::jsonb then return null; end if;
  else
    select jsonb_object_agg(key, public.audit_valor(value)) into d
      from jsonb_each(r) where key <> all(ign);
  end if;

  select * into p from public.perfis where id = auth.uid();
  insert into public.auditoria_geral
    (app, tabela, registro_id, acao, paciente_ref, mudancas, usuario_id, usuario_nome, usuario_funcao)
  values (
    tg_argv[0], tg_table_name, coalesce(r->>'id', r->>'leito'),
    case tg_op when 'INSERT' then 'inclusão' when 'UPDATE' then 'alteração' else 'exclusão' end,
    case when r ? 'nome' and r ? 'leito' then 'Leito ' || (r->>'leito') || ' · ' || (r->>'nome') end,
    d, auth.uid(), coalesce(p.nome, case when auth.uid() is null then 'Sem login' end), p.funcao);
  return null;
end; $$;
revoke all on function public.auditar(), public.audit_valor(jsonb) from public, anon, authenticated;

drop trigger if exists auditar on public.pacientes;
create trigger auditar after insert or update or delete on public.pacientes
  for each row execute function public.auditar('alcon');
drop trigger if exists auditar on public.responsaveis;
create trigger auditar after insert or update or delete on public.responsaveis
  for each row execute function public.auditar('alcon');
drop trigger if exists auditar on public.divisao_leitos;
create trigger auditar after insert or update or delete on public.divisao_leitos
  for each row execute function public.auditar('alcon');

alter table public.auditoria_geral enable row level security;
create policy "auditoria: ler" on public.auditoria_geral for select to authenticated
  using (public.acesso_ok());
-- Sem insert/update/delete para ninguém: só o gatilho (security definer) escreve.
revoke all on public.auditoria_geral from anon, authenticated;
grant select on public.auditoria_geral to authenticated;

-- 3. Retenção: 7 dias depois de sair do quadro, sem nenhuma alteração ---------------------
create or replace function public.aplicar_retencao()
returns integer language plpgsql security definer set search_path = '' as $$
declare ids text[]; total integer := 0;
begin
  perform set_config('alcon.retencao', '1', true);

  with alvo as (
    update public.pacientes
       set nome = 'Paciente removida',
           prontuario = 'removida-' || replace(id::text, '-', ''),
           data_internacao = null, alta_dados = null, controle = null, dados_extras = null
     where not ativo
       and nome <> 'Paciente removida'
       and atualizado_em < now() - interval '7 days'
       and coalesce(alta_em, atualizado_em) < now() - interval '7 days'
    returning id::text)
  select array_agg(id) into ids from alvo;

  if ids is not null then
    total := array_length(ids, 1);
    update public.auditoria_geral
       set paciente_ref = 'Paciente removida', mudancas = null
     where app = 'alcon' and tabela = 'pacientes' and registro_id = any(ids);
    insert into public.auditoria_geral (app, tabela, acao, paciente_ref, usuario_nome)
    values ('alcon', 'pacientes', 'retenção', total || ' paciente(s) removida(s)', 'Sistema (rotina diária)');
  end if;
  return total;
end; $$;
revoke all on function public.aplicar_retencao() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('retencao-diaria', '0 7 * * *', 'select public.aplicar_retencao()');  -- 04:00 em Fortaleza
