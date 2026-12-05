// Lo que regresa GET /api/apartados/[id]/estado. Nada personal.
// "comprometido": apuntado a un Todo o nada que todavía junta el mínimo.
export type EstadoPublico = "comprometido" | "apartado" | "confirmado" | "vencido" | "revision";

export type RespuestaEstado = {
  estado: EstadoPublico;
  vencimiento: string | null;
  oferta: string;
  // Cuántos integrantes ya pagaron su parte (en equipos con "Cada quien paga
  // lo suyo" cambia antes de que el equipo quede confirmado).
  pagados: number;
};

// Llave de sessionStorage: la pantalla que vio llegar el pago pide la celebración.
export const llaveCelebrar = (id: string) => `kuorum:celebrar:${id}`;

// Barra del quórum de un equipo: una plaza por integrante esperado. Solo
// iniciales, estados, conteos y el alias de quien cubre una plaza: nunca
// celulares ni el alias completo de los demás.
export type EstadoPlaza = "libre" | "unido" | "pagado";

export type PlazaPublica = {
  iniciales: string | null;
  estado: EstadoPlaza;
  capitan: boolean;
  // "Yo te cubro": quien cubre la plaza y si ya pagó por ella.
  cubre: { alias: string; pagado: boolean } | null;
};

export type EquipoPublico = {
  modo: "todo" | "dividido";
  esperados: number;
  // Plazas pagadas (en "Pago todo yo", todas en cuanto paga el capitán).
  pagadas: number;
  plazas: PlazaPublica[];
};

// Lo que regresa GET /api/e/[token]/equipo.
export type RespuestaEquipo = {
  estado: EstadoPublico;
  vencimiento: string | null;
  // Integrantes con su parte pagada (como en RespuestaEstado).
  pagados: number;
  equipo: EquipoPublico;
};
