import "server-only";

import type { EquipoPublico, EstadoPlaza, PlazaPublica } from "@/lib/apartados/estado";

// Arma la barra del quórum a partir de las filas de la base. Lo que sale de
// aquí puede llegar al navegador: solo iniciales, estados, conteos y el alias
// de quien cubre una plaza ("Yo te cubro"). Nunca celulares.

type IntegranteFila = {
  id: string;
  alias: string;
  // null: plaza libre que alguien cubrió (0013_cubrir.sql).
  phone: string | null;
  payment_status: string;
  is_captain: boolean;
  created_at: string;
  payer_member_id: string | null;
  charges: { status: string; payer_member_id: string | null }[];
};

// Comparación por código, no por idioma: las fechas vienen de Postgres con
// microsegundos (Date.parse los perdería) y en el mismo formato.
const comparar = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// Orden de las plazas en la barra: capitán, luego por llegada. Es el mismo que
// usa cubrir_plaza (0013_cubrir.sql) para encontrar la plaza por su número.
export function ordenarIntegrantes<T extends { id: string; is_captain: boolean; created_at: string }>(
  integrantes: T[],
): T[] {
  return integrantes
    .slice()
    .sort(
      (a, b) =>
        Number(b.is_captain) - Number(a.is_captain) ||
        comparar(a.created_at, b.created_at) ||
        comparar(a.id, b.id),
    );
}

// Quién cubre la plaza: si ya está pagada, quien pagó su cobro (si fue la
// propia persona, nadie); si no, quien la apartó con "Yo te cubro".
function cobertura(m: IntegranteFila, todos: IntegranteFila[]): PlazaPublica["cubre"] {
  const pagada = m.payment_status !== "pendiente";
  const pagadorId = pagada
    ? m.charges.find((c) => c.status === "pagado" || c.status === "reembolso_pendiente")?.payer_member_id
    : m.payer_member_id;
  if (!pagadorId) return null;
  const pagador = todos.find((p) => p.id === pagadorId);
  return pagador ? { alias: pagador.alias, pagado: pagada } : null;
}

export function iniciales(alias: string): string {
  const palabras = alias.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return "?";
  const primera = (p: string) => Array.from(p)[0] ?? "";
  const letras =
    palabras.length === 1 ? primera(palabras[0]) : primera(palabras[0]) + primera(palabras[palabras.length - 1]);
  return letras.toLocaleUpperCase("es-MX");
}

// Quien quedó en reembolso pendiente sí pagó: se pinta como pagado.
function estadoDe(m: IntegranteFila): EstadoPlaza {
  return m.payment_status === "pagado" || m.payment_status === "reembolso_pendiente" ? "pagado" : "unido";
}

export function resumirEquipo(r: {
  payment_mode: "todo" | "dividido";
  expected_members: number;
  members: IntegranteFila[];
}): EquipoPublico {
  const orden = ordenarIntegrantes(r.members);
  const esperados = r.expected_members;

  if (r.payment_mode === "todo") {
    // El capitán paga todas las plazas: nadie más se une.
    const capitan = orden[0];
    const pago = capitan ? estadoDe(capitan) === "pagado" : false;
    const plazas: PlazaPublica[] = Array.from({ length: esperados }, (_, i) =>
      i === 0 && capitan
        ? { iniciales: iniciales(capitan.alias), estado: pago ? "pagado" : "unido", capitan: true, cubre: null }
        : { iniciales: null, estado: pago ? "pagado" : "libre", capitan: false, cubre: null },
    );
    return { modo: "todo", esperados, pagadas: pago ? esperados : 0, plazas };
  }

  const plazas: PlazaPublica[] = Array.from({ length: esperados }, (_, i) => {
    const m = orden[i];
    return m
      ? {
          iniciales: m.phone ? iniciales(m.alias) : null,
          estado: estadoDe(m),
          capitan: m.is_captain,
          cubre: cobertura(m, r.members),
        }
      : { iniciales: null, estado: "libre", capitan: false, cubre: null };
  });
  return {
    modo: "dividido",
    esperados,
    pagadas: plazas.filter((p) => p.estado === "pagado").length,
    plazas,
  };
}
