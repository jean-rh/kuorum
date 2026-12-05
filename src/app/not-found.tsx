import { BotonLink } from "@/components/ui/boton";
import { Pagina } from "@/components/ui/pagina";
import { PantallaAviso } from "@/components/ui/pantalla-aviso";

// 404 general (las ofertas y los apartados tienen el suyo). El logo lo pone Pagina.
export default function NoEncontrado() {
  return (
    <Pagina>
      <PantallaAviso
        codigo="404"
        titulo="Esta página no existe"
        texto="Puede que el link esté mal escrito o incompleto. Revisa que lo hayas copiado completo o pídele a quien te lo mandó que te lo comparta otra vez."
        accion={
          <>
            <BotonLink href="/">Ir al inicio</BotonLink>
            <BotonLink href="/o/demo-equipos" variante="texto">
              Ver una oferta de ejemplo
            </BotonLink>
          </>
        }
      />
    </Pagina>
  );
}
