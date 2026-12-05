import Link from "next/link";
import { Aviso } from "@/components/ui/aviso";
import { EscribirOrganizador } from "@/components/escribir-organizador";
import { tieneWhatsapp } from "@/lib/ofertas/contacto";
import { folio as formatoFolio } from "@/lib/panel/tipos";
import { claseBoton } from "@/components/ui/boton";
import { Cargando, Esqueleto as Bloque } from "@/components/ui/estados";
import { Tarjeta, TarjetaEstado } from "@/components/ui/tarjeta";
import { ultimos4, type Quien } from "@/lib/apartados/esquema";
import { ordenarIntegrantes, resumirEquipo } from "@/lib/apartados/equipo";
import { qrComprobante } from "@/lib/comprobante";
import { calendarioDelCobro } from "@/lib/comprobante/calendario";
import { segundosConfirmacion, textoConfirmacion } from "@/lib/confirmacion";
import { qrSvg } from "@/lib/qr";
import { absoluta } from "@/lib/sitio";
import { Confirmado } from "../../apartado/[id]/confirmado";
import { Esperando } from "../../apartado/[id]/esperando";
import { Detalles, Estado, InstruccionesQr, Pago, VolverALaOferta, pesos, type Cobro } from "../../apartado/[id]/pago";
import { PagoTardio } from "../../apartado/[id]/pago-tardio";
import { BarraQuorum, EquipoEnVivo, InvitarEquipo, ListaEquipo } from "./en-vivo";

// Pantalla del equipo que ven el capitán (/o/[slug]/equipo/[id]) y cada
// integrante (/e/[token]/pago/[integrante]). Componente de servidor: recibe las
// filas ya leídas con service_role y solo pasa al navegador lo que se puede
// mostrar (iniciales y estados en la barra, el cobro propio, los últimos 4 del
// celular propio). Solo muestra: quien marca algo como pagado es el webhook
// firmado de pey.

const ZONA = "America/Mexico_City";

export type IntegranteEquipo = {
  id: string;
  alias: string;
  // null: plaza libre que alguien cubrió con "Yo te cubro" (0013_cubrir.sql).
  phone: string | null;
  share_cents: number;
  payment_status: string;
  is_captain: boolean;
  created_at: string;
  // Quién cubre esta plaza (null = la persona misma).
  payer_member_id: string | null;
  // payer_member_id del cobro: null = lo paga la persona; si no, quien la cubre.
  charges: (Cobro & { payer_member_id: string | null })[];
};

export type ReservacionEquipo = {
  status: "comprometido" | "apartado" | "confirmado" | "vencido" | "cancelado";
  expires_at: string | null;
  created_at: string;
  team_name: string;
  payment_mode: "todo" | "dividido";
  expected_members: number;
  total_cents: number;
  invite_token: string;
  members: IntegranteEquipo[];
};

// Columnas que leen las dos páginas (con service_role, solo en el servidor).
export const COLUMNAS_EQUIPO =
  "id, kind, status, expires_at, created_at, team_name, payment_mode, expected_members, total_cents, invite_token, offer:offers(slug, name), members(id, alias, phone, share_cents, payment_status, is_captain, created_at, payer_member_id, charges!charges_member_id_fkey(num_ref, method, status, qr_image, simulated, amount_cents, paid_at, created_at, webhook_at, payer_member_id))";

export function Esqueleto() {
  return (
    <Cargando className="mt-4 lg:mx-auto lg:w-full lg:max-w-md">
      <Bloque className="h-72" />
      <Bloque className="h-48" />
      <Bloque className="h-40" />
    </Cargando>
  );
}

export async function PantallaEquipo({
  slug,
  oferta,
  reservacion: r,
  yo,
  llave,
  pagoId,
  integrante,
  ahora,
}: {
  slug: string;
  oferta: string;
  reservacion: ReservacionEquipo;
  yo: IntegranteEquipo;
  // Llave de la consulta y de la celebración: el id de la reservación para el
  // capitán, el id del integrante para los demás (que nunca reciben el de la
  // reservación).
  llave: string;
  // Id que usa el cobro para cambiar de método (mismas reglas que `llave`).
  pagoId: string;
  integrante?: { token: string; id: string };
  // Date.now() de la página, después de io().
  ahora: number;
}) {
  const equipo = r.team_name;
  const integrantes = r.expected_members;
  const todoYo = r.payment_mode === "todo";
  const soyCapitan = yo.is_captain;
  const urlEstado = `/api/e/${r.invite_token}/equipo`;
  const rutaInvitacion = `/e/${r.invite_token}`;
  // QR de la invitación, para que alguien a tu lado se una con su cámara.
  const qrInvitacion = todoYo ? null : qrSvg(absoluta(rutaInvitacion));
  const publico = resumirEquipo(r);
  const pagados = r.members.filter((m) => m.payment_status === "pagado").length;
  // "Escríbele al organizador" con el folio de mi último cobro, si la oferta tiene WhatsApp.
  const conWhatsapp = await tieneWhatsapp(slug);
  const miUltimoCobro =
    [...yo.charges].sort(
      (a, b) => Number(b.status === "pagado") - Number(a.status === "pagado") || b.created_at.localeCompare(a.created_at),
    )[0] ?? null;
  const duda = (className = "") =>
    conWhatsapp ? (
      <EscribirOrganizador
        slug={slug}
        folio={miUltimoCobro ? formatoFolio(miUltimoCobro.num_ref) : null}
        className={`mt-3 ${className}`}
      />
    ) : null;

  const miParte = pesos(yo.share_cents);
  const total = pesos(r.total_cents);
  const celular4 = ultimos4(yo.phone ?? "");
  // Los cobros de esta plaza que paga la persona misma (los de quien la
  // cubre se muestran en la pantalla de quien cubre, no aquí).
  const propios = yo.charges.filter((c) => !c.payer_member_id);
  const aliasDe = (id: string | null) => r.members.find((m) => m.id === id)?.alias ?? "Alguien de tu equipo";
  const meCubrio = yo.charges.find((c) => c.status === "pagado" && c.payer_member_id);
  const quien: Quien = integrante
    ? { tipo: "integrante", token: integrante.token, id: integrante.id }
    : { tipo: "capitan", slug, id: llave };
  const yaPague = yo.payment_status === "pagado";
  const porDevolver = yo.payment_status === "reembolso_pendiente";
  const pagado = r.status === "confirmado";
  const vencido =
    porDevolver ||
    r.status === "vencido" ||
    r.status === "cancelado" ||
    (r.status === "apartado" && (!r.expires_at || new Date(r.expires_at).getTime() <= ahora));
  const enRevision = !pagado && propios.some((c) => c.status === "revisar");
  const cobro =
    propios
      .filter((c) => c.status === "pendiente")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  const hora = (iso: string) =>
    new Intl.DateTimeFormat("es-MX", { timeStyle: "short", timeZone: ZONA }).format(new Date(iso));

  // "Yo te cubro": solo quien ya pagó, con el equipo abierto y en "Cada quien
  // paga lo suyo". El servidor lo vuelve a revisar todo (cubrir_plaza).
  const puedoCubrir = yaPague && !todoYo && !pagado && !vencido && !!yo.phone;
  const orden = ordenarIntegrantes(r.members);
  const misCoberturas = orden
    .map((m, i) => ({ m, plaza: i + 1 }))
    .filter(({ m }) => m.payer_member_id === yo.id && m.payment_status === "pendiente");
  const coberturas = misCoberturas.map((c) => ({
    ...c,
    cobroCobertura:
      c.m.charges
        .filter((x) => x.status === "pendiente" && x.payer_member_id === yo.id)
        .sort((x, y) => y.created_at.localeCompare(x.created_at))[0] ?? null,
  }));
  // "¿Primera vez con CoDi?" va una sola vez: en tu propio cobro si está a la
  // vista y activo; si no, en el primer cobro de "Yo te cubro" que esté activo.
  const ayudaEnMiCobro = !enRevision && !yaPague && !!cobro?.method;
  const coberturaConAyuda = ayudaEnMiCobro
    ? null
    : (coberturas.find(({ cobroCobertura }) => cobroCobertura?.method)?.m.id ?? null);

  const tarjetaQuorum = (invitar: boolean) => (
    <Tarjeta className="mt-3" aria-labelledby="titulo-quorum">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="titulo-quorum" className="min-w-0 truncate font-titulo text-xl font-bold tracking-tight">
          {equipo}
        </h2>
        <span className="shrink-0 text-sm text-texto/60">{integrantes} integrantes</span>
      </div>
      <p className="mt-1 text-sm leading-relaxed text-texto/70">
        {todoYo
          ? `Pago todo yo: el cobro del capitán de ${total} cubre a los ${integrantes}.`
          : `Cada quien paga lo suyo: ${miParte} por integrante. Entran cuando paguen los ${integrantes}.`}
      </p>
      <BarraQuorum cubrir={invitar && puedoCubrir ? quien : undefined} />
      {invitar && !todoYo ? (
        <InvitarEquipo ruta={rutaInvitacion} qr={qrInvitacion} equipo={equipo} oferta={oferta} soyCapitan={soyCapitan} />
      ) : null}
    </Tarjeta>
  );

  const detalles = (
    <Detalles
      filas={[
        ["Oferta", oferta],
        ["A nombre de", `${yo.alias}${soyCapitan ? " · capitán" : ""}`],
        ["Celular", `•• •••• ${celular4}`],
        ...(todoYo ? [] : [["Total del equipo", total] as [string, string]]),
        [todoYo ? "Total" : "Tu parte", miParte],
      ]}
    />
  );

  // 1. Pagaron todos: el equipo entró. El confeti lo lanza Confirmado si esta
  //    pantalla vio llegar el último pago (useConsultaEstado deja la marca).
  if (pagado && !porDevolver) {
    const cobroPagado =
      yo.charges
        .filter((c) => c.status === "pagado")
        .sort((a, b) => (b.paid_at ?? "").localeCompare(a.paid_at ?? ""))[0] ?? null;
    const [qr, calendario] = await Promise.all([qrComprobante(cobroPagado?.num_ref), calendarioDelCobro(cobroPagado?.num_ref)]);
    return (
      <EquipoEnVivo inicial={publico}>
        <Angosto boleto>
        <Confirmado
          id={llave}
          qr={qr}
          calendario={calendario}
          confirmacion={textoConfirmacion(segundosConfirmacion(cobroPagado?.created_at, cobroPagado?.webhook_at))}
          titulo="¡Tu equipo ya entró!"
          folio={cobroPagado ? `K-${cobroPagado.num_ref.padStart(7, "0")}` : `K-${llave.slice(0, 8).toUpperCase()}`}
          oferta={oferta}
          alias={`${yo.alias} · ${equipo}`}
          monto={miParte}
          fecha={new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", timeZone: ZONA }).format(
            new Date(cobroPagado?.paid_at ?? r.created_at),
          )}
          mensaje={`Pagaron los ${integrantes} y el lugar de ${equipo} está confirmado. Nos vemos ahí.`}
        />
        {tarjetaQuorum(false)}
        <VolverALaOferta slug={slug} className="lg:w-80 lg:self-center" />
        {duda("lg:w-80 lg:self-center")}
        </Angosto>
      </EquipoEnVivo>
    );
  }

  // 2. Venció sin completarse.
  if (vencido) {
    const pagueYo = yaPague || porDevolver;
    return (
      <EquipoEnVivo inicial={publico}>
        <Angosto boleto>
        <TarjetaEstado tono="coral" animar titulo="Se acabó el tiempo y tu equipo no se completó">
          No pagaron los {integrantes} a tiempo, así que el lugar de {equipo} quedó libre para otro equipo.
        </TarjetaEstado>

        {pagueYo ? (
          <Aviso tipo="advertencia" grande titulo={`Tu pago de ${miParte} está a salvo`} className="mt-3" role="status">
            Queda registrado para devolvértelo. El organizador te contacta.
          </Aviso>
        ) : enRevision ? (
          <Aviso tipo="advertencia" grande titulo="Estamos revisando tu pago" className="mt-3" role="status">
            Recibimos un pago por un monto distinto al de tu parte. El organizador lo revisa y te contacta.
          </Aviso>
        ) : r.expires_at ? (
          // Un pago de último segundo todavía puede completar al equipo.
          <PagoTardio id={llave} venceEn={r.expires_at} url={urlEstado} />
        ) : null}

        {tarjetaQuorum(false)}
        <Link href={`/o/${slug}`} className={claseBoton({ tamano: "grande", ancho: true, className: "mt-4 lg:w-80 lg:self-center" })}>
          {soyCapitan ? "Intentar de nuevo" : "Ver la oferta"}
        </Link>
        {duda("lg:w-80 lg:self-center")}
        </Angosto>
      </EquipoEnVivo>
    );
  }

  // 3. Apartado vigente: arriba, tu estado (cuenta regresiva y tu cobro).
  return (
    <EquipoEnVivo inicial={publico}>
      {/* En celular, una columna: tu estado, tu cobro, el equipo y los detalles.
          Desde 1024 px: arriba la barra del equipo con avatares grandes; abajo, a
          la izquierda tu cuenta regresiva y tu cobro (QR grande) y a la derecha
          la lista del equipo, el botón de invitar y los detalles. */}
      <div className="flex flex-col lg:mt-4 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-x-8">
        <Tarjeta className="hidden lg:col-span-2 lg:block lg:p-8" aria-labelledby="titulo-quorum-grande">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="titulo-quorum-grande" className="min-w-0 truncate font-titulo text-3xl font-bold tracking-tight">
              {equipo}
            </h2>
            <span className="shrink-0 text-sm text-texto/60">
              {oferta} · {integrantes} integrantes
            </span>
          </div>
          <BarraQuorum grande />
        </Tarjeta>

        <div className="max-lg:contents lg:flex lg:flex-col">
          <div className="max-lg:order-1">
            <>
            {enRevision ? (
              <Estado
                tono="ambar"
                titulo="Estamos revisando tu pago"
                texto="Recibimos un pago por un monto distinto al de tu cobro. El organizador lo revisa y te contacta."
              />
            ) : r.expires_at ? (
              <Esperando
                id={llave}
                alias={yo.alias}
                inicio={r.created_at}
                venceEn={r.expires_at}
                horaVence={hora(r.expires_at)}
                titulo={
                  soyCapitan ? `¡Listo, ${yo.alias}! ${equipo} tiene su lugar apartado` : `¡Listo, ${yo.alias}! Ya eres parte de ${equipo}`
                }
                etiqueta={yaPague ? "Esperando a tu equipo" : "Esperando tu pago"}
                pagadosIniciales={pagados}
                urlEstado={urlEstado}
                tituloConfirmado="¡Tu equipo ya entró!"
                textoConfirmado="Pagaron todos. Preparando tu comprobante…"
                metodo={yaPague ? null : (cobro?.method ?? null)}
                compacta
              />
            ) : null}
            </>
          </div>
          <div className="max-lg:order-2">
            <>
            {enRevision ? null : yaPague ? (
              <Aviso
                tipo="exito"
                grande
                titulo={meCubrio ? `¡${aliasDe(meCubrio.payer_member_id)} cubrió tu parte!` : "Ya pagaste tu parte"}
                className="mt-3"
              >
                {meCubrio
                  ? `Pagó tus ${miParte}, así que ya no tienes que pagar. En cuanto paguen todos, ${equipo} entra.`
                  : `Recibimos tus ${miParte}. En cuanto paguen todos, ${equipo} entra.`}
              </Aviso>
            ) : (
              <>
                {yo.payer_member_id ? (
                  <Aviso
                    tipo="info"
                    grande
                    titulo={`${aliasDe(yo.payer_member_id)} va a cubrir tu parte`}
                    className="mt-3"
                    role="status"
                  >
                    En cuanto pague, tu lugar queda pagado y cancelamos tu cobro. Si pagas tú primero, cancelamos el suyo:
                    nadie paga dos veces.
                  </Aviso>
                ) : null}
                <Pago slug={slug} id={pagoId} cobro={cobro} celular4={celular4} monto={miParte} integrante={integrante} />
              </>
            )}
            {coberturas.map(({ m, plaza, cobroCobertura }) => {
              return (
                <div key={m.id} className="mt-3 rounded-tarjeta border border-violeta/25 bg-violeta/10 p-2 pt-4">
                  <h2 className="px-3 font-titulo text-base font-semibold text-texto">
                    {m.phone ? `Vas a cubrir a ${m.alias}` : "Vas a cubrir un lugar sin unirse"}
                  </h2>
                  <p className="px-3 text-sm text-texto/70">
                    Es un cobro aparte por {pesos(m.share_cents)}, a tu celular.
                    {m.phone ? ` Si ${m.alias} paga antes, cancelamos este cobro.` : ""}
                  </p>
                  <Pago
                    slug={slug}
                    id={pagoId}
                    cobro={cobroCobertura}
                    celular4={celular4}
                    monto={pesos(m.share_cents)}
                    cobertura={{ quien, plaza }}
                    ayudaCodi={m.id === coberturaConAyuda}
                  />
                </div>
              );
            })}
            </>
          </div>
        </div>

        <div className="max-lg:contents lg:mt-4 lg:flex lg:flex-col">
          <div className="max-lg:order-3">
            <div className="lg:hidden">{tarjetaQuorum(true)}</div>
            <Tarjeta className="hidden lg:block" aria-labelledby="titulo-lista-equipo">
              <h2 id="titulo-lista-equipo" className="font-titulo text-lg font-semibold">
                Tu equipo
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-texto/70">
                {todoYo
                  ? `Pago todo yo: el cobro del capitán de ${total} cubre a los ${integrantes}.`
                  : `Cada quien paga lo suyo: ${miParte} por integrante.`}
              </p>
              <ListaEquipo cubrir={puedoCubrir ? quien : undefined} />
              {!todoYo ? (
                <InvitarEquipo ruta={rutaInvitacion} qr={qrInvitacion} equipo={equipo} oferta={oferta} soyCapitan={soyCapitan} />
              ) : null}
            </Tarjeta>
          </div>
          <div className="max-lg:order-4">
            {!enRevision && !yaPague && cobro?.method === "qr" ? (
              <div className="hidden lg:block">
                <InstruccionesQr monto={miParte} />
              </div>
            ) : null}
            {detalles}
            <VolverALaOferta slug={slug} className="lg:mt-3" />
            {duda()}
          </div>
        </div>
      </div>
    </EquipoEnVivo>
  );
}

// Los estados que no son "esperando el pago" se quedan en columna de celular.
function Angosto({ children, boleto = false }: { children: React.ReactNode; boleto?: boolean }) {
  // `boleto`: confirmado, vencido y pago tardío van más anchos desde 1024 px.
  return <div className={`flex w-full flex-col lg:mx-auto ${boleto ? "lg:max-w-3xl" : "lg:max-w-md"}`}>{children}</div>;
}
