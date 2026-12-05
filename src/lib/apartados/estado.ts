// Lo que regresa GET /api/apartados/[id]/estado. Nada personal.
export type EstadoPublico = "apartado" | "confirmado" | "vencido" | "revision";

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
// iniciales, estados y conteos: nunca alias completos ni celulares.
export type EstadoPlaza = "libre" | "unido" | "pagado";

export type PlazaPublica = {
  iniciales: string | null;
  estado: EstadoPlaza;
  capitan: boolean;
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
