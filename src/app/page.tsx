import { BotonLink } from "@/components/ui/boton";
import { Pagina } from "@/components/ui/pagina";
import { Tarjeta } from "@/components/ui/tarjeta";

const MODOS = [
  {
    titulo: "Pago individual",
    texto: "Cada quien aparta y paga su lugar con CoDi desde la app de su banco.",
    color: "bg-violeta",
  },
  {
    titulo: "Pago en grupo",
    texto: "El total se reparte y cada integrante paga su parte desde su celular.",
    color: "bg-verde",
  },
  {
    titulo: "Todo o nada",
    texto: "Solo se cobra si se junta el mínimo. Si no, nadie paga.",
    color: "bg-ambar",
  },
] as const;

export default function Inicio() {
  return (
    <Pagina>
      <Tarjeta tono="destacada" relleno="grande" as="article" className="mt-6">
        <h1 className="font-titulo text-[2.25rem] leading-[1.05] font-bold tracking-tight text-balance">
          Cuando todos pagan, tu equipo entra.
        </h1>
        <p className="mt-3 text-base leading-relaxed text-hueso/75">
          Aparta y cobra lugares, piezas o pedidos con CoDi. Sin efectivo y sin perseguir a nadie.
        </p>
        <BotonLink href="/panel/nueva" tamano="grande" ancho className="mt-6">
          Crear mi oferta
        </BotonLink>
      </Tarjeta>

      <h2 className="mt-8 px-1 font-titulo text-lg font-semibold text-texto">Tres formas de cobrar</h2>
      <ul className="mt-3 flex flex-col gap-3">
        {MODOS.map((m) => (
          <Tarjeta as="li" key={m.titulo} className="flex items-start gap-3">
            <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${m.color}`} aria-hidden />
            <span>
              <span className="block font-titulo text-base font-semibold">{m.titulo}</span>
              <span className="mt-0.5 block text-sm leading-relaxed text-texto/70">{m.texto}</span>
            </span>
          </Tarjeta>
        ))}
      </ul>

      <div className="mt-8 flex flex-col items-center gap-1">
        <p className="text-sm text-texto/60">¿Ya tienes ofertas?</p>
        <BotonLink href="/panel" variante="secundario" ancho>
          Entrar a mi panel
        </BotonLink>
      </div>
    </Pagina>
  );
}
