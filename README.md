# Kuorum

[![Pruebas](https://github.com/jean-rh/kuorum/actions/workflows/pruebas.yml/badge.svg?branch=master)](https://github.com/jean-rh/kuorum/actions/workflows/pruebas.yml)

> Cuando todos pagan, tu equipo entra.

Kuorum sirve para apartar y cobrar algo limitado (lugares de un evento, piezas de un producto o pedidos de una preventa) con **CoDi**, usando la API de pey.
Cada persona paga su parte desde la app de su banco, sin tarjeta y sin comisión, y el lugar se confirma solo cuando llega el webhook firmado del pago.
El organizador ve todo en vivo: quién pagó, quién falta y cuánto lleva cobrado.

**Demo:** https://kuorum-two.vercel.app

Proyecto para el Hackatón México 2026 de pey.

## Cómo funciona

```mermaid
flowchart LR
    N["Navegador<br/>(celular o computadora)"]
    B["App del banco<br/>(CoDi)"]

    subgraph V["Vercel"]
        APP["Next.js<br/>páginas, server actions<br/>y route handlers"]
        WH["/api/webhooks/pey<br/>verifica la firma"]
    end

    subgraph S["Supabase"]
        DB[("Postgres<br/>RLS y funciones<br/>security definer")]
        AUTH["Auth<br/>(organizadores)"]
    end

    PEY["API de pey<br/>CoDi QR / push"]

    N -- "apartar, unirse, me apunto<br/>(validado con zod)" --> APP
    APP -- "monto y referencia<br/>calculados en el servidor" --> DB
    APP -- "crear cobro<br/>(PEY_API_KEY)" --> PEY
    PEY -- "QR o notificación" --> B
    B -- "paga" --> PEY
    PEY -- "webhook firmado" --> WH
    WH -- "confirmar_pago<br/>(una sola transacción)" --> DB
    N -- "consulta el estado<br/>(lee lo que dice el servidor)" --> APP
    N -- "entrar al panel" --> AUTH
```

1. La persona aparta desde `/o/[slug]`. El servidor valida con zod, aparta el lugar en Postgres (con la oferta bloqueada) y calcula el monto.
2. Next.js crea el cobro CoDi en pey y muestra el QR (o lo manda como notificación al celular).
3. La persona paga desde la app de su banco.
4. pey avisa con un webhook firmado. Solo ese webhook puede marcar algo como pagado: el navegador nunca decide.
5. La pantalla cambia a "¡Ya quedaste!" con un comprobante verificable (QR que abre `/c/[codigo]`).

## Modos de pago

| Modo | Cómo cobra |
| --- | --- |
| **Individual** | Cada quien aparta y paga lo suyo. En productos, preventas y eventos individuales se puede elegir cantidad ("¿Cuántos?"), con un solo cobro y un solo folio. |
| **En equipo** | El capitán aparta el equipo y comparte una invitación (link o QR). Con "Pago todo yo" paga el total; con "Cada quien paga lo suyo" cada integrante paga su parte con su propio cobro CoDi, y quien ya pagó puede cubrir a otro con "Yo te cubro". El equipo entra solo cuando todo está pagado. |
| **Todo o nada** | La gente se apunta sin pagar ("Me apunto"). Si se junta el mínimo, a cada quien le llega su cobro; si no, nadie paga. Con **precio escalonado** ("si llegamos a 20, cuesta $80") el cobro sale al cierre, con el precio del escalón alcanzado, para que todos paguen el precio más bajo. |

Además: lista de espera cuando se agota (nunca cobra sin que la persona lo pida), panel del organizador con exportar CSV, pantalla grande en vivo, registro de entrada con el QR del comprobante y recuperación del comprobante con folio y celular.

## Seguridad

Resumen de la auditoría del proyecto:

- **Firma del webhook.** `/api/webhooks/pey` verifica la firma con `PEY_WEBHOOK_SECRET` (Standard Webhooks) y la tolerancia de tiempo antes de leer el cuerpo. Sin firma válida no llega nada a la base. Probado con firmas de otro secreto, cuerpo alterado y timestamps fuera de tolerancia (`pruebas/webhook-firma.test.ts`).
- **Idempotencia.** `confirmar_pago` corre en una sola transacción: cada webhook-id se procesa una vez, el cobro se busca por su `numRef` y, si el monto no coincide, queda en revisión. Los pagos tardíos sin lugar y los dobles pagos quedan "por devolver" en el panel, nunca se confirman de más.
- **El servidor manda.** Montos, totales, divisiones y referencias se calculan en el servidor o en la base; toda entrada (bodies, parámetros, query strings y webhooks) se valida con zod.
- **RLS y permisos por columna.** Las ofertas son de solo lectura desde el navegador y solo se exponen las columnas públicas (`grant select (...)`); `owner_id`, el WhatsApp del organizador y los datos de términos no salen. Apartados, integrantes y cobros no tienen acceso directo desde el navegador. El panel usa funciones `security definer` que siempre filtran por `auth.uid()`, así que un organizador nunca ve datos de otro (`pruebas/permisos.test.ts` aplica todas las migraciones en PGlite y lo comprueba).
- **Límites de intentos.** Apartar, unirse, apuntarse, cobrar, entrar, códigos, recuperar y comprobantes tienen límites por IP y por celular o correo, guardados en Postgres solo como hashes sha-256. Un celular no puede tener dos apartados sin pagar en la misma oferta, y cada formulario público lleva un campo trampa.
- **Encabezados de seguridad.** CSP (con `connect-src` limitado al sitio y a Supabase), `frame-ancestors 'none'` y `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `Permissions-Policy` (cámara solo en el panel) y `noindex` en páginas con tokens.
- **Llaves y datos personales.** Las llaves viven solo en variables de entorno del servidor. Los logs son JSON con ids y montos, nunca celulares, alias, correos ni IPs. Los datos personales de ofertas vencidas hace más de 12 meses se borran con una tarea diaria.

## Correr en local (sin llaves reales)

Necesitas Node.js 20 o más y Docker (para Supabase local).

```bash
git clone https://github.com/jean-rh/kuorum.git
cd kuorum
npm ci

# Pruebas: no necesitan base ni llaves
npm test
```

Para levantar la app completa con una base local y cobros simulados:

```bash
# 1. Supabase local (Postgres, Auth y un buzón de correo de prueba)
npx supabase init          # solo la primera vez; conserva supabase/migrations
npx supabase start         # imprime la URL y las llaves locales
npx supabase db reset      # aplica todas las migraciones

# 2. Variables de entorno
cp .env.example .env.local
```

Llena `.env.local` solo con valores locales o inventados:

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key que imprimió supabase start>
SUPABASE_SERVICE_ROLE_KEY=<service_role key que imprimió supabase start>
PEY_SIMULAR_COBROS=true          # no llama a pey: crea cobros falsos
PEY_API_KEY=no-se-usa-en-local
PEY_WEBHOOK_SECRET=whsec_<cualquier base64>   # p. ej. node -e "console.log('whsec_'+require('crypto').randomBytes(24).toString('base64'))"
SITIO_URL=http://localhost:3000
```

```bash
# 3. Arrancar
npm run dev
```

- Abre http://localhost:3000/entrar, pide tu acceso y abre el correo en el buzón local de Supabase (http://127.0.0.1:54324).
- Crea una oferta en `/panel/nueva`, apártala desde otra pestaña y simula el pago con:
  `npm run webhook:simular -- --numRef <numRef> --monto <pesos>`
- `PEY_SIMULAR_COBROS` se ignora siempre que `NODE_ENV` sea `production`.

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo. |
| `npm run build` / `npm start` | Compilar y servir la versión de producción. |
| `npm run lint` | ESLint. |
| `npm run typecheck` | Genera los tipos de rutas y corre `tsc --noEmit`. |
| `npm test` | Pruebas sin base real ni llaves (`pruebas/*.test.ts`): permisos y aislamiento en PGlite, firma del webhook, precio escalonado y calendario. Corren en GitHub Actions. |
| `npm run webhook:simular -- --numRef <n> --monto <pesos>` | Manda un webhook firmado a la app local para simular un pago (`--push` si el cobro fue por notificación). |
| `npm run cobro:prueba` | Crea un cobro de prueba en pey y guarda su QR. Usa la llave de pey. |
| `npm run respaldo` | Exporta las tablas y los usuarios de Auth a `respaldos/` (ignorado por git porque lleva datos personales). Solo lee. |
| `npm run piloto:resumen -- <slug>` | Conteos y tiempos de confirmación de una oferta, sin datos personales. Solo lee. |
| `npm run probar:permisos` | Revisa contra la base configurada qué puede leer la llave pública sin sesión. |
| `npm run probar:organizadores` | Revisa el aislamiento entre dos organizadores; crea y borra sus datos de prueba. |
| `npm run test:base-real` | `probar:permisos` y `probar:organizadores`. |
| `npm run probar:escalones` | Prueba de punta a punta del precio escalonado con cobros simulados; respalda antes y borra todo al terminar. |
| `npm run demos -- <correo>` | Crea o actualiza las ofertas públicas `demo-*` a nombre de ese organizador. |
| `npm run jurado:crear` | Crea la cuenta del jurado (datos en `.env.local`) y sus ofertas de ejemplo. |
| `npm run jurado:reiniciar` | Respalda, borra las ofertas de la cuenta del jurado y vuelve a crear las de ejemplo. |

Los scripts que usan `.env.local` (`respaldo`, `probar:*`, `demos`, `jurado:*`, `piloto:resumen`, `cobro:prueba`) trabajan sobre la base y la cuenta de pey que tengas configuradas: con Supabase local no tocan nada real.

## Stack

Next.js (App Router, Cache Components) · TypeScript · Tailwind CSS · Supabase (Postgres, Auth y Realtime) · zod · Vercel · API CoDi de pey ([docs.pey.mx](https://docs.pey.mx)).

Kuorum no es un producto oficial de pey ni de Banco de México.
