-- EW Academy — increment_course_vendidos no verificaba quién la llama: cualquiera,
-- incluso sin sesión (anon tenía EXECUTE directo, otorgado por los default
-- privileges de este proyecto a cada función nueva del schema public, no solo
-- heredado de PUBLIC), podía inflar `vendidos` de cualquier curso con cualquier
-- valor llamando al RPC directo desde el navegador. Encontrado en la auditoría
-- de seguridad del flujo de pagos (2026-12-15).
--
-- Se saca el parámetro p_cantidad (ningún lugar del código pasaba otra cosa
-- que el default 1) y se agrega el mismo chequeo que ya usan las demás
-- funciones sensibles (force_estado_change, etc.): solo admin o service_role.

drop function if exists increment_course_vendidos(text, integer);

create function increment_course_vendidos(p_code text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (is_admin() or auth.role() = 'service_role') then
    raise exception 'No autorizado';
  end if;

  update courses set vendidos = vendidos + 1 where code = p_code;
end;
$$;

revoke execute on function increment_course_vendidos(text) from public;
-- Este proyecto otorga EXECUTE directo a `anon` en cada función nueva (no solo
-- vía PUBLIC) — revocarlo de PUBLIC no alcanza, hay que sacárselo a `anon`
-- explícitamente también.
revoke execute on function increment_course_vendidos(text) from anon;
grant execute on function increment_course_vendidos(text) to authenticated, service_role;
