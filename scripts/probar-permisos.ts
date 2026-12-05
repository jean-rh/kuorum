// Prueba lo que puede hacer cualquier persona con la llave pública (anon) y sin sesión.
// Todo debe fallar o devolver vacío, salvo el control de las columnas públicas
// de las ofertas. No usa la llave service_role.
// Uso: npx tsx scripts/probar-permisos.ts

import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const llavePublica = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !llavePublica) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY en .env.local");
  process.exit(1);
}

const supabase = createClient(url, llavePublica, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Resultado = { prueba: string; ok: boolean; detalle: string };
const resultados: Resultado[] = [];

type Respuesta = { data: unknown; error: { code?: string; message: string } | null };

function describirError(error: { code?: string; message: string }) {
  return `${error.code ?? "sin código"}: ${error.message}`;
}

// Lectura: pasa si hay error o si no regresa ninguna fila.
async function lecturaBloqueada(prueba: string, consulta: PromiseLike<Respuesta>) {
  const { data, error } = await consulta;
  if (error) return resultados.push({ prueba, ok: true, detalle: `rechazado (${describirError(error)})` });
  const filas = Array.isArray(data) ? data.length : 0;
  resultados.push({
    prueba,
    ok: filas === 0,
    detalle: filas === 0 ? "vacío (0 filas)" : `¡EXPUESTO! regresó ${filas} fila(s)`,
  });
}

// Escritura: pasa solo si Postgres la rechaza por permisos o RLS (42501), o si no tocó ninguna fila.
async function escrituraBloqueada(prueba: string, consulta: PromiseLike<Respuesta>) {
  const { data, error } = await consulta;
  if (error) {
    const porPermisos = error.code === "42501";
    return resultados.push({
      prueba,
      ok: porPermisos,
      detalle: porPermisos
        ? `rechazado (${describirError(error)})`
        : `falló, pero no por permisos (${describirError(error)}): revisar`,
    });
  }
  const filas = Array.isArray(data) ? data.length : 0;
  resultados.push({
    prueba,
    ok: filas === 0,
    detalle: filas === 0 ? "sin efecto (0 filas)" : `¡ESCRIBIÓ! ${filas} fila(s)`,
  });
}

async function main() {
  // Lo que se pidió.
  await lecturaBloqueada("Leer members", supabase.from("members").select("*"));
  await lecturaBloqueada("Leer charges", supabase.from("charges").select("*"));
  await lecturaBloqueada("Leer webhook_events", supabase.from("webhook_events").select("*"));
  await escrituraBloqueada(
    "Crear una oferta",
    supabase
      .from("offers")
      .insert({
        owner_id: randomUUID(),
        type: "evento",
        slug: `prueba-permisos-${Date.now()}`,
        name: "Prueba de permisos",
        deadline: new Date(Date.now() + 86_400_000).toISOString(),
        unit_price_cents: 100,
        units: 1,
        published: true,
      })
      .select("id"),
  );

  // Extras de solo lectura: lo demás que anon tampoco debería ver.
  await lecturaBloqueada("Leer reservations", supabase.from("reservations").select("*"));
  await lecturaBloqueada("Leer ofertas NO publicadas", supabase.from("offers").select("id").eq("published", false));

  // Columnas privadas de las ofertas publicadas (0026_columnas_publicas.sql).
  await lecturaBloqueada("Leer owner_id de las publicadas", supabase.from("offers").select("owner_id").eq("published", true).limit(1));
  await lecturaBloqueada(
    "Leer términos y created_at de las publicadas",
    supabase.from("offers").select("terminos_version, terminos_aceptados_en, created_at").eq("published", true).limit(1),
  );
  await lecturaBloqueada("Leer todas las columnas (select *)", supabase.from("offers").select("*").eq("published", true).limit(1));

  // Control: lo que sí debe poder leer, igual que /o/[slug], su imagen OG y el
  // sitemap (columnas de src/lib/ofertas/publica.ts y src/app/sitemap.ts).
  const publicas = await supabase
    .from("offers")
    .select(
      "id, slug, type, name, description, deadline, unit_price_cents, units, group_size, min_units, max_per_person, payment_window_minutes, quorum_payment_minutes, quorum_reached_at, event_starts_at, event_ends_at, location_type, venue_name, venue_address, online_platform, tier1_units, tier1_price_cents, tier2_units, tier2_price_cents, cierre_cobrado_at, precio_cierre_cents, updated_at",
    )
    .eq("published", true)
    .limit(1);
  resultados.push({
    prueba: "Control: leer las columnas públicas",
    ok: !publicas.error,
    detalle: publicas.error ? `¡BLOQUEADO! ${describirError(publicas.error)}` : `ok (${publicas.data.length} fila(s))`,
  });

  // Funciones del panel (0016_panel.sql): sin sesión, rechazadas o vacías.
  const ofertaCualquiera = randomUUID();
  await lecturaBloqueada("Panel: mis_ofertas_resumen", supabase.rpc("mis_ofertas_resumen"));
  await lecturaBloqueada("Panel: mis_apartados", supabase.rpc("mis_apartados", { p_offer_id: ofertaCualquiera }));
  await lecturaBloqueada("Panel: mis_metricas_oferta", supabase.rpc("mis_metricas_oferta", { p_offer_id: ofertaCualquiera }));
  await lecturaBloqueada("Panel: mis_comprobantes", supabase.rpc("mis_comprobantes", { p_offer_id: ofertaCualquiera }));
  await lecturaBloqueada("Panel: exportar_apartados", supabase.rpc("exportar_apartados", { p_offer_id: ofertaCualquiera }));
  await lecturaBloqueada("Panel: mis_pagos_por_atender", supabase.rpc("mis_pagos_por_atender"));
  await lecturaBloqueada("Panel: mis_alertas", supabase.rpc("mis_alertas"));
  await escrituraBloqueada("Panel: resolver_pago", supabase.rpc("resolver_pago", { p_num_ref: "1" }));
  // Check-in en la entrada (0031_entrada.sql).
  await lecturaBloqueada("Entrada: mis_entradas", supabase.rpc("mis_entradas", { p_offer_id: ofertaCualquiera }));
  await escrituraBloqueada(
    "Entrada: registrar_entrada",
    supabase.rpc("registrar_entrada", { p_offer_id: ofertaCualquiera, p_num_ref: "1" }),
  );
  // Lista de espera (0032_lista_espera.sql): la tabla y sus funciones solo son del servidor.
  await lecturaBloqueada("Leer waitlist", supabase.from("waitlist").select("*"));
  await lecturaBloqueada("Espera: mis_lista_espera", supabase.rpc("mis_lista_espera", { p_offer_id: ofertaCualquiera }));
  await lecturaBloqueada("Espera: estado_lista_espera", supabase.rpc("estado_lista_espera", { p_token: "0".repeat(64) }));
  await escrituraBloqueada(
    "Espera: unirse_lista_espera",
    supabase.rpc("unirse_lista_espera", { p_offer_id: ofertaCualquiera, p_alias: "Prueba", p_phone: "5500000000" }),
  );
  await escrituraBloqueada("Espera: promover_lista_espera", supabase.rpc("promover_lista_espera", { p_offer_id: ofertaCualquiera }));

  const ancho = Math.max(...resultados.map((r) => r.prueba.length));
  console.log("\nPermisos con la llave pública y sin sesión\n");
  for (const r of resultados) console.log(`${r.ok ? "✔" : "✘"} ${r.prueba.padEnd(ancho)}  ${r.detalle}`);

  const fallidas = resultados.filter((r) => !r.ok).length;
  console.log(
    fallidas === 0
      ? `\nTodo bloqueado: ${resultados.length} de ${resultados.length} pruebas pasaron.`
      : `\n${fallidas} prueba(s) NO pasaron. Revisa los GRANT y las políticas RLS.`,
  );
  process.exit(fallidas === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
