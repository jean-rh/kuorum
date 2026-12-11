"use client";

import { useEffect, useRef, useState } from "react";

// Página oficial de CoDi en Banco de México, con la sección "Instituciones con
// las que puedo usar CoDi®". Sin logos de bancos ni de Banxico.
const SITIO_CODI = "https://www.banxico.org.mx/sistemas-de-pago/codi-cobro-digital-banco-me.html";

// Si la persona lleva este tiempo en la pantalla de espera sin pagar, la ayuda
// se abre sola con un aviso amable.
const ABRIR_SOLO_MS = 60_000;

// "¿Primera vez con CoDi?": desplegable cerrado por defecto dentro del cobro
// (QR o push). Solo se monta mientras se espera el pago: al llegar, la página
// cambia de estado y esto desaparece. Si la persona ya lo abrió o cerró a mano,
// no se vuelve a abrir solo.
export function PrimeraVezCodi({ metodo }: { metodo: "qr" | "push" }) {
  const detalles = useRef<HTMLDetailsElement>(null);
  const tocado = useRef(false);
  const abriendoSolo = useRef(false);
  const [abiertoSolo, setAbiertoSolo] = useState(false);

  useEffect(() => {
    const temporizador = setTimeout(() => {
      const el = detalles.current;
      if (!el || tocado.current || el.open) return;
      abriendoSolo.current = true;
      el.open = true;
      setAbiertoSolo(true);
    }, ABRIR_SOLO_MS);
    return () => clearTimeout(temporizador);
  }, []);

  const ultimoPaso =
    metodo === "push"
      ? "Acepta la notificación de cobro de Kuorum."
      : "Elige Leer QR y escanea este código o, desde el celular, la imagen que guardaste en tu galería.";
  const pasos = [
    "Abre la app de tu banco.",
    "Busca CoDi. A veces dice “Cobro Digital” o está dentro de Transferir. La primera vez hay que activarlo (solo una vez).",
    ultimoPaso,
  ];

  return (
    <>
      {/* Montada desde el inicio para que el lector de pantalla anuncie el cambio. */}
      <p className="sr-only" role="status" aria-live="polite">
        {abiertoSolo ? "¿Sigues por aquí? Abrimos la ayuda para pagar con CoDi." : ""}
      </p>
      <details
        ref={detalles}
        className="group mt-4 rounded-campo border border-borde bg-hundido/50 text-left"
        onToggle={() => {
          if (abriendoSolo.current) {
            abriendoSolo.current = false;
            return;
          }
          tocado.current = true;
        }}
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          ¿Primera vez con CoDi?
          <svg
            viewBox="0 0 24 24"
            className="size-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </summary>

        <div className="px-4 pb-4 text-sm leading-relaxed text-texto/75">
          {abiertoSolo ? (
            <p className="mb-3 rounded-campo border border-violeta/25 bg-violeta/10 p-3 text-texto">
              ¿Sigues por aquí? Sin prisa: si es tu primera vez con CoDi, estos pasos te ayudan.
            </p>
          ) : null}

          <ol className="flex flex-col gap-2.5">
            {pasos.map((paso, i) => (
              <li key={paso} className="flex items-start gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-violeta text-xs font-bold text-white">
                  {i + 1}
                </span>
                <span className="pt-0.5">{paso}</span>
              </li>
            ))}
          </ol>

          <p className="mt-4">
            <span className="font-semibold text-texto">Activa CoDi una vez en la app de tu banco.</span> Si nunca lo
            has usado, la app te pide activarlo: sigue sus pasos (suele pedirte confirmar tu cuenta o tu celular). Se
            hace una sola vez y después ya puedes pagar. Sin CoDi activado, el cobro a tu celular no te llega.
          </p>

          <p className="mt-3">
            ¿No sabes si tu banco tiene CoDi?{" "}
            <a
              href={SITIO_CODI}
              target="_blank"
              rel="noopener"
              className="font-semibold text-violeta-texto underline underline-offset-2"
            >
              Revisa la lista en el sitio oficial de CoDi de Banco de México
            </a>
            .
          </p>
        </div>
      </details>
    </>
  );
}
