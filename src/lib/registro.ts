import "server-only";

// Registro estructurado: una línea JSON por evento importante, para filtrarla
// en Vercel → Logs (por ejemplo, buscando `"evento":"cobro_fallido"`).
//
// Solo acepta los campos de `Datos`: ids técnicos, folio (numRef), montos y un
// mensaje corto. Nunca celulares, alias, correos, IPs ni llaves. El mensaje
// además se limpia: cualquier serie de 8 o más dígitos (un celular) queda con
// sus últimos 4, y lo que parezca una llave o un token se borra.

export type EventoRegistro =
  | "webhook_recibido"
  | "webhook_firma_invalida"
  | "cobro_creado"
  | "cobro_fallido"
  | "pago_tardio"
  | "limite_alcanzado"
  | "salud_fallida";

type Nivel = "info" | "warn" | "error";

type Datos = {
  ofertaId?: string | null;
  apartadoId?: string | null;
  cobroId?: string | null;
  numRef?: string | null;
  webhookId?: string | null;
  tipo?: string | null;
  metodo?: string | null;
  resultado?: string | null;
  accion?: string | null;
  montoCentavos?: number | null;
  esperadoCentavos?: number | null;
  status?: number | null;
  mensaje?: string | null;
};

const CAMPOS = [
  "ofertaId",
  "apartadoId",
  "cobroId",
  "numRef",
  "webhookId",
  "tipo",
  "metodo",
  "resultado",
  "accion",
  "montoCentavos",
  "esperadoCentavos",
  "status",
] as const satisfies readonly (keyof Datos)[];

const MAXIMO_MENSAJE = 300;
const ID_SEGURO = /^[\w\-.:]{1,100}$/;

export function limpiarMensaje(texto: string): string {
  return texto
    .replace(/\b(bearer|basic)\s+[\w\-.~+/=]+/gi, "$1 [oculto]")
    .replace(/\b(sk|pk|whsec|key|token|secret)[_-][\w\-]{6,}/gi, "[oculto]")
    .replace(/eyJ[\w\-]+\.[\w\-]+\.[\w\-]+/g, "[oculto]") // JWT
    .replace(/\+?\d[\d\s-]{6,}\d/g, (serie) => {
      const digitos = serie.replace(/\D/g, "");
      return digitos.length >= 8 ? `••${digitos.slice(-4)}` : serie;
    })
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAXIMO_MENSAJE);
}

// Texto de un error cualquiera, ya limpio.
export function mensajeDeError(error: unknown): string {
  if (error instanceof Error) return limpiarMensaje(`${error.name}: ${error.message}`);
  if (error && typeof error === "object" && "message" in error) {
    const e = error as { code?: unknown; message?: unknown };
    return limpiarMensaje(`${typeof e.code === "string" ? `${e.code}: ` : ""}${String(e.message)}`);
  }
  return limpiarMensaje(String(error));
}

export function registrar(evento: EventoRegistro, nivel: Nivel, datos: Datos = {}): void {
  const linea: Record<string, string | number> = { app: "kuorum", evento, nivel };
  for (const campo of CAMPOS) {
    const valor = datos[campo];
    if (typeof valor === "number" && Number.isFinite(valor)) linea[campo] = valor;
    // Ids, folios y tipos: solo caracteres de identificador (un uuid no se
    // limpia como mensaje porque sus dígitos parecerían un celular).
    else if (typeof valor === "string" && ID_SEGURO.test(valor)) linea[campo] = valor;
  }
  if (datos.mensaje) linea.mensaje = limpiarMensaje(datos.mensaje);

  const texto = JSON.stringify(linea);
  if (nivel === "error") console.error(texto);
  else if (nivel === "warn") console.warn(texto);
  else console.info(texto);
}
