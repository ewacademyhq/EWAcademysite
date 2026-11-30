import { createClient } from "@/lib/supabase/server";
import { isoToDMY, initials } from "@/lib/date";
import type {
  Course,
  Enrollment,
  EstadoCurso,
  EstadoMatricula,
  Modalidad,
  PagoTipo,
  Receipt,
  Vertical,
} from "@/lib/types";

export interface PersonOption {
  id: string;
  nombre: string;
}

export interface VerticalOption {
  nombre: string;
  prefijo: string;
}

/** Verticales cargadas (tabla `verticales`, antes era un enum fijo — Q8). */
export async function getVerticales(): Promise<VerticalOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("verticales")
    .select("nombre, prefijo")
    .order("nombre");

  if (error) throw error;
  return data;
}

interface AdminCourseRow {
  code: string;
  vertical: Vertical;
  modalidad: Modalidad;
  titulo: string;
  descripcion: string;
  precio: number;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  duracion: string;
  docente_id: string | null;
  pago_tipo: PagoTipo;
  pago_valor: number;
  comision: number;
  clases_totales: number | null;
  contenido_actualizado_at: string | null;
  vendidos: number;
  vistas: number;
  imagen_url: string | null;
  cupo_maximo: number | null;
  cupo_minimo: number | null;
  pendiente_borrado: boolean;
  estado: EstadoCurso;
  motivo_rechazo: string | null;
  dias_semana: number[] | null;
  hora_inicio: string | null;
  grupo_codigo: string | null;
  docente: { nombre: string } | { nombre: string }[] | null;
}

function docenteNombre(row: AdminCourseRow): string {
  const d = row.docente;
  if (!d) return "Sin asignar";
  return Array.isArray(d) ? d[0]?.nombre ?? "Sin asignar" : d.nombre;
}

function mapCourseRow(row: AdminCourseRow): Course {
  return {
    code: row.code,
    vertical: row.vertical,
    modalidad: row.modalidad,
    titulo: row.titulo,
    desc: row.descripcion,
    precio: Number(row.precio),
    fecha: row.modalidad === "continuo" ? "Inmediato" : isoToDMY(row.fecha_inicio),
    duracion: row.duracion,
    docente: docenteNombre(row),
    docenteId: row.docente_id,
    pagoTipo: row.pago_tipo,
    pagoValor: Number(row.pago_valor),
    comision: Number(row.comision),
    vendidos: row.vendidos,
    vistas: row.vistas,
    clasesTotales: row.clases_totales,
    contenidoActualizadoAt: row.contenido_actualizado_at,
    fechaFin: row.modalidad === "cohorte" ? row.fecha_fin : null,
    imagenUrl: row.imagen_url,
    cupoMaximo: row.cupo_maximo,
    cupoMinimo: row.modalidad === "cohorte" ? row.cupo_minimo : null,
    pendienteBorrado: row.pendiente_borrado,
    estado: row.estado,
    motivoRechazo: row.motivo_rechazo,
    diasSemana: row.dias_semana,
    horaInicio: row.hora_inicio ? row.hora_inicio.slice(0, 5) : null,
    grupoCodigo: row.grupo_codigo,
  };
}

const ADMIN_COURSE_COLUMNS =
  "code, vertical, modalidad, titulo, descripcion, precio, fecha_inicio, fecha_fin, duracion, docente_id, pago_tipo, pago_valor, comision, clases_totales, contenido_actualizado_at, vendidos, vistas, imagen_url, cupo_maximo, cupo_minimo, pendiente_borrado, estado, motivo_rechazo, dias_semana, hora_inicio, grupo_codigo, docente:users!docente_id(nombre)";

export async function getAdminCourses(): Promise<Course[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select(ADMIN_COURSE_COLUMNS)
    .order("code");

  if (error) throw error;
  return (data as unknown as AdminCourseRow[]).map(mapCourseRow);
}

interface EnrollmentRow {
  id: number;
  user_id: string;
  course_code: string;
  cuota_congelada: number;
  congelada_desde: string;
  estado: EstadoMatricula;
  ultimo_pago_at: string | null;
  medio: "Mercado Pago" | "Transferencia" | "Manual" | null;
  progreso: number;
  baja_solicitada_at: string | null;
  alumno: { nombre: string; email_verificado: boolean } | { nombre: string; email_verificado: boolean }[] | null;
}

function alumnoInfo(row: EnrollmentRow): { nombre: string; emailVerificado: boolean } {
  const a = row.alumno;
  if (!a) return { nombre: "(sin nombre)", emailVerificado: true };
  const u = Array.isArray(a) ? a[0] : a;
  return { nombre: u?.nombre ?? "(sin nombre)", emailVerificado: u?.email_verificado ?? true };
}

function mapEnrollmentRow(row: EnrollmentRow): Enrollment {
  const { nombre, emailVerificado } = alumnoInfo(row);
  return {
    id: row.id,
    userId: row.user_id,
    nombre,
    ini: initials(nombre),
    code: row.course_code,
    cuota: Number(row.cuota_congelada),
    desde: isoToDMY(row.congelada_desde),
    estado: row.estado,
    pago: row.ultimo_pago_at ? isoToDMY(row.ultimo_pago_at) : "—",
    medio: row.medio ?? "Mercado Pago",
    prog: `${row.progreso}%`,
    bajaSolicitadaAt: row.baja_solicitada_at,
    emailVerificado,
  };
}

const ENROLLMENT_COLUMNS =
  "id, user_id, course_code, cuota_congelada, congelada_desde, estado, ultimo_pago_at, medio, progreso, baja_solicitada_at, alumno:users!user_id(nombre, email_verificado)";

export async function getAllEnrollments(): Promise<Enrollment[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("enrollments")
    .select(ENROLLMENT_COLUMNS)
    .order("id");

  if (error) throw error;
  return (data as unknown as EnrollmentRow[]).map(mapEnrollmentRow);
}

interface ReceiptRow {
  id: number;
  enrollment_id: number;
  archivo_url: string;
  monto: number;
  subido_at: string;
  enrollment: {
    course_code: string;
    users: { nombre: string } | { nombre: string }[] | null;
  } | null;
}

export async function getReceiptQueue(): Promise<Receipt[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("receipts")
    .select(
      "id, enrollment_id, archivo_url, monto, subido_at, enrollment:enrollments!enrollment_id(course_code, users!user_id(nombre))"
    )
    .eq("estado", "pendiente")
    .order("subido_at");

  if (error) throw error;

  return (data as unknown as ReceiptRow[]).map((row) => {
    const users = row.enrollment?.users;
    const nombre = Array.isArray(users) ? users[0]?.nombre : users?.nombre;
    return {
      id: row.id,
      enrollmentId: row.enrollment_id,
      alumno: nombre ?? "(sin nombre)",
      curso: row.enrollment?.course_code ?? "—",
      monto: `ARS ${new Intl.NumberFormat("es-AR").format(Number(row.monto))}`,
      fecha: new Date(row.subido_at).toLocaleString("es-AR"),
      archivo: row.archivo_url,
    };
  });
}

export async function getDocentes(): Promise<PersonOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("users")
    .select("id, nombre")
    .eq("rol", "docente")
    .eq("activo", true)
    .order("nombre");

  if (error) throw error;
  return data;
}

export interface UltimaFactura {
  id: number;
  periodo: string;
  monto: number;
  estado: string;
  archivoUrl: string;
}

export interface DocenteConCursos {
  id: string;
  nombre: string;
  email: string;
  activo: boolean;
  cursos: string[];
  ultimaFactura: UltimaFactura | null;
  /** Reusa EWA-040: en un docente, significa que ya pasó por /activar-cuenta (invitación aceptada). */
  emailVerificado: boolean;
}

interface DocenteRow {
  id: string;
  nombre: string;
  email: string;
  activo: boolean;
  email_verificado: boolean;
  cursos: { titulo: string }[] | null;
}

/** Última factura subida por cada docente, para mostrar en el panel de admin. */
async function getUltimasFacturasPorDocente(): Promise<Record<string, UltimaFactura>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("facturas")
    .select("id, docente_id, periodo, monto, estado, archivo_url")
    .order("periodo", { ascending: false });

  if (error) throw error;

  const porDocente: Record<string, UltimaFactura> = {};
  for (const row of data ?? []) {
    if (!porDocente[row.docente_id]) {
      porDocente[row.docente_id] = {
        id: row.id,
        periodo: row.periodo,
        monto: Number(row.monto),
        estado: row.estado,
        archivoUrl: row.archivo_url,
      };
    }
  }
  return porDocente;
}

export async function getDocentesConCursos(): Promise<DocenteConCursos[]> {
  const supabase = await createClient();
  const [{ data, error }, ultimasFacturas] = await Promise.all([
    supabase
      .from("users")
      .select("id, nombre, email, activo, email_verificado, cursos:courses!docente_id(titulo)")
      .eq("rol", "docente")
      .order("nombre"),
    getUltimasFacturasPorDocente(),
  ]);

  if (error) throw error;
  return (data as unknown as DocenteRow[]).map((row) => ({
    id: row.id,
    nombre: row.nombre,
    email: row.email,
    activo: row.activo,
    cursos: (row.cursos ?? []).map((c) => c.titulo),
    ultimaFactura: ultimasFacturas[row.id] ?? null,
    emailVerificado: row.email_verificado,
  }));
}

export async function getAlumnos(): Promise<PersonOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("users")
    .select("id, nombre")
    .eq("rol", "alumno")
    .order("nombre");

  if (error) throw error;
  return data;
}

export interface AlumnoAdmin {
  id: string;
  nombre: string;
  email: string;
  activo: boolean;
  emailVerificado: boolean;
  createdAt: string;
}

/** Todos los alumnos registrados, tengan o no una matrícula — EWA-066 (gestión de cuentas desde el admin). */
export async function getAdminAlumnos(): Promise<AlumnoAdmin[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("users")
    .select("id, nombre, email, activo, email_verificado, created_at")
    .eq("rol", "alumno")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data as { id: string; nombre: string; email: string; activo: boolean; email_verificado: boolean; created_at: string }[]).map(
    (row) => ({
      id: row.id,
      nombre: row.nombre,
      email: row.email,
      activo: row.activo,
      emailVerificado: row.email_verificado,
      createdAt: row.created_at,
    })
  );
}
