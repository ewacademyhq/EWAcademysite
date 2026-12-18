-- Advisor de performance "Multiple Permissive Policies": en estas 10 tablas,
-- el acceso de "admin" estaba modelado como una política FOR ALL separada de
-- las políticas más puntuales (alumno/docente), así que para una misma
-- combinación de rol+acción (ej. SELECT de `authenticated`) Postgres
-- evaluaba 2 o 3 políticas en vez de una. Esta migración las combina en una
-- sola política por comando, uniendo las condiciones originales con OR — el
-- acceso resultante es exactamente el mismo (unión de lo que cada política
-- ya permitía), solo que evaluado una vez.
--
-- En `course_sessions` y `modules`, que además tienen lectura pública
-- (`using (true)`), se aprovecha para sacar del todo la parte de SELECT de
-- las políticas de admin/docente: ya era redundante, cualquiera podía leer
-- esas filas igual.

-- ─── aceptaciones_legales ───────────────────────────────────────────────
drop policy "Un admin ve todas las aceptaciones" on public.aceptaciones_legales;
drop policy "Un alumno ve sus propias aceptaciones" on public.aceptaciones_legales;

create policy "Un admin o el alumno ven sus aceptaciones" on public.aceptaciones_legales
  for select to authenticated
  using (is_admin() or (select auth.uid()) = user_id);

-- ─── certificados ───────────────────────────────────────────────────────
drop policy "Admin y docente ven certificados" on public.certificados;
drop policy "El alumno ve sus propios certificados" on public.certificados;

create policy "Admin, docente o el alumno ven el certificado" on public.certificados
  for select to authenticated
  using (
    is_admin() or is_docente()
    or exists (
      select 1 from enrollments e
      where e.id = certificados.enrollment_id and e.user_id = (select auth.uid())
    )
  );

-- ─── course_sessions ─────────────────────────────────────────────────────
drop policy "Un admin gestiona todas las sesiones" on public.course_sessions;
drop policy "Un docente gestiona las sesiones de sus cursos" on public.course_sessions;

create policy "Un admin o el docente de su curso crean sesiones" on public.course_sessions
  for insert to authenticated
  with check (
    is_admin() or exists (
      select 1 from courses where courses.code = course_sessions.course_code and courses.docente_id = (select auth.uid())
    )
  );

create policy "Un admin o el docente de su curso editan sesiones" on public.course_sessions
  for update to authenticated
  using (
    is_admin() or exists (
      select 1 from courses where courses.code = course_sessions.course_code and courses.docente_id = (select auth.uid())
    )
  )
  with check (
    is_admin() or exists (
      select 1 from courses where courses.code = course_sessions.course_code and courses.docente_id = (select auth.uid())
    )
  );

create policy "Un admin o el docente de su curso borran sesiones" on public.course_sessions
  for delete to authenticated
  using (
    is_admin() or exists (
      select 1 from courses where courses.code = course_sessions.course_code and courses.docente_id = (select auth.uid())
    )
  );

-- ─── enrollments ─────────────────────────────────────────────────────────
drop policy "Un admin ve y gestiona todas las matrículas" on public.enrollments;
drop policy "Un alumno ve sus propias matrículas" on public.enrollments;
drop policy "Un docente ve las matrículas de sus cursos" on public.enrollments;

create policy "Un admin, el alumno o el docente de su curso ven la matrícula" on public.enrollments
  for select to authenticated
  using (
    is_admin()
    or (select auth.uid()) = user_id
    or exists (
      select 1 from courses where courses.code = enrollments.course_code and courses.docente_id = (select auth.uid())
    )
  );

create policy "Un admin crea matrículas" on public.enrollments
  for insert to authenticated
  with check (is_admin());

create policy "Un admin actualiza matrículas" on public.enrollments
  for update to authenticated
  using (is_admin())
  with check (is_admin());

create policy "Un admin borra matrículas" on public.enrollments
  for delete to authenticated
  using (is_admin());

-- ─── facturas ────────────────────────────────────────────────────────────
drop policy "Un docente ve y sube sus propias facturas" on public.facturas;
drop policy "Un admin lee todas las facturas" on public.facturas;
drop policy "Un admin actualiza el estado de las facturas" on public.facturas;

create policy "El docente o el admin ven las facturas" on public.facturas
  for select to authenticated
  using (docente_id = (select auth.uid()) or is_admin());

create policy "El docente sube sus facturas" on public.facturas
  for insert to authenticated
  with check (docente_id = (select auth.uid()));

create policy "El docente o el admin actualizan la factura" on public.facturas
  for update to authenticated
  using (docente_id = (select auth.uid()) or is_admin())
  with check (docente_id = (select auth.uid()) or is_admin());

create policy "El docente borra su factura" on public.facturas
  for delete to authenticated
  using (docente_id = (select auth.uid()));

-- ─── module_progress ─────────────────────────────────────────────────────
drop policy "Un admin gestiona todo el progreso" on public.module_progress;
drop policy "Un alumno crea su propio progreso" on public.module_progress;
drop policy "Un alumno ve su propio progreso" on public.module_progress;
drop policy "Un alumno actualiza su propio progreso" on public.module_progress;

create policy "El admin o el alumno crean el progreso" on public.module_progress
  for insert to authenticated
  with check (
    is_admin() or exists (
      select 1 from enrollments where enrollments.id = module_progress.enrollment_id and enrollments.user_id = (select auth.uid())
    )
  );

create policy "El admin o el alumno ven el progreso" on public.module_progress
  for select to authenticated
  using (
    is_admin() or exists (
      select 1 from enrollments where enrollments.id = module_progress.enrollment_id and enrollments.user_id = (select auth.uid())
    )
  );

create policy "El admin o el alumno actualizan el progreso" on public.module_progress
  for update to authenticated
  using (
    is_admin() or exists (
      select 1 from enrollments where enrollments.id = module_progress.enrollment_id and enrollments.user_id = (select auth.uid())
    )
  )
  with check (
    is_admin() or exists (
      select 1 from enrollments where enrollments.id = module_progress.enrollment_id and enrollments.user_id = (select auth.uid())
    )
  );

create policy "El admin borra progreso" on public.module_progress
  for delete to authenticated
  using (is_admin());

-- ─── modules ─────────────────────────────────────────────────────────────
drop policy "Un admin gestiona los módulos" on public.modules;
drop policy "Un docente gestiona los módulos de sus cursos" on public.modules;

create policy "Un admin o el docente de su curso crean módulos" on public.modules
  for insert to authenticated
  with check (
    is_admin() or exists (
      select 1 from courses where courses.code = modules.course_code and courses.docente_id = (select auth.uid())
    )
  );

create policy "Un admin o el docente de su curso editan módulos" on public.modules
  for update to authenticated
  using (
    is_admin() or exists (
      select 1 from courses where courses.code = modules.course_code and courses.docente_id = (select auth.uid())
    )
  )
  with check (
    is_admin() or exists (
      select 1 from courses where courses.code = modules.course_code and courses.docente_id = (select auth.uid())
    )
  );

create policy "Un admin o el docente de su curso borran módulos" on public.modules
  for delete to authenticated
  using (
    is_admin() or exists (
      select 1 from courses where courses.code = modules.course_code and courses.docente_id = (select auth.uid())
    )
  );

-- ─── payments ────────────────────────────────────────────────────────────
drop policy "Un admin gestiona todos los pagos" on public.payments;
drop policy "Un alumno ve sus propios pagos" on public.payments;

create policy "El admin o el alumno ven el pago" on public.payments
  for select to authenticated
  using (
    is_admin() or exists (
      select 1 from enrollments where enrollments.id = payments.enrollment_id and enrollments.user_id = (select auth.uid())
    )
  );

create policy "El admin crea pagos" on public.payments
  for insert to authenticated
  with check (is_admin());

create policy "El admin actualiza pagos" on public.payments
  for update to authenticated
  using (is_admin())
  with check (is_admin());

create policy "El admin borra pagos" on public.payments
  for delete to authenticated
  using (is_admin());

-- ─── receipts ────────────────────────────────────────────────────────────
drop policy "Un admin gestiona los comprobantes" on public.receipts;
drop policy "Un alumno sube su propio comprobante pendiente" on public.receipts;
drop policy "Un alumno ve sus propios comprobantes" on public.receipts;
drop policy "Un docente ve los comprobantes de sus cursos" on public.receipts;

create policy "El admin o el alumno suben el comprobante" on public.receipts
  for insert to authenticated
  with check (
    is_admin()
    or (
      estado = 'pendiente'::estado_receipt
      and exists (
        select 1 from enrollments where enrollments.id = receipts.enrollment_id and enrollments.user_id = (select auth.uid())
      )
    )
  );

create policy "El admin, el alumno o el docente ven el comprobante" on public.receipts
  for select to authenticated
  using (
    is_admin()
    or exists (
      select 1 from enrollments where enrollments.id = receipts.enrollment_id and enrollments.user_id = (select auth.uid())
    )
    or exists (
      select 1 from enrollments
      join courses on courses.code = enrollments.course_code
      where enrollments.id = receipts.enrollment_id and courses.docente_id = (select auth.uid())
    )
  );

create policy "El admin actualiza comprobantes" on public.receipts
  for update to authenticated
  using (is_admin())
  with check (is_admin());

create policy "El admin borra comprobantes" on public.receipts
  for delete to authenticated
  using (is_admin());

-- ─── users ───────────────────────────────────────────────────────────────
drop policy "El nombre de un docente que dicta un curso es público" on public.users;
drop policy "Un admin ve todos los usuarios" on public.users;
drop policy "Un docente ve a los alumnos de sus cursos" on public.users;
drop policy "Un usuario ve su propia fila" on public.users;

create policy "Ven la fila: el propio usuario, el admin, su docente o el nombre público de un docente" on public.users
  for select to anon, authenticated
  using (
    exists (select 1 from courses where courses.docente_id = users.id)
    or is_admin()
    or exists (
      select 1 from enrollments
      join courses on courses.code = enrollments.course_code
      where enrollments.user_id = users.id and courses.docente_id = (select auth.uid())
    )
    or (select auth.uid()) = id
  );
