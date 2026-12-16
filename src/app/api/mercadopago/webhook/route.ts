import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPayment } from "@/lib/mercadopago";

async function handlePaymentId(paymentId: string | null) {
  if (!paymentId) return NextResponse.json({ ok: true });

  try {
    const payment = await getPayment(paymentId);
    if (payment.status !== "approved" || !payment.external_reference) {
      return NextResponse.json({ ok: true });
    }

    const enrollmentId = Number(payment.external_reference);
    const supabase = createAdminClient();

    // Mercado Pago manda esta notificación más de una vez para el mismo pago
    // (reintentos, o un aviso por creación y otro por actualización). Todo
    // el tramo crítico (chequear si ya está acreditado, reactivar la
    // matrícula, sumar `vendidos`, registrar el pago) vive en una sola
    // función con un advisory lock por matrícula — hallazgo de seguridad
    // (auditoría 2026-12-15): hacer esos pasos por separado desde acá dejaba
    // una ventana para que dos avisos casi simultáneos del mismo pago
    // duplicaran el pago y el conteo de `vendidos`.
    const { data: result, error: rpcError } = await supabase.rpc("registrar_pago_mercadopago", {
      p_enrollment_id: enrollmentId,
      p_monto: payment.transaction_amount,
    });

    if (rpcError) {
      // enforce_estado_transition rechazó la transición (p.ej. un pago
      // repetido sobre una matrícula que ya quedó "finalizada" — el trigger
      // no permite finalizada→activa). No hay que registrar el pago como
      // "acreditado" ni sumar vendidos si la matrícula en sí no se reactivó:
      // dejaría una venta acreditada sin que el estado real cambie.
      console.error(
        `Webhook MP: no se pudo reactivar enrollment ${enrollmentId} tras pago aprobado — ${rpcError.message}`
      );
    } else if (!result.enrollmentFound) {
      console.error(`Webhook MP: enrollment ${enrollmentId} no existe`);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Error procesando webhook de Mercado Pago:", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

// Mercado Pago manda la notificación real por POST...
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const paymentId =
    body?.data?.id ?? request.nextUrl.searchParams.get("id") ?? null;
  return handlePaymentId(paymentId ? String(paymentId) : null);
}

// ...pero a veces valida la URL del webhook con un GET simple.
export async function GET(request: NextRequest) {
  const paymentId = request.nextUrl.searchParams.get("id");
  return handlePaymentId(paymentId);
}
