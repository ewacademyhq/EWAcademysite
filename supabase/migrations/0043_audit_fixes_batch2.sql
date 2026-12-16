-- EW Academy — segunda tanda de hallazgos de la auditoría de seguridad
-- completa (2026-12-15), posteriores a los ya aplicados en 0042.

-- EWA-084: check_mora_y_finalizacion() es un cron (pg_cron la llama a diario,
-- ver 0006_mora_automation.sql) y no tiene ningún parámetro que un atacante
-- pueda manipular, pero tenía EXECUTE para `anon` (el default de este
-- proyecto para toda función nueva en `public`) sin ningún chequeo de quién
-- llama. No cambia a quién finaliza (las condiciones son fechas reales), pero
-- nada le impedía a cualquiera dispararla a mano repetidamente. Nadie más que
-- el cron tiene que llamarla.
revoke execute on function public.check_mora_y_finalizacion() from public, anon, authenticated;

-- EWA-086: crear_matricula_pendiente() (0042) contaba el cupo y recién
-- después insertaba, sin nada que serialice dos llamadas simultáneas para el
-- mismo curso — dos compras del último lugar podían pasar ambas el chequeo
-- de cupo antes de que cualquiera insertara, matriculando una de más. Un
-- advisory lock por course_code serializa las llamadas concurrentes para el
-- mismo curso sin bloquear cursos distintos entre sí.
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

  perform pg_advisory_xact_lock(hashtext(p_course_code));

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

-- EWA-087: una matrícula "pendiente" de Mercado Pago que nunca se paga queda
-- ocupando un lugar de cupo para siempre — nadie la libera sola. Se suma a la
-- misma rutina diaria que ya finaliza cohortes vencidas. Las "pendiente" de
-- Transferencia NO se tocan: tienen un comprobante subido esperando revisión
-- manual del admin, no son un abandono.
create or replace function public.check_mora_y_finalizacion()
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  -- Fin de cohorte.
  with candidatas as (
    select e.id
    from enrollments e
    join courses c on c.code = e.course_code
    where c.modalidad = 'cohorte'
      and c.fecha_fin is not null
      and c.fecha_fin < current_date
      and e.estado = 'activa'
  ),
  actualizadas as (
    update enrollments e
    set estado = 'finalizada'
    from candidatas
    where e.id = candidatas.id
    returning e.id
  )
  insert into audit_log (entity, entity_id, de, a, usuario_id)
  select 'enrollment', id::text, 'activa', 'finalizada', null from actualizadas;

  -- Baja solicitada, efectiva a los 30 días.
  with candidatas as (
    select e.id
    from enrollments e
    where e.baja_solicitada_at is not null
      and e.baja_solicitada_at + interval '30 days' <= now()
      and e.estado = 'activa'
  ),
  actualizadas as (
    update enrollments e
    set estado = 'finalizada'
    from candidatas
    where e.id = candidatas.id
    returning e.id
  )
  insert into audit_log (entity, entity_id, de, a, usuario_id, nota)
  select 'enrollment', id::text, 'activa', 'finalizada', null,
    'Baja solicitada por el alumno, efectiva a los 30 días' from actualizadas;

  -- Checkout de Mercado Pago abandonado (48hs sin pagar): libera el cupo.
  with candidatas as (
    select e.id
    from enrollments e
    where e.estado = 'pendiente'
      and e.medio = 'Mercado Pago'
      and e.created_at < now() - interval '48 hours'
      and not exists (select 1 from receipts r where r.enrollment_id = e.id)
  ),
  eliminadas as (
    delete from enrollments e
    using candidatas
    where e.id = candidatas.id
    returning e.id
  )
  insert into audit_log (entity, entity_id, de, a, usuario_id, nota)
  select 'enrollment', id::text, 'pendiente', 'eliminada', null,
    'Checkout de Mercado Pago abandonado (sin pagar 48hs) — se liberó el cupo' from eliminadas;
end;
$function$;

revoke execute on function public.check_mora_y_finalizacion() from public, anon, authenticated;

-- EWA-089: el webhook de Mercado Pago chequeaba "¿ya está acreditado?" con un
-- SELECT y recién después, en pasos separados, actualizaba la matrícula,
-- sumaba `vendidos` e insertaba el pago. Dos avisos casi simultáneos del
-- mismo pago (Mercado Pago reintenta) podían pasar los dos ese chequeo antes
-- de que cualquiera terminara de escribir — duplicando el pago y el conteo
-- de `vendidos`. Se mueve todo el tramo crítico a una sola función con un
-- advisory lock por matrícula, para que el segundo aviso espere al primero y
-- lo encuentre ya resuelto.
create or replace function public.registrar_pago_mercadopago(p_enrollment_id bigint, p_monto numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course_code text;
begin
  perform pg_advisory_xact_lock(p_enrollment_id);

  if exists (
    select 1 from payments where enrollment_id = p_enrollment_id and estado = 'acreditado'
  ) then
    return jsonb_build_object('alreadyProcessed', true, 'enrollmentFound', true);
  end if;

  select course_code into v_course_code from enrollments where id = p_enrollment_id;
  if v_course_code is null then
    return jsonb_build_object('alreadyProcessed', false, 'enrollmentFound', false);
  end if;

  -- Si enforce_estado_transition rechaza la transición (p.ej. un pago
  -- repetido sobre una matrícula que ya quedó "finalizada"), esta función
  -- corta acá: no se registra el pago ni se suma vendidos.
  update enrollments set estado = 'activa', ultimo_pago_at = current_date where id = p_enrollment_id;

  insert into payments (enrollment_id, periodo, monto, medio, estado, acreditado_at)
  values (p_enrollment_id, current_date, p_monto, 'Mercado Pago', 'acreditado', now());

  perform increment_course_vendidos(v_course_code);

  return jsonb_build_object('alreadyProcessed', false, 'enrollmentFound', true);
end;
$$;

revoke execute on function public.registrar_pago_mercadopago(bigint, numeric) from public, anon, authenticated;
grant execute on function public.registrar_pago_mercadopago(bigint, numeric) to service_role;

-- EWA-088: ni el comprobante del alumno ni la factura del docente validaban
-- tipo ni tamaño de archivo server-side (el `accept=".pdf,.jpg,.jpeg,.png"`
-- del input es solo una sugerencia del navegador, se saltea fácil). Se
-- restringe a nivel del bucket de Storage — así no importa por dónde entre
-- el archivo, la API de Supabase lo rechaza si no es uno de estos tipos.
update storage.buckets
set allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png'],
    file_size_limit = 10485760 -- 10 MB
where id in ('comprobantes', 'facturas');
