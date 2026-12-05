// Crea o actualiza las ofertas de demostración de Kuorum a nombre de un
// organizador. Se puede correr las veces que quieras: busca cada oferta por su
// slug y la actualiza en lugar de duplicarla. No crea apartados, compromisos
// ni pagos.
//
// Las demos son públicas y varias personas las prueban a la vez: llevan
// inventario de sobra y un máximo por persona (0019_cantidad.sql) para que
// nadie las agote con "¿Cuántos?". Nunca se prueba sobre ellas (ver CLAUDE.md).
//
// Uso: npm run demos -- tucorreo@ejemplo.com
//
// El correo debe ser de alguien que ya entró al panel al menos una vez (así
// existe su usuario). Lee las llaves de .env.local y usa service_role.

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const llaveServicio = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !llaveServicio) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local");
  process.exit(1);
}

const correo = z.email().safeParse(process.argv[2]?.trim().toLowerCase());
if (!correo.success) {
  console.error("Uso: npm run demos -- tucorreo@ejemplo.com");
  process.exit(1);
}

const admin = createClient(url, llaveServicio, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const INTRO = "Oferta de demostración de Kuorum.";
// Hora del centro de México (UTC-6, sin horario de verano).
const CIERRE_DEMOS = "2027-06-30T23:59:00-06:00";

type Demo = {
  slug: string;
  type: "evento" | "producto" | "preventa";
  name: string;
  description: string;
  unit_price_cents: number;
  units: number;
  group_size: number;
  min_units: number | null;
  // Solo con 1 persona por equipo. null = sin límite.
  max_per_person: number | null;
  quorum_payment_minutes?: number;
  payment_window_minutes: number;
  deadline: string;
  // Solo eventos (0021_fecha_lugar.sql).
  event_starts_at?: string | null;
  event_ends_at?: string | null;
  location_type?: "presencial" | "en_linea" | null;
  venue_name?: string | null;
  venue_address?: string | null;
  online_platform?: string | null;
};

const DEMOS: Demo[] = [
  {
    slug: "demo-evento",
    type: "evento",
    name: "Clase abierta de demostración",
    description: `${INTRO} Aparta tu lugar y paga $1 con CoDi desde la app de tu banco.`,
    unit_price_cents: 100,
    units: 100,
    group_size: 1,
    min_units: null,
    max_per_person: 2,
    payment_window_minutes: 15,
    deadline: CIERRE_DEMOS,
    // En línea: sin link para entrar, solo la plataforma.
    event_starts_at: "2027-07-03T10:00:00-06:00",
    event_ends_at: "2027-07-03T12:00:00-06:00",
    location_type: "en_linea",
    venue_name: null,
    venue_address: null,
    online_platform: "Zoom",
  },
  {
    slug: "demo-equipos",
    type: "evento",
    name: "Fútbol 7 · Liga de demostración",
    description: `${INTRO} El capitán aparta para su equipo de 7 y cada quien paga su parte desde su celular.`,
    unit_price_cents: 100,
    units: 30,
    group_size: 7,
    min_units: null,
    max_per_person: null,
    payment_window_minutes: 30,
    deadline: CIERRE_DEMOS,
    event_starts_at: "2027-07-04T09:00:00-06:00",
    event_ends_at: null,
    location_type: "presencial",
    venue_name: "Cancha de demostración",
    venue_address: "Coyoacán, Ciudad de México",
    online_platform: null,
  },
  {
    slug: "demo-preventa",
    type: "preventa",
    name: "Preventa de brownies · demo",
    description: `${INTRO} Todo o nada: solo se cobra si se juntan 10 pedidos antes del 20 de diciembre.`,
    unit_price_cents: 100,
    units: 100,
    group_size: 1,
    min_units: 10,
    max_per_person: 2,
    quorum_payment_minutes: 60,
    payment_window_minutes: 15,
    deadline: "2026-12-20T23:59:00-06:00",
  },
  {
    slug: "demo-producto",
    type: "producto",
    name: "Pieza de Marketplace · demo",
    description: `${INTRO} Apártamela 15 minutos: te la guardamos mientras pagas $1 con CoDi desde la app de tu banco.`,
    unit_price_cents: 100,
    units: 50,
    group_size: 1,
    min_units: null,
    max_per_person: 2,
    payment_window_minutes: 15,
    deadline: CIERRE_DEMOS,
  },
];

async function buscarUsuario(email: string) {
  for (let pagina = 1; ; pagina++) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: 200 });
    if (error) throw new Error(`No se pudieron leer los usuarios: ${error.message}`);
    const usuario = data.users.find((u) => u.email?.toLowerCase() === email);
    if (usuario) return usuario;
    if (data.users.length < 200) return null;
  }
}

async function main() {
  const usuario = await buscarUsuario(correo.data!);
  if (!usuario) {
    console.error(`No hay ningún organizador con el correo ${correo.data}. Entra una vez al panel con ese correo y vuelve a correr el comando.`);
    process.exit(1);
  }

  for (const demo of DEMOS) {
    const datos = { ...demo, owner_id: usuario.id, published: true };
    const { data: existente, error: eLeer } = await admin
      .from("offers")
      .select("id, owner_id")
      .eq("slug", demo.slug)
      .maybeSingle();
    if (eLeer) throw new Error(`${demo.slug}: ${eLeer.message}`);

    if (existente && existente.owner_id !== usuario.id) {
      console.error(`✘ ${demo.slug}: ya existe y es de otro organizador; no la toco.`);
      continue;
    }

    const { error } = existente
      ? await admin.from("offers").update(datos).eq("id", existente.id)
      : await admin.from("offers").insert(datos);
    if (error) {
      console.error(`✘ ${demo.slug}: ${error.message}`);
      continue;
    }
    console.log(`✔ ${demo.slug} ${existente ? "actualizada" : "creada"}: /o/${demo.slug}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
