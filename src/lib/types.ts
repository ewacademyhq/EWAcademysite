/** Nombre de una vertical (tabla `verticales`, antes era un enum fijo — ver Q8). */
export type Vertical = string;
export type Modalidad = "cohorte" | "continuo";
export type PagoTipo = "pct" | "fijo";
/**
 * Flujo de alta: 'propuesta' (el docente la mandó, falta que el admin apruebe
 * la estructura) -> 'rechazada' (el docente puede editar y reenviar) ->
 * 'aprobada' (el admin completó precio/cupo/fechas, el docente carga el
 * contenido) -> 'publicada' (visible en el catálogo público). Un curso creado
 * directo por el admin nace en 'publicada', se salta el resto.
 */
export type EstadoCurso = "propuesta" | "rechazada" | "aprobada" | "publicado";

export interface Course {
  code: string;
  vertical: Vertical;
  modalidad: Modalidad;
  titulo: string;
  desc: string;
  /** Precio total del curso (pago único, no mensual). */
  precio: number;
  fecha: string;
  duracion: string;
  docente: string;
  docenteId?: string | null;
  pagoTipo: PagoTipo;
  pagoValor: number;
  comision: number;
  vendidos: number;
  vistas: number;
  /** Cantidad total de clases del curso — obligatoria en cohorte, null en autogestionado. Denominador fijo del prorrateo de pago al docente. */
  clasesTotales?: number | null;
  /** Última vez que se actualizó el contenido — solo importa en autogestionado (ver isCourseStale). */
  contenidoActualizadoAt?: string | null;
  /** Fecha de fin de cohorte, ISO yyyy-mm-dd — null en cursos autogestionados. */
  fechaFin?: string | null;
  /** Cupo máximo de alumnos — opcional, null/undefined = sin límite. */
  cupoMaximo?: number | null;
  /** Mínimo de alumnos para arrancar la cursada — solo aplica a cohorte. */
  cupoMinimo?: number | null;
  /** Quedó en 0 alumnos por una unificación con otro curso — ver CursosTab. */
  pendienteBorrado?: boolean;
  /** Link real a la carpeta de Drive del curso, lo fija el propio docente. */
  driveFolderUrl?: string | null;
  /** URL pública de la imagen del curso (bucket "cursos"), o null si no se cargó ninguna. */
  imagenUrl?: string | null;
  /** Ver EstadoCurso — default 'publicado' para cursos creados por el admin. */
  estado: EstadoCurso;
  /** Motivo que escribió el admin al rechazar la propuesta — null si nunca se rechazó. */
  motivoRechazo?: string | null;
  /** Bio corta que carga el propio docente ("Red Team @ fintech") — null si nunca la cargó. */
  docenteBio?: string | null;
  /** Días de clase en vivo (ISO 1=lunes..7=domingo), un horario semanal fijo — solo cohorte. Null si todavía no se cargó. */
  diasSemana?: number[] | null;
  /** Hora de inicio ("HH:MM"), vale para todos los días de `diasSemana` — solo cohorte. */
  horaInicio?: string | null;
  /** Código del curso "original" del que esta fila es una fecha más — null si no tiene otras fechas hermanas. Solo cohorte. */
  grupoCodigo?: string | null;
}

export interface CourseSession {
  id: number;
  courseCode: string;
  titulo: string;
  /** ISO 8601 completo (fecha + hora). */
  fecha: string;
  meetUrl: string;
}

export type EstadoMatricula = "pendiente" | "activa" | "finalizada";

export interface AuditEntry {
  id: number;
  txt: string;
}

export interface Receipt {
  id: number;
  enrollmentId: number;
  alumno: string;
  curso: string;
  monto: string;
  fecha: string;
  archivo: string;
}

export interface Enrollment {
  id: number;
  userId: string;
  nombre: string;
  ini: string;
  code: string;
  cuota: number;
  desde: string;
  estado: EstadoMatricula;
  pago: string;
  medio: "Mercado Pago" | "Transferencia" | "Manual";
  prog: string;
  /** Fecha/hora ISO en que el alumno pidió la baja, o null si no pidió ninguna. */
  bajaSolicitadaAt?: string | null;
  /** EWA-040: si el alumno todavía no confirmó que su email es real (solo se trae en el admin). */
  emailVerificado?: boolean;
}
