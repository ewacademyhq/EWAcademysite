"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navFor, ROLE_LABEL, type Role } from "@/lib/nav";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

function initials(nombre: string): string {
  return nombre
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export function Sidebar({
  role,
  defaultCourseCode,
  nombre,
  onNavigate,
}: {
  role: Role;
  defaultCourseCode: string;
  nombre: string;
  /** Fase 8: cierra el drawer mobile al navegar — no-op en desktop. */
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const items = navFor(role, defaultCourseCode);

  return (
    <aside className="flex h-full w-full flex-col border-r-2 border-[var(--line)] bg-[var(--bg2)] md:sticky md:top-0 md:h-screen">
      <div className="px-6 pt-8 pb-6">
        <Link href="/" onClick={onNavigate} className="inline-flex items-center gap-2.5 transition-opacity hover:opacity-75">
          <span
            className="flex h-[34px] w-[34px] items-center justify-center bg-[var(--accent)] text-[15px] font-bold text-[var(--accent-ink)]"
            style={{ clipPath: "polygon(14% 0, 100% 0, 86% 100%, 0 100%)" }}
          >
            EW
          </span>
          <span className="text-[15px] font-medium uppercase tracking-[.14em]">
            Academy
          </span>
        </Link>
        <div className="mt-6 text-[10.5px] font-medium uppercase tracking-[.2em] text-[var(--faint)]">
          {ROLE_LABEL[role]}
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-1 px-3">
        {items.map((item) => {
          const active = item.isActive(pathname);
          const className = `border-l-[3px] px-3.5 py-2.5 text-[13.5px] transition-colors ${
            active
              ? "border-l-[var(--accent)] bg-[var(--surface2)] text-[var(--text)]"
              : "border-l-transparent text-[var(--dim)] hover:text-[var(--text)]"
          }`;
          // Los ítems con ancla (#...) apuntan a una sección dentro de otra
          // página, no a una ruta nueva — next/link solo hace scroll al
          // hash cuando la navegación cambia de página real; si ya estás en
          // esa misma página (ej: "Pagos" desde /panel), con next/link no
          // pasa nada. Un <a> normal sí dispara el scroll nativo del
          // navegador en los dos casos.
          if (item.href.includes("#")) {
            return (
              <a key={item.label} href={item.href} onClick={onNavigate} className={className}>
                {item.label}
              </a>
            );
          }
          return (
            <Link key={item.label} href={item.href} onClick={onNavigate} className={className}>
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="flex items-center gap-3 border-t border-[var(--line)] px-6 py-5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center border border-[var(--line2)] text-[11px] font-medium">
          {initials(nombre)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium">{nombre}</div>
          <div className="text-[11.5px] text-[var(--faint)]">{ROLE_LABEL[role]}</div>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <ThemeToggle />
          <LogoutButton />
        </div>
      </div>
    </aside>
  );
}
