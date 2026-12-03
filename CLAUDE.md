@AGENTS.md

# Kuorum

> Cuando todos pagan, tu equipo entra.

Proyecto para el **Hackatón México 2026 de pey**.

## Qué es

Kuorum es una plataforma para apartar y cobrar algo limitado (lugares de un evento, piezas de un producto o pedidos de una preventa) con **CoDi**, usando la API de pey.

- **Pago individual:** una persona paga lo suyo.
- **Pago en grupo (pago dividido):** el total se reparte entre varias personas y cada una paga su parte.
- **Modo Todo o nada:** solo se cobra cuando se junta un mínimo. Si no se alcanza, no se cobra.

## Stack

- Next.js con App Router, TypeScript y Tailwind CSS
- Supabase: Postgres, Auth y Realtime
- Despliegue en Vercel
- Validación con zod
- Documentación de pey: https://docs.pey.mx

## Reglas

1. **Idioma y diseño:** la interfaz va en español de México y se diseña primero para celular (mobile-first).
2. **Solo el webhook firmado de pey puede marcar un pago como pagado.** Hay que verificar la firma del webhook con `PEY_WEBHOOK_SECRET` antes de confiar en él. El navegador nunca decide si algo está pagado; a lo mucho lo muestra a partir de lo que dice el servidor (por ejemplo, vía Supabase Realtime).
3. **Montos y referencias se calculan en el servidor.** Nunca se aceptan montos, totales, divisiones ni referencias que vengan del cliente.
4. **Las llaves viven solo en variables de entorno.** Nunca en código del cliente ni en el repositorio. Solo las variables con prefijo `NEXT_PUBLIC_` pueden llegar al navegador. `PEY_API_KEY`, `PEY_WEBHOOK_SECRET` y `SUPABASE_SERVICE_ROLE_KEY` solo se usan en código de servidor (route handlers, server actions, server components).
5. **Toda entrada del usuario se valida con zod en el servidor**, incluyendo bodies, parámetros de ruta, query strings y payloads de webhooks.
6. **Antes de escribir código para la API de pey, consulta la documentación oficial** (https://docs.pey.mx) en vez de suponer nombres de campos o endpoints.

## Variables de entorno

Listadas en `.env.example` (solo nombres, sin valores). Los valores reales van en `.env.local`, que está ignorado por git.

| Variable | Dónde se usa |
| --- | --- |
| `PEY_API_KEY` | Solo servidor |
| `PEY_WEBHOOK_SECRET` | Solo servidor (verificar firma del webhook) |
| `NEXT_PUBLIC_SUPABASE_URL` | Cliente y servidor |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Cliente y servidor |
| `SUPABASE_SERVICE_ROLE_KEY` | Solo servidor |

## Identidad visual

| Nombre | Hex | Uso sugerido |
| --- | --- | --- |
| Violeta | `#5B3DF5` | Color principal de marca |
| Verde | `#22C55E` | Pagado / éxito |
| Ámbar | `#F59E0B` | Pendiente / advertencia |
| Coral | `#F43F5E` | Error / expirado |
| Tinta | `#0E0E1A` | Texto y fondos oscuros |
| Hueso | `#F6F5FB` | Fondos claros |

Tipografías:

- **Space Grotesk** para títulos
- **Inter** para texto
