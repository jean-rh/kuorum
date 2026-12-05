import { claseBoton } from "@/components/ui/boton";
import { rutaDuda } from "@/lib/ofertas/whatsapp";

// "Escríbele al organizador": abre WhatsApp con "Hola, tengo una duda sobre
// [oferta]" (y el folio, si hay). Solo se muestra si la oferta tiene WhatsApp
// (tieneWhatsapp en src/lib/ofertas/contacto.ts). El enlace es a una ruta
// propia que redirige: el número nunca está en esta página.
export function EscribirOrganizador({
  slug,
  folio = null,
  className = "",
}: {
  slug: string;
  folio?: string | null;
  className?: string;
}) {
  return (
    <a
      href={rutaDuda(slug, folio)}
      target="_blank"
      rel="noopener nofollow"
      className={claseBoton({ variante: "secundario", ancho: true, className })}
    >
      <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
        <path
          d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8L4 20Z"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      Escríbele al organizador
      <span className="sr-only"> (abre WhatsApp)</span>
    </a>
  );
}
