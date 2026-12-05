import { BotonLink } from "@/components/ui/boton";
import { Pagina } from "@/components/ui/pagina";
import { PantallaAviso } from "@/components/ui/pantalla-aviso";

export default function OfertaNoEncontrada() {
  return (
    <Pagina>
      <PantallaAviso
        codigo="404"
        titulo="No encontramos esta oferta"
        texto="Puede que el link esté mal escrito o que la oferta todavía no se publique. Pídele el link de nuevo a quien te lo compartió."
        accion={<BotonLink href="/">Ir al inicio</BotonLink>}
      />
    </Pagina>
  );
}
