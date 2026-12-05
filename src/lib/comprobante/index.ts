import "server-only";

import QRCode from "qrcode";
import { z } from "zod";
import { absoluta } from "@/lib/sitio";
import { createAdminClient } from "@/lib/supabase/admin";

// Comprobante verificable: el QR del comprobante "¡Ya quedaste!" abre
// /c/[codigo], donde codigo es charges.comprobante_code (64 hex aleatorios,
// supabase/migrations/0017_comprobante.sql), nunca el folio.

export const esquemaCodigoComprobante = z.string().regex(/^[0-9a-f]{64}$/);

export type QrComprobante = { url: string; tamano: number; trazo: string };

// Código del cobro pagado, leído aparte para que si la columna todavía no
// existe (migración sin correr) el comprobante se muestre igual, sin QR.
export async function codigoComprobante(numRef: string): Promise<string | null> {
  const { data, error } = await createAdminClient()
    .from("charges")
    .select("comprobante_code")
    .eq("num_ref", numRef)
    .eq("status", "pagado")
    .maybeSingle<{ comprobante_code: string }>();
  if (error) {
    console.error("[comprobante] No se pudo leer el código", error.code, error.message);
    return null;
  }
  const codigo = esquemaCodigoComprobante.safeParse(data?.comprobante_code);
  return codigo.success ? codigo.data : null;
}

// QR del enlace a /c/[codigo] como un solo trazo SVG (un cuadrito por módulo
// oscuro), con 4 módulos de margen blanco para que cualquier cámara lo lea.
export async function qrComprobante(numRef: string | null | undefined): Promise<QrComprobante | null> {
  if (!numRef) return null;
  const codigo = await codigoComprobante(numRef);
  if (!codigo) return null;

  // URL fija del sitio (SITIO_URL o el dominio de producción de Vercel), nunca
  // la de los encabezados de la petición: el QR siempre apunta a Kuorum.
  const url = absoluta(`/c/${codigo}`);
  const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });
  const margen = 4;
  let trazo = "";
  for (let fila = 0; fila < modules.size; fila++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(fila, col)) trazo += `M${col + margen} ${fila + margen}h1v1h-1z`;
    }
  }
  return { url, tamano: modules.size + margen * 2, trazo };
}

export type Comprobante =
  | { valido: false }
  | { valido: true; oferta: string; slug: string; alias: string; equipo: string | null; pagadoEl: string; estado: string };

type Fila = {
  status: string;
  paid_at: string | null;
  member: {
    alias: string;
    payment_status: string;
    reservation: { status: string; kind: string; team_name: string | null; offer: { name: string; slug: string } | null } | null;
  } | null;
};

// Solo lo que /c/ puede mostrar: oferta, alias, equipo, fecha de pago y estado.
// Nada de celulares ni montos. Válido solo si el cobro está pagado, el
// integrante sigue pagado (no quedó por devolver) y el apartado está confirmado.
export async function leerComprobante(codigo: string): Promise<Comprobante> {
  const { data, error } = await createAdminClient()
    .from("charges")
    .select(
      "status, paid_at, member:members!charges_member_id_fkey(alias, payment_status, reservation:reservations(status, kind, team_name, offer:offers(name, slug)))",
    )
    .eq("comprobante_code", codigo)
    .maybeSingle<Fila>();
  if (error) {
    console.error("[comprobante] No se pudo leer el comprobante", error.code, error.message);
    return { valido: false };
  }

  const integrante = data?.member;
  const reservacion = integrante?.reservation;
  if (
    !data ||
    data.status !== "pagado" ||
    !data.paid_at ||
    integrante?.payment_status !== "pagado" ||
    reservacion?.status !== "confirmado" ||
    !reservacion.offer
  ) {
    return { valido: false };
  }

  return {
    valido: true,
    oferta: reservacion.offer.name,
    slug: reservacion.offer.slug,
    alias: integrante.alias,
    equipo: reservacion.kind === "grupo" ? reservacion.team_name : null,
    pagadoEl: data.paid_at,
    estado: reservacion.kind === "grupo" ? "Equipo confirmado" : "Lugar confirmado",
  };
}
