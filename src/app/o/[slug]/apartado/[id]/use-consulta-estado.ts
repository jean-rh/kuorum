"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { llaveCelebrar, type EstadoPublico, type RespuestaEstado } from "@/lib/apartados/estado";

// Consulta GET /api/apartados/[id]/estado cada `cadaMs` (se pausa si la pestaña
// no está visible). Solo muestra: el estado lo decide el servidor. Cuando cambia
// respecto a `estadoInicial`, recarga la página para que el servidor la pinte;
// si cambió a confirmado, deja la marca para que "¡Ya quedaste!" celebre.
// Con `hasta` (epoch ms) deja de consultar al llegar a esa hora. Con `url`
// consulta otra ruta (p. ej. /api/e/[token]/equipo en la pantalla del equipo); `id`
// sigue siendo la llave de la celebración.
export function useConsultaEstado({
  id,
  url = `/api/apartados/${id}/estado`,
  estadoInicial,
  cadaMs,
  primeraMs = cadaMs,
  hasta,
  alRecibir,
}: {
  id: string;
  url?: string;
  estadoInicial: EstadoPublico;
  cadaMs: number;
  primeraMs?: number;
  hasta?: number;
  alRecibir?: (datos: Partial<RespuestaEstado>) => void;
}): { activo: boolean } {
  const router = useRouter();
  // Con `hasta`, empieza en false: así no aparece un aviso de "seguimos revisando"
  // en una página que se abre cuando la ventana ya pasó.
  const [activo, setActivo] = useState(hasta === undefined);
  const recibir = useRef(alRecibir);
  useEffect(() => {
    recibir.current = alRecibir;
  });

  useEffect(() => {
    let vivo = true;
    let ultimo = estadoInicial;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const control = new AbortController();
    const terminado = () => hasta !== undefined && Date.now() >= hasta;

    function programar(ms: number) {
      clearTimeout(temporizador);
      if (!vivo) return;
      if (terminado()) {
        setActivo(false);
        return;
      }
      temporizador = setTimeout(consultar, ms);
    }

    async function consultar() {
      if (document.hidden) return; // se reanuda en visibilitychange
      if (terminado()) {
        setActivo(false);
        return;
      }
      setActivo(true);
      try {
        const r = await fetch(url, { cache: "no-store", signal: control.signal });
        if (r.ok) {
          const datos = (await r.json()) as Partial<RespuestaEstado>;
          recibir.current?.(datos);
          const estado = datos.estado;
          if (estado && estado !== ultimo) {
            ultimo = estado;
            if (estado === "confirmado") {
              try {
                sessionStorage.setItem(llaveCelebrar(id), "1");
              } catch {
                // Sin sessionStorage (modo privado): no hay celebración, pero sí el cambio.
              }
            }
            router.refresh();
          }
        } else if (r.status === 404) {
          router.refresh();
        }
      } catch {
        if (!vivo) return;
        // Error de red: se vuelve a intentar en la siguiente vuelta.
      }
      programar(cadaMs);
    }

    function alVolver() {
      if (!document.hidden) programar(0);
    }

    programar(primeraMs);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      vivo = false;
      control.abort();
      clearTimeout(temporizador);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [id, url, estadoInicial, cadaMs, primeraMs, hasta, router]);

  return { activo };
}
