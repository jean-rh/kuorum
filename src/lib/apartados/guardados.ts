// Apartados guardados en este dispositivo (localStorage), por oferta. Solo
// sirven para volver a encontrar la pantalla del apartado: no deciden nada
// (el servidor vuelve a leer todo al abrir la ruta). Todo va en try/catch:
// en modo privado o con el almacenamiento lleno, simplemente no se guarda.

export type ApartadoGuardado = {
  // Ruta de su pantalla: /o/[slug]/apartado/[id], /o/[slug]/equipo/[id],
  // /e/[token]/pago/[integrante] o /o/[slug]/espera/[token] (lista de espera).
  ruta: string;
  // K-0001234, si ya tiene cobro.
  folio: string | null;
  guardado: number;
};

const MAXIMO_POR_OFERTA = 10;
const llave = (slug: string) => `kuorum:apartados:${slug}`;
const RUTA_VALIDA =
  /^\/(o\/[a-z0-9-]+\/(apartado|equipo)\/[0-9a-f-]{36}|o\/[a-z0-9-]+\/espera\/[0-9a-f]{64}|e\/[0-9a-f]{64}\/pago\/[0-9a-f-]{36})$/;

// La pantalla de la lista de espera no es un apartado: se muestra distinto.
export const esEspera = (ruta: string) => /^\/o\/[a-z0-9-]+\/espera\//.test(ruta);

export function leerCrudo(slug: string): string | null {
  try {
    return window.localStorage.getItem(llave(slug));
  } catch {
    return null;
  }
}

export function interpretar(crudo: string | null): ApartadoGuardado[] {
  if (!crudo) return [];
  try {
    const datos: unknown = JSON.parse(crudo);
    if (!Array.isArray(datos)) return [];
    return datos.filter(
      (a): a is ApartadoGuardado =>
        typeof a === "object" &&
        a !== null &&
        typeof a.ruta === "string" &&
        RUTA_VALIDA.test(a.ruta) &&
        (a.folio === null || (typeof a.folio === "string" && /^K-\d{7}$/.test(a.folio))) &&
        typeof a.guardado === "number",
    );
  } catch {
    return [];
  }
}

export function guardarApartado(slug: string, ruta: string, folio: string | null): void {
  if (!RUTA_VALIDA.test(ruta)) return;
  try {
    const otros = interpretar(leerCrudo(slug)).filter((a) => a.ruta !== ruta);
    const lista = [{ ruta, folio, guardado: Date.now() }, ...otros].slice(0, MAXIMO_POR_OFERTA);
    window.localStorage.setItem(llave(slug), JSON.stringify(lista));
  } catch {
    // Sin localStorage: no pasa nada, queda "¿Perdiste tu comprobante?".
  }
}
