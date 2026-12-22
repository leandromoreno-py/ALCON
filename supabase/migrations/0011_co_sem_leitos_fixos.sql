-- CO humi: leito passou a ser texto livre (22/12/2026). Os leitos fixos A–L e
-- Extra 1–3 criados na troca para o banco unificado saem, desde que vazios.
select set_config('alcon.retencao', '1', true); -- sem uma linha de histórico por leito
delete from cpn.leitos l
 where l.tipo in ('fixo', 'extra')
   and not exists (select 1 from cpn.pacientes p where p.leito_id = l.id);
insert into public.auditoria_geral (app, tabela, acao, paciente_ref, usuario_nome)
values ('cpn', 'leitos', 'exclusão', 'Leitos fixos A–L e Extra 1–3 removidos (leito agora é texto livre)', 'Sistema (migração)');
