import { randomInt } from "node:crypto";

// "Torneo de Pádel ¡2026!" -> "torneo-de-padel-2026"
export function slugBase(nombre: string): string {
  const base = nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // quita acentos
    .toLowerCase()
    .replace(/ñ/g, "n")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return base.length >= 3 ? base : `oferta-${base}`.replace(/-+$/g, "");
}

// Sufijo corto y legible (sin 0/o/1/l para que no se confundan al dictarlo).
const ALFABETO = "23456789abcdefghijkmnpqrstuvwxyz";
export function conSufijo(base: string): string {
  let sufijo = "";
  for (let i = 0; i < 4; i++) sufijo += ALFABETO[randomInt(ALFABETO.length)];
  return `${base}-${sufijo}`;
}
