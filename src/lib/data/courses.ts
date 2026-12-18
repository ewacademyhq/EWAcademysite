import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { isCourseStale, cohorteYaEmpezo } from "@/lib/business";
import { cupoDisponibleBatch } from "@/lib/data/cupo";
import { dmyToISO, isoToDMY } from "@/lib/date";
import type { Course, CourseSession, EstadoCurso, PagoTipo, Modalidad, Vertical } from "@/lib/types";

interface CourseRow {
  code: string;
  vertical: Vertical;
  modalidad: Modalidad;
  titulo: string;
  descripcion: string;
  precio: number;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  duracion: string;
  pago_tipo: PagoTipo;
  pago_valor: number;
  comision: number;
  contenido_actualizado_at: string | null;
  vendidos: number;
  vistas: number;
  drive_folder_url: string | null;
  imagen_url: string | null;
  cupo_maximo: number | null;
  estado: EstadoCurso;
  dias_semana: number[] | null;
  hora_inicio: string | null;
  grupo_codigo: string | null;
  docente: { nombre: string; bio: string | null } | { nombre: string; bio: string | null }[] | null;
}

function formatFecha(iso: string | null): string {
  if (!iso) return "A definir";
  const [yyyy, mm, dd] = iso.split("-");
  return `${dd}/${mm}/${yyyy}`;
}

function docenteNombre(row: CourseRow): string {
  const d = row.docente;
  if (!d) return "Sin asignar";
  return Array.isArray(d) ? d[0]?.nombre ?? "Sin asignar" : d.nombre;
}

function docenteBio(row: CourseRow): string | null {
  const d = row.docente;
  if (!d) return null;
  return Array.isArray(d) ? d[0]?.bio ?? null : d.bio;
}

function mapRow(row: CourseRow): Course {
  return {
    code: row.code,
    vertical: row.vertical,
    modalidad: row.modalidad,
    titulo: row.titulo,
    desc: row.descripcion,
    precio: Number(row.precio),
    fecha: row.modalidad === "continuo" ? "Inmediato" : formatFecha(row.fecha_inicio),
    fechaFin: row.modalidad === "cohorte" ? row.fecha_fin : null,
    duracion: row.duracion,
    docente: docenteNombre(row),
    pagoTipo: row.pago_tipo,
    pagoValor: Number(row.pago_valor),
    comision: Number(row.comision),
    vendidos: row.vendidos,
    vistas: row.vistas,
    contenidoActualizadoAt: row.contenido_actualizado_at,
    driveFolderUrl: row.drive_folder_url,
    imagenUrl: row.imagen_url,
    cupoMaximo: row.cupo_maximo,
    estado: row.estado,
    docenteBio: docenteBio(row),
    diasSemana: row.dias_semana,
    horaInicio: row.hora_inicio ? row.hora_inicio.slice(0, 5) : null,
    grupoCodigo: row.grupo_codigo,
  };
}

const COURSE_COLUMNS =
  "code, vertical, modalidad, titulo, descripcion, precio, fecha_inicio, fecha_fin, duracion, pago_tipo, pago_valor, comision, contenido_actualizado_at, vendidos, vistas, drive_folder_url, imagen_url, cupo_maximo, estado, dias_semana, hora_inicio, grupo_codigo, docente:users!docente_id(nombre, bio)";

/** Catálogo público — excluye lo que no esté publicado, y los autogestionados que quedaron sin actualizar hace más de 6 meses (siguen accesibles para quien ya se matriculó, ver getCourseByCode). */
export async function getCourses(): Promise<Course[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select(COURSE_COLUMNS)
    .order("code");

  if (error) throw error;
  return (data as CourseRow[]).map(mapRow).filter((c) => c.estado === "publicado" && !isCourseStale(c));
}

export interface CatalogoFecha {
  code: string;
  /** DD/MM/AAAA. */
  fecha: string;
  /** DD/MM/AAAA, o null si todavía no se cargó — fin aproximado de ESTA fecha puntual (cada una puede terminar un día distinto). */
  fechaFin: string | null;
  cupoLleno: boolean;
}

export interface CatalogoCourse extends Course {
  /**
   * Fechas de cohorte todavía vigentes (no empezadas) de este grupo,
   * ordenadas de la más próxima a la más lejana — vacío en autogestionado
   * (no hay "fecha" en ese sentido, siempre es ingreso inmediato). El resto
   * de los campos (título, precio, etc.) son los de la fecha más próxima,
   * asumiendo que el contenido es el mismo entre fechas de un mismo grupo.
   */
  fechas: CatalogoFecha[];
}

/**
 * Catálogo público agrupado por `grupo_codigo` — varias fechas del mismo
 * curso (EWA-070) se muestran como una sola tarjeta con todas las fechas
 * disponibles, en vez de tarjetas duplicadas. Una fecha que ya empezó
 * desaparece sola (si era la última del grupo, el grupo entero deja de
 * ofrecerse). Cada fecha sigue siendo un curso real e independiente — esto
 * solo agrupa cómo se muestran, no cambia nada de matrícula/cupo/liquidación.
 */
export async function getCourseCatalogo(): Promise<CatalogoCourse[]> {
  const courses = await getCourses();

  const grupos = new Map<string, Course[]>();
  for (const c of courses) {
    const raiz = c.grupoCodigo ?? c.code;
    grupos.set(raiz, [...(grupos.get(raiz) ?? []), c]);
  }

  const vigentesPorGrupo = new Map<string, Course[]>();
  for (const [raiz, miembros] of grupos) {
    if (miembros[0].modalidad === "continuo") continue;
    const vigentes = miembros
      .filter((m) => !cohorteYaEmpezo(m))
      .sort((a, b) => (dmyToISO(a.fecha) ?? "").localeCompare(dmyToISO(b.fecha) ?? ""));
    if (vigentes.length > 0) vigentesPorGrupo.set(raiz, vigentes);
  }

  // Una sola consulta de cupo para todas las fechas vigentes de todos los
  // grupos, en vez de una por fecha — con varias cohortes abiertas a la vez
  // esto evita abrir muchas conexiones en paralelo a Supabase por cada carga
  // de la home (causa de caídas intermitentes bajo uso concurrente).
  const cupos = await cupoDisponibleBatch(
    [...vigentesPorGrupo.values()].flat().map((m) => ({ code: m.code, cupoMaximo: m.cupoMaximo }))
  );

  const resultado: CatalogoCourse[] = [];
  for (const [raiz, miembros] of grupos) {
    if (miembros[0].modalidad === "continuo") {
      resultado.push({ ...miembros[0], fechas: [] });
      continue;
    }

    const vigentes = vigentesPorGrupo.get(raiz);
    if (!vigentes) continue;

    resultado.push({
      ...vigentes[0],
      fechas: vigentes.map((m) => ({
        code: m.code,
        fecha: m.fecha,
        fechaFin: m.fechaFin ? isoToDMY(m.fechaFin) : null,
        cupoLleno: cupos[m.code]?.lleno ?? false,
      })),
    });
  }

  return resultado;
}

// cache() deduplica dentro del mismo request — generateMetadata y la página
// piden el mismo curso por separado en /curso/[code] y /checkout/[code], y
// sin esto cada carga le pega dos veces a Supabase por lo mismo.
export const getCourseByCode = cache(async (code: string): Promise<Course | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select(COURSE_COLUMNS)
    .eq("code", code.toUpperCase())
    .maybeSingle();

  if (error) throw error;
  return data ? mapRow(data as CourseRow) : null;
});

/**
 * Igual que `getCourseByCode`, pero para varios códigos en una sola consulta
 * — usar siempre que se necesiten varios cursos puntuales a la vez (ej. los
 * cursos propios de un alumno en `/panel`), en vez de pedirlos uno por uno
 * en paralelo.
 */
export async function getCoursesByCodes(codes: string[]): Promise<Course[]> {
  if (codes.length === 0) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select(COURSE_COLUMNS)
    .in("code", codes.map((c) => c.toUpperCase()));

  if (error) throw error;
  return (data as CourseRow[]).map(mapRow);
}

/**
 * Registra una vista de la ficha del curso (Fase 7) — llamar solo desde la
 * página pública de checkout, que es la "ficha de curso" real, no desde
 * `/curso/[code]` (un alumno ya matriculado entrando a su propio curso no es
 * una vista de venta) ni desde la ruta de la API de Mercado Pago. Usa una
 * función `security definer` (`increment_course_view`, `0011_fase7.sql`)
 * porque un visitante anónimo no tiene, ni debería tener, permiso de
 * `UPDATE` general sobre `courses`.
 */
export async function registerCourseView(code: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("increment_course_view", { p_code: code.toUpperCase() });
  if (error) {
    // No es crítico para la experiencia del visitante — no bloquear el
    // checkout por esto, solo dejar rastro en los logs del servidor.
    console.error("No se pudo registrar la vista del curso:", error.message);
  }
}

interface CourseSessionRow {
  id: number;
  course_code: string;
  titulo: string;
  fecha: string;
  meet_url: string;
}

function mapSessionRow(row: CourseSessionRow): CourseSession {
  return { id: row.id, courseCode: row.course_code, titulo: row.titulo, fecha: row.fecha, meetUrl: row.meet_url };
}

/** Nombres de todas las verticales (incluye las que todavía no tienen ningún curso cargado). */
export async function getVerticales(): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("verticales").select("nombre").order("nombre");
  if (error) throw error;
  return (data ?? []).map((v) => v.nombre as string);
}

/** La próxima sesión en vivo agendada de un curso, o null si no hay ninguna futura. */
export async function getUpcomingSession(courseCode: string): Promise<CourseSession | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("course_sessions")
    .select("id, course_code, titulo, fecha, meet_url")
    .eq("course_code", courseCode)
    .gte("fecha", new Date().toISOString())
    .order("fecha", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data ? mapSessionRow(data as CourseSessionRow) : null;
}

/**
 * Igual que `getUpcomingSession`, pero para varios cursos en una sola
 * consulta — usar siempre que se necesite la próxima sesión de varios
 * cursos a la vez (ej. `/panel`), en vez de pedirla una por una en paralelo.
 */
export async function getUpcomingSessionsByCodes(
  courseCodes: string[]
): Promise<Record<string, CourseSession | null>> {
  const resultado: Record<string, CourseSession | null> = {};
  for (const code of courseCodes) resultado[code] = null;
  if (courseCodes.length === 0) return resultado;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("course_sessions")
    .select("id, course_code, titulo, fecha, meet_url")
    .in("course_code", courseCodes)
    .gte("fecha", new Date().toISOString())
    .order("fecha", { ascending: true });

  if (error) throw error;
  for (const row of (data as CourseSessionRow[]) ?? []) {
    if (!resultado[row.course_code]) resultado[row.course_code] = mapSessionRow(row);
  }
  return resultado;
}
