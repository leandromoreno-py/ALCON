-- ALCON — E-Quali: dados extras da paciente para os documentos (Cartão SUS, nascimento, mãe…)
-- Apagados quando a paciente sai do quadro.
alter table public.pacientes add column if not exists dados_extras jsonb;
