// Variables públicas de Supabase. Se leen con el nombre literal para que
// Next las incruste en el bundle del navegador (solo las NEXT_PUBLIC_*).

export function supabaseUrl(): string {
  const valor = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!valor) throw new Error("Falta NEXT_PUBLIC_SUPABASE_URL en el entorno.");
  return valor;
}

export function supabaseAnonKey(): string {
  const valor = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!valor) throw new Error("Falta NEXT_PUBLIC_SUPABASE_ANON_KEY en el entorno.");
  return valor;
}
