-- ALCON — controle de situação (INTERNADO/ALTA) e dos papéis de cada paciente
-- controle = { situacao, dia (aaaa-mm-dd), papeis: { evolucao: { estado, texto } , ... } }
-- Os papéis valem só para o "dia": a partir da meia-noite (Fortaleza) voltam a Pendente.

alter table public.pacientes add column if not exists controle jsonb;

-- Altera um item por vez, de forma atômica (duas pessoas mexendo em papéis diferentes não se sobrescrevem)
create or replace function public.alcon_controle(
  p_id uuid,
  p_situacao text default null,
  p_papel text default null,
  p_estado text default null,
  p_texto text default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  hoje text := to_char((now() at time zone 'America/Fortaleza')::date, 'YYYY-MM-DD');
  c jsonb;
begin
  if p_situacao is not null and p_situacao not in ('internado', 'alta') then
    raise exception 'situação inválida: %', p_situacao;
  end if;
  if p_papel is not null and p_papel not in ('evolucao', 'prescricao', 'papeis_alta', 'sumario_cardex') then
    raise exception 'papel inválido: %', p_papel;
  end if;
  if p_estado is not null and p_estado not in ('pendente', 'impresso', 'finalizado', 'outro') then
    raise exception 'estado inválido: %', p_estado;
  end if;

  select coalesce(controle, '{}'::jsonb) into c from public.pacientes where id = p_id for update;
  if not found then
    return null;
  end if;

  -- Novo dia: papéis voltam a Pendente, a situação se mantém
  if coalesce(c ->> 'dia', '') <> hoje then
    c := jsonb_build_object('situacao', coalesce(c ->> 'situacao', 'internado'), 'dia', hoje, 'papeis', '{}'::jsonb);
  end if;
  c := c || jsonb_build_object('papeis', coalesce(c -> 'papeis', '{}'::jsonb));

  if p_situacao is not null then
    c := jsonb_set(c, '{situacao}', to_jsonb(p_situacao));
  end if;

  if p_papel is not null then
    if p_estado is null or p_estado = 'pendente' then
      c := c #- array['papeis', p_papel];
    else
      c := jsonb_set(c, array['papeis', p_papel],
        jsonb_build_object('estado', p_estado, 'texto', left(coalesce(p_texto, ''), 60)));
    end if;
  end if;

  update public.pacientes set controle = c where id = p_id;
  return c;
end;
$$;

grant execute on function public.alcon_controle(uuid, text, text, text, text) to anon, authenticated;
