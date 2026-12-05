import { useEffect, useRef, type RefObject } from "react";

// Al volver del servidor con errores, lleva al primer campo con error: en el
// celular los mensajes de arriba suelen quedar fuera de la vista. Solo para
// componentes de cliente.
export function useEnfocarError<T extends HTMLElement>(errores: object | undefined): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!errores || Object.keys(errores).length === 0) return;
    const campo = ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!campo) return;
    campo.focus({ preventScroll: true });
    campo.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [errores]);
  return ref;
}
