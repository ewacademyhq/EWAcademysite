import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Cuenta matrículas "en curso" de un código (pendiente/activa/finalizada —
 * una pendiente ya representa un lugar tomado, está en medio del checkout).
 * Usa el cliente de service_role porque esto corre antes de que exista
 * cualquier sesión y necesita ver matrículas de todos los alumnos, no solo
 * las propias (RLS de `enrollments` las limita al dueño o al admin/docente).
 */
export async function cupoDisponible(
  courseCode: string,
  cupoMaximo: number | null | undefined
): Promise<{ lleno: boolean; inscriptos: number }> {
  if (!cupoMaximo) return { lleno: false, inscriptos: 0 };

  const supabase = createAdminClient();
  const { count, error } = await supabase
    .from("enrollments")
    .select("id", { count: "exact", head: true })
    .eq("course_code", courseCode)
    .in("estado", ["pendiente", "activa", "finalizada"]);

  if (error) throw error;
  return { lleno: (count ?? 0) >= cupoMaximo, inscriptos: count ?? 0 };
}

/**
 * Igual que `cupoDisponible`, pero para varios cursos en una sola consulta
 * — usar siempre que se necesite el cupo de más de un curso a la vez (ej.
 * `getCourseCatalogo`), en vez de pedir uno por uno en paralelo: eso
 * multiplica las conexiones concurrentes contra Supabase en cada carga de
 * la home.
 */
export async function cupoDisponibleBatch(
  courses: { code: string; cupoMaximo: number | null | undefined }[]
): Promise<Record<string, { lleno: boolean; inscriptos: number }>> {
  const resultado: Record<string, { lleno: boolean; inscriptos: number }> = {};
  const conCupo: { code: string; cupoMaximo: number }[] = [];
  for (const c of courses) {
    if (c.cupoMaximo) conCupo.push({ code: c.code, cupoMaximo: c.cupoMaximo });
    else resultado[c.code] = { lleno: false, inscriptos: 0 };
  }
  if (conCupo.length === 0) return resultado;

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("enrollments")
    .select("course_code")
    .in("course_code", conCupo.map((c) => c.code))
    .in("estado", ["pendiente", "activa", "finalizada"]);

  if (error) throw error;

  const inscriptosPorCodigo = new Map<string, number>();
  for (const row of data ?? []) {
    inscriptosPorCodigo.set(row.course_code, (inscriptosPorCodigo.get(row.course_code) ?? 0) + 1);
  }

  for (const c of conCupo) {
    const inscriptos = inscriptosPorCodigo.get(c.code) ?? 0;
    resultado[c.code] = { lleno: inscriptos >= c.cupoMaximo, inscriptos };
  }
  return resultado;
}
