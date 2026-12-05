import type { OfertaPublica } from "@/lib/ofertas/publica";
import { absoluta } from "@/lib/sitio";

// Datos estructurados (schema.org) para buscadores y asistentes de IA.
//
// Los textos de la oferta los escribe el organizador: "<", ">", "&" y los
// separadores de línea Unicode (U+2028 y U+2029) salen como escapes de JSON
// (barra invertida + u + 4 dígitos hex) para que nada pueda cerrar el <script>
// ni abrir uno nuevo. El escape se arma con charCodeAt a propósito: un escape
// Unicode escrito tal cual dentro de un string de JavaScript se convierte de
// vuelta en "<" y no escaparía nada (ese fue el error de la versión anterior).
const PELIGROSOS = /[<>&]|\p{Zl}|\p{Zp}/gu;

export function jsonSeguro(datos: unknown): string {
  return JSON.stringify(datos).replace(PELIGROSOS, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}

export function JsonLd({ datos }: { datos: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonSeguro(datos) }} />;
}

const ORGANIZACION = { "@type": "Organization", name: "Kuorum", url: absoluta("/") };

type Estado = { cerrada: boolean; agotada: boolean; cancelada: boolean };

// Event para eventos; Product con su Offer para productos y preventas. El
// precio es por persona o por unidad, en MXN, como en la página.
export function datosOferta(o: OfertaPublica, slug: string, estado: Estado): Record<string, unknown> {
  const url = absoluta(`/o/${slug}`);
  const imagen = absoluta(`/o/${slug}/opengraph-image`);
  const descripcion = o.description?.replace(/\s+/g, " ").trim() || undefined;

  const disponibilidad = estado.cancelada
    ? "https://schema.org/Discontinued"
    : estado.agotada
      ? "https://schema.org/SoldOut"
      : estado.cerrada
        ? "https://schema.org/Discontinued"
        : o.type === "preventa"
          ? "https://schema.org/PreOrder"
          : o.disponibles !== null && o.disponibles <= Math.max(1, Math.ceil(o.units * 0.2))
            ? "https://schema.org/LimitedAvailability"
            : "https://schema.org/InStock";

  const oferta = {
    "@type": "Offer",
    url,
    price: (o.unit_price_cents / 100).toFixed(2),
    priceCurrency: "MXN",
    availability: disponibilidad,
    validThrough: o.deadline,
    ...(o.disponibles !== null
      ? { inventoryLevel: { "@type": "QuantitativeValue", value: o.disponibles, maxValue: o.units } }
      : {}),
    acceptedPaymentMethod: { "@type": "PaymentMethod", name: "CoDi" },
    seller: ORGANIZACION,
  };

  if (o.type === "evento") {
    return {
      "@context": "https://schema.org",
      "@type": "Event",
      name: o.name,
      description: descripcion,
      url,
      image: [imagen],
      // Ofertas anteriores a 0021_fecha_lugar.sql no tienen fecha del evento:
      // ahí se usa la fecha límite para apartar.
      startDate: o.event_starts_at ?? o.deadline,
      ...(o.event_ends_at ? { endDate: o.event_ends_at } : {}),
      ...lugarDelEvento(o, url),
      eventStatus: estado.cancelada ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
      maximumAttendeeCapacity: o.units * o.group_size,
      ...(o.disponibles !== null ? { remainingAttendeeCapacity: o.disponibles * o.group_size } : {}),
      organizer: ORGANIZACION,
      offers: oferta,
    };
  }

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: o.name,
    description: descripcion,
    url,
    image: [imagen],
    offers: oferta,
  };
}

// Presencial: Place con dirección; en línea: VirtualLocation con la página de
// la oferta (el link para entrar no se publica); no aplica: sin ubicación.
function lugarDelEvento(o: OfertaPublica, url: string): Record<string, unknown> {
  if (o.location_type === "presencial" && o.venue_name) {
    return {
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: {
        "@type": "Place",
        name: o.venue_name,
        address: o.venue_address
          ? { "@type": "PostalAddress", streetAddress: o.venue_address, addressCountry: "MX" }
          : { "@type": "PostalAddress", addressCountry: "MX" },
      },
    };
  }
  if (o.location_type === "en_linea") {
    return {
      eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
      location: { "@type": "VirtualLocation", url, ...(o.online_platform ? { name: o.online_platform } : {}) },
    };
  }
  return {};
}

// Preguntas frecuentes de la página de inicio: se muestran en la página y se
// describen igual en FAQPage.
export const PREGUNTAS_FRECUENTES = [
  {
    pregunta: "¿Qué es Kuorum?",
    respuesta:
      "Una forma de apartar y cobrar algo limitado (lugares de un evento, piezas de un producto o pedidos de una preventa) con CoDi, desde la app de tu banco.",
  },
  {
    pregunta: "¿Cómo pago?",
    respuesta:
      "Con CoDi. Al apartar te llega un cobro a la app de tu banco si estás en el celular, o ves un código QR si estás en la computadora. No necesitas tarjeta ni efectivo.",
  },
  {
    pregunta: "¿Cómo funciona el pago en grupo?",
    respuesta:
      "Quien aparta es el capitán y elige pagar todo o que cada integrante pague su parte desde su propio celular. El equipo entra cuando se paga completo.",
  },
  {
    pregunta: "¿Qué es Todo o nada?",
    respuesta:
      "La oferta solo se cobra si se junta un mínimo antes de la fecha límite. Primero te apuntas sin pagar; si se junta el mínimo te llega el cobro, y si no, no se le cobra a nadie.",
  },
  {
    pregunta: "¿Cuánto tiempo tengo para pagar?",
    respuesta:
      "El que marque la oferta. Si no pagas a tiempo, tu lugar se libera para alguien más y no se te cobra.",
  },
  {
    pregunta: "¿Cómo sé que mi pago quedó?",
    respuesta:
      "En cuanto tu banco confirma el pago ves \"¡Ya quedaste!\" con un comprobante con folio y código QR que cualquiera puede verificar.",
  },
] as const;

export function datosPreguntas(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: PREGUNTAS_FRECUENTES.map((p) => ({
      "@type": "Question",
      name: p.pregunta,
      acceptedAnswer: { "@type": "Answer", text: p.respuesta },
    })),
  };
}
