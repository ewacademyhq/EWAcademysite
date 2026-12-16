-- EW Academy — hallazgo de seguridad (auditoría 2026-12-15, EWA-082): la
-- policy de INSERT de `enrollments` ("Un alumno crea su propia matrícula
-- pendiente") solo chequea `auth.uid() = user_id and estado = 'pendiente'`.
-- No valida que el curso exista, que esté publicado, que haya cupo, que las
-- inscripciones estén habilitadas, ni el precio — cualquiera con sesión
-- podía crear una matrícula "pendiente" para cualquier curso, con cualquier
-- precio, llamando directo a la API de Supabase, sin pasar por la app.
--
-- Esa lógica de negocio solo vivía en TypeScript (en
-- /api/checkout/mercadopago, y ni siquiera eso en el flujo de transferencia
-- manual, que insertaba directo desde el navegador) — cualquier chequeo que
-- viva solo ahí se puede saltear. Se mueve a una función `security definer`
-- para que sea la base, no la app, la que lo garantice sin importar quién
-- llame.

create or replace function public.crear_matricula_pendiente(p_course_code text, p_medio text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_course record;
  v_existing_id bigint;
  v_existing_estado text;
  v_enrollment_id bigint;
  v_enabled boolean;
  v_inscriptos integer;
begin
  if v_user_id is null then
    raise exception 'No autenticado';
  end if;

  if p_medio not in ('Mercado Pago', 'Transferencia') then
    raise exception 'Medio de pago inválido';
  end if;

  select * into v_course from courses where code = p_course_code;
  if not found then
    raise exception 'Curso no encontrado';
  end if;

  select e.id, e.estado into v_existing_id, v_existing_estado
  from enrollments e
  where e.user_id = v_user_id and e.course_code = p_course_code
  limit 1;

  if v_existing_estado = 'activa' then
    return jsonb_build_object('id', v_existing_id, 'estado', v_existing_estado, 'yaActiva', true);
  end if;

  select enrollment_enabled into v_enabled from site_settings where id = 1;
  if coalesce(v_enabled, true) = false then
    raise exception 'Las inscripciones todavía no están habilitadas.';
  end if;

  -- Los chequeos de catálogo (publicado, vigente, cupo) solo aplican a una
  -- matrícula nueva — quien ya tenía una fila (pendiente o finalizada) puede
  -- seguir pagando/reintentando aunque el curso haya cambiado de estado
  -- después (mismo criterio que ya tenía /api/checkout/mercadopago).
  if v_existing_id is null then
    if v_course.estado is distinct from 'publicado' then
      raise exception 'Este curso ya no está disponible para nuevas matrículas.';
    end if;

    if v_course.modalidad = 'continuo'
       and v_course.contenido_actualizado_at is not null
       and v_course.contenido_actualizado_at <= (now() - interval '6 months') then
      raise exception 'Este curso ya no está disponible para nuevas matrículas.';
    end if;

    if v_course.modalidad = 'cohorte'
       and v_course.fecha_inicio is not null
       and v_course.fecha_inicio < current_date then
      raise exception 'Esta fecha ya empezó — elegí otra fecha disponible desde el catálogo.';
    end if;

    if v_course.cupo_maximo is not null and v_course.cupo_maximo > 0 then
      select count(*) into v_inscriptos
      from enrollments
      where course_code = p_course_code and estado in ('pendiente', 'activa', 'finalizada');
      if v_inscriptos >= v_course.cupo_maximo then
        raise exception 'Este curso ya completó su cupo de alumnos.';
      end if;
    end if;

    insert into enrollments (user_id, course_code, cuota_congelada, estado, medio)
    values (v_user_id, p_course_code, v_course.precio, 'pendiente', p_medio::medio_pago)
    returning id into v_enrollment_id;
  else
    v_enrollment_id := v_existing_id;
  end if;

  return jsonb_build_object('id', v_enrollment_id, 'estado', 'pendiente', 'yaActiva', false);
end;
$$;

revoke execute on function public.crear_matricula_pendiente(text, text) from public, anon;
grant execute on function public.crear_matricula_pendiente(text, text) to authenticated;

-- La función de arriba corre security definer (bypassa RLS) y es ahora el
-- único camino para que un alumno cree su propia matrícula "pendiente". Se
-- saca la policy vieja que permitía insertar directo — si se la dejaba, esta
-- función no arreglaba nada: cualquiera podía seguir salteándola llamando a
-- la API de Supabase directo, exactamente como antes. Confirmado que ningún
-- otro código de alumno dependía de insertar directo en `enrollments` (el
-- único insert de admin usa la policy de `is_admin()`, que no se toca).
drop policy if exists "Un alumno crea su propia matrícula pendiente" on public.enrollments;
