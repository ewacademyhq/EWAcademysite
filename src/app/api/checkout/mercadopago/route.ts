import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCourseByCode } from "@/lib/data/courses";
import { createPreference, isMercadoPagoConfigured } from "@/lib/mercadopago";
import { todayISO } from "@/lib/date";

/**
 * Arranca la matriculación por Mercado Pago.
 *
 * Sin MERCADOPAGO_ACCESS_TOKEN configurado: activa la matrícula directo
 * (simulado, hasta tener credenciales reales — ver docs/SPEC.md).
 * Con credenciales: crea la matrícula en estado "pendiente" y devuelve el
 * link de Checkout Pro; la activación real la hace el webhook cuando
 * Mercado Pago confirma el pago.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const courseCode = body?.courseCode as string | undefined;

  if (!courseCode) {
    return NextResponse.json({ error: "Falta courseCode" }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const course = await getCourseByCode(courseCode);
  if (!course) {
    return NextResponse.json({ error: "Curso no encontrado" }, { status: 404 });
  }

  // Toda la validación de negocio (curso publicado/vigente, cupo,
  // inscripciones habilitadas) vive ahora en esta función de la base, no
  // acá — hallazgo de seguridad (auditoría 2026-12-15): la policy de INSERT
  // de `enrollments` no validaba nada de esto, así que cualquiera podía
  // crear una matrícula pendiente para cualquier curso llamando directo a
  // la API de Supabase, sin pasar por esta ruta.
  const { data: result, error: rpcError } = await supabase.rpc("crear_matricula_pendiente", {
    p_course_code: courseCode,
    p_medio: "Mercado Pago",
  });

  if (rpcError) {
    return NextResponse.json({ error: rpcError.message }, { status: 409 });
  }

  if (result.yaActiva) {
    return NextResponse.json({ mode: "already-active" });
  }

  const enrollmentId = result.id as number;

  if (!isMercadoPagoConfigured()) {
    // El modo simulado (activar sin pagar) es una muleta para desarrollar
    // en local sin credenciales reales — nunca debe dispararse en un
    // deploy de Vercel. Hallazgo de seguridad (auditoría 2026-12-15):
    // MERCADOPAGO_ACCESS_TOKEN solo está cargado en el entorno Production
    // de Vercel, así que cualquier deploy de Preview (que Vercel crea
    // automáticamente para cada rama/PR, apuntando a la misma base de
    // producción) activaba matrículas gratis para cualquiera con el link.
    // VERCEL_ENV solo existe en deploys de Vercel (production, preview o
    // development vía `vercel dev`) — nunca en `next dev` local.
    if (process.env.VERCEL_ENV) {
      return NextResponse.json(
        { error: "Mercado Pago no está configurado en este entorno." },
        { status: 503 }
      );
    }

    // Activar una matrícula es una acción del "gateway de pago", no del
    // alumno — igual que hace el webhook real, se hace con el cliente de
    // service_role, nunca con la sesión del propio alumno (que solo puede
    // leer/crear su matrícula, no activarla — ver 0002_auth.sql).
    const admin = createAdminClient();
    const { error } = await admin
      .from("enrollments")
      .update({ estado: "activa", ultimo_pago_at: todayISO() })
      .eq("id", enrollmentId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await admin.rpc("increment_course_vendidos", { p_code: courseCode });
    return NextResponse.json({ mode: "simulated" });
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? request.nextUrl.origin;

  try {
    const preference = await createPreference({
      enrollmentId,
      courseCode: course.code,
      precio: course.precio,
      siteUrl,
    });
    return NextResponse.json({ mode: "redirect", url: preference.init_point });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 502 });
  }
}
