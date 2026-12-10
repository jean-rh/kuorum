// Resumen de una oferta para el piloto: apartados, confirmados, tiempos de
// confirmación (de la creación del cobro al webhook), cobros fallidos o en
// revisión y total cobrado. Solo conteos, tiempos y montos: nunca lee
// celulares ni alias.
//
// Uso: npm run piloto:resumen -- <slug>
//
// Solo lee. Usa service_role con las llaves de .env.local.

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const llaveServicio = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !llaveServicio) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local");
  process.exit(1);
}

const slug = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9-]+$/)
  .safeParse(process.argv[2]);
if (!slug.success) {
  console.error("Uso: npm run piloto:resumen -- <slug>");
  process.exit(1);
}

const admin = createClient(url, llaveServicio, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const PAGINA = 1000;
const LOTE_IDS = 200;

// Trae todas las filas, de 1000 en 1000 (límite de la API de Supabase).
async function todas<T>(
  consulta: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await consulta(desde, desde + PAGINA - 1);
    if (error) throw new Error(error.message);
    filas.push(...(data ?? []));
    if (!data || data.length < PAGINA) return filas;
  }
}

function lotes<T>(lista: T[]): T[][] {
  const salida: T[][] = [];
  for (let i = 0; i < lista.length; i += LOTE_IDS) salida.push(lista.slice(i, i + LOTE_IDS));
  return salida;
}

const pesos = (centavos: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(centavos / 100);

const segundos = (s: number) => `${s.toFixed(1)} s`;

async function main() {
  const { data: oferta, error: errorOferta } = await admin
    .from("offers")
    .select("id, slug, name, units")
    .eq("slug", slug.data!)
    .maybeSingle();
  if (errorOferta) throw new Error(errorOferta.message);
  if (!oferta) {
    console.error(`No existe una oferta con el slug "${slug.data}".`);
    process.exit(1);
  }

  type Reservacion = { id: string; status: string; units: number };
  const reservaciones = await todas<Reservacion>((desde, hasta) =>
    admin
      .from("reservations")
      .select("id, status, units")
      .eq("offer_id", oferta.id)
      .order("created_at")
      .range(desde, hasta),
  );

  type Integrante = { id: string };
  const integrantes: Integrante[] = [];
  for (const ids of lotes(reservaciones.map((r) => r.id))) {
    integrantes.push(
      ...(await todas<Integrante>((desde, hasta) =>
        admin.from("members").select("id").in("reservation_id", ids).order("id").range(desde, hasta),
      )),
    );
  }

  type Cobro = {
    status: string;
    amount_cents: number;
    pey_charge_id: string | null;
    created_at: string;
    webhook_at: string | null;
    simulated: boolean;
  };
  const cobros: Cobro[] = [];
  for (const ids of lotes(integrantes.map((m) => m.id))) {
    cobros.push(
      ...(await todas<Cobro>((desde, hasta) =>
        admin
          .from("charges")
          .select("status, amount_cents, pey_charge_id, created_at, webhook_at, simulated")
          .in("member_id", ids)
          .order("id")
          .range(desde, hasta),
      )),
    );
  }

  const porEstado = (estado: string) => reservaciones.filter((r) => r.status === estado);
  const unidades = (lista: Reservacion[]) => lista.reduce((suma, r) => suma + r.units, 0);
  const confirmados = porEstado("confirmado");

  const pagados = cobros.filter((c) => c.status === "pagado");
  const tiempos = pagados
    .filter((c) => c.webhook_at)
    .map((c) => (Date.parse(c.webhook_at!) - Date.parse(c.created_at)) / 1000)
    .filter((s) => Number.isFinite(s) && s >= 0);
  const promedio = tiempos.length ? tiempos.reduce((a, b) => a + b, 0) / tiempos.length : null;
  const maximo = tiempos.length ? Math.max(...tiempos) : null;

  // Igual que el panel: cancelado sin pey_charge_id = pey nunca lo creó.
  const fallidos = cobros.filter((c) => c.status === "cancelado" && !c.pey_charge_id);
  const enRevision = cobros.filter((c) => c.status === "revisar");
  const porDevolver = cobros.filter((c) => c.status === "reembolso_pendiente");
  const simulados = cobros.filter((c) => c.simulated);
  const totalCobrado = pagados.reduce((suma, c) => suma + c.amount_cents, 0);

  const lineas: [string, string][] = [
    ["Oferta", `${oferta.name} (${oferta.slug})`],
    ["Apartados", `${reservaciones.length}`],
    ["  Confirmados", `${confirmados.length} (${unidades(confirmados)} de ${oferta.units} unidades)`],
    ["  Esperando pago", `${porEstado("apartado").length}`],
    ["  Apuntados (Todo o nada)", `${porEstado("comprometido").length}`],
    ["  Vencidos", `${porEstado("vencido").length}`],
    ["  Cancelados", `${porEstado("cancelado").length}`],
    ["Cobros creados", `${cobros.length}${simulados.length ? ` (${simulados.length} simulados)` : ""}`],
    ["  Pagados", `${pagados.length}`],
    ["Confirmación promedio", promedio === null ? "sin datos" : segundos(promedio)],
    ["Confirmación máxima", maximo === null ? "sin datos" : segundos(maximo)],
    ["  Pagos medidos", `${tiempos.length}`],
    ["Cobros fallidos", `${fallidos.length}`],
    ["Cobros en revisión", `${enRevision.length}`],
    ["Cobros por devolver", `${porDevolver.length}`],
    ["Total cobrado", pesos(totalCobrado)],
  ];
  const ancho = Math.max(...lineas.map(([etiqueta]) => etiqueta.length));
  for (const [etiqueta, valor] of lineas) console.log(`${etiqueta.padEnd(ancho)}  ${valor}`);
}

main().catch((error: unknown) => {
  console.error("No se pudo armar el resumen:", error instanceof Error ? error.message : error);
  process.exit(1);
});
