import Link from "next/link";
import { ultimos4, type Quien } from "@/lib/apartados/esquema";
import { ordenarIntegrantes, resumirEquipo } from "@/lib/apartados/equipo";
import { qrComprobante } from "@/lib/comprobante";
import { Confirmado } from "../../apartado/[id]/confirmado";
import { Esperando } from "../../apartado/[id]/esperando";
import { Estado, Pago, VolverALaOferta, pesos, type Cobro } from "../../apartado/[id]/pago";
import { PagoTardio } from "../../apartado/[id]/pago-tardio";
import { BarraQuorum, EquipoEnVivo, InvitarEquipo } from "./en-vivo";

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
  "id, kind, status, expires_at, created_at, team_name, payment_mode, expected_members, total_cents, invite_token, offer:offers(slug, name), members(id, alias, phone, share_cents, payment_status, is_captain, created_at, payer_member_id, charges!charges_member_id_fkey(num_ref, method, status, qr_image, simulated, amount_cents, paid_at, created_at, payer_member_id))";

export function Esqueleto() {
  return (
    <div className="mt-4 flex flex-col gap-3" aria-hidden>
      <div className="h-56 animate-pulse rounded-3xl bg-tinta/10" />
      <div className="h-40 animate-pulse rounded-3xl bg-tinta/5" />
      <div className="h-32 animate-pulse rounded-3xl bg-tinta/5" />
    </div>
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
  const publico = resumirEquipo(r);
  const pagados = r.members.filter((m) => m.payment_status === "pagado").length;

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

  const tarjetaQuorum = (invitar: boolean) => (
    <section className="mt-3 rounded-3xl bg-white p-5" aria-labelledby="titulo-quorum">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="titulo-quorum" className="min-w-0 truncate font-titulo text-xl font-bold tracking-tight text-tinta">
          {equipo}
        </h2>
        <span className="shrink-0 text-sm text-tinta/60">{integrantes} integrantes</span>
      </div>
      <p className="mt-1 text-sm leading-relaxed text-tinta/70">
        {todoYo
          ? `Pago todo yo: el cobro del capitán de ${total} cubre a los ${integrantes}.`
          : `Cada quien paga lo suyo: ${miParte} por integrante. Entran cuando paguen los ${integrantes}.`}
      </p>
      <BarraQuorum cubrir={invitar && puedoCubrir ? quien : undefined} />
      {invitar && !todoYo ? (
        <InvitarEquipo ruta={rutaInvitacion} equipo={equipo} oferta={oferta} soyCapitan={soyCapitan} />
      ) : null}
    </section>
  );

  const detalles = (
    <section className="mt-3 rounded-3xl bg-white p-5">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
        <dt className="text-tinta/60">Oferta</dt>
        <dd className="text-right font-medium text-tinta">{oferta}</dd>
        <dt className="text-tinta/60">A nombre de</dt>
        <dd className="text-right font-medium text-tinta">
          {yo.alias}
          {soyCapitan ? " · capitán" : ""}
        </dd>
        <dt className="text-tinta/60">Celular</dt>
        <dd className="text-right font-medium tabular-nums text-tinta">•• •••• {celular4}</dd>
        {todoYo ? null : (
          <>
            <dt className="text-tinta/60">Total del equipo</dt>
            <dd className="text-right font-medium text-tinta">{total}</dd>
          </>
        )}
        <dt className="text-tinta/60">{todoYo ? "Total" : "Tu parte"}</dt>
        <dd className="text-right font-titulo text-lg font-bold text-tinta">{miParte}</dd>
      </dl>
    </section>
  );

  // 1. Pagaron todos: el equipo entró. El confeti lo lanza Confirmado si esta
  //    pantalla vio llegar el último pago (useConsultaEstado deja la marca).
  if (pagado && !porDevolver) {
    const cobroPagado =
      yo.charges
        .filter((c) => c.status === "pagado")
        .sort((a, b) => (b.paid_at ?? "").localeCompare(a.paid_at ?? ""))[0] ?? null;
    const qr = await qrComprobante(cobroPagado?.num_ref);
    return (
      <EquipoEnVivo inicial={publico}>
        <Confirmado
          id={llave}
          qr={qr}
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
        <VolverALaOferta slug={slug} />
      </EquipoEnVivo>
    );
  }

  // 2. Venció sin completarse.
  if (vencido) {
    const pagueYo = yaPague || porDevolver;
    return (
      <EquipoEnVivo inicial={publico}>
        <section className="mt-4 rounded-3xl bg-coral p-6 text-white shadow-xl shadow-coral/20 motion-safe:animate-entra">
          <h1 className="font-titulo text-[2rem] font-bold leading-[1.1] tracking-tight" role="status">
            Se acabó el tiempo y tu equipo no se completó
          </h1>
          <p className="mt-2 text-sm leading-relaxed opacity-90">
            No pagaron los {integrantes} a tiempo, así que el lugar de {equipo} quedó libre para otro equipo.
          </p>
        </section>

        {pagueYo ? (
          <section className="mt-3 rounded-3xl border border-ambar/40 bg-ambar/10 p-5" role="status">
            <h2 className="font-titulo text-base font-semibold text-tinta">Tu pago de {miParte} está a salvo</h2>
            <p className="mt-1 text-sm leading-relaxed text-tinta/70">
              Tu pago queda registrado para devolución; el organizador te contactará.
            </p>
          </section>
        ) : enRevision ? (
          <section className="mt-3 rounded-3xl border border-ambar/40 bg-ambar/10 p-5" role="status">
            <h2 className="font-titulo text-base font-semibold text-tinta">Estamos revisando tu pago</h2>
            <p className="mt-1 text-sm leading-relaxed text-tinta/70">
              Recibimos un pago por un monto distinto al de tu parte. El organizador lo va a revisar y te va a
              contactar.
            </p>
          </section>
        ) : r.expires_at ? (
          // Un pago de último segundo todavía puede completar al equipo.
          <PagoTardio id={llave} venceEn={r.expires_at} url={urlEstado} />
        ) : null}

        {tarjetaQuorum(false)}
        <Link
          href={`/o/${slug}`}
          className="mt-4 flex h-14 items-center justify-center rounded-2xl bg-violeta font-titulo text-base font-semibold text-white shadow-lg shadow-violeta/25 transition active:scale-[0.98] motion-reduce:transition-none"
        >
          {soyCapitan ? "Intentar de nuevo" : "Ver la oferta"}
        </Link>
      </EquipoEnVivo>
    );
  }

  // 3. Apartado vigente: arriba, tu estado (cuenta regresiva y tu cobro).
  return (
    <EquipoEnVivo inicial={publico}>
      {enRevision ? (
        <Estado
          clase="bg-ambar text-tinta"
          titulo="Estamos revisando tu pago"
          texto="Recibimos un pago por un monto distinto al de tu cobro. El organizador lo va a revisar y te va a contactar."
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
        />
      ) : null}

      {enRevision ? null : yaPague ? (
        <section className="mt-3 rounded-3xl border border-verde/30 bg-verde/10 p-5">
          <h2 className="font-titulo text-base font-semibold text-tinta">
            {meCubrio ? `¡${aliasDe(meCubrio.payer_member_id)} cubrió tu parte!` : "Ya pagaste tu parte"}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-tinta/70">
            {meCubrio
              ? `Pagó tus ${miParte}, así que ya no tienes que pagar. En cuanto paguen todos, ${equipo} entra.`
              : `Recibimos tus ${miParte}. En cuanto paguen todos, ${equipo} entra.`}
          </p>
        </section>
      ) : (
        <>
          {yo.payer_member_id ? (
            <section className="mt-3 rounded-3xl border border-violeta/20 bg-violeta/5 p-5" role="status">
              <h2 className="font-titulo text-base font-semibold text-tinta">
                {aliasDe(yo.payer_member_id)} va a cubrir tu parte
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-tinta/70">
                En cuanto pague, tu lugar queda pagado y cancelamos tu cobro. Si pagas tú primero, cancelamos el
                suyo: nadie paga dos veces.
              </p>
            </section>
          ) : null}
          <Pago slug={slug} id={pagoId} cobro={cobro} celular4={celular4} monto={miParte} integrante={integrante} />
        </>
      )}

      {misCoberturas.map(({ m, plaza }) => {
        const cobroCobertura =
          m.charges
            .filter((c) => c.status === "pendiente" && c.payer_member_id === yo.id)
            .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
        return (
          <div key={m.id} className="mt-3 rounded-3xl bg-violeta/5 p-2 pt-4">
            <h2 className="px-3 font-titulo text-base font-semibold text-tinta">
              {m.phone ? `Vas a cubrir a ${m.alias}` : "Vas a cubrir un lugar sin unirse"}
            </h2>
            <p className="px-3 text-sm text-tinta/70">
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
            />
          </div>
        );
      })}

      {tarjetaQuorum(true)}
      {detalles}
      <VolverALaOferta slug={slug} />
    </EquipoEnVivo>
  );
}
