-- ALCON — campos para o gerador de documentos de alta
-- Rode depois do 0001 (SQL Editor → cole → Run).

alter table public.pacientes
  add column if not exists data_internacao date,
  add column if not exists alta_dados jsonb,
  add column if not exists alta_emitida_em timestamptz;
