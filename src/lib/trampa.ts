// Campo trampa (honeypot) de los formularios públicos: invisible para las
// personas, pero los bots que llenan todos los campos lo llenan. Si llega con
// algo, la acción se rechaza en silencio (sin decir por qué).
// Sin "server-only": el formulario usa el nombre y la acción, la revisión.
export const CAMPO_TRAMPA = "kuorum_extra";

export function cayoEnLaTrampa(formulario: FormData): boolean {
  const valor = formulario.get(CAMPO_TRAMPA);
  if (typeof valor === "string" && valor.trim() === "") return false;
  if (valor === null) return false;
  console.warn("[trampa] Formulario rechazado por el campo trampa");
  return true;
}
