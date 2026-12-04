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
