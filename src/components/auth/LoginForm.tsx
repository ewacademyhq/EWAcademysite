"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ROLE_HOME, type Rol } from "@/lib/role-home";
import { HCaptcha, type HCaptchaHandle } from "@/components/auth/HCaptcha";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const captchaRef = useRef<HCaptchaHandle>(null);
  const router = useRouter();
  const searchParams = useSearchParams();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!captchaToken) {
      setError("Completá la verificación antes de ingresar.");
      return;
    }

    setLoading(true);

    const supabase = createClient();
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
      options: { captchaToken },
    });

    captchaRef.current?.reset();
    setCaptchaToken("");

    if (signInError || !data.user) {
      setError("Email o contraseña incorrectos.");
      setLoading(false);
      return;
    }

    const { data: profile } = await supabase
      .from("users")
      .select("rol")
      .eq("id", data.user.id)
      .maybeSingle();

    // "next" es un parámetro de la URL — hallazgo de seguridad (auditoría
    // 2026-12-15): sin validar, un link de phishing con ?next=https://... (o
    // //evil.com) usaba el dominio real de EW Academy para, después de
    // loguear a la víctima, mandarla a cualquier otro sitio.
    const next = searchParams.get("next");
    const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
    const rol = profile?.rol as Rol | undefined;
    const destino = safeNext || (rol ? ROLE_HOME[rol] : "/");

    router.replace(destino);
    router.refresh();
  }

  const inputClass =
    "h-12 w-full border border-[var(--line2)] bg-[var(--surface)] px-4 text-[15px] text-[var(--text)] placeholder:text-[var(--faint)]";

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-[400px] flex-col gap-5">
      <div>
        <label className="text-[11px] font-medium uppercase tracking-[.14em] text-[var(--faint)]">
          Email
        </label>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={`${inputClass} mt-2`}
          placeholder="vos@ejemplo.com"
        />
      </div>

      <div>
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-medium uppercase tracking-[.14em] text-[var(--faint)]">
            Contraseña
          </label>
          <Link
            href="/recuperar-contrasena"
            className="text-[11px] text-[var(--faint)] hover:text-[var(--accent)] hover:underline"
          >
            ¿Olvidaste tu contraseña?
          </Link>
        </div>
        <input
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={`${inputClass} mt-2`}
          placeholder="••••••••"
        />
      </div>

      <HCaptcha ref={captchaRef} onVerify={setCaptchaToken} />

      {error && (
        <p className="border-l-[3px] border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-3 text-[13px] text-[var(--danger)]">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="mt-2 h-12 bg-[var(--accent)] text-[13px] font-medium uppercase tracking-[.06em] text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-600)] disabled:cursor-not-allowed disabled:opacity-70"
      >
        {loading ? "Ingresando…" : "Ingresar"}
      </button>

      <p className="text-center text-[12.5px] text-[var(--faint)]">
        ¿No tenés cuenta todavía?{" "}
        <Link href="/registro" className="text-[var(--accent)] hover:underline">
          Registrate
        </Link>
      </p>
    </form>
  );
}
