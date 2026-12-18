-- Advisor de performance "Auth RLS Initialization Plan": las 18 políticas de
-- abajo llaman a auth.uid() directo, lo que Postgres re-evalúa fila por fila
-- en vez de una sola vez por consulta. Envolverlo en (select auth.uid())
-- deja que el planner lo trate como un valor constante del statement — mismo
-- resultado, más rápido a medida que crecen las tablas. No cambia ninguna
-- condición de acceso, solo cómo se evalúa.

alter policy "Un alumno registra su propia aceptación" on public.aceptaciones_legales
  with check ((select auth.uid()) = user_id);

alter policy "Un alumno ve sus propias aceptaciones" on public.aceptaciones_legales
  using ((select auth.uid()) = user_id);

alter policy "Se crea un certificado al pedirlo por primera vez" on public.certificados
  with check (
    exists (
      select 1 from enrollments e
      where e.id = certificados.enrollment_id
        and (e.user_id = (select auth.uid()) or is_admin() or is_docente())
    )
  );

alter policy "El alumno ve sus propios certificados" on public.certificados
  using (
    exists (
      select 1 from enrollments e
      where e.id = certificados.enrollment_id and e.user_id = (select auth.uid())
    )
  );

alter policy "Un docente gestiona las sesiones de sus cursos" on public.course_sessions
  using (
    exists (
      select 1 from courses
      where courses.code = course_sessions.course_code and courses.docente_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from courses
      where courses.code = course_sessions.course_code and courses.docente_id = (select auth.uid())
    )
  );

alter policy "Un alumno ve sus propias matrículas" on public.enrollments
  using ((select auth.uid()) = user_id);

alter policy "Un docente ve las matrículas de sus cursos" on public.enrollments
  using (
    exists (
      select 1 from courses
      where courses.code = enrollments.course_code and courses.docente_id = (select auth.uid())
    )
  );

alter policy "Un docente ve y sube sus propias facturas" on public.facturas
  using (docente_id = (select auth.uid()))
  with check (docente_id = (select auth.uid()));

alter policy "Un alumno actualiza su propio progreso" on public.module_progress
  using (
    exists (
      select 1 from enrollments
      where enrollments.id = module_progress.enrollment_id and enrollments.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from enrollments
      where enrollments.id = module_progress.enrollment_id and enrollments.user_id = (select auth.uid())
    )
  );

alter policy "Un alumno crea su propio progreso" on public.module_progress
  with check (
    exists (
      select 1 from enrollments
      where enrollments.id = module_progress.enrollment_id and enrollments.user_id = (select auth.uid())
    )
  );

alter policy "Un alumno ve su propio progreso" on public.module_progress
  using (
    exists (
      select 1 from enrollments
      where enrollments.id = module_progress.enrollment_id and enrollments.user_id = (select auth.uid())
    )
  );

alter policy "Un docente gestiona los módulos de sus cursos" on public.modules
  using (
    exists (
      select 1 from courses
      where courses.code = modules.course_code and courses.docente_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from courses
      where courses.code = modules.course_code and courses.docente_id = (select auth.uid())
    )
  );

alter policy "Un alumno ve sus propios pagos" on public.payments
  using (
    exists (
      select 1 from enrollments
      where enrollments.id = payments.enrollment_id and enrollments.user_id = (select auth.uid())
    )
  );

alter policy "Un alumno sube su propio comprobante pendiente" on public.receipts
  with check (
    estado = 'pendiente'::estado_receipt
    and exists (
      select 1 from enrollments
      where enrollments.id = receipts.enrollment_id and enrollments.user_id = (select auth.uid())
    )
  );

alter policy "Un alumno ve sus propios comprobantes" on public.receipts
  using (
    exists (
      select 1 from enrollments
      where enrollments.id = receipts.enrollment_id and enrollments.user_id = (select auth.uid())
    )
  );

alter policy "Un docente ve los comprobantes de sus cursos" on public.receipts
  using (
    exists (
      select 1 from enrollments
      join courses on courses.code = enrollments.course_code
      where enrollments.id = receipts.enrollment_id and courses.docente_id = (select auth.uid())
    )
  );

alter policy "Un docente ve a los alumnos de sus cursos" on public.users
  using (
    exists (
      select 1 from enrollments
      join courses on courses.code = enrollments.course_code
      where enrollments.user_id = users.id and courses.docente_id = (select auth.uid())
    )
  );

alter policy "Un usuario ve su propia fila" on public.users
  using ((select auth.uid()) = id);
