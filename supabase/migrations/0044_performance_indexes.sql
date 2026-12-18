-- Índices para foreign keys sin cobertura (advisor de performance de
-- Supabase) — sin esto, cualquier join o DELETE que afecte a la tabla
-- referenciada (ej. borrar un usuario, un curso, una matrícula) fuerza un
-- seq scan completo de la tabla hija para resolver las referencias.
-- receipts_estado_idx (el otro hallazgo del advisor, "unused index") NO se
-- toca a propósito: getReceiptQueue() filtra justo por estado='pendiente',
-- así que el índice es correcto — simplemente la tabla todavía tiene pocas
-- filas para que el planner elija usarlo.

create index if not exists aceptaciones_legales_user_id_idx
  on public.aceptaciones_legales (user_id);

create index if not exists audit_log_usuario_id_idx
  on public.audit_log (usuario_id);

create index if not exists certificados_enrollment_id_idx
  on public.certificados (enrollment_id);

create index if not exists courses_docente_id_idx
  on public.courses (docente_id);

create index if not exists courses_vertical_idx
  on public.courses (vertical);

create index if not exists module_progress_module_id_idx
  on public.module_progress (module_id);

create index if not exists payments_enrollment_id_idx
  on public.payments (enrollment_id);

create index if not exists receipts_enrollment_id_idx
  on public.receipts (enrollment_id);

create index if not exists receipts_revisado_por_idx
  on public.receipts (revisado_por);
