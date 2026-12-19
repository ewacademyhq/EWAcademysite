"use client";

import { useRef, useState } from "react";
import type { Course, CourseSession, Enrollment, EstadoCurso, Modalidad, PagoTipo, Vertical } from "@/lib/types";
import { PRECIO_MIN, docentePagoOf, nextCode } from "@/lib/business";
import { formatARS } from "@/lib/format";
import { todayISO, isoToDMY, dmyToISO } from "@/lib/date";
import { createClient } from "@/lib/supabase/client";
import type { PersonOption, VerticalOption } from "@/lib/data/admin";
import type { ModuleRow } from "@/lib/data/mycourse";
import { DIAS_SEMANA, finEfectivoCohorte, formatDuracionSemanas } from "@/lib/schedule";
import { HorarioCalendar } from "@/components/calendar/HorarioCalendar";

const NUEVA_VERTICAL = "__nueva__";

/** ISO completo -> valor local para `<input type="datetime-local">`. */
function toDatetimeLocalValue(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function sessionParts(iso: string) {
  const d = new Date(iso);
  return {
    dia: d.toLocaleDateString("es-AR", { day: "2-digit" }),
    mes: d.toLocaleDateString("es-AR", { month: "short" }).replace(".", "").slice(0, 3).toUpperCase(),
    hora: d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }),
  };
}

export interface CourseDraft {
  origCode: string | null;
  titulo: string;
  code: string;
  vertical: Vertical;
  modalidad: Modalidad;
  docenteId: string;
  precio: string;
  comision: string;
  pagoTipo: PagoTipo;
  pagoValor: string;
  clasesTotales: string;
  cupoMaximo: string;
  cupoMinimo: string;
  contenidoActualizadoAt: string;
  bolsillo: string;
  margen: string;
  desc: string;
  fecha: string;
  fechaFin: string;
  duracion: string;
  vendidos: number;
  vistas: number;
  imagenUrl: string;
  driveFolderUrl: string;
  estado: EstadoCurso;
  diasSemana: number[];
  horaInicio: string;
  grupoCodigo: string | null;
}

function draftFor(
  course: Course | null,
  duplicarDesde: Course | null,
  courses: Course[],
  verticales: VerticalOption[]
): CourseDraft {
  if (!course) {
    const base = duplicarDesde;
    const primera = base
      ? verticales.find((v) => v.nombre === base.vertical) ?? verticales[0]
      : verticales[0];
    return {
      origCode: null,
      titulo: base?.titulo ?? "Curso sin título",
      code: primera ? nextCode(primera.prefijo, courses) : "",
      vertical: base?.vertical ?? primera?.nombre ?? "",
      modalidad: base?.modalidad ?? "cohorte",
      docenteId: base?.docenteId ?? "",
      precio: base ? String(base.precio) : "80000",
      comision: base ? String(base.comision) : "6.2",
      pagoTipo: base?.pagoTipo ?? "pct",
      pagoValor: base ? String(base.pagoValor) : "35",
      clasesTotales: base?.clasesTotales != null ? String(base.clasesTotales) : "",
      // El cupo y la fecha son justamente lo nuevo de esta fecha — no se copian del original.
      cupoMaximo: "",
      cupoMinimo: "",
      contenidoActualizadoAt: "",
      bolsillo: base ? String(Math.round(docentePagoOf(base))) : "28000",
      margen: "40",
      desc: base?.desc ?? "",
      fecha: "A definir",
      fechaFin: "",
      duracion: base?.duracion ?? "4 meses",
      vendidos: 0,
      vistas: 0,
      imagenUrl: base?.imagenUrl ?? "",
      driveFolderUrl: "",
      estado: "publicado",
      diasSemana: [],
      horaInicio: "",
      grupoCodigo: base ? base.grupoCodigo ?? base.code : null,
    };
  }
  return {
    origCode: course.code,
    titulo: course.titulo,
    code: course.code,
    vertical: course.vertical,
    modalidad: course.modalidad,
    docenteId: course.docenteId ?? "",
    precio: String(course.precio),
    comision: String(course.comision),
    pagoTipo: course.pagoTipo,
    pagoValor: String(course.pagoValor),
    clasesTotales: course.clasesTotales != null ? String(course.clasesTotales) : "",
    cupoMaximo: course.cupoMaximo != null ? String(course.cupoMaximo) : "",
    cupoMinimo: course.cupoMinimo != null ? String(course.cupoMinimo) : "",
    contenidoActualizadoAt: course.contenidoActualizadoAt ?? "",
    bolsillo: String(Math.round(docentePagoOf(course))),
    margen: "40",
    desc: course.desc,
    fecha: course.fecha,
    fechaFin: course.fechaFin ?? "",
    duracion: course.duracion,
    vendidos: course.vendidos,
    vistas: course.vistas,
    imagenUrl: course.imagenUrl ?? "",
    driveFolderUrl: course.driveFolderUrl ?? "",
    estado: course.estado,
    diasSemana: course.diasSemana ?? [],
    horaInicio: course.horaInicio ?? "",
    grupoCodigo: course.grupoCodigo ?? null,
  };
}

export function CourseEditorDrawer({
  mode,
  initialCourse,
  duplicarDesde,
  courses,
  docentes,
  verticales,
  enrolled,
  pool,
  modules,
  sessions,
  onClose,
  onSave,
  onAssign,
  onCreateVertical,
  onMarkUpdated,
  onCreateDriveFolder,
  onRemoveStudent,
  onAddModule,
  onRenameModule,
  onRemoveModule,
  onAddSession,
  onEditSession,
  onCancelSession,
}: {
  mode: "new" | "edit" | null;
  initialCourse: Course | null;
  /** Curso del que se copió el contenido al apretar "Nueva fecha" — null en un curso nuevo normal o al editar uno existente. */
  duplicarDesde?: Course | null;
  courses: Course[];
  docentes: PersonOption[];
  verticales: VerticalOption[];
  enrolled: Enrollment[];
  pool: PersonOption[];
  modules: ModuleRow[];
  sessions: CourseSession[];
  onClose: () => void;
  onSave: (course: Course, origCode: string | null) => void;
  onAssign: (person: PersonOption, motivo: string) => void;
  onCreateVertical: (nombre: string, prefijo: string) => Promise<boolean>;
  onMarkUpdated: (code: string) => void;
  onCreateDriveFolder: (code: string) => Promise<string | null>;
  onRemoveStudent: (enrollmentId: number) => void;
  onAddModule: (titulo: string) => void;
  onRenameModule: (id: number, titulo: string) => void;
  onRemoveModule: (id: number) => void;
  onAddSession: (titulo: string, fecha: string, meetUrl: string) => void;
  onEditSession: (id: number, titulo: string, fecha: string, meetUrl: string | undefined) => void;
  onCancelSession: (id: number) => void;
}) {
  // El padre remonta este componente con una `key` distinta cada vez que se
  // abre para un curso distinto (o para "nuevo"), así que el estado inicial
  // alcanza para resetear el formulario sin necesitar un efecto.
  const [draft, setDraft] = useState<CourseDraft>(() =>
    draftFor(initialCourse, duplicarDesde ?? null, courses, verticales)
  );
  const [montoModo, setMontoModo] = useState<"precio" | "bolsillo">("precio");
  const [addPick, setAddPick] = useState("");
  const [addMotivo, setAddMotivo] = useState("");
  const [newModuleTitulo, setNewModuleTitulo] = useState("");
  const [showSessionForm, setShowSessionForm] = useState(false);
  const [nuevaSesionTitulo, setNuevaSesionTitulo] = useState("");
  const [nuevaSesionFecha, setNuevaSesionFecha] = useState("");
  const [nuevaSesionMeetUrl, setNuevaSesionMeetUrl] = useState("");
  const [editingSesionId, setEditingSesionId] = useState<number | null>(null);
  const [editSesionTitulo, setEditSesionTitulo] = useState("");
  const [editSesionFecha, setEditSesionFecha] = useState("");
  const [editSesionMeetUrl, setEditSesionMeetUrl] = useState("");
  const [editSesionMeetUrlOriginal, setEditSesionMeetUrlOriginal] = useState("");
  const [subiendoImagen, setSubiendoImagen] = useState(false);
  const imagenInputRef = useRef<HTMLInputElement>(null);
  const [creandoVertical, setCreandoVertical] = useState(false);
  const [nuevaVerticalNombre, setNuevaVerticalNombre] = useState("");
  const [nuevaVerticalPrefijo, setNuevaVerticalPrefijo] = useState("");
  const [guardandoVertical, setGuardandoVertical] = useState(false);
  const [creandoCarpeta, setCreandoCarpeta] = useState(false);
  // Si el admin ya escribió una fecha de fin a mano en esta edición, se
  // respeta tal cual. Si no, cualquier cambio en inicio/día/duración debe
  // volver a calcularla — si no, queda pisada con el fin viejo (EWA: lo vimos
  // pasar en CIBER-103 y otros cursos, fin quedó antes que el nuevo inicio).
  const fechaFinTocada = useRef(false);

  if (!mode) return null;

  function patch<K extends keyof CourseDraft>(key: K, value: CourseDraft[K]) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  function patchRecalculandoFin<K extends keyof CourseDraft>(key: K, value: CourseDraft[K]) {
    setDraft((d) => ({ ...d, [key]: value, fechaFin: fechaFinTocada.current ? d.fechaFin : "" }));
  }

  async function subirImagen(file: File) {
    setSubiendoImagen(true);
    const supabase = createClient();
    const path = `${draft.code || "sin-codigo"}-${Date.now()}-${file.name}`;
    const { error } = await supabase.storage.from("cursos").upload(path, file, { upsert: true });
    setSubiendoImagen(false);
    if (error) {
      // No hay toast en este componente — el único feedback de error del
      // drawer hoy es la lista de "errores" de validación, así que se agrega
      // acá como alerta simple en vez de inventar un canal nuevo.
      window.alert(`No se pudo subir la imagen: ${error.message}`);
      return;
    }
    const { data } = supabase.storage.from("cursos").getPublicUrl(path);
    patch("imagenUrl", data.publicUrl);
  }

  function agendarSesion() {
    if (!nuevaSesionTitulo.trim() || !nuevaSesionFecha) {
      window.alert("Completá título y fecha para agendar la clase.");
      return;
    }
    if (new Date(nuevaSesionFecha) <= new Date()) {
      window.alert("La fecha de la clase tiene que ser futura.");
      return;
    }
    onAddSession(nuevaSesionTitulo.trim(), new Date(nuevaSesionFecha).toISOString(), nuevaSesionMeetUrl.trim());
    setNuevaSesionTitulo("");
    setNuevaSesionFecha("");
    setNuevaSesionMeetUrl("");
    setShowSessionForm(false);
  }

  function empezarReprogramarSesion(s: CourseSession) {
    setEditingSesionId(s.id);
    setEditSesionTitulo(s.titulo);
    setEditSesionFecha(toDatetimeLocalValue(s.fecha));
    setEditSesionMeetUrl(s.meetUrl);
    setEditSesionMeetUrlOriginal(s.meetUrl);
  }

  function guardarReprogramacionSesion(id: number) {
    if (!editSesionTitulo.trim() || !editSesionFecha) {
      window.alert("Completá título y fecha para reprogramar la clase.");
      return;
    }
    if (new Date(editSesionFecha) <= new Date()) {
      window.alert("La fecha de la clase tiene que ser futura.");
      return;
    }
    const meetUrlCambiado = editSesionMeetUrl.trim() !== editSesionMeetUrlOriginal.trim();
    onEditSession(
      id,
      editSesionTitulo.trim(),
      new Date(editSesionFecha).toISOString(),
      meetUrlCambiado ? editSesionMeetUrl.trim() : undefined
    );
    setEditingSesionId(null);
  }

  const precio = Number(draft.precio) || 0;
  const pagoValor = Number(draft.pagoValor) || 0;
  const comision = Number(draft.comision) || 0;
  const clasesTotales = Number(draft.clasesTotales) || 0;
  const fechaInicioIso = dmyToISO(draft.fecha);
  // Siempre 1 clase por semana — la fecha de fin sale sola de inicio + día + semanas.
  // Sugerida nada más: si el admin la toca, draft.fechaFin manda y deja de actualizarse sola.
  const fechaFinSugerida =
    draft.modalidad === "cohorte" && fechaInicioIso && draft.diasSemana.length > 0 && clasesTotales > 0
      ? finEfectivoCohorte(fechaInicioIso, null, clasesTotales, draft.diasSemana)
      : null;
  const cupoMaximo = Number(draft.cupoMaximo) || 0;
  const cupoMinimo = Number(draft.cupoMinimo) || 0;
  const bolsillo = Number(draft.bolsillo) || 0;
  const margen = Number(draft.margen) || 0;
  const minFechaFin = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  })();

  const pagoDocente = draft.pagoTipo === "pct" ? (precio * pagoValor) / 100 : pagoValor;
  const comisionMonto = (precio * comision) / 100;
  const neto = precio - pagoDocente - comisionMonto;
  const netoPct = precio ? Math.round((neto / precio) * 100) : 0;

  const resto = 1 - (comision + margen) / 100;
  const sugerido = resto > 0 ? bolsillo / resto : 0;

  const errores: string[] = [];
  if (draft.titulo.trim().length < 5) errores.push("El título necesita al menos 5 caracteres.");
  if (draft.desc.trim().length < 20) errores.push("La descripción necesita al menos 20 caracteres.");
  if (!/^[A-Z]+-\d{3}$/.test(draft.code)) errores.push("El código va con formato VERTICAL-000, por ejemplo CIBER-101.");
  if (courses.some((c) => c.code === draft.code && c.code !== draft.origCode)) errores.push("Ese código ya lo usa otro curso.");
  if (precio < PRECIO_MIN) errores.push(`El precio no puede ser menor a ${formatARS(PRECIO_MIN)}.`);
  if (comision < 0 || comision > 15) errores.push("La comisión de pasarela va entre 0% y 15%.");
  if (draft.pagoTipo === "pct" && (pagoValor < 1 || pagoValor > 90)) errores.push("El porcentaje al docente va entre 1% y 90%.");
  if (draft.pagoTipo === "fijo" && (pagoValor < 1 || pagoValor >= precio)) errores.push("El monto fijo al docente tiene que ser mayor a 0 y menor al precio.");
  if (draft.modalidad === "cohorte" && clasesTotales <= 0) errores.push("La duración en semanas es obligatoria para un curso de cohorte.");
  if (draft.fechaFin && draft.fechaFin <= todayISO()) errores.push("La fecha de fin de cohorte tiene que ser posterior a hoy.");
  if (draft.modalidad === "cohorte" && draft.diasSemana.length > 0 && !draft.horaInicio) {
    errores.push("Falta la hora de las clases en vivo.");
  }
  if (draft.modalidad === "cohorte" && draft.horaInicio && draft.diasSemana.length === 0) {
    errores.push("Elegí al menos un día de la semana para las clases en vivo.");
  }
  if (draft.modalidad === "cohorte" && (draft.diasSemana.length > 0 || draft.horaInicio) && !dmyToISO(draft.fecha)) {
    errores.push("Para cargar un horario de clases en vivo, falta la fecha de inicio.");
  }
  if (draft.cupoMaximo && cupoMaximo <= 0) errores.push("El cupo máximo tiene que ser mayor a 0.");
  if (draft.modalidad === "cohorte" && draft.cupoMinimo && cupoMinimo <= 0) errores.push("El cupo mínimo tiene que ser mayor a 0.");
  if (draft.modalidad === "cohorte" && draft.cupoMaximo && draft.cupoMinimo && cupoMinimo > cupoMaximo) {
    errores.push("El cupo mínimo no puede ser mayor al cupo máximo.");
  }
  if (neto <= 0) errores.push("Con estos valores el neto para la academia queda en cero o negativo.");

  const avisoZoom =
    draft.modalidad === "cohorte" && cupoMaximo > 100
      ? "El plan Pro de Zoom permite hasta 100 participantes por reunión — con este cupo, una clase en vivo llena no entraría."
      : null;

  function handleSave() {
    if (errores.length) return;
    const docente = docentes.find((d) => d.id === draft.docenteId);
    const course: Course = {
      code: draft.code,
      titulo: draft.titulo,
      vertical: draft.vertical,
      modalidad: draft.modalidad,
      docente: docente?.nombre ?? "Sin asignar",
      docenteId: draft.docenteId || null,
      precio,
      comision,
      pagoTipo: draft.pagoTipo,
      pagoValor,
      clasesTotales: draft.modalidad === "cohorte" ? clasesTotales : null,
      fechaFin: draft.modalidad === "cohorte" ? draft.fechaFin || fechaFinSugerida : null,
      cupoMaximo: draft.cupoMaximo ? cupoMaximo : null,
      cupoMinimo: draft.modalidad === "cohorte" && draft.cupoMinimo ? cupoMinimo : null,
      desc: draft.desc,
      fecha: draft.fecha,
      duracion: draft.modalidad === "cohorte" && clasesTotales > 0 ? formatDuracionSemanas(clasesTotales) : draft.duracion,
      vendidos: draft.vendidos,
      vistas: draft.vistas,
      imagenUrl: draft.imagenUrl || null,
      driveFolderUrl: draft.driveFolderUrl.trim() || null,
      estado: draft.estado,
      diasSemana: draft.modalidad === "cohorte" && draft.diasSemana.length > 0 ? draft.diasSemana : null,
      horaInicio: draft.modalidad === "cohorte" && draft.horaInicio ? draft.horaInicio : null,
      grupoCodigo: draft.modalidad === "cohorte" ? draft.grupoCodigo : null,
    };
    onSave(course, draft.origCode);
  }

  async function crearCarpeta() {
    if (!draft.origCode) return;
    setCreandoCarpeta(true);
    const url = await onCreateDriveFolder(draft.origCode);
    setCreandoCarpeta(false);
    if (url) patch("driveFolderUrl", url);
  }

  function usarSugerido() {
    patch("precio", String(Math.round(sugerido)));
    patch("pagoTipo", "fijo");
    patch("pagoValor", draft.bolsillo);
    setMontoModo("precio");
  }

  const inputClass =
    "h-11 w-full border border-[var(--line2)] bg-[var(--surface)] px-3.5 text-[14.5px] text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-60";
  const labelClass = "text-[11px] font-medium uppercase tracking-[.14em] text-[var(--faint)]";

  return (
    <div className="fixed inset-0 z-[90] flex justify-end" style={{ background: "rgba(14,14,14,.72)" }}>
      <div
        className="flex h-full w-full max-w-[620px] flex-col overflow-y-auto border-l-2 border-[var(--accent)] bg-[var(--bg)]"
        style={{ boxShadow: "var(--shadow)", animation: "slideUp .18s ease" }}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--line)] bg-[var(--bg)] px-6 py-5">
          <div>
            <div className="text-[11.5px] font-medium uppercase tracking-[.14em] text-[var(--accent)]">
              {duplicarDesde ? `Nueva fecha de ${duplicarDesde.code}` : mode === "new" ? "Nuevo curso" : "Editar curso"}
            </div>
            <div className="mt-1 text-[15px]">{draft.titulo}</div>
          </div>
          <button
            onClick={onClose}
            className="h-9 border border-[var(--line2)] px-4 text-[12px] font-medium uppercase tracking-[.06em] hover:border-[var(--text)]"
          >
            Cerrar
          </button>
        </div>

        <div className="flex flex-col gap-5 p-6">
          <div>
            <label className={labelClass}>Título</label>
            <input
              className={`${inputClass} mt-2`}
              value={draft.titulo}
              onChange={(e) => patch("titulo", e.target.value)}
            />
          </div>

          <div>
            <label className={labelClass}>Descripción</label>
            <textarea
              className={`${inputClass} mt-2 h-24 resize-none py-2.5`}
              value={draft.desc}
              onChange={(e) => patch("desc", e.target.value)}
            />
            <p className="mt-1.5 text-[11.5px] text-[var(--faint)]">
              Se muestra en el catálogo público y en la ficha del curso.
            </p>
          </div>

          <div>
            <label className={labelClass}>Imagen del curso</label>
            <div className="mt-2 flex items-center gap-4">
              {draft.imagenUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={draft.imagenUrl}
                  alt=""
                  className="h-16 w-24 shrink-0 border border-[var(--line2)] object-cover"
                />
              ) : (
                <div className="flex h-16 w-24 shrink-0 items-center justify-center border border-dashed border-[var(--line2)] text-[10.5px] text-[var(--faint)]">
                  Sin imagen
                </div>
              )}
              <input
                ref={imagenInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) subirImagen(file);
                }}
              />
              <button
                type="button"
                onClick={() => imagenInputRef.current?.click()}
                disabled={subiendoImagen}
                className="h-9 border border-[var(--line2)] px-4 text-[12px] font-medium uppercase tracking-[.06em] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {subiendoImagen ? "Subiendo…" : draft.imagenUrl ? "Cambiar" : "Subir imagen"}
              </button>
              {draft.imagenUrl && (
                <button
                  type="button"
                  onClick={() => patch("imagenUrl", "")}
                  className="text-[12px] uppercase tracking-[.06em] text-[var(--danger)] hover:underline"
                >
                  Quitar
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>Código</label>
              <input
                className={`${inputClass} mt-2 font-mono uppercase`}
                value={draft.code}
                disabled={mode === "edit"}
                onChange={(e) => patch("code", e.target.value.toUpperCase())}
              />
              {mode === "edit" && (
                <p className="mt-1.5 text-[11.5px] text-[var(--faint)]">
                  El código no se puede cambiar una vez creado el curso.
                </p>
              )}
            </div>
            <div>
              <label className={labelClass}>Vertical</label>
              <select
                className={`${inputClass} mt-2`}
                value={draft.vertical}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === NUEVA_VERTICAL) {
                    setCreandoVertical(true);
                    return;
                  }
                  const prefijo = verticales.find((x) => x.nombre === v)?.prefijo ?? "";
                  setDraft((d) => ({
                    ...d,
                    vertical: v,
                    code: d.origCode ? d.code : nextCode(prefijo, courses),
                  }));
                }}
              >
                {verticales.map((v) => (
                  <option key={v.nombre} value={v.nombre}>
                    {v.nombre}
                  </option>
                ))}
                <option value={NUEVA_VERTICAL}>+ Nueva vertical…</option>
              </select>
              {creandoVertical && (
                <div className="mt-2 flex flex-col gap-2 border border-[var(--line2)] bg-[var(--surface2)] p-3">
                  <input
                    className={inputClass}
                    placeholder="Nombre (ej: Data)"
                    value={nuevaVerticalNombre}
                    onChange={(e) => setNuevaVerticalNombre(e.target.value)}
                  />
                  <input
                    className={`${inputClass} font-mono uppercase`}
                    placeholder="Prefijo del código (ej: DATA)"
                    value={nuevaVerticalPrefijo}
                    onChange={(e) => setNuevaVerticalPrefijo(e.target.value.toUpperCase())}
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!nuevaVerticalNombre.trim() || !/^[A-Z]+$/.test(nuevaVerticalPrefijo) || guardandoVertical}
                      onClick={async () => {
                        setGuardandoVertical(true);
                        const nombre = nuevaVerticalNombre.trim();
                        const prefijo = nuevaVerticalPrefijo;
                        const ok = await onCreateVertical(nombre, prefijo);
                        setGuardandoVertical(false);
                        if (!ok) return;
                        setDraft((d) => ({
                          ...d,
                          vertical: nombre,
                          code: d.origCode ? d.code : nextCode(prefijo, courses),
                        }));
                        setCreandoVertical(false);
                        setNuevaVerticalNombre("");
                        setNuevaVerticalPrefijo("");
                      }}
                      className="h-9 flex-1 bg-[var(--accent)] text-[12px] font-medium uppercase tracking-[.06em] text-[var(--accent-ink)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {guardandoVertical ? "Creando…" : "Crear"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCreandoVertical(false);
                        setNuevaVerticalNombre("");
                        setNuevaVerticalPrefijo("");
                      }}
                      className="h-9 px-3 text-[12px] text-[var(--faint)] hover:text-[var(--text)]"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div>
              <label className={labelClass}>Modalidad</label>
              <select
                className={`${inputClass} mt-2`}
                value={draft.modalidad}
                onChange={(e) => patch("modalidad", e.target.value as Modalidad)}
              >
                <option value="cohorte">Cohorte</option>
                <option value="continuo">Autogestionado</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Docente</label>
              <select
                className={`${inputClass} mt-2`}
                value={draft.docenteId}
                onChange={(e) => patch("docenteId", e.target.value)}
              >
                <option value="">Sin asignar</option>
                {docentes.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nombre}
                  </option>
                ))}
              </select>
              {docentes.length === 0 && (
                <p className="mt-1.5 text-[11.5px] text-[var(--faint)]">
                  Todavía no hay ningún usuario con rol docente.
                </p>
              )}
            </div>
            {draft.modalidad === "continuo" && (
              <div>
                <label className={labelClass}>Duración</label>
                <input
                  className={`${inputClass} mt-2`}
                  placeholder="ej: 4 meses"
                  value={draft.duracion}
                  onChange={(e) => patch("duracion", e.target.value)}
                />
              </div>
            )}
          </div>

          <div className="flex gap-px bg-[var(--line)]">
            <button
              onClick={() => setMontoModo("precio")}
              className={`flex-1 py-2.5 text-[12.5px] font-medium uppercase tracking-[.06em] ${
                montoModo === "precio" ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "bg-[var(--surface)] text-[var(--dim)]"
              }`}
            >
              Desde el precio
            </button>
            <button
              onClick={() => setMontoModo("bolsillo")}
              className={`flex-1 py-2.5 text-[12.5px] font-medium uppercase tracking-[.06em] ${
                montoModo === "bolsillo" ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "bg-[var(--surface)] text-[var(--dim)]"
              }`}
            >
              Desde el bolsillo del docente
            </button>
          </div>

          {montoModo === "precio" ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Precio total (ARS)</label>
                <input
                  className={`${inputClass} mt-2`}
                  value={draft.precio}
                  onChange={(e) => patch("precio", e.target.value.replace(/[^0-9]/g, ""))}
                />
              </div>
              <div>
                <label className={labelClass}>Comisión de pasarela (%)</label>
                <input
                  className={`${inputClass} mt-2`}
                  value={draft.comision}
                  onChange={(e) => patch("comision", e.target.value.replace(/[^0-9.,]/g, "").replace(",", "."))}
                />
              </div>
              <div>
                <label className={labelClass}>Pago al docente</label>
                <select
                  className={`${inputClass} mt-2`}
                  value={draft.pagoTipo}
                  onChange={(e) => {
                    const t = e.target.value as PagoTipo;
                    patch("pagoTipo", t);
                    patch("pagoValor", t === "pct" ? "35" : "20000");
                  }}
                >
                  <option value="pct">Porcentaje del precio</option>
                  <option value="fijo">Monto fijo por alumno</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>
                  {draft.pagoTipo === "pct" ? "Porcentaje al docente (%)" : "Monto fijo por alumno (ARS)"}
                </label>
                <input
                  className={`${inputClass} mt-2`}
                  value={draft.pagoValor}
                  onChange={(e) => patch("pagoValor", e.target.value.replace(/[^0-9.]/g, ""))}
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Bolsillo del docente por alumno (ARS)</label>
                <input
                  className={`${inputClass} mt-2`}
                  value={draft.bolsillo}
                  onChange={(e) => patch("bolsillo", e.target.value.replace(/[^0-9]/g, ""))}
                />
              </div>
              <div>
                <label className={labelClass}>Comisión de pasarela (%)</label>
                <input
                  className={`${inputClass} mt-2`}
                  value={draft.comision}
                  onChange={(e) => patch("comision", e.target.value.replace(/[^0-9.,]/g, "").replace(",", "."))}
                />
              </div>
              <div>
                <label className={labelClass}>Margen deseado para la academia (%)</label>
                <input
                  className={`${inputClass} mt-2`}
                  value={draft.margen}
                  onChange={(e) => patch("margen", e.target.value.replace(/[^0-9.]/g, ""))}
                />
              </div>
              <div className="flex flex-col justify-end">
                <div className="border border-[var(--line2)] bg-[var(--surface)] px-3.5 py-3 text-[13px]">
                  Precio sugerido:{" "}
                  <strong className="font-medium">{formatARS(resto > 0 ? sugerido : 0)}</strong>
                </div>
              </div>
              <p className="col-span-2 text-[12.5px] leading-[1.5] text-[var(--faint)]">
                {resto > 0
                  ? `Con ${formatARS(bolsillo)} de bolsillo para el docente, ${comision}% de pasarela y ${margen}% de margen para la academia.`
                  : "La comisión más el margen no pueden sumar 100% o más."}
              </p>
              <button
                onClick={usarSugerido}
                disabled={resto <= 0}
                className="col-span-2 h-10 border border-[var(--accent)] text-[12.5px] font-medium uppercase tracking-[.06em] text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Usar sugerido
              </button>
            </div>
          )}

          {draft.modalidad === "cohorte" && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Fecha de inicio</label>
                <input
                  type="date"
                  className={`${inputClass} mt-2`}
                  value={dmyToISO(draft.fecha) ?? ""}
                  onChange={(e) =>
                    patchRecalculandoFin("fecha", e.target.value ? isoToDMY(e.target.value) : "A definir")
                  }
                />
                <p className="mt-1.5 text-[11.5px] text-[var(--faint)]">
                  Opcional. Si no se completa, el curso se muestra como &quot;A definir&quot;.
                </p>
              </div>
              <div>
                <label className={labelClass}>Duración (semanas)</label>
                <input
                  className={`${inputClass} mt-2`}
                  value={draft.clasesTotales}
                  onChange={(e) => patchRecalculandoFin("clasesTotales", e.target.value.replace(/[^0-9]/g, ""))}
                />
                <p className="mt-1.5 text-[11.5px] text-[var(--faint)]">
                  Siempre 1 clase por semana. También es el denominador fijo del pago al docente — no lo cambies una
                  vez empezado el cursado salvo que haga falta corregirlo.
                </p>
              </div>
              <div>
                <label className={labelClass}>Fin de cohorte</label>
                <input
                  type="date"
                  className={`${inputClass} mt-2`}
                  min={minFechaFin}
                  value={draft.fechaFin || fechaFinSugerida || ""}
                  onChange={(e) => {
                    fechaFinTocada.current = true;
                    patch("fechaFin", e.target.value);
                  }}
                />
                <p className="mt-1.5 text-[11.5px] text-[var(--faint)]">
                  {fechaFinSugerida && !draft.fechaFin
                    ? "Calculada sola a partir de la fecha de inicio, el día y la duración — la podés pisar si hace falta."
                    : "Las matrículas de esta cohorte se finalizan solas en esa fecha."}
                </p>
              </div>
              <div>
                <label className={labelClass}>Mínimo para arrancar</label>
                <input
                  className={`${inputClass} mt-2`}
                  value={draft.cupoMinimo}
                  onChange={(e) => patch("cupoMinimo", e.target.value.replace(/[^0-9]/g, ""))}
                />
                <p className="mt-1.5 text-[11.5px] text-[var(--faint)]">
                  Opcional. Desde 14 días antes de la fecha de inicio, si no se llegó, aparece un aviso en Cursos — no bloquea ni cancela nada solo.
                </p>
              </div>
            </div>
          )}

          {draft.modalidad === "cohorte" && (
            <div className="flex flex-col gap-4 border border-[var(--line2)] bg-[var(--surface)] p-4">
              <div className={labelClass}>Horario de las clases en vivo</div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelClass}>Hora</label>
                  <input
                    type="time"
                    className={`${inputClass} mt-1.5`}
                    value={draft.horaInicio}
                    onChange={(e) => patch("horaInicio", e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelClass}>Día de la semana</label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {DIAS_SEMANA.map((d) => {
                      const activo = draft.diasSemana.includes(d.value);
                      return (
                        <button
                          type="button"
                          key={d.value}
                          onClick={() => patchRecalculandoFin("diasSemana", activo ? [] : [d.value])}
                          className={`h-9 w-12 border text-[12px] font-medium transition-colors ${
                            activo
                              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                              : "border-[var(--line2)] hover:border-[var(--accent)]"
                          }`}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
              <p className="text-[11.5px] leading-[1.5] text-[var(--faint)]">
                Opcional. Con una sola cuenta de Zoom, dos cursos no pueden tener clase al mismo tiempo — revisá el
                calendario antes de guardar.
              </p>
              <HorarioCalendar
                diasSeleccionados={draft.diasSemana}
                horaSeleccionada={draft.horaInicio}
                fechaInicio={fechaInicioIso ?? ""}
                fechaFin={draft.fechaFin || fechaFinSugerida}
                clasesTotales={clasesTotales || null}
                excludeCode={draft.origCode ?? undefined}
                onElegirFecha={(fecha) => patchRecalculandoFin("fecha", isoToDMY(fecha))}
              />
            </div>
          )}

          {draft.modalidad === "continuo" && (
            <div className="border border-[var(--line2)] bg-[var(--surface)] p-4">
              <div className={labelClass}>Contenido</div>
              <p className="mt-2 text-[13px] text-[var(--dim)]">
                {draft.contenidoActualizadoAt
                  ? `Actualizado por última vez el ${new Date(draft.contenidoActualizadoAt).toLocaleDateString("es-AR")}.`
                  : "Todavía no se marcó ninguna actualización."}{" "}
                Si pasan más de 6 meses sin actualizarlo, deja de ofrecerse en el catálogo público (quien ya se matriculó no pierde el acceso).
              </p>
              {draft.origCode && (
                <button
                  type="button"
                  onClick={() => {
                    onMarkUpdated(draft.origCode!);
                    patch("contenidoActualizadoAt", new Date().toISOString());
                  }}
                  className="mt-3 h-9 border border-[var(--line2)] px-4 text-[12px] font-medium uppercase tracking-[.06em] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  Marcar como actualizado
                </button>
              )}
            </div>
          )}

          <div className="border border-[var(--line)] bg-[var(--surface)] p-5">
            <div className="flex flex-col gap-2 text-[13.5px]">
              <div className="flex justify-between">
                <span className="text-[var(--dim)]">Precio</span>
                <span>{formatARS(precio)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--dim)]">− Docente</span>
                <span>{formatARS(pagoDocente)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--dim)]">− Comisión</span>
                <span>{formatARS(comisionMonto)}</span>
              </div>
              <div className="flex justify-between border-t border-[var(--line)] pt-2 font-medium">
                <span>= Neto</span>
                <span style={{ color: netoPct < 40 ? "var(--danger)" : "var(--good)" }}>
                  {formatARS(neto)}
                </span>
              </div>
            </div>
            <p className="mt-3 text-[12px] leading-[1.5] text-[var(--faint)]">
              {netoPct}% del precio queda para la academia, por cada alumno que paga una vez.
            </p>
          </div>

          <div>
            <label className={labelClass}>Cupo máximo de alumnos</label>
            <input
              className={`${inputClass} mt-2 max-w-[220px]`}
              value={draft.cupoMaximo}
              onChange={(e) => patch("cupoMaximo", e.target.value.replace(/[^0-9]/g, ""))}
            />
            <p className="mt-1.5 text-[11.5px] text-[var(--faint)]">
              Opcional. Sin límite si se deja vacío — el checkout corta solas nuevas matrículas al llegar a este número.
            </p>
            {avisoZoom && (
              <p className="mt-1.5 text-[11.5px] text-[var(--accent)]">{avisoZoom}</p>
            )}
          </div>

          <div>
            <label className={labelClass}>Carpeta de Drive</label>
            <div className="mt-2 flex gap-2">
              <input
                className={`${inputClass} flex-1`}
                placeholder="https://drive.google.com/drive/folders/... (se crea sola si se deja vacío)"
                value={draft.driveFolderUrl}
                onChange={(e) => patch("driveFolderUrl", e.target.value)}
              />
              {draft.origCode && !draft.driveFolderUrl && (
                <button
                  type="button"
                  onClick={crearCarpeta}
                  disabled={creandoCarpeta}
                  className="h-11 shrink-0 border border-[var(--line2)] px-4 text-[12px] font-medium uppercase tracking-[.06em] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {creandoCarpeta ? "Creando…" : "Crear carpeta automáticamente"}
                </button>
              )}
            </div>
            <p className="mt-1.5 text-[11.5px] text-[var(--faint)]">
              {draft.origCode
                ? "Opcional. Si la dejás vacía podés crearla con el botón — queda compartida con el docente y los admins como editores, y con link de solo lectura para los alumnos."
                : "Opcional. Si la dejás vacía, al guardar se crea sola y se comparte con el docente y los admins."}
            </p>
          </div>

          <div>
            <label className={labelClass}>Alumnos asignados</label>
            <div className="mt-2 flex flex-col gap-px bg-[var(--line)]">
              {enrolled.length === 0 && (
                <div className="bg-[var(--surface)] px-4 py-3 text-[13px] text-[var(--faint)]">
                  Nadie asignado todavía.
                </div>
              )}
              {enrolled.map((e) => (
                <div
                  key={e.id}
                  className="flex items-center justify-between bg-[var(--surface)] px-4 py-3 text-[13px]"
                >
                  <span>
                    {e.nombre} · {formatARS(e.cuota)}
                  </span>
                  <button
                    onClick={() => onRemoveStudent(e.id)}
                    className="text-[12px] uppercase tracking-[.06em] text-[var(--danger)] hover:underline"
                  >
                    Quitar
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-col gap-2">
              <div className="flex gap-2">
                <select
                  className={`${inputClass} flex-1`}
                  value={addPick}
                  onChange={(e) => setAddPick(e.target.value)}
                >
                  <option value="">Elegir alumno del pool…</option>
                  {pool.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => {
                    const person = pool.find((p) => p.id === addPick);
                    if (!person || !draft.origCode || !addMotivo.trim()) return;
                    onAssign(person, addMotivo.trim());
                    setAddPick("");
                    setAddMotivo("");
                  }}
                  disabled={!addPick || !draft.origCode || !addMotivo.trim()}
                  className="h-11 shrink-0 border border-[var(--line2)] px-4 text-[12.5px] font-medium uppercase tracking-[.06em] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Asignar
                </button>
              </div>
              <input
                className={inputClass}
                placeholder="Motivo de la asignación manual (ej: beca, cortesía, error de sistema) — obligatorio"
                value={addMotivo}
                onChange={(e) => setAddMotivo(e.target.value)}
              />
            </div>
            {!draft.origCode && (
              <p className="mt-2 text-[12px] text-[var(--faint)]">
                Guardá el curso antes de asignar alumnos.
              </p>
            )}
            {draft.origCode && pool.length === 0 && (
              <p className="mt-2 text-[12px] text-[var(--faint)]">
                No hay alumnos registrados sin asignar a este curso todavía.
              </p>
            )}
          </div>

          <div>
            <label className={labelClass}>Módulos</label>
            {!draft.origCode ? (
              <p className="mt-2 text-[12px] text-[var(--faint)]">
                Guardá el curso antes de cargar módulos.
              </p>
            ) : (
              <>
                <div className="mt-2 flex flex-col gap-px bg-[var(--line)]">
                  {modules.length === 0 && (
                    <div className="bg-[var(--surface)] px-4 py-3 text-[13px] text-[var(--faint)]">
                      Todavía no hay módulos cargados.
                    </div>
                  )}
                  {modules.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center gap-3 bg-[var(--surface)] px-4 py-3 text-[13px]"
                    >
                      <span className="shrink-0 text-[var(--faint)]">#{m.numero}</span>
                      <input
                        className="flex-1 border-0 bg-transparent text-[13px] text-[var(--text)] focus:outline-none"
                        defaultValue={m.titulo}
                        onBlur={(e) => {
                          const value = e.target.value.trim();
                          if (value && value !== m.titulo) onRenameModule(m.id, value);
                        }}
                      />
                      <button
                        onClick={() => onRemoveModule(m.id)}
                        className="shrink-0 text-[12px] uppercase tracking-[.06em] text-[var(--danger)] hover:underline"
                      >
                        Quitar
                      </button>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex gap-2">
                  <input
                    className={`${inputClass} flex-1`}
                    placeholder="Título del nuevo módulo"
                    value={newModuleTitulo}
                    onChange={(e) => setNewModuleTitulo(e.target.value)}
                  />
                  <button
                    onClick={() => {
                      const value = newModuleTitulo.trim();
                      if (!value) return;
                      onAddModule(value);
                      setNewModuleTitulo("");
                    }}
                    disabled={!newModuleTitulo.trim()}
                    className="h-11 shrink-0 border border-[var(--line2)] px-4 text-[12.5px] font-medium uppercase tracking-[.06em] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Agregar
                  </button>
                </div>
              </>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className={labelClass}>Clases en vivo (Zoom)</label>
              {draft.origCode && (
                <button
                  onClick={() => setShowSessionForm((v) => !v)}
                  className="text-[11px] font-medium uppercase tracking-[.06em] text-[var(--accent)] hover:underline"
                >
                  {showSessionForm ? "Cancelar" : "Programar clase"}
                </button>
              )}
            </div>
            {!draft.origCode ? (
              <p className="mt-2 text-[12px] text-[var(--faint)]">
                Guardá el curso antes de agendar clases.
              </p>
            ) : (
              <>
                {showSessionForm && (
                  <div className="mt-2 flex flex-col gap-2 border border-[var(--line2)] bg-[var(--surface2)] p-3">
                    <input
                      value={nuevaSesionTitulo}
                      onChange={(e) => setNuevaSesionTitulo(e.target.value)}
                      placeholder="Título"
                      className={inputClass}
                    />
                    <input
                      type="datetime-local"
                      value={nuevaSesionFecha}
                      onChange={(e) => setNuevaSesionFecha(e.target.value)}
                      className={inputClass}
                    />
                    <input
                      value={nuevaSesionMeetUrl}
                      onChange={(e) => setNuevaSesionMeetUrl(e.target.value)}
                      placeholder="Link manual (opcional — vacío crea la reunión en Zoom sola)"
                      className={inputClass}
                    />
                    <button
                      onClick={agendarSesion}
                      className="h-10 bg-[var(--accent)] text-[12.5px] font-medium uppercase tracking-[.06em] text-[var(--accent-ink)] hover:bg-[var(--accent-600)]"
                    >
                      Agendar
                    </button>
                  </div>
                )}

                <div className="mt-3 flex flex-col gap-px bg-[var(--line)]">
                  {sessions.length === 0 && (
                    <div className="bg-[var(--surface)] px-4 py-3 text-[13px] text-[var(--faint)]">
                      Sin clases agendadas todavía.
                    </div>
                  )}
                  {sessions.map((s) => {
                    if (editingSesionId === s.id) {
                      return (
                        <div key={s.id} className="flex flex-col gap-2 bg-[var(--surface2)] px-4 py-3">
                          <input
                            value={editSesionTitulo}
                            onChange={(e) => setEditSesionTitulo(e.target.value)}
                            placeholder="Título"
                            className={inputClass}
                          />
                          <input
                            type="datetime-local"
                            value={editSesionFecha}
                            onChange={(e) => setEditSesionFecha(e.target.value)}
                            className={inputClass}
                          />
                          <input
                            value={editSesionMeetUrl}
                            onChange={(e) => setEditSesionMeetUrl(e.target.value)}
                            placeholder="Link de la clase"
                            className={inputClass}
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={() => guardarReprogramacionSesion(s.id)}
                              className="h-9 flex-1 bg-[var(--accent)] text-[12px] font-medium uppercase tracking-[.06em] text-[var(--accent-ink)] hover:bg-[var(--accent-600)]"
                            >
                              Guardar
                            </button>
                            <button
                              onClick={() => setEditingSesionId(null)}
                              className="h-9 px-3 text-[12px] text-[var(--faint)] hover:text-[var(--text)]"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      );
                    }

                    const { dia, mes, hora } = sessionParts(s.fecha);
                    return (
                      <div key={s.id} className="flex items-center justify-between gap-3 bg-[var(--surface)] px-4 py-3 text-[13px]">
                        <div className="flex items-center gap-3">
                          <span className="shrink-0 text-[11px] text-[var(--faint)]">
                            {dia} {mes} · {hora}
                          </span>
                          <span>{s.titulo}</span>
                          {s.meetUrl && (
                            <a
                              href={s.meetUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11.5px] text-[var(--accent)] hover:underline"
                            >
                              Link
                            </a>
                          )}
                        </div>
                        <div className="flex shrink-0 gap-3">
                          <button
                            onClick={() => empezarReprogramarSesion(s)}
                            className="text-[11px] font-medium uppercase tracking-[.06em] text-[var(--faint)] hover:text-[var(--accent)]"
                          >
                            Reprogramar
                          </button>
                          <button
                            onClick={() => onCancelSession(s.id)}
                            className="text-[11px] font-medium uppercase tracking-[.06em] text-[var(--faint)] hover:text-[var(--danger)]"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {errores.length > 0 && (
            <ul className="flex flex-col gap-1.5 border-l-[3px] border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-[12.5px] text-[var(--danger)]">
              {errores.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          )}

          <button
            onClick={handleSave}
            disabled={errores.length > 0}
            className={`h-12 text-[13px] font-medium uppercase tracking-[.06em] ${
              errores.length > 0
                ? "cursor-not-allowed bg-[var(--surface2)] text-[var(--faint)]"
                : "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-600)]"
            }`}
          >
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}
