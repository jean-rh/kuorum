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
6. **En componentes de servidor no se usa la hora actual sin marcar la página como dinámica.** El proyecto usa Cache Components y Partial Prefetching, así que `Date.now()`, `new Date()` sin argumentos o `Math.random()` necesitan `await io()` (de `next/cache`) justo antes, dentro de un `<Suspense>`. Lo mismo aplica a librerías que leen la hora por dentro, como Supabase al revisar el token: por eso `createClient()` de `src/lib/supabase/server.ts` ya llama a `io()`. Si algo depende del tiempo y se puede calcular en la base con `now()`, mejor ahí.
7. **Antes de escribir código para la API de pey, consulta la documentación oficial** (https://docs.pey.mx) en vez de suponer nombres de campos o endpoints.
8. **Nunca se prueba sobre las demos públicas** (`demo-evento`, `demo-equipos`, `demo-preventa`, `demo-producto`): la base es la misma en local y en producción, y cada apartado de prueba le quita lugar a quien las está viendo. Para probar, crea una oferta marcada como prueba (slug que empiece con `prueba-` y nombre que empiece con "Prueba") y, al terminar, bórrala con sus apartados, integrantes y cobros (en ese orden: cobros, integrantes, reservaciones y oferta), después de `npm run respaldo`.

## Reglas de ofertas

- **Personas por equipo** (`group_size`, solo en eventos): entero de 1 a 100. Con 1 es individual ("Individual: cada quien paga su lugar"); con 2 o más es en equipo ("Cada integrante paga su parte con su propio cobro CoDi"). Productos y preventas siempre son de 1.
- **Unidades disponibles** (`units`): entero de 1 a 10,000. Su nombre depende del caso: "Lugares" (evento individual), "Equipos" (evento con 2 o más personas por equipo), "Piezas" (producto) y "Pedidos" (preventa). Los textos salen de `textosUnidad` en `src/lib/ofertas/textos.ts`.
- **Precio** (`unit_price_cents`): siempre es por persona o por unidad. En equipos, el total por equipo es precio × integrantes.
- **Mínimo de Todo o nada** (`min_units`): opcional, entero, nunca mayor que las unidades y solo con 1 persona por equipo (CHECK en `0014_todo_o_nada.sql`). Con mínimo, la fecha límite es obligatoria y se pide el "tiempo para pagar al llegar al mínimo" (`quorum_payment_minutes`, 6 a 1,440, por defecto 60).
- Los campos numéricos son `type="number"` con `step` 1 e `inputMode="numeric"`, pero el servidor vuelve a validar todo con zod (`src/lib/ofertas/esquema.ts`). La base lo refuerza con restricciones CHECK (`supabase/migrations/0003_limites.sql`).
- La página pública muestra la disponibilidad así: "5 de 8 equipos disponibles".
- **Fecha y ubicación del evento** (`0021_fecha_lugar.sql`, solo eventos): "Fecha y hora del evento" (`event_starts_at`, obligatoria en eventos nuevos; la fecha límite para apartar no puede ser después) y "Termina" opcional (`event_ends_at`, después del inicio). "¿Dónde es?": Presencial (`venue_name` obligatorio, `venue_address` opcional con link a Google Maps), En línea (`online_platform` opcional; el link para entrar nunca se guarda ni se publica) o No aplica (`location_type` null). Textos en `src/lib/ofertas/evento.ts`. El código funciona con la base anterior a 0021 (sin fecha ni lugar), pero crear un evento necesita la migración.
- **Máximo por persona** (`max_per_person`, `0019_cantidad.sql`): opcional, entero de 1 a las unidades y solo con 1 persona por equipo. Vacío = sin límite. Cuenta lo que ese celular ya pagó más lo que aparta.

## Plantillas y duplicar

- `/panel/nueva` empieza con cuatro plantillas (`PLANTILLAS` en `src/lib/ofertas/plantillas.ts`, elegidas en `NuevaOferta`, `src/app/panel/nueva/nueva-oferta.tsx`): Preventa (Todo o nada, mínimo 15), Clase o taller (evento individual), Torneo o equipo (equipos de 5) y Pieza de Marketplace (1 pieza, 10 minutos para pagar), más "Empezar desde cero". Llenan el formulario con un ejemplo editable y fechas sugeridas, y ocultan lo que no aplica (`ocultos`; con valor, va en un input oculto). "Ver todas las opciones" los muestra y un campo con error nunca queda oculto. Solo es interfaz: el servidor valida igual.
- Sin mínimo (y con 1 persona por equipo y más de 1 unidad), el formulario muestra "¿Quieres que el precio baje si se junta más gente? Usa Todo o nada.": el enlace (`cambiarATodoONada` en `src/app/panel/nueva/formulario.tsx`) muestra el mínimo aunque la plantilla lo oculte, sugiere la mitad de las unidades y lo enfoca.
- "Duplicar" en cada tarjeta de `/panel` abre `/panel/nueva?duplicar=<id>`: `cargarOfertaParaDuplicar` (`src/lib/panel/datos.ts`, service_role filtrado por dueño) copia todo menos fechas, slug y actividad, y la deja sin "Publicar ahora" (borrador).

## Cantidad por compra

- En productos, preventas y eventos individuales (nunca equipos) la hoja pregunta "¿Cuántos?" (− / +, flechas o teclado), de 1 a lo que queda, al máximo por persona y al tope de $1,000,000 por cobro (`maximoPorCompra` en `src/app/o/[slug]/page.tsx`). Solo es interfaz: zod (`cantidad` en `src/lib/apartados/esquema.ts`) y la base lo vuelven a revisar.
- `apartar_lugar` y `comprometerse` reciben `p_cantidad` (1 por defecto) y, con la oferta bloqueada, crean UNA reservación con `units` = cantidad y un integrante con `share_cents` = precio × cantidad: un solo cobro, un solo folio y un solo comprobante. Los conteos y `confirmar_pago` ya suman `reservations.units`; en Todo o nada la cantidad cuenta para el mínimo.
- `revisar_cantidad` (misma migración): un celular no puede tener dos apartados sin pagar (apartado vigente o compromiso) en la misma oferta (`celular_con_apartado`), pero sí volver a comprar después de pagar, hasta el máximo por persona (`maximo_por_persona`).
- El comprobante, la pantalla del apartado, el panel (`× 3`) y el CSV (columna Cantidad) muestran la cantidad. El código funciona también con la base anterior a 0019 (cantidad 1 y sin máximo).

## Variables de entorno

Listadas en `.env.example` (solo nombres, sin valores). Los valores reales van en `.env.local`, que está ignorado por git.

| Variable | Dónde se usa |
| --- | --- |
| `PEY_API_KEY` | Solo servidor |
| `PEY_WEBHOOK_SECRET` | Solo servidor (verificar firma del webhook) |
| `NEXT_PUBLIC_SUPABASE_URL` | Cliente y servidor |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Cliente y servidor |
| `SUPABASE_SERVICE_ROLE_KEY` | Solo servidor |
| `SITIO_URL` | Solo servidor. URL pública (https://dominio) para sitemap, robots, canonical, imágenes OG, JSON-LD y el QR del comprobante (que nunca usa los encabezados de la petición). Si falta, se usa `VERCEL_PROJECT_PRODUCTION_URL` y luego `http://localhost:3000` (`src/lib/sitio.ts`). |
| `CONTACTO_CORREO` | Solo servidor. Correo de contacto que muestran `/privacidad` y `/terminos` (`correoContacto` en `src/lib/legal.ts`). Si falta, dicen que pronto se publica. |
| `PEY_SIMULAR_COBROS` | Solo servidor y solo desarrollo. Con `true`, Kuorum no llama a pey y crea cobros falsos (ver `src/lib/cobros.ts`). Se ignora siempre que `NODE_ENV` sea `production`. |
| `JURADO_CORREO`, `JURADO_CONTRASENA` | Solo `.env.local`, para `npm run jurado:crear` y `jurado:reiniciar`. No van en Vercel. |
| `CRON_SECRET` | Solo servidor. Secreto que Vercel manda como `Authorization: Bearer` al cron `/api/cron/mantener-activo`; sin él, la ruta responde 401. Va en las variables del proyecto en Vercel (16+ caracteres aleatorios). |

## Cobros CoDi

- Al apartar se crea el cobro en pey (`src/lib/pey.ts`) **siempre como QR** (`metodoPorDispositivo` en `src/lib/cobros.ts`; el push fallaba seguido en celular). En celular (`esCelular`), bajo el QR va "Guardar QR" (`GuardarQr`, descarga la imagen; en iPhone abre compartir para "Guardar imagen") y "Abre la app de tu banco → CoDi → Leer QR → elige la imagen de tu galería". "Mejor mándamelo a mi celular" (`CambiarMetodo`) queda como opción secundaria. Si un push falla (salvo `INVALID_STATE`), `generarCobro` crea un QR nuevo y la pantalla dice "No pudimos mandarlo a tu celular, usa este QR" (cookie `COOKIE_RESPALDO_QR` con el numRef). El cobro del quórum sigue saliendo por push. La cuenta regresiva (`Esperando`, prop `metodo`) dice "Abre la notificación de tu banco" o "Escanea el QR con la app de tu banco".
- Dentro del cobro (QR o push, individual y equipos) va "¿Primera vez con CoDi?" (`PrimeraVezCodi` en `src/app/o/[slug]/apartado/[id]/primera-vez-codi.tsx`), cerrado por defecto: tres pasos, qué hacer si el banco pide activar CoDi y un enlace a la página oficial de CoDi en banxico.org.mx (sin logos). A los 60 s en la pantalla de espera se abre solo con un aviso amable, salvo que la persona ya lo haya abierto o cerrado. En el equipo sale una sola vez (prop `ayudaCodi` de `Pago`): en el cobro propio si está activo; si no, en el primer cobro de "Yo te cubro".
- pey no tiene un cobro CoDi por enlace que abra la app del banco (revisado en docs.pey.mx, versión 2026-10-20): `/codi/qr` y `/codi/pn` no regresan URL. Lo más cercano es `POST /payment-link/create`, una página de pago hospedada por pey (`app.pey.mx/payment-link/...`) sin selector de CoDi ni `numRef`, así que no encaja con `confirmar_pago`; no se usa.
- Cada cobro tiene un `numRef` único de 1 a 7 dígitos (columna `charges.num_ref`). La vigencia del cobro es lo que le queda al apartado, con mínimo 360 segundos por regla de pey.
- Si pey falla al apartar, el lugar se libera de inmediato. El error completo solo se registra en el servidor.
- `INVALID_STATE` de pey (400, "API key does not have CoDi enabled"): reintentar no sirve. `generarCobro` regresa `pagos_no_disponibles`, guarda el tipo en `charges.fallo_tipo` (`0030_pagos_no_disponibles.sql`; sin ella solo cancela) y la persona ve `MENSAJE_PAGOS_NO_DISPONIBLES` ("Los pagos de esta oferta no están disponibles por ahora. Avísale al organizador."; `mensajeCobroFallido` en `src/lib/cobros.ts`) al apartar, unirse, cambiar de método o cubrir. En Todo o nada, `cobrarApartado` libera el apartado en vez de marcarlo para reintentar y su pantalla muestra el mismo mensaje. Al unirse a un equipo el integrante se queda en el equipo (su plaza no ocupa un lugar de la oferta) y el equipo vence solo.
- Para simular un pago: `npm run webhook:simular -- --numRef <numRef> --monto <pesos>` (agrega `--push` si el cobro fue por push).
- El webhook confirma pagos con `confirmar_pago` (`supabase/migrations/0007_confirmar.sql`, versión actual en `0013_cubrir.sql`), en una sola transacción: un webhook-id se procesa una vez, el cobro se busca por `numRef` y, si el monto no coincide, queda en `revisar`. Un pago tardío se confirma solo si todavía hay lugar; si no, queda en `reembolso_pendiente`. Los dos casos aparecen en "Pagos por atender" del panel.
- Un lugar se libera solo en cuanto vence: los conteos (`available_units`, `committed_units`, `apartar_lugar`, `confirmar_pago`) solo cuentan apartados con `expires_at > now()`. Marcarlos `vencido` en la base es solo para tenerla al día: lo hace `vencer_apartados` (`supabase/migrations/0008_vencer.sql`, versión actual en `0012_confirmar_equipos.sql`) al consultar el estado del apartado y, si hay pg_cron, una tarea cada minuto (`0009_limpieza.sql`). No se usan crons de Vercel para vencer apartados (el único cron de Vercel es el de mantener activa la base; ver "Operación").
- Los logs del webhook no llevan datos personales: solo webhook-id, numRef, tipo y montos.

## Equipos

- En ofertas con 2 o más personas por equipo, el capitán aparta con `apartar_equipo` (`supabase/migrations/0010_equipos.sql`): una reservación `grupo` ocupa 1 unidad, con nombre del equipo, modo de pago (`todo` o `dividido`), integrantes esperados, `total_cents` y un `invite_token` aleatorio distinto del id.
- "Pago todo yo": el cobro del capitán es precio × integrantes. "Cada quien paga lo suyo": su cobro es solo su parte. Los montos los calcula la función.
- `confirmar_pago` (`0012_confirmar_equipos.sql`) marca pagado a cada integrante y confirma el equipo solo cuando pagaron las `expected_members` plazas ("Cada quien paga lo suyo") o el capitán pagó el total ("Pago todo yo"), y lo pagado cubre `total_cents`; mientras tanto regresa `pago_parcial`. Todo con la reservación bloqueada, así que dos pagos simultáneos no la dejan atorada ni la confirman de más.
- Si el equipo vence sin completarse, `liberar_equipo` (desde `vencer_apartados` o desde un pago tardío, que regresa `equipo_vencido`) libera su lugar y pasa a `reembolso_pendiente` a quienes ya pagaron. Un pago tardío confirma al equipo solo si lo completa, hay lugar y nadie del equipo quedó ya por devolver.
- Pantalla del capitán: `/o/[slug]/equipo/[id]`.
- Invitación: `/e/[token]`. Bajo "Invitar a mi equipo" va el QR de ese link (`qrSvg` de `src/lib/qr.ts` con `absoluta`, nunca los encabezados), para unirse con la cámara. Cada integrante se une con su propio celular vía `unirse_equipo` (`supabase/migrations/0011_unirse.sql`), que con la reservación bloqueada rechaza equipos completos, vencidos, confirmados, con "Pago todo yo" o con ese celular repetido. Su parte es `total_cents / expected_members`.
- Pantalla de pago del integrante: `/e/[token]/pago/[integrante]`. El id de la reservación nunca llega a su navegador.
- El capitán y los integrantes ven la misma pantalla del equipo (`PantallaEquipo` en `src/app/o/[slug]/equipo/[id]/pantalla.tsx`): arriba su propio cobro y cuenta regresiva, luego la barra del quórum (un círculo por plaza: gris si falta unirse, ámbar si falta pagar, verde si pagó) y el botón "Invitar a mi equipo". La barra se actualiza cada 2 s con `/api/e/[token]/equipo`, que solo devuelve iniciales, estados, conteos y el alias de quien cubre una plaza: nunca celulares ni el alias completo de los demás.
- "Yo te cubro" (`supabase/migrations/0013_cubrir.sql`): en "Cada quien paga lo suyo", quien ya pagó puede cubrir una plaza pendiente (sin unirse o unida sin pagar). `cubrir_plaza`, con la reservación bloqueada, la aparta para quien cubre (`members.payer_member_id`; una plaza libre se ocupa con un integrante sin celular) y regresa `plaza_cubierta` si alguien más ganó. La plaza se identifica por su número en la barra (orden de `ordenarIntegrantes` en `src/lib/apartados/equipo.ts`, el mismo que usa la función), nunca por el id del integrante. El cobro es por la parte de la plaza, con `charges.payer_member_id` = quien cubre y el push a su celular, nunca al de la persona cubierta. Al pagar cualquier cobro de una plaza, `confirmar_pago` cancela los demás pendientes de esa plaza; un segundo pago de una plaza ya pagada queda en `reembolso_pendiente` (`doble_pago`).

## Todo o nada

- Solo ofertas individuales con mínimo. Mientras no se junta el mínimo, en `/o/[slug]` el botón dice "Me apunto" y la persona se apunta con `comprometerse` (`supabase/migrations/0014_todo_o_nada.sql`): con la oferta bloqueada crea una reservación `comprometido` sin cobro y sin `expires_at`, rechaza el mismo celular dos veces en la oferta (`celular_ya_apuntado`) y respeta las unidades. Regresa `compromisos`, `minimo` y `alcanzo_minimo` (true solo si ese compromiso fue el que llegó al mínimo).
- Los compromisos ocupan unidades: `available_units` y `committed_units` los cuentan.
- La página muestra el marcador "9 de 15 · faltan 6" con barra; al apuntarse, la pantalla "¡Ya estás apuntado!" con "Compartir el link" (`navigator.share`, o copiar si no hay).
- Cada compromiso tiene su link: `/o/[slug]/apartado/[id]` (la misma pantalla del apartado). Mientras se junta el mínimo dice "Estás apuntado" y se actualiza sola.
- Al llegar al mínimo (`supabase/migrations/0015_quorum.sql`): en la misma transacción de `comprometerse`, con la oferta bloqueada, se escribe `offers.quorum_reached_at` (una sola vez; un trigger impide que el dueño lo toque) y todos los compromisos pasan a `apartado` con `expires_at = now() + quorum_payment_minutes` y `cobro_por_generar = true`. Después de responder (`after`), `generarCobrosQuorum` (`src/lib/quorum.ts`) crea un cobro push por persona a su propio celular, reclamando cada apartado antes de cobrar; si pey falla, se registra y la marca vuelve a true para reintentar al abrir su link. Respeta `PEY_SIMULAR_COBROS`.
- Ya con quórum, cada quien sigue el flujo normal (cobro, webhook, vencimiento) y `apartar_lugar` acepta la oferta para apartados normales; `comprometerse` rechaza con `minimo_alcanzado`.
- Si pasa la fecha límite sin quórum, la oferta se muestra "Cancelada: no se juntó el mínimo" (se calcula al consultar) y `cerrar_sin_minimo` pasa los compromisos a `cancelado` para tener la base al día. Nadie recibe cobro.
- La página pública tiene tres estados: juntando ("Me apunto" y marcador), "¡Se juntó el mínimo! Revisa la app de tu banco" (y "Apartar" normal) o cancelada.

## Precio escalonado (Todo o nada)

- Opcional y solo con mínimo (`0034_precio_escalonado.sql`): hasta 2 escalones (`tier1_units`/`tier1_price_cents`, `tier2_units`/`tier2_price_cents`), "si llegamos a 20, cuesta $80". El precio base aplica al llegar al mínimo. CHECK `offers_escalones_check` y zod (`revisarEscalones` en `src/lib/ofertas/esquema.ts`): mínimo < escalón 1 < escalón 2 ≤ unidades, cada uno más barato que el anterior, y el 2 necesita el 1. Se piden en Nueva oferta ("Precio escalonado (opcional)", campos `escalon1Unidades`…) y "Duplicar" los copia.
- **Con escalones el cobro no sale al juntarse el mínimo, sino al cierre**, porque el precio puede seguir bajando: `comprometerse` solo marca `quorum_reached_at` y sigue aceptando "Me apunto" hasta la fecha límite o hasta llenar. Sin escalones, todo funciona igual que antes.
- `cerrar_escalonada(oferta, p_anticipado)`: con la oferta bloqueada y una sola vez (`offers.cierre_cobrado_at`, protegida por trigger), calcula el precio del escalón alcanzado (`precio_escalonado`, sumando `units` de los compromisos), reescribe `members.share_cents = precio × cantidad`, pasa los compromisos a `apartado` con `expires_at = now() + quorum_payment_minutes` y `cobro_por_generar = true`, y guarda `precio_cierre_cents`. Desde ahí, el flujo de siempre (`generarCobrosQuorum`, webhook, vencimiento). El monto lo calcula la base; `precioVigente` (`src/lib/ofertas/escalones.ts`) solo es para mostrar.
- Quién cierra (`cerrarYCobrar` y `cerrarEscalonada` en `src/lib/quorum.ts`): cualquier pantalla de la oferta abierta después de la fecha límite (`/o/[slug]`, el link del apuntado, que se recarga solo al vencer, `/panel/[oferta]` y la pantalla grande), el cron diario (`escalonadas_por_cerrar` en `/api/cron/mantener-activo`) y el dueño con "Cerrar y cobrar ahora" en `/panel/[oferta]` (`CerrarYCobrar`, solo con el mínimo juntado y sin cerrar; confirmación "Se enviarán N cobros de $X"; `cerrarYCobrarAhora` revisa dueño de la sesión y llama con `p_anticipado`). Un segundo cierre no hace nada.
- Una oferta con escalones nunca crea apartados directos ni lista de espera (triggers `reservations_sin_apartados_escalonada` y `waitlist_sin_escalonada`, `todo_o_nada_no_disponible`): pagarían el precio base antes del cierre.
- `/o/[slug]`: precio actual en grande, "Precio actual $90 · 3 más y baja a $80 para todos", la lista de escalones con el alcanzado marcado y "Los cobros se envían al cierre, con el precio alcanzado". Cerrada antes de tiempo, se muestra cerrada.
- Pruebas: `pruebas/escalones.test.ts` (PGlite, en CI) y `npm run probar:escalones` (base real con `PEY_SIMULAR_COBROS`; corre `respaldo` antes, crea un organizador temporal y ofertas `prueba-escalones-…`, nunca toca demos ni jurado, y borra todo al terminar). El código funciona sin 0034 (sin escalones); crear una oferta con escalones la necesita.

## Lista de espera

- Solo ofertas individuales (1 persona por equipo). Si está agotada, el botón de `/o/[slug]` dice "Avísame si se libera un lugar" (o "una pieza"…): pide alias y celular (con `CampoTrampa` y `AceptarAlContinuar`) y `unirseAListaEspera` llama a `unirse_lista_espera` (`supabase/migrations/0032_lista_espera.sql`), que con la oferta bloqueada rechaza si hay lugar (`hay_lugar`), si el celular tiene un apartado sin pagar o llegó a su máximo (`revisar_cantidad`) y, si ya estaba formado con el mismo alias, regresa su token; con otro alias, `celular_en_fila`. Límite `espera`.
- Tabla `waitlist` (solo service_role): orden por `turno`, `token` de 64 hex (nunca el id) y `estado` (`esperando`, `con_lugar`, `fuera`). La pantalla es `/o/[slug]/espera/[token]` (noindex, se guarda en "Ya tienes un apartado aquí" como "Estás en la lista de espera"): su número en la fila, se actualiza cada 3 s con `/api/espera/[token]` (`estado_lista_espera`, sin celulares ni datos de otros).
- `promover_lista_espera` (oferta bloqueada): mientras haya unidades libres, le da a la primera persona de la fila una reservación `apartado` de 10 minutos (`minutos_lista_espera`) **sin cobro** y sin `cobro_por_generar`. La llaman `estado_lista_espera` (cada consulta de la pantalla), `apartar_lugar` (antes de contar, así un lugar liberado es primero de la fila), `unirse_lista_espera`, la página de la oferta (`promoverFila` en `src/lib/espera.ts`, antes de mostrar disponibles) y pg_cron cada minuto (`kuorum-promover-lista-espera`). Si la persona tiene otro apartado sin pagar, se salta este turno; si ya compró su máximo, queda `fuera`.
- **Nunca se cobra sin que la persona lo pida** (regla del hackatón: nada de cobros no solicitados). El cobro solo lo crea `pagarDesdeLaFila` (`src/app/o/[slug]/espera/[token]/acciones.ts`) cuando la persona toca "Pagar" en su pantalla; si ya tiene cobro, la manda a `/o/[slug]/apartado/[id]`. Si no toca "Pagar" a tiempo, el apartado vence como cualquier otro y el lugar pasa a la siguiente persona.
- Panel: `/panel/[oferta]` muestra "N personas esperan un lugar" y cuántas ya recibieron lugar sin pagar (`mis_lista_espera`, filtrada por dueño). `borrar_listas_cerradas` (pg_cron cada hora) borra las filas un día después de la fecha límite.

## Panel del organizador

- Entrar (`/entrar`): el correo trae el enlace mágico y un código de 6 dígitos. Tras pedirlo, la pantalla permite escribir el código (`verificarCodigo` en `src/app/entrar/acciones.ts`, zod, límite `codigo` y `verifyOtp` con `type: "email"`); el enlace sigue llegando a `/auth/callback`. Los dos caminos redirigen con `rutaInternaSegura(siguiente)`. La plantilla del correo está en `supabase/templates/enlace-magico.html` y se pega a mano en Supabase (Authentication → Email Templates → Magic Link, con `{{ .Token }}`); "Email OTP Length" debe ser 6.

- Tras pedir el acceso: "Te enviamos un código a [correo]. Si no lo ves en 1 minuto, revisa tu carpeta de spam o promociones." y "Reenviar código", deshabilitado 60 s con cuenta regresiva (`ESPERA_REENVIO` en `src/app/entrar/formulario.tsx`); reenvía con `enviarEnlace` (mismo zod, honeypot y límite `entrar`) y reinicia la espera.
- Pegar el código: el campo acepta "123 456" o "Tu código: 123456" (se quedan los dígitos) y, si llegan los 6 de golpe (pegado o autocompletado `one-time-code`), se manda solo. La plantilla también va en "Confirm signup" (primer acceso de un correo nuevo).
- Límite de correos (Supabase `over_email_send_rate_limit`/429 o el límite `entrar` propio): "Enviamos muchos correos seguidos. Espera unos minutos o usa el código del último correo." con el botón "Escribir el código del último correo".
- **Cuenta del jurado** (`/entrar/jurado`, enlace discreto "Acceso para el jurado" bajo el formulario, conserva `siguiente=`): correo y contraseña solo para la cuenta con `app_metadata.jurado = true` (solo service_role la escribe). `entrarJurado` (`src/app/entrar/jurado/acciones.ts`, zod, honeypot, límite `jurado` por IP y correo) cierra la sesión de cualquier otra cuenta con el mismo mensaje que datos incorrectos y redirige con `rutaInternaSegura`. No hay registro con contraseña.
  - `npm run jurado:crear` (`scripts/jurado.ts`): lee `JURADO_CORREO` y `JURADO_CONTRASENA` (12+) de `.env.local`, crea la cuenta o le vuelve a poner la contraseña y, si no tiene ofertas, crea las de ejemplo. Se niega a convertir una cuenta existente sin la marca.
  - Ofertas de ejemplo (slug `jurado-`, `esEjemploJurado` y `TEXTO_EJEMPLO` en `src/lib/ofertas/demo.ts`: "Oferta de ejemplo · actividad simulada" en la oferta pública, la tarjeta de `/panel` y un aviso en `/panel/[oferta]`; fuera del sitemap): `jurado-evento` (individual con cantidad: confirmados, esperando pago, vencido y un pago en revisión), `jurado-equipos` (Pago todo yo, Cada quien paga lo suyo y un equipo a medias), `jurado-producto` (agotado, con lista de espera) y `jurado-preventa` (Todo o nada, 13 de 20). Alias y equipos con "(ejemplo)" ("Ana (ejemplo)"), celulares ficticios `55000xxxxx`, cobros con `simulated = true` insertados directo (nunca pasan por pey).
  - `npm run jurado:reiniciar`: respaldo y luego borra TODAS las ofertas de la cuenta del jurado (cobros, integrantes, lista de espera, reservaciones y oferta) y vuelve a crear las de ejemplo. Solo toca la cuenta con la marca.

- Todo lo lee con el cliente de la sesión y funciones `security definer` de `supabase/migrations/0016_panel.sql` que siempre filtran por `offers.owner_id = auth.uid()`: un organizador nunca ve ofertas, apartados ni cobros de otro. members, charges y reservations no tienen acceso directo desde el navegador (reservations desde `supabase/migrations/0027_reservaciones_servidor.sql`). La excepción es `cargarOfertaPropia` (`src/lib/panel/datos.ts`), que revisa el dueño con service_role porque el navegador no puede leer `owner_id`.
- `/panel`: cada oferta con tipo, estado (`mis_ofertas_resumen`, calculado en la base con `now()`: borrador, juntando, quórum alcanzado, activa, llena, cerrada, cancelada), unidades ocupadas de total y total cobrado (cobros `pagado`).
- `/panel/[oferta]` (id de la oferta): cuatro números (confirmados, esperando pago, total cobrado y confirmación promedio = segundos del cobro creado a `charges.webhook_at`, que pone un trigger al llegar el webhook) y la lista de apartados (`mis_apartados`, celular solo con los últimos 4 dígitos), que se actualiza cada 5 s con `/api/panel/[oferta]`.
- Arriba de la lista, un buscador por folio (acepta `K-0001234`, `0001234` o `1234`; `coincideFolio` en `src/lib/panel/tipos.ts`) que filtra en el navegador contra todos los numRef de cada apartado, incluidos los de cada integrante de un equipo. Cada apartado confirmado tiene "Ver comprobante", que abre `/c/[codigo]` en otra pestaña (uno por integrante pagado en equipos). Los folios y códigos salen de `mis_comprobantes` (`supabase/migrations/0018_panel_comprobantes.sql`), filtrada por dueño, que solo da el código si el comprobante es válido; si falla, el panel sigue sin enlaces.
- "Pagos por atender": "Marcar como resuelto" (con confirmación) llama a `resolver_pago`, que pone `charges.resolved_at`; el estado del cobro no cambia.
- "Exportar CSV": `/panel/[oferta]/exportar` (`exportar_apartados`), una fila por persona con el celular completo. Solo el dueño.
- Pruebas contra la base real: `npm run probar:permisos` (llave pública sin sesión) y `npm run probar:organizadores` (dos organizadores con sesión; crea usuarios y datos de prueba y los borra al terminar).

## Pantalla grande

- "Pantalla grande" en `/panel/[oferta]` abre `/o/[slug]/en-vivo` en otra pestaña (`PantallaGrande` en `src/app/o/[slug]/en-vivo/pantalla.tsx`), con "Pantalla completa" (`requestFullscreen` necesita un clic) y Wake Lock. **Solo el dueño** (sesión y `cargarOfertaPropiaPorSlug`, service_role filtrado por dueño): muestra alias, así que no es pública como `/o/[slug]`. Sin sesión, a `/entrar?siguiente=`; con otra cuenta, 404. noindex (metadata y `X-Robots-Tag`).
- Siempre oscura (fondo Tinta): nombre, "7 de 10" enorme con barra (confirmados de las unidades; en Todo o nada, mientras se junta, apuntados del mínimo con "Faltan 3 para que se arme"), los alias que confirman (en equipos, los equipos completos; en Todo o nada, también los apuntados) con `motion-safe:animate-entra`, y el QR del link de la oferta (`qrSvg` con `absoluta`) abajo a la derecha.
- Se actualiza cada 3 s con `/api/panel/[oferta]/en-vivo` (`cargarEnVivo` en `src/lib/panel/datos.ts`, sobre `mis_apartados`): solo alias, nombre del equipo, cantidad y conteos; el celular enmascarado se descarta en el servidor. Al llegar al mínimo o al confirmarse todas las unidades con la pantalla abierta, confeti (`Confeti`, canvas; con "reducir movimiento" no se dibuja) y el aviso "¡Se juntó el mínimo!" / "¡Se agotaron los lugares!" en una región `role="status"`.

## Entrada (check-in)

- `/panel/[oferta]/entrada` (solo el dueño, `Escaner` en `src/app/panel/[oferta]/entrada/escaner.tsx`): abre la cámara trasera y lee el QR del comprobante con `BarcodeDetector` si el navegador lo soporta y con `jsqr` (importado solo si hace falta) si no. `codigoDelQr` saca el código de la URL `/c/[codigo]`. Abajo, "¿No lee el QR?" registra por folio (`K-0001234`, `0001234` o `1234`).
- `registrarEntrada` (server action, zod) llama a `registrar_entrada` (`supabase/migrations/0031_entrada.sql`), que con el cobro bloqueado (`FOR UPDATE`) revisa dueño y oferta, que el comprobante sea válido (mismas reglas que `/c/`) y que no haya entrado, y pone `charges.checked_in_at` una sola vez (un trigger impide cambiarla). Dos lecturas al mismo tiempo: la segunda responde `ya_entro`. De un cobro de otra oferta solo dice `otra_oferta`, sin datos.
- Pantalla completa: verde "Puede pasar" (alias, cantidad o equipo), ámbar "Ya entró a las 19:42", coral con el motivo (otra oferta, no pagado, pago devuelto, no existe, no es de Kuorum). La entrada es por comprobante: en "Pago todo yo" el del capitán hace entrar al equipo completo; con cantidad, a todas sus unidades (`personas_del_cobro`).
- Panel: "Entraron 12 de 20" (personas confirmadas, `mis_entradas`) con "Registrar entradas", y la columna Entrada en el CSV. Sin 0031 el panel sigue sin ese número.
- La cámara solo se permite en `/panel` (`Permissions-Policy: camera=(self)` en `next.config.ts`; en el resto, `camera=()`). El enlace al check-in es un `<a>` (recarga) y, si aun así el documento trae la cámara bloqueada, la pantalla se recarga una vez.

## Ventajas de CoDi

- "Pago confirmado en 3.2 segundos" en "¡Ya quedaste!" (`Confirmado`, prop `confirmacion`) y en `/c/[codigo]`: de `charges.created_at` a `charges.webhook_at` (`segundosConfirmacion` y `textoConfirmacion` en `src/lib/confirmacion.ts`). Sin `webhook_at` no se muestra.
- **Ningún texto fijo promete un tiempo exacto** ("en segundos", "al instante"): los tiempos solo se muestran medidos. La portada dice "Sin comisión. El pago se confirma solo."
- Panel `/panel/[oferta]`: tarjeta "Sin comisiones" con el total cobrado y la comisión aprox. que habría costado con tarjeta, aclarada como estimación y sin nombrar empresas. El porcentaje vive solo en `COMISION_TARJETA_ESTIMADA` (`src/lib/comisiones.ts`).

## QR ampliables

- Todo QR (pago, comprobante e invitación del equipo) va en `QrAmpliable` (`src/components/qr-ampliable.tsx`) con "Toca para ampliar" debajo: al tocarlo abre un `<dialog>` (`showModal`) a pantalla completa en blanco, con el QR lo más grande posible, el monto o folio debajo y "Cerrar" grande. Se cierra con Esc o tocando fuera del QR; el foco va a "Cerrar" y regresa al QR. Mientras está abierto pide Wake Lock (`screen`) si existe, lo vuelve a pedir al regresar a la pestaña y lo suelta al cerrar. Los QR SVG se dibujan con `SvgQr`.

## Comprobante verificable

- El comprobante de "¡Ya quedaste!" (folio `K-` + numRef) es un boleto con un QR que abre `/c/[codigo]`. `codigo` es `charges.comprobante_code` (`supabase/migrations/0017_comprobante.sql`): 64 hex aleatorios por cobro, nunca el folio. El QR se dibuja en el servidor (`qrComprobante` en `src/lib/comprobante/index.ts`); si el código no se puede leer, el comprobante sale sin QR.
- `/c/[codigo]` es pública, con noindex (metadata y `X-Robots-Tag` en `next.config.ts`). Solo dice "Comprobante válido" (verde) si el cobro está `pagado`, el integrante sigue `pagado` y la reservación está `confirmado`; muestra oferta, alias, equipo, fecha de pago y estado actual. Si no existe, se devolvió o quedó por devolver: "Este comprobante no es válido" (coral). Nunca celulares ni montos.

## Agregar a mi calendario

- En el comprobante de eventos con fecha ("¡Ya quedaste!", "¡Tu equipo ya entró!" y `/c/[codigo]`), `AgregarCalendario` (`src/components/agregar-calendario.tsx`) muestra "Agregar a mi calendario" (descarga `.ics`) y "O agrégalo a Google Calendar". Preventas, productos y eventos sin `event_starts_at` no lo muestran.
- `eventoDelComprobante` (`src/lib/comprobante/calendario.ts`) solo responde con un comprobante válido (mismas reglas que `/c/`) y arma nombre, fecha, ubicación, descripción, folio y el link a `/c/[codigo]`. Sin hora de término se aparta una hora. Sin 0021 regresa null.
- `archivoIcs` y `enlaceGoogleCalendar` (`src/lib/calendario.ts`, puras, probadas en `pruebas/calendario.test.ts`): el `.ics` lleva `TZID=America/Mexico_City` con su VTIMEZONE (UTC-6, sin horario de verano), texto escapado y líneas dobladas a 75 octetos; `DTSTAMP` es la fecha de pago (nunca la hora actual). El archivo lo sirve `/c/[codigo]/calendario` (límite `comprobante`, noindex, `no-store`).

## Recuperar un apartado

- Cada pantalla de apartado (individual, capitán e integrante) se guarda en `localStorage` del dispositivo con su ruta y folio (`RecordarApartado` en `src/components/apartados/guardados.tsx`, lectura y escritura en try/catch en `src/lib/apartados/guardados.ts`, máximo 10 por oferta). En `/o/[slug]`, `ApartadosGuardados` muestra "Ya tienes un apartado aquí · Ver mi comprobante" o la lista si hay varios. Solo sirve para encontrar la ruta: el servidor vuelve a leer todo.
- El concepto de cada cobro CoDi empieza con el folio: "Kuorum K-1234567 <oferta>", recortado a 40 caracteres por `limpiarConcepto` (límite de pey), así el folio siempre se ve en los movimientos del banco.
- "¿Perdiste tu comprobante?" (`/o/[slug]/recuperar`): folio (`K-0012345`, `0012345` o `12345`; `validarRecuperar` en `src/lib/apartados/esquema.ts`) y celular. `recuperar_apartado` (`supabase/migrations/0020_recuperar.sql`) solo responde si el folio es de esa oferta y el celular es el de quien paga ese cobro; si no, "No encontramos un apartado con esos datos", sin decir qué dato falló. Límite: 5 intentos cada 10 minutos por IP (`recovery_attempts`, guarda solo el hash sha-256 de la IP) y, además, `dentroDelLimite("recuperar", celular)`.

## WhatsApp

- **Compartir avance** (`CompartirAvance` en `src/components/compartir-avance.tsx`, texto de `mensajeAvance` en `src/lib/ofertas/avance.ts`): en `/o/[slug]` (bajo el botón, mientras se puede apartar) y en `/panel/[oferta]` (publicada y abierta, con los números en vivo de `avance` en `/api/panel/[oferta]`). Arma el estado real con el link: individual ("Ya somos 7 de 10 en “X”, quedan 3 lugares"), equipos ("Ya van 4 equipos de 30…") y Todo o nada ("Ya somos 7 de 10 para “X”, faltan 3 para que se arme; nadie paga hasta entonces"). En celular (`pointer: coarse` y `navigator.share`) abre el menú de compartir; en computadora es un enlace a `wa.me/?text=`.
- **WhatsApp del organizador** (`offers.contacto_whatsapp`, `supabase/migrations/0033_whatsapp_organizador.sql`): opcional, 10 dígitos (`esquemaWhatsapp` en `src/lib/ofertas/whatsapp.ts` acepta espacios, guiones y +52). Se pide en Nueva oferta ("Tu WhatsApp para dudas") y se cambia o quita en `/panel/[oferta]` (`guardarWhatsapp`, zod y dueño de la sesión, con service_role).
- El número **nunca llega al navegador**: no está en el `grant select` de 0026 (anon no lo lee), no va en el JSON-LD, la imagen OG ni ninguna API pública. `tieneWhatsapp(slug)` (`src/lib/ofertas/contacto.ts`) solo dice si existe y `EscribirOrganizador` (`src/components/escribir-organizador.tsx`) enlaza a `/o/[slug]/whatsapp?folio=K-…`, que redirige (303) a `wa.me/52…` con "Hola, tengo una duda sobre [oferta], mi folio es K-…". Esa ruta tiene límite `whatsapp`, noindex y está en `robots.txt`.
- "Escríbele al organizador" sale en la oferta, la pantalla del apartado (pago, apuntado, revisión, por devolver y "¡Ya quedaste!", con folio), la pantalla del equipo (con el folio propio) y `/c/[codigo]` (sin folio: esa página no lo muestra). Sin 0033 todo sigue sin el botón ni el campo del panel; crear una oferta con WhatsApp sí la necesita.

## Ofertas de demostración

- `npm run demos -- <correo>` (`scripts/crear-demos.ts`) crea o actualiza, buscando por slug, `demo-evento`, `demo-equipos`, `demo-preventa` y `demo-producto`, publicadas a nombre del organizador con ese correo (debe haber entrado al panel una vez). No crea apartados ni pagos. Si un slug ya es de otra persona, no lo toca.
- Inventario pensado para que varias personas prueben a la vez: `demo-evento` 100 lugares, `demo-producto` 50 piezas, `demo-preventa` 100 pedidos (mínimo 10) y `demo-equipos` 30 equipos, con máximo 2 por persona en las individuales para que nadie las agote con "¿Cuántos?". Nunca se prueba sobre ellas (regla 8).
- La portada lleva cada caso de uso a su demo y "Ver una oferta de ejemplo" a `demo-equipos`. Las ofertas con slug `demo-` muestran la etiqueta "Demostración" (`esDemo` en `src/lib/ofertas/demo.ts`).

## SEO y vista previa de links

- Cada oferta tiene su imagen Open Graph (`src/app/o/[slug]/opengraph-image.tsx`): logo, nombre, precio y "5 de 8 equipos disponibles" (o "9 de 15 · faltan 6" en Todo o nada), con la paleta de Kuorum. Se arma en cada petición.
- JSON-LD (`src/lib/seo/json-ld.tsx`): `Event` en eventos (`startDate`/`endDate` del evento, o la fecha límite en ofertas anteriores a 0021; `Place` con dirección si es presencial, `VirtualLocation` si es en línea), `Product` con `Offer` en productos y preventas (MXN, disponibilidad), y `WebSite` + `FAQPage` en la portada, con las mismas preguntas que se muestran (`PREGUNTAS_FRECUENTES`).
- `src/app/sitemap.ts` (portada y ofertas publicadas, con la llave pública y `use cache` por hora) y `src/app/robots.ts` (bloquea `/panel`, `/entrar`, `/api/` y `/auth/`).
- noindex en `/panel`, `/entrar`, `/e/`, `/c/`, apartados, equipos, lista de espera y recuperar: con `robots` en la metadata de cada página y `X-Robots-Tag` en `next.config.ts`. No se bloquean en robots.txt para que el buscador vea el noindex.

## Seguridad

- Encabezados en `next.config.ts` para todas las respuestas: CSP sin nonces (los nonces obligan a renderizar todo en cada petición y no van con Partial Prefetching; los scripts en línea de Next llevan `'unsafe-inline'`), `frame-ancestors 'none'` y `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` (las rutas llevan tokens), `X-Content-Type-Options: nosniff` y `Permissions-Policy` (cámara solo en `/panel`, para el check-in). `connect-src` solo permite el propio sitio y el origen de `NEXT_PUBLIC_SUPABASE_URL`; las imágenes, el propio sitio, `data:` y `blob:` (los QR de pey llegan como data:). Si agregas un script, fuente o servicio externo, agrégalo a la CSP.
- Texto del organizador dentro de un `<script>` (JSON-LD): siempre con `jsonSeguro` de `src/lib/seo/json-ld.tsx`.
- Redirecciones con rutas que vienen del usuario: siempre con `rutaInternaSegura` (`src/lib/redireccion.ts`).
- `offers` es de solo lectura desde el navegador (`supabase/migrations/0024_ofertas_servidor.sql`): el organizador no tiene INSERT, UPDATE ni DELETE con su sesión, para que nadie se salte zod con la API de Supabase. "Nueva oferta" inserta con service_role después de validar, con `owner_id` de la sesión verificada (`getClaims`). Cualquier edición futura de ofertas va igual: server action, zod y revisar que el dueño sea el de la sesión.
- El navegador (anon y authenticated) solo lee las columnas públicas de `offers` (`supabase/migrations/0026_columnas_publicas.sql`): las que usan `/o/[slug]`, su imagen OG y el sitemap. `owner_id`, `created_at`, `terminos_version` y `terminos_aceptados_en` no salen. **Una columna nueva de offers no se puede leer desde el navegador hasta agregarla al `grant select (...)`**; si una página pública la necesita, agrégala en una migración nueva. `npm run probar:permisos` revisa las dos cosas.
- Límites contra abuso, todo en Supabase (en Vercel cada petición puede correr en otro servidor): `dentroDelLimite(accion, clave?)` en `src/lib/limites.ts` llama a `limitar_accion` (`supabase/migrations/0028_limites_abuso.sql`), que cuenta y registra por IP y por clave (celular o correo) en una sola llamada sobre `action_attempts` (solo hashes sha-256). Los máximos están en la constante `LIMITES`: `apartar` (Apartar y Apartar para mi equipo), `unirse`, `apuntarse` (30 por IP y 5 por celular cada 10 minutos; la IP es generosa por el CGNAT), `espera` (lista de espera), `cobro` (cambiar de método, "Yo te cubro" y "Pagar" desde la lista de espera), `entrar` (por correo), `codigo` (código de 6 dígitos de /entrar, 5 por correo cada 10 minutos), `jurado` (contraseña de la cuenta del jurado, 5 por correo y 10 por IP cada 10 minutos), `recuperar` (por celular, además del límite propio de 0020), `comprobante` (abrir `/c/[codigo]`) y `whatsapp` (redirección a WhatsApp del organizador). Al pasarse: `MENSAJE_LIMITE` ("Hiciste muchos intentos seguidos. Espera unos minutos y vuelve a intentarlo."). Si la base falla, deja pasar y lo registra; sin 0028 usa `limitar_intento` (0025, solo IP). `borrar_intentos_viejos` borra intentos de más de 24 horas (pg_cron cada hora, `kuorum-borrar-intentos`). Toda acción pública nueva que cree apartados o cobros debe pasar por aquí.
- Un celular, un apartado esperando pago por oferta (individual, compromiso, capitán o integrante): trigger `members_un_apartado_por_celular` (0028) lanza `celular_con_apartado`. Las acciones entonces buscan ese apartado con `apartado_pendiente` (`rutaApartadoPendiente` en `src/lib/apartados/pendiente.ts`) y mandan ahí a la persona, solo si el alias también coincide (con solo un celular no se abre el apartado de otro).
- Campo trampa (honeypot): `<CampoTrampa />` (`src/components/ui/campo-trampa.tsx`) va en cada formulario público (Apartar, Me apunto, lista de espera, equipo, Unirme, recuperar y entrar) y `cayoEnLaTrampa` (`src/lib/trampa.ts`) rechaza en silencio si viene lleno (en entrar, responde "enviado" sin mandar nada).

## Operación

- `npm run respaldo` (`scripts/respaldo.ts`): exporta todas las tablas que expone la API de Supabase (las descubre solo) y los usuarios de Auth (id, correo y fechas) a `respaldos/respaldo-<fecha>.json`. `respaldos/` está en `.gitignore` porque lleva celulares y correos. Las tablas que service_role no puede leer (`action_attempts` y `recovery_attempts`, hashes de 24 h) salen como omitidas. Solo lee. Córrelo antes de cualquier borrado o migración: la base es la misma en local y en producción.
- `npm run piloto:resumen -- <slug>` (`scripts/piloto-resumen.ts`): solo lee, con service_role, y para una oferta imprime apartados por estado, confirmados (y unidades), cobros creados (y simulados), confirmación promedio y máxima (de `charges.created_at` a `webhook_at`, solo cobros pagados), cobros fallidos (`cancelado` sin `pey_charge_id`, como el panel), en revisión, por devolver y total cobrado. Nunca lee celulares ni alias.
- Cron de Vercel (`vercel.json`, una vez al día, permitido en Hobby): `/api/cron/mantener-activo` hace una consulta ligera a `offers` para que Supabase gratis no pause el proyecto tras 7 días sin actividad. Revisa `CRON_SECRET` con comparación de tiempo constante y queda fuera del proxy. Se puede quitar cuando el proyecto pase a un plan de pago o ya no se use.

## Pruebas e integración continua

- `npm test` (`pruebas/*.test.ts`, `node:test` con tsx y `--conditions=react-server` por `server-only`): no usa la base real ni llaves.
  - `permisos.test.ts`: aplica todas las migraciones en PGlite (Postgres en memoria; `pruebas/base-local.ts` crea los roles `anon`, `authenticated` y `service_role`, `auth.users` y `auth.uid()` como Supabase) y revisa lo de `probar:permisos` más el aislamiento entre dos organizadores. Una migración que no aplique en PGlite rompe la prueba.
  - `webhook-firma.test.ts`: llama al route handler del webhook con firmas válidas, de otro secreto, cuerpo alterado, timestamps fuera de tolerancia y sin secreto. En vez de Supabase levanta un servidor local que anota las llamadas: solo una firma válida llega a `confirmar_pago`.
- `npm run typecheck` (`next typegen` y `tsc --noEmit`).
- `npm run test:base-real` (`probar:permisos` y `probar:organizadores`): usan `.env.local` y la base real; nunca corren en GitHub.
- GitHub Actions (`.github/workflows/pruebas.yml`) en cada push y pull request a master: `npm ci`, lint, tipos, build y `npm test`, con variables falsas (sin secretos del repo). Una prueba nueva que necesite la base real va en `test:base-real`, no en `pruebas/`.

## Monitoreo

- Registro estructurado (`registrar` en `src/lib/registro.ts`): una línea JSON por evento, `{"app":"kuorum","evento":...,"nivel":...}` con solo ids (`ofertaId`, `apartadoId`, `cobroId`, `webhookId`), `numRef`, montos, `accion`, `resultado` y un `mensaje` corto. Nunca celulares, alias, correos, IPs ni llaves: los campos están fijos y el mensaje pasa por `limpiarMensaje` (series de 8+ dígitos quedan con los últimos 4; tokens y llaves se borran). Eventos: `webhook_recibido` (todo webhook con firma válida, con su `resultado`), `webhook_firma_invalida`, `cobro_creado`, `cobro_fallido` (sin el cuerpo de la respuesta de pey), `pago_tardio` (`confirmado_tardio`, `reembolso_pendiente`, `equipo_vencido`), `limite_alcanzado` y `salud_fallida`. Un evento nuevo se agrega a `EventoRegistro`.
- `/api/salud`: 200 `{"estado":"ok","app":"ok","base":"ok"}` o 503 con `"base":"error"`. Consulta `offers` con la llave pública sin traer filas (5 s máximo), sin caché y fuera del proxy. Para un monitor externo gratuito.
- Panel: `AvisoAtencion` (`src/app/panel/aviso-atencion.tsx`) arriba de `/panel` y de `/panel/[oferta]`, y una línea coral en la tarjeta de cada oferta, con pagos no disponibles (cobros rechazados con `INVALID_STATE` en las últimas 24 h sin un cobro exitoso después, `0030_pagos_no_disponibles.sql`), cobros fallidos (los demás cobros `cancelado` sin `pey_charge_id` de las últimas 24 h), pagos en revisión y por devolver, de `mis_alertas` (`supabase/migrations/0029_alertas_panel.sql`, versión actual en 0030, filtrada por dueño). Sin 0029 el aviso sale solo con los pagos por atender.
- `error.tsx` y `global-error.tsx` muestran el `digest` del error como "Código de referencia" (`src/lib/codigo-error.ts`): es el mismo que Next escribe con el error en los logs.

## Términos y privacidad

- `/terminos` y `/privacidad` (`DocumentoLegal` y `Seccion` en `src/components/legal.tsx`): aviso de privacidad según la LFPDPPP (responsable, datos, finalidades, transferencias a pey y al organizador, conservación hasta 12 meses después de la fecha límite y derechos ARCO por correo) y términos (no es producto oficial de pey ni de Banco de México, el dinero va directo al organizador, los reembolsos son suyos, actividades prohibidas). La fecha de versión es `ACTUALIZADO` en `src/lib/legal.ts`.
- Bajo los botones de enviar de "Apartar", "Me apunto", "Apartar para mi equipo" y "Unirme" va `AceptarAlContinuar` ("Al continuar aceptas los términos y el aviso de privacidad", enlaces en otra pestaña).
- Nueva oferta pide la casilla "Acepto los términos de uso" (`terminos`, `z.literal("on")` en `src/lib/ofertas/esquema.ts`) y guarda `offers.terminos_version` (`TERMINOS_VERSION` en `src/lib/legal.ts`, la fecha de los textos; cámbiala junto con `ACTUALIZADO`). `terminos_aceptados_en` lo pone la base con `now()` al insertar y un trigger impide que el dueño cambie cualquiera de las dos (`supabase/migrations/0022_terminos.sql`). Crear ofertas necesita esa migración.
- Conservación (`supabase/migrations/0023_conservacion.sql`): `borrar_datos_vencidos`, diaria con pg_cron (09:00 UTC, `kuorum-borrar-datos-vencidos`), deja el alias como "Datos borrados" y el celular en null (`members` y `reservations.holder_alias`, con `datos_borrados_en`) en apartados de ofertas con fecha límite de hace más de 12 meses. Conserva montos, estados, folios y comprobantes, y no toca apartados con pagos por atender sin resolver. Si se cambia este comportamiento, hay que cambiar el texto de `/privacidad`.

## Identidad visual

| Nombre | Hex | Uso sugerido |
| --- | --- | --- |
| Violeta | `#5B3DF5` | Color principal de marca |
| Verde | `#22C55E` | Pagado / éxito |
| Ámbar | `#F59E0B` | Pendiente / advertencia |
| Coral | `#F43F5E` | Error / expirado |
| Tinta | `#0E0E1A` | Texto y fondos oscuros |
| Hueso | `#F6F5FB` | Fondos claros |

Sistema de diseño (no se usan colores, radios ni sombras sueltos):

- Tema en `src/app/globals.css`: colores de marca fijos (`violeta`, `verde`, `ambar`, `coral`, `tinta`, `hueso`), colores de interfaz que cambian con el modo del sistema (`fondo`, `superficie`, `hundido`, `texto`, `borde`), texto de estado legible en los dos modos (`*-texto`), radios (`rounded-campo`, `rounded-boton`, `rounded-tarjeta`) y sombras (`shadow-boton`, `shadow-tarjeta`, `shadow-destacada`, `shadow-hoja`).
- Modo oscuro automático (`prefers-color-scheme`) con fondo Tinta. Sobre verde, coral y ámbar el texto va en Tinta (el blanco no da contraste). Los QR siempre van negro sobre blanco.
- Componentes en `src/components/ui/`: `Boton`/`BotonLink`/`claseBoton` (principal, secundario, peligro, texto), `Tarjeta`/`TarjetaEstado`, `Campo`/`Entrada`/`AreaTexto`, `Etiqueta` (apartado ámbar, confirmado verde, vencido coral, comprometido violeta, revisión gris; mapas en `src/lib/panel/tipos.ts`), `Aviso`, `Esqueleto`/`Cargando`/`EstadoVacio`, `Pagina`/`Titulo`/`Barra` y `PantallaAviso` (errores y 404).
- Montos siempre con `formatearPesos` ("$1,250.00").
- Accesibilidad: texto con contraste AA (4.5:1) en los dos modos; para texto atenuado no bajes de `text-texto/60` (ni en placeholders). Botones y enlaces sueltos miden al menos 44 px de alto (`claseBoton` ya usa `h-11` como mínimo; enlaces fuera de una frase, `inline-flex min-h-11 items-center`). El foco con teclado es un contorno violeta global (`:focus-visible` en `globals.css`). Las hojas y diálogos mueven el foco al abrir y lo regresan al cerrar. Los cambios de estado se anuncian con una región `role="status"` que ya existía antes del cambio (ver `Esperando`).

Diseño responsivo (en celular todo se ve igual; lo demás solo con prefijos `md:`, `lg:` y `xl:`):

- `Pagina` tiene `ancho`: `angosto` (columna de celular siempre), `lectura` (unos 680 px desde 768 px: `/privacidad` y `/terminos`), `medio` (hasta 64 rem desde 1024 px: oferta y pago) y `amplio` (48 rem desde 768 px y unos 1200 px desde 1024 px: portada y panel).
- Portada: desde 1024 px, encabezado con "Ver demos" y "Entrar", hero en dos columnas con `QuorumAnimado` (`src/app/quorum-animado.tsx`, decorativa; con "reducir movimiento" se queda en 4 de 7), "Cómo funciona" (en celular una columna de pasos compactos, tres columnas desde 768 px), demos 2×2 (4 desde 1280 px) y preguntas en dos columnas.
- Oferta pública: desde 1024 px, la oferta a la izquierda y una tarjeta fija (sticky) con precio, disponibles, marcador y botón. En celular las dos columnas son `max-lg:contents` y `max-lg:order-*` conserva el orden de siempre; la barra fija de `BotonApartar` se vuelve estática y la hoja, ventana centrada.
- Pago individual: `DisposicionPago` en `src/app/o/[slug]/apartado/[id]/pago.tsx` pone el cobro (QR hasta 22 rem) a la izquierda y la cuenta regresiva, `InstruccionesQr` y los detalles a la derecha.
- Pantalla del equipo (esperando pago), desde 1024 px: arriba la barra del quórum grande (`BarraQuorum grande`); abajo, a la izquierda la cuenta regresiva compacta (`Esperando compacta`) y el cobro, y a la derecha `ListaEquipo` (cada plaza con su estado, quién la cubre y "Yo te cubro"), "Invitar a mi equipo", instrucciones y detalles. En celular sigue la tarjeta del quórum de siempre. Invitación `/e/[token]`: el equipo a la izquierda y el formulario para unirse a la derecha (fijo).
- Confirmado ("¡Ya quedaste!", "¡Tu equipo ya entró!"), vencido y pago tardío: `Angosto boleto` (48 rem desde 1024 px); el comprobante es un boleto horizontal con perforación vertical y el QR grande a la derecha. Los demás estados se quedan en columna de celular.
- Nueva oferta, desde 1024 px: campos en dos columnas (fechas, lugar y dirección, precio y unidades, máximo y mínimo juntos) y a la derecha `VistaPrevia` (`src/app/panel/nueva/vista-previa.tsx`), fija, que se actualiza al escribir. Solo es interfaz: el servidor valida todo.
- `/entrar` en una tarjeta centrada desde 768 px; `/c/[codigo]` centrado y más grande desde 768 px.
- Panel: ofertas en 2 columnas desde 768 px (3 desde 1280 px); en el detalle, los cuatro números en una fila y los apartados en tabla desde 1024 px (tarjetas en celular).
- Ojo: `hidden` no le gana al `inline-flex` de `claseBoton`; para ocultar un botón por tamaño, envuélvelo en un div.
- Concordancia: `textosUnidad` trae `femenino` (solo "pieza") y `concordar(u, "ocupados")` ajusta adjetivos y artículos ("piezas ocupadas", "¿Cuántas?", "Te las guardamos").

Tipografías:

- **Space Grotesk** para títulos
- **Inter** para texto

Logo: "kuorum" en Space Grotesk Bold convertido a trazos, con la "o" como anillo de progreso (¾ violeta desde arriba en sentido horario, ¼ verde, extremos redondeados). Archivos en `public/marca/` (`kuorum-claro.svg`, `kuorum-oscuro.svg`, `kuorum-blanco.svg`, `anillo.svg`, `icono-192.png`, `icono-512.png`). En páginas se usa `<Logo />` de `src/components/logo.tsx` (tonos `claro`, `oscuro`, `blanco`); como enlace, `<LogoEnlace />` (lo pone `Pagina`): lleva a `/` y dentro del panel a `/panel` (`Pagina inicio="/panel"`). Toda pantalla tiene una salida (a la oferta, a intentarlo de nuevo o al inicio) y los enlaces con `target="_blank"` llevan `rel="noopener"`. Favicon y apple-icon en `src/app/`, manifest en `src/app/manifest.ts`, imagen OG en `src/app/opengraph-image.tsx` (usa `src/assets/fuentes/SpaceGrotesk-Bold.ttf`, licencia OFL).
