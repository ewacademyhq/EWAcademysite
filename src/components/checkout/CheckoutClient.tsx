"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Course } from "@/lib/types";
import type { CurrentUser } from "@/lib/auth";
import type { ModuleRow } from "@/lib/data/mycourse";
import { formatARS } from "@/lib/format";
import { calcularEdad } from "@/lib/date";
import { VERSION_DOCUMENTOS_LEGALES } from "@/lib/legal";
import { passwordValida, PASSWORD_REQUISITOS_MSG } from "@/lib/password";
import { formatHorarioSemanal } from "@/lib/schedule";
import { cohorteYaEmpezo } from "@/lib/business";
import { Toast } from "@/components/ui/Toast";
import { createClient } from "@/lib/supabase/client";
import { HCaptcha, type HCaptchaHandle } from "@/components/auth/HCaptcha";

type PayMethod = "mp" | "manual";

const INSCRIPCIONES_CERRADAS_MSG =
  "Las inscripciones abren el 1° de diciembre de 2026. ¡Te esperamos!";
const COHORTE_YA_EMPEZO_MSG =
  "Esta fecha ya empezó — elegí otra fecha disponible desde el catálogo.";

export function CheckoutClient({
  course,
  user,
  modules,
  enrollmentEnabled,
}: {
  course: Course;
  user: CurrentUser | null;
  modules: ModuleRow[];
  enrollmentEnabled: boolean;
}) {
  const router = useRouter();
  const [account, setAccount] = useState<{ id: string; nombre: string; email: string } | null>(
    user ? { id: user.id, nombre: user.nombre, email: user.email } : null
  );
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fechaNacimiento, setFechaNacimiento] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [captchaToken, setCaptchaToken] = useState("");
  const captchaRef = useRef<HCaptchaHandle>(null);

  const [pay, setPay] = useState<PayMethod>("mp");
  const [file, setFile] = useState<File | null>(null);
  const [paying, setPaying] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const modalidadLabel = course.modalidad === "cohorte" ? "Cohorte" : "Autogestionado";
  const horario = formatHorarioSemanal(course.diasSemana, course.horaInicio);
  const fechaLabel =
    course.fecha === "Inmediato"
      ? "ingreso inmediato"
      : horario
      ? `inicia ${course.fecha} · clases ${horario}`
      : `inicia ${course.fecha}`;

  const yaEmpezo = cohorteYaEmpezo(course);

  const disabled =
    !enrollmentEnabled ||
    yaEmpezo ||
    paying ||
    confirmed ||
    creatingAccount ||
    (pay === "manual" && !file) ||
    (!account && !acceptedTerms);

  async function handleConfirm() {
    if (disabled) return;
    setPayError(null);

    const cupoRes = await fetch(`/api/checkout/cupo?code=${encodeURIComponent(course.code)}`);
    const cupoData = await cupoRes.json().catch(() => null);
    if (cupoData?.lleno) {
      setPayError("Este curso ya completó su cupo de alumnos.");
      return;
    }

    let currentAccount = account;

    if (!currentAccount) {
      if (!nombre.trim() || !email.trim()) {
        setAccountError("Completá tu nombre y tu email.");
        return;
      }
      if (!passwordValida(password)) {
        setAccountError(PASSWORD_REQUISITOS_MSG);
        return;
      }
      if (!fechaNacimiento) {
        setAccountError("Completá tu fecha de nacimiento.");
        return;
      }
      if (calcularEdad(fechaNacimiento) < 18) {
        setAccountError("Tenés que ser mayor de 18 años para registrarte.");
        return;
      }
      if (!acceptedTerms) {
        setAccountError("Tenés que aceptar los Términos y Condiciones y la Política de Privacidad.");
        return;
      }
      if (!captchaToken) {
        setAccountError("Completá la verificación antes de crear tu cuenta.");
        return;
      }

      setCreatingAccount(true);
      setAccountError(null);

      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { nombre: nombre.trim(), fecha_nacimiento: fechaNacimiento },
          captchaToken,
        },
      });

      captchaRef.current?.reset();
      setCaptchaToken("");

      if (error || !data.user) {
        setCreatingAccount(false);
        setAccountError(
          error?.message.toLowerCase().includes("already registered")
            ? "Ese email ya tiene una cuenta en EW Academy. Iniciá sesión y volvé a matricularte."
            : `No pudimos crear tu cuenta: ${error?.message ?? "error desconocido"}`
        );
        return;
      }

      // Sin este registro el checkbox no prueba nada — si falla, cortamos
      // igual que si hubiera fallado la creación de la cuenta.
      const { error: consentError } = await supabase.from("aceptaciones_legales").insert({
        user_id: data.user.id,
        version: VERSION_DOCUMENTOS_LEGALES,
      });

      setCreatingAccount(false);

      if (consentError) {
        setAccountError(`No se pudo registrar la aceptación de los términos: ${consentError.message}`);
        return;
      }

      currentAccount = { id: data.user.id, nombre: nombre.trim(), email: email.trim() };
      setAccount(currentAccount);

      // No bloqueante (EWA-040): si falla, el alumno igual puede seguir
      // pagando — solo pierde el mail de verificación de esta vez.
      fetch("/api/auth/enviar-verificacion-email", { method: "POST" }).catch(() => {});
    }

    setPaying(true);

    if (pay === "manual") {
      await confirmManual(currentAccount.id);
    } else {
      await confirmMercadoPago();
    }
  }

  async function confirmManual(userId: string) {
    if (!file) return;
    const supabase = createClient();

    const path = `${userId}/${course.code}-${file.lastModified}-${file.size}-${file.name}`;
    const { error: uploadError } = await supabase.storage
      .from("comprobantes")
      .upload(path, file);

    if (uploadError) {
      setPaying(false);
      setPayError(`No se pudo subir el comprobante: ${uploadError.message}`);
      return;
    }

    const { data: existing } = await supabase
      .from("enrollments")
      .select("id, estado")
      .eq("user_id", userId)
      .eq("course_code", course.code)
      .maybeSingle();

    if (existing?.estado === "activa") {
      setPaying(false);
      setPayError("Ya tenés una matrícula activa en este curso.");
      return;
    }

    let enrollmentId = existing?.id as number | undefined;

    if (!enrollmentId) {
      const { data: created, error: enrollError } = await supabase
        .from("enrollments")
        .insert({
          user_id: userId,
          course_code: course.code,
          cuota_congelada: course.precio,
          estado: "pendiente",
          medio: "Transferencia",
        })
        .select("id")
        .single();

      if (enrollError || !created) {
        setPaying(false);
        setPayError(`No se pudo registrar la matrícula: ${enrollError?.message ?? "error desconocido"}`);
        return;
      }
      enrollmentId = created.id;
    }

    const { error: receiptError } = await supabase.from("receipts").insert({
      enrollment_id: enrollmentId,
      archivo_url: path,
      monto: course.precio,
      estado: "pendiente",
    });

    if (receiptError) {
      setPaying(false);
      setPayError(`No se pudo registrar el comprobante: ${receiptError.message}`);
      return;
    }

    finishSuccess("Comprobante enviado. Tu matrícula queda pendiente de aprobación.");
  }

  async function confirmMercadoPago() {
    try {
      const res = await fetch("/api/checkout/mercadopago", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseCode: course.code }),
      });
      const data = await res.json();

      if (!res.ok) {
        setPaying(false);
        setPayError(data.error ?? "No se pudo iniciar el pago.");
        return;
      }

      if (data.mode === "redirect") {
        // Navegación real a Mercado Pago — se va de la página a propósito.
        // eslint-disable-next-line react-hooks/immutability
        window.location.href = data.url;
        return;
      }

      if (data.mode === "already-active") {
        setPaying(false);
        setPayError("Ya tenés una matrícula activa en este curso.");
        return;
      }

      // data.mode === "simulated": sin credenciales de Mercado Pago todavía,
      // la matrícula ya quedó activada del lado del servidor.
      window.setTimeout(() => {
        finishSuccess("¡Matrícula confirmada! Ya tenés acceso a tu curso.");
      }, 900);
    } catch {
      setPaying(false);
      setPayError("No se pudo conectar con Mercado Pago. Probá de nuevo.");
    }
  }

  function finishSuccess(msg: string) {
    setPaying(false);
    setConfirmed(true);
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
    router.refresh();
  }

  const buttonLabel = !enrollmentEnabled
    ? "Inscripciones cerradas"
    : yaEmpezo
    ? "Esta fecha ya empezó"
    : creatingAccount
    ? "Creando tu cuenta…"
    : paying
    ? "Procesando…"
    : confirmed
      ? pay === "mp"
        ? "Matrícula activa"
        : "Comprobante enviado"
      : pay === "mp"
        ? "Pagar con Mercado Pago"
        : "Enviar comprobante";

  return (
    <div className="mx-auto grid max-w-[1080px] grid-cols-1 gap-8 px-8 py-10 lg:grid-cols-[1.3fr_.9fr] lg:items-start">
      <div>
        <h2
          className="font-bold uppercase text-[var(--text)]"
          style={{ fontFamily: "var(--font-humane)", fontSize: "66px", lineHeight: 0.84 }}
        >
          {course.titulo}
        </h2>
        <p className="mt-3 text-[13.5px] uppercase tracking-[.06em] text-[var(--dim)]">
          {course.vertical} · {modalidadLabel} · {fechaLabel}
        </p>

        <p className="mt-5 max-w-[60ch] text-[14.5px] leading-[1.6] text-[var(--dim)]">
          {course.desc}
        </p>

        {modules.length > 0 && (
          <div className="mt-6">
            <div className="text-[11.5px] font-medium uppercase tracking-[.14em] text-[var(--faint)]">
              Qué vas a ver
            </div>
            <div className="mt-3 flex flex-col gap-px bg-[var(--line)]">
              {modules.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center gap-3 bg-[var(--surface)] px-4 py-3 text-[13.5px]"
                >
                  <span className="shrink-0 text-[var(--faint)]">#{m.numero}</span>
                  <span>{m.titulo}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-10 text-[11.5px] font-medium uppercase tracking-[.14em] text-[var(--faint)]">
          Tu cuenta
        </div>

        {account ? (
          <div className="mt-3 border border-[var(--line)] bg-[var(--surface)] px-5 py-4 text-[13.5px]">
            Vas a matricularte como{" "}
            <strong className="font-medium text-[var(--text)]">{account.nombre}</strong> ·{" "}
            {account.email}
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            <input
              type="text"
              placeholder="Nombre y apellido"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              disabled={confirmed}
              className="h-12 w-full border border-[var(--line2)] bg-[var(--surface)] px-4 text-[14.5px] placeholder:text-[var(--faint)]"
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={confirmed}
                className="h-12 w-full border border-[var(--line2)] bg-[var(--surface)] px-4 text-[14.5px] placeholder:text-[var(--faint)]"
              />
              <input
                type="password"
                placeholder="Contraseña (mín. 8, con mayúscula, minúscula y carácter especial)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={confirmed}
                className="h-12 w-full border border-[var(--line2)] bg-[var(--surface)] px-4 text-[14.5px] placeholder:text-[var(--faint)]"
              />
            </div>
            <p className="text-[12px] leading-[1.5] text-[var(--faint)]">{PASSWORD_REQUISITOS_MSG}</p>
            <div>
              <label className="text-[12px] uppercase tracking-[.06em] text-[var(--faint)]">
                Fecha de nacimiento
              </label>
              <input
                type="date"
                value={fechaNacimiento}
                onChange={(e) => setFechaNacimiento(e.target.value)}
                disabled={confirmed}
                className="mt-1.5 h-12 w-full border border-[var(--line2)] bg-[var(--surface)] px-4 text-[14.5px] text-[var(--text)]"
              />
              <p className="mt-1.5 text-[12px] leading-[1.5] text-[var(--faint)]">
                Academia EW es solo para mayores de 18 años — la usamos para verificarlo.
              </p>
            </div>
            <p className="text-[12px] leading-[1.5] text-[var(--faint)]">
              Con esto creamos tu cuenta de alumno. Si ya tenés una,{" "}
              <a href="/login" className="text-[var(--accent)] hover:underline">
                iniciá sesión
              </a>{" "}
              antes de matricularte.
            </p>
            <HCaptcha ref={captchaRef} onVerify={setCaptchaToken} />
            <label className="flex items-start gap-2.5 text-[13px] leading-[1.5] text-[var(--dim)]">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                disabled={confirmed}
                className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-[var(--accent)]"
              />
              <span>
                Acepto los{" "}
                <a
                  href="/terminos"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--accent)] hover:underline"
                >
                  Términos y Condiciones
                </a>{" "}
                y la{" "}
                <a
                  href="/privacidad"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--accent)] hover:underline"
                >
                  Política de Privacidad
                </a>
                .
              </span>
            </label>
            {accountError && (
              <p className="border-l-[3px] border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-[13px] text-[var(--danger)]">
                {accountError}
              </p>
            )}
          </div>
        )}

        <div className="mt-10 text-[11.5px] font-medium uppercase tracking-[.14em] text-[var(--faint)]">
          Medio de pago
        </div>

        <div className="mt-3 flex flex-col gap-px bg-[var(--line)]">
          <button
            type="button"
            onClick={() => setPay("mp")}
            disabled={confirmed}
            className={`flex items-start gap-4 border-l-[3px] px-5 py-5 text-left transition-colors disabled:cursor-not-allowed ${
              pay === "mp"
                ? "border-l-[var(--accent)] bg-[var(--accent-soft)]"
                : "border-l-transparent bg-[var(--surface)] hover:bg-[var(--surface2)]"
            }`}
          >
            <RadioSquare active={pay === "mp"} />
            <span className="flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[15px] font-medium">Mercado Pago</span>
                <span className="bg-[var(--accent)] px-2 py-0.5 text-[10.5px] font-medium uppercase tracking-[.1em] text-[var(--accent-ink)]">
                  Recomendado
                </span>
              </span>
              <span className="mt-1 block text-[13.5px] leading-[1.5] text-[var(--dim)]">
                Pago único. Acceso inmediato a todo el curso.
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => setPay("manual")}
            disabled={confirmed}
            className={`flex items-start gap-4 border-l-[3px] px-5 py-5 text-left transition-colors disabled:cursor-not-allowed ${
              pay === "manual"
                ? "border-l-[var(--accent)] bg-[var(--accent-soft)]"
                : "border-l-transparent bg-[var(--surface)] hover:bg-[var(--surface2)]"
            }`}
          >
            <RadioSquare active={pay === "manual"} />
            <span className="flex-1">
              <span className="text-[15px] font-medium">
                Transferencia con comprobante
              </span>
              <span className="mt-1 block text-[13.5px] leading-[1.5] text-[var(--dim)]">
                Subís el comprobante y un administrador lo aprueba. Tu
                matrícula queda <em className="not-italic text-[var(--text)]">pendiente de aprobación</em>{" "}
                hasta entonces.
              </span>
            </span>
          </button>
        </div>

        {pay === "manual" && (
          <div style={{ animation: "slideUp .28s ease" }}>
            <div className="mt-4 flex items-center justify-between gap-4 border border-dashed border-[var(--line2)] px-5 py-5">
              <div>
                <div className="text-[13.5px] text-[var(--text)]">
                  {file ? file.name : "Ningún archivo seleccionado"}
                </div>
                <div className="mt-1 text-[11.5px] uppercase tracking-[.08em] text-[var(--faint)]">
                  PDF, JPG o PNG · hasta 5 MB
                </div>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              <button
                type="button"
                disabled={confirmed}
                onClick={() => fileInputRef.current?.click()}
                className="h-9 shrink-0 border border-[var(--line2)] px-4 text-[12px] font-medium uppercase tracking-[.06em] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed"
              >
                {file ? "Cambiar" : "Elegir archivo"}
              </button>
            </div>

            <div className="mt-4 border-l-[3px] border-[var(--accent)] bg-[var(--accent-soft)] px-5 py-4 text-[13.5px] leading-[1.5] text-[var(--dim)]">
              La aprobación puede demorar hasta 24 h hábiles. Vas a recibir un
              aviso y el acceso se abre solo.
            </div>
          </div>
        )}
      </div>

      <aside className="lg:sticky lg:top-24">
        <div className="border border-[var(--line)] bg-[var(--surface)] p-6">
          <div className="text-[11.5px] font-medium uppercase tracking-[.14em] text-[var(--faint)]">
            Resumen
          </div>

          <div className="mt-4 flex flex-col gap-3 text-[14px]">
            <div className="flex items-center justify-between">
              <span className="text-[var(--dim)]">Precio del curso</span>
              <span>{formatARS(course.precio)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--dim)]">Matrícula</span>
              <span className="text-[var(--good)]">Sin cargo</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--dim)]">Duración</span>
              <span>{course.duracion}</span>
            </div>
          </div>

          <div className="my-6 border-t-2 border-[var(--line)]" />

          <div className="text-[11.5px] font-medium uppercase tracking-[.14em] text-[var(--faint)]">
            A pagar hoy
          </div>
          <div
            className="mt-2 font-bold text-[var(--text)]"
            style={{ fontFamily: "var(--font-humane)", fontSize: "52px", lineHeight: 0.8 }}
          >
            {formatARS(course.precio)}
          </div>

          <p className="mt-4 text-[13px] leading-[1.5] text-[var(--dim)]">
            Pago único — no hay cuotas ni vencimientos.
          </p>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={disabled}
            title={!enrollmentEnabled ? INSCRIPCIONES_CERRADAS_MSG : yaEmpezo ? COHORTE_YA_EMPEZO_MSG : undefined}
            className={`mt-6 flex h-12 w-full items-center px-5 text-[13px] font-medium uppercase tracking-[.06em] transition-colors ${
              disabled
                ? "cursor-not-allowed bg-[var(--surface2)] text-[var(--faint)] opacity-70"
                : "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-600)]"
            }`}
          >
            {buttonLabel}
          </button>

          {!enrollmentEnabled && (
            <p className="mt-3 text-[12px] leading-[1.5] text-[var(--faint)]">
              {INSCRIPCIONES_CERRADAS_MSG}
            </p>
          )}

          {enrollmentEnabled && yaEmpezo && (
            <p className="mt-3 text-[12px] leading-[1.5] text-[var(--faint)]">
              {COHORTE_YA_EMPEZO_MSG}
            </p>
          )}

          {payError && (
            <p className="mt-3 border-l-[3px] border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-[13px] text-[var(--danger)]">
              {payError}
            </p>
          )}

          <p className="mt-4 text-[12px] leading-[1.5] text-[var(--faint)]">
            Si después querés dar de baja el curso, podés informarlo desde tu
            panel con 30 días de aviso.
          </p>
        </div>
      </aside>

      <Toast message={toast} />
    </div>
  );
}

function RadioSquare({ active }: { active: boolean }) {
  return (
    <span
      className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center border-2 ${
        active ? "border-[var(--accent)]" : "border-[var(--line2)]"
      }`}
    >
      {active && <span className="h-2 w-2 bg-[var(--accent)]" />}
    </span>
  );
}
