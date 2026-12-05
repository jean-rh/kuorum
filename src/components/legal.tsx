import Link from "next/link";
import type { ReactNode } from "react";
import { Pagina, Titulo } from "@/components/ui/pagina";
import { Tarjeta } from "@/components/ui/tarjeta";

// Línea chica junto a "Apartar", "Me apunto" y "Unirme": al continuar se aceptan
// los términos y el aviso de privacidad. Se abren en otra pestaña para no perder
// lo que la persona ya escribió.
export function AceptarAlContinuar({ className = "" }: { className?: string }) {
  return (
    <p className={`text-center text-xs leading-snug text-texto/60 ${className}`}>
      Al continuar aceptas los{" "}
      <LinkLegal href="/terminos">términos</LinkLegal> y el{" "}
      <LinkLegal href="/privacidad">aviso de privacidad</LinkLegal>.
    </p>
  );
}

export function LinkLegal({ href, children }: { href: "/terminos" | "/privacidad"; children: ReactNode }) {
  return (
    <Link
      href={href}
      target="_blank"
      rel="noopener"
      className="font-medium text-violeta-texto underline underline-offset-2"
    >
      {children}
    </Link>
  );
}

// Estructura de /privacidad y /terminos.
export function DocumentoLegal({
  titulo,
  actualizado,
  resumen,
  children,
  otro,
}: {
  // El otro documento legal, enlazado al final.
  otro: { href: "/terminos" | "/privacidad"; texto: string };
  titulo: string;
  actualizado: string;
  resumen: ReactNode;
  children: ReactNode;
}) {
  return (
    <Pagina ancho="lectura">
      <Titulo className="mt-6 md:mt-10 md:text-[2.25rem]">{titulo}</Titulo>
      <p className="mt-1 text-sm text-texto/60">Actualizado el {actualizado}</p>
      <Tarjeta tono="destacada" className="mt-5 text-sm leading-relaxed md:p-6 md:text-base">
        {resumen}
      </Tarjeta>
      <div className="mt-6 flex flex-col gap-3">{children}</div>
      <nav className="mt-8 flex flex-col items-center gap-2 text-sm" aria-label="Más">
        <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-violeta-texto">
          Volver al inicio
        </Link>
        <Link href={otro.href} className="inline-flex min-h-11 items-center font-medium text-violeta-texto underline underline-offset-2">
          {otro.texto}
        </Link>
      </nav>
    </Pagina>
  );
}

export function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <Tarjeta as="section" className="text-sm leading-relaxed text-texto/80 md:p-6 md:text-[0.95rem]">
      <h2 className="font-titulo text-base font-semibold text-texto md:text-lg">{titulo}</h2>
      <div className="mt-2 flex flex-col gap-2 [&_li]:pl-1 [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </Tarjeta>
  );
}

export function Contacto({ correo }: { correo: string | null }) {
  return correo ? (
    <a href={`mailto:${correo}`} className="font-medium break-all text-violeta-texto underline underline-offset-2">
      {correo}
    </a>
  ) : (
    <span className="font-medium text-texto">el correo de contacto de Kuorum (pronto lo publicamos aquí)</span>
  );
}
