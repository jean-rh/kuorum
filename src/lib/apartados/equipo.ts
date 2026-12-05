import "server-only";

import type { EquipoPublico, EstadoPlaza, PlazaPublica } from "@/lib/apartados/estado";

// Arma la barra del quórum a partir de las filas de la base. Lo que sale de
// aquí puede llegar al navegador: solo iniciales, estados y conteos.

type IntegranteFila = {
  alias: string;
  payment_status: string;
  is_captain: boolean;
  created_at: string;
};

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
  const orden = r.members
    .slice()
    .sort((a, b) => Number(b.is_captain) - Number(a.is_captain) || a.created_at.localeCompare(b.created_at));
  const esperados = r.expected_members;

  if (r.payment_mode === "todo") {
    // El capitán paga todas las plazas: nadie más se une.
    const capitan = orden[0];
    const pago = capitan ? estadoDe(capitan) === "pagado" : false;
    const plazas: PlazaPublica[] = Array.from({ length: esperados }, (_, i) =>
      i === 0 && capitan
        ? { iniciales: iniciales(capitan.alias), estado: pago ? "pagado" : "unido", capitan: true }
        : { iniciales: null, estado: pago ? "pagado" : "libre", capitan: false },
    );
    return { modo: "todo", esperados, pagadas: pago ? esperados : 0, plazas };
  }

  const plazas: PlazaPublica[] = Array.from({ length: esperados }, (_, i) => {
    const m = orden[i];
    return m
      ? { iniciales: iniciales(m.alias), estado: estadoDe(m), capitan: m.is_captain }
      : { iniciales: null, estado: "libre", capitan: false };
  });
  return {
    modo: "dividido",
    esperados,
    pagadas: plazas.filter((p) => p.estado === "pagado").length,
    plazas,
  };
}
