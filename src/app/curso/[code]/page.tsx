import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth";
import { getCourseByCode, getUpcomingSession } from "@/lib/data/courses";
import { getMyEnrollment, getCourseModules, getMyModuleProgress } from "@/lib/data/mycourse";
import { AppShell } from "@/components/shell/AppShell";
import { CursoClient } from "@/components/curso/CursoClient";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const course = await getCourseByCode(code.toUpperCase());
  return { title: course?.titulo ?? "Curso", robots: { index: false, follow: false } };
}

export default async function CursoPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const upperCode = code.toUpperCase();

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [course, enrollment] = await Promise.all([
    getCourseByCode(upperCode),
    getMyEnrollment(user.id, upperCode, user.nombre),
  ]);

  if (!course || !enrollment) notFound();

  // La matrícula existe pero todavía no se acreditó el pago — no es el
  // gate de acceso real (eso haría que cualquiera entre a un curso con
  // una matrícula "pendiente" apenas arranca el checkout, sin pagar).
  if (enrollment.estado === "pendiente") {
    return (
      <AppShell role="alumno" defaultCourseCode={upperCode}>
        <div className="mx-auto max-w-lg px-6 py-20 text-center">
          <div className="border border-[var(--line)] bg-[var(--surface)] p-8">
            <h1 className="text-lg font-medium">Tu pago todavía no se acreditó</h1>
            <p className="mt-3 text-[13px] leading-[1.6] text-[var(--dim)]">
              En cuanto Mercado Pago confirme tu pago vas a tener acceso completo a {course.titulo}.
              Si ya pagaste y pasaron varios minutos, escribinos.
            </p>
            <Link
              href="/panel"
              className="mt-6 inline-flex h-11 items-center bg-[var(--accent)] px-5 text-[13px] font-medium uppercase tracking-[.06em] text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-600)]"
            >
              Volver al panel
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  const [modules, progress, nextSession] = await Promise.all([
    getCourseModules(upperCode),
    getMyModuleProgress(enrollment.id),
    getUpcomingSession(upperCode),
  ]);

  return (
    <AppShell role="alumno" defaultCourseCode={upperCode}>
      <CursoClient
        course={course}
        enrollment={enrollment}
        modules={modules}
        progress={progress}
        nextSession={nextSession}
      />
    </AppShell>
  );
}
