import { createClient } from "@supabase/supabase-js";
import type { MetadataRoute } from "next";
import { cacheLife } from "next/cache";
import { supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";
import { absoluta } from "@/lib/sitio";

// Página de inicio y ofertas publicadas. Se lee con la llave pública y sin
// sesión: RLS solo deja ver las publicadas. Se regenera cada hora.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheLife("hours");

  const inicio: MetadataRoute.Sitemap[number] = { url: absoluta("/"), changeFrequency: "weekly", priority: 1 };

  const supabase = createClient(supabaseUrl(), supabaseAnonKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase
    .from("offers")
    .select("slug, updated_at")
    .eq("published", true)
    // Las ofertas de ejemplo del jurado (scripts/jurado.ts) no se anuncian.
    .not("slug", "like", "jurado-%")
    .order("updated_at", { ascending: false })
    .limit(5000)
    .returns<{ slug: string; updated_at: string }[]>();

  const legales: MetadataRoute.Sitemap = ["/terminos", "/privacidad"].map((ruta) => ({
    url: absoluta(ruta),
    changeFrequency: "yearly",
    priority: 0.2,
  }));

  if (error) {
    console.error("[sitemap] No se pudieron leer las ofertas:", error.message);
    return [inicio, ...legales];
  }

  return [
    inicio,
    ...legales,
    ...data.map((o) => ({
      url: absoluta(`/o/${o.slug}`),
      lastModified: o.updated_at,
      changeFrequency: "hourly" as const,
      priority: 0.8,
    })),
  ];
}
