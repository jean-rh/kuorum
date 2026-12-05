import { Pagina } from "@/components/ui/pagina";
import { PantallaAviso } from "@/components/ui/pantalla-aviso";

export default function ApartadoNoEncontrado() {
  return (
    <Pagina>
      <PantallaAviso
        codigo="404"
        titulo="No encontramos este apartado"
        texto="Puede que el link esté incompleto o mal copiado. Abre de nuevo el link que te quedó al apartar."
      />
    </Pagina>
  );
}
