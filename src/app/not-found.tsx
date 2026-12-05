import { BotonLink } from "@/components/ui/boton";
import { Pagina } from "@/components/ui/pagina";
import { PantallaAviso } from "@/components/ui/pantalla-aviso";

export default function NoEncontrado() {
  return (
    <Pagina>
      <PantallaAviso
        codigo="404"
        titulo="Esta página no existe"
        texto="Puede que el link esté mal escrito o incompleto. Revisa que lo hayas copiado completo."
        accion={<BotonLink href="/">Ir al inicio</BotonLink>}
      />
    </Pagina>
  );
}
