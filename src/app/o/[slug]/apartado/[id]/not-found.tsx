"use client";

import { useParams } from "next/navigation";
import { BotonLink } from "@/components/ui/boton";
import { Pagina } from "@/components/ui/pagina";
import { PantallaAviso } from "@/components/ui/pantalla-aviso";

// Cliente solo para leer el slug de la ruta y ofrecer la oferta y
// "¿Perdiste tu comprobante?" como salida. Si el slug tampoco existe, la
// oferta muestra su propio 404 con "Ir al inicio".
export default function ApartadoNoEncontrado() {
  const { slug } = useParams<{ slug?: string }>();
  const oferta = slug ? `/o/${encodeURIComponent(slug)}` : null;
  return (
    <Pagina>
      <PantallaAviso
        codigo="404"
        titulo="No encontramos este apartado"
        texto="Puede que el link esté incompleto o mal copiado. Abre de nuevo el link que te quedó al apartar o búscalo con tu folio."
        accion={
          oferta ? (
            <>
              <BotonLink href={`${oferta}/recuperar`}>Buscar con mi folio</BotonLink>
              <BotonLink href={oferta} variante="texto">
                Ver la oferta
              </BotonLink>
            </>
          ) : (
            <BotonLink href="/">Ir al inicio</BotonLink>
          )
        }
      />
    </Pagina>
  );
}
