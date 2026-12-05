import { claseBoton } from "@/components/ui/boton";
import type { EnlacesCalendario } from "@/lib/comprobante/calendario";

// "Agregar a mi calendario" en el comprobante de eventos con fecha: descarga el
// .ics (Apple, Outlook y casi cualquier app de calendario) y, aparte, el enlace
// a Google Calendar. Sin enlaces (preventas, productos, eventos sin fecha) no se muestra.
export function AgregarCalendario({ enlaces, className = "" }: { enlaces: EnlacesCalendario | null; className?: string }) {
  if (!enlaces) return null;
  return (
    <div className={`flex flex-col items-center gap-1 ${className}`}>
      <a href={enlaces.ics} download className={claseBoton({ variante: "secundario", ancho: true })}>
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
          <path d="M3.5 10h17M8 3v4M16 3v4M12 13v4M10 15h4" strokeLinecap="round" />
        </svg>
        Agregar a mi calendario
      </a>
      <a
        href={enlaces.google}
        target="_blank"
        rel="noopener"
        className="inline-flex min-h-11 items-center text-sm font-medium text-violeta-texto underline underline-offset-2"
      >
        O agrégalo a Google Calendar
      </a>
    </div>
  );
}
