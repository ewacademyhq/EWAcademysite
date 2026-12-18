import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { AppShell } from "@/components/shell/AppShell";
import { AdminClient, type AdminTab } from "@/components/admin/AdminClient";
import { getCurrentUser } from "@/lib/auth";
import { getEnrollmentEnabled } from "@/lib/data/siteSettings";
import {
  getAdminCourses,
  getAllEnrollments,
  getReceiptQueue,
  getDocentes,
  getDocentesConCursos,
  getAlumnos,
  getAdminAlumnos,
  getVerticales,
} from "@/lib/data/admin";

const VALID_TABS: AdminTab[] = [
  "kpi",
  "pagos",
  "cursos",
  "propuestas",
  "matriculas",
  "economia",
  "docentes",
  "usuarios",
  "ajustes",
];

export const metadata: Metadata = { title: "Administración", robots: { index: false, follow: false } };

export default async function AdminTabPage({
  params,
}: {
  params: Promise<{ tab: string }>;
}) {
  const { tab } = await params;

  if (!VALID_TABS.includes(tab as AdminTab)) notFound();

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  // Los datasets de abajo los usa el header (siempre visible, puede abrir el
  // editor de cursos o de verticales desde cualquier tab) o varios tabs a la
  // vez, así que se piden siempre. `queue`, `docentesConCursos` y
  // `alumnosAdmin` en cambio los usa un solo tab cada uno — pedirlos en los
  // otros 8 sería trabajo tirado (ver EWA: auditoría de performance).
  const [courses, enrollments, docentes, alumnos, verticales, enrollmentEnabled, queue, docentesConCursos, alumnosAdmin] =
    await Promise.all([
      getAdminCourses(),
      getAllEnrollments(),
      getDocentes(),
      getAlumnos(),
      getVerticales(),
      getEnrollmentEnabled(),
      tab === "pagos" ? getReceiptQueue() : Promise.resolve([]),
      tab === "docentes" ? getDocentesConCursos() : Promise.resolve([]),
      tab === "usuarios" ? getAdminAlumnos() : Promise.resolve([]),
    ]);

  return (
    <AppShell role="admin" defaultCourseCode="">
      <AdminClient
        tab={tab as AdminTab}
        initialCourses={courses}
        initialEnrollments={enrollments}
        initialQueue={queue}
        docentes={docentes}
        docentesConCursos={docentesConCursos}
        alumnos={alumnos}
        alumnosAdmin={alumnosAdmin}
        verticales={verticales}
        adminId={user.id}
        adminNombre={user.nombre}
        initialEnrollmentEnabled={enrollmentEnabled}
      />
    </AppShell>
  );
}
