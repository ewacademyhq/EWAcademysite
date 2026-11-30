-- EW Academy — varias fechas de inicio para el mismo curso (cohorte)
-- Correr en el SQL Editor de Supabase, después de 0001-0039.
--
-- Hasta ahora, ofrecer una segunda fecha de arranque del mismo curso
-- significaba duplicar la fila entera a mano y mostrarla en la landing como
-- si fuera un curso distinto. Nuevo: `grupo_codigo` agrupa varias filas de
-- `courses` que comparten contenido (título/descripción/módulos/precio/
-- docente) pero tienen su propia fecha, horario, cupo, matrículas, sesiones
-- de Zoom y liquidación docente — cada fila sigue siendo 100% independiente,
-- lo único nuevo es que la landing las junta en una sola tarjeta. Ver
-- docs/SPEC.md EWA-070/071/072 e IMPLEMENTATION_PLAN.md Fase 20.
--
-- Convención: la fila "original" de un grupo tiene `grupo_codigo = null`;
-- cada fecha adicional apunta a ese código original. Para resolver todas
-- las fechas de un grupo: `where code = coalesce(:grupo_codigo, :code) or
-- grupo_codigo = coalesce(:grupo_codigo, :code)`.

alter table courses add column grupo_codigo text references courses (code) on delete set null;

alter table courses add constraint courses_grupo_codigo_valido
  check (grupo_codigo is null or (grupo_codigo <> code and modalidad = 'cohorte'));

create index courses_grupo_codigo_idx on courses (grupo_codigo);
