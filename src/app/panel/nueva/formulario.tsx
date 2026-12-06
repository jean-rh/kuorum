"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  PERSONAS_POR_EQUIPO,
  TEXTOS_TIPO,
  TIPOS_OFERTA,
  UBICACIONES,
  UNIDADES,
  ayudaPersonasPorEquipo,
  formatearPesos,
  concordar,
  textosUnidad,
  type TipoOferta,
  type Ubicacion,
} from "@/lib/ofertas/textos";
import { LinkLegal } from "@/components/legal";
import { Aviso } from "@/components/ui/aviso";
import { Boton, claseBoton } from "@/components/ui/boton";
import { AreaTexto, Campo, Entrada, MensajeError } from "@/components/ui/campo";
import { useEnfocarError } from "@/components/ui/enfocar-error";
import type { CampoOferta } from "@/lib/ofertas/esquema";
import { crearOferta, type EstadoNuevaOferta } from "./acciones";
import { VistaPrevia, leerVista, vistaInicial, type Vista } from "./vista-previa";

const inicial: EstadoNuevaOferta = {};

export function FormularioNuevaOferta({
  iniciales = {},
  ocultos: ocultosPlantilla = [],
}: {
  // Valores de una plantilla o de la oferta que se duplica (editables).
  iniciales?: Record<string, string>;
  // Campos que no aplican a la plantilla. Si traen valor, van en un input oculto.
  ocultos?: readonly CampoOferta[];
}) {
  const [estado, accion, enviando] = useActionState(crearOferta, inicial);
  const formulario = useEnfocarError<HTMLFormElement>(estado.errores);
  const v = estado.valores ?? iniciales;
  const [verTodo, setVerTodo] = useState(false);
  // Un campo con error nunca queda oculto.
  // "Usa Todo o nada" muestra el mínimo aunque la plantilla lo oculte.
  const [usarTodoONada, setUsarTodoONada] = useState(false);
  const oculto = (campo: CampoOferta) =>
    !verTodo &&
    !(usarTodoONada && campo === "minimo") &&
    ocultosPlantilla.includes(campo) &&
    !estado.errores?.[campo];
  const hayOcultos = !verTodo && ocultosPlantilla.length > 0;
  const [tipo, setTipo] = useState<TipoOferta>(
    (TIPOS_OFERTA as readonly string[]).includes(v.tipo ?? "") ? (v.tipo as TipoOferta) : "evento",
  );
  const [personas, setPersonas] = useState(v.personasPorEquipo || "1");
  const [precio, setPrecio] = useState(v.precio ?? "");
  const [minimo, setMinimo] = useState(v.minimo ?? "");
  const [ubicacion, setUbicacion] = useState<Ubicacion>(
    (UBICACIONES as readonly string[]).includes(v.ubicacion ?? "") ? (v.ubicacion as Ubicacion) : "presencial",
  );
  const personasN = tipo === "evento" ? leerPersonas(personas) : 1;
  const t = TEXTOS_TIPO[tipo];
  const u = textosUnidad(tipo, personasN);
  const totalEquipo = personasN >= 2 ? totalPorEquipo(precio, personasN) : null;
  const err = (campo: CampoOferta) => estado.errores?.[campo];
  // Todo o nada solo en ofertas individuales; el servidor lo vuelve a revisar.
  const individual = personasN === 1;
  const conMinimo = individual && minimo.trim() !== "";
  // Lo demás que muestra la vista previa (nombre, fechas, lugar, unidades…),
  // leído del formulario en cada cambio. Solo es para ver: no se envía.
  const [vista, setVista] = useState<Vista>(() => vistaInicial(v));
  const unidadesN = Number(vista.unidades);
  // Sugerencia discreta: solo si se puede usar Todo o nada (1 persona por
  // equipo y más de una unidad) y todavía no tiene mínimo.
  const sugerirTodoONada =
    individual && !conMinimo && !(Number.isInteger(unidadesN) && unidadesN === 1);

  // Cambia a Todo o nada: muestra el mínimo, sugiere la mitad de las unidades
  // y lo enfoca para editarlo. Solo es interfaz: el servidor valida igual.
  function cambiarATodoONada() {
    const sugerido =
      Number.isInteger(unidadesN) && unidadesN >= 2 ? String(Math.ceil(unidadesN / 2)) : "";
    setUsarTodoONada(true);
    if (sugerido) setMinimo(sugerido);
    requestAnimationFrame(() => {
      const campo = document.getElementById("minimo");
      if (!(campo instanceof HTMLInputElement)) return;
      if (sugerido && campo.value.trim() === "") campo.value = sugerido;
      campo.focus();
      campo.select();
    });
  }

  return (
    // key: al volver con errores, React remonta los campos con los valores enviados.
    // Desde 1024 px: campos en dos columnas (los relacionados juntos) y a la
    // derecha la vista previa en vivo. En celular, una columna como siempre.
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-10 xl:grid-cols-[minmax(0,1fr)_23rem]">
    <form
      ref={formulario}
      key={JSON.stringify(v)}
      action={accion}
      noValidate
      onChange={(e) => setVista(leerVista(e.currentTarget))}
      className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6"
    >
      {oculto("tipo") ? (
        <input type="hidden" name="tipo" value={tipo} />
      ) : (
      <fieldset className="lg:col-span-2">
        <legend className="mb-2 text-sm font-medium text-texto">¿Qué vas a ofrecer?</legend>
        <div className="grid grid-cols-3 gap-2">
          {TIPOS_OFERTA.map((opcion) => (
            <label
              key={opcion}
              className="flex h-12 min-w-0 cursor-pointer items-center justify-center rounded-campo border border-borde bg-superficie px-1 text-sm font-medium text-texto transition-colors has-[:checked]:border-violeta has-[:checked]:bg-violeta has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-violeta/40"
            >
              <input
                type="radio"
                name="tipo"
                value={opcion}
                checked={tipo === opcion}
                onChange={() => setTipo(opcion)}
                className="sr-only"
              />
              {TEXTOS_TIPO[opcion].nombre}
            </label>
          ))}
        </div>
        {err("tipo") ? (
          <div className="mt-1.5">
            <MensajeError>{err("tipo")}</MensajeError>
          </div>
        ) : null}
      </fieldset>
      )}

      <Campo etiqueta="Nombre" error={err("nombre")} id="nombre" className="lg:col-span-2">
        <Entrada
          id="nombre"
          name="nombre"
          defaultValue={v.nombre}
          maxLength={120}
          placeholder={t.ejemploNombre}
          error={err("nombre")}
        />
      </Campo>

      <Campo etiqueta="Descripción (opcional)" error={err("descripcion")} id="descripcion" className="lg:col-span-2">
        <AreaTexto
          id="descripcion"
          name="descripcion"
          defaultValue={v.descripcion}
          maxLength={2000}
          rows={3}
          placeholder="Qué incluye, dónde es y lo que hay que saber."
          error={err("descripcion")}
        />
      </Campo>

      {tipo === "evento" ? (
        <>
          <Campo
            etiqueta="Fecha y hora del evento"
            ayuda="Cuándo empieza. Hora del centro de México."
            error={err("fechaEvento")}
            id="fechaEvento"
          >
            <Entrada
              id="fechaEvento"
              name="fechaEvento"
              type="datetime-local"
              defaultValue={v.fechaEvento}
              error={err("fechaEvento")}
            />
          </Campo>

          <Campo
            etiqueta="Termina (opcional)"
            ayuda="Déjalo vacío si no tiene hora de término."
            error={err("finEvento")}
            id="finEvento"
          >
            <Entrada
              id="finEvento"
              name="finEvento"
              type="datetime-local"
              defaultValue={v.finEvento}
              error={err("finEvento")}
            />
          </Campo>

          <fieldset className="lg:col-span-2">
            <legend className="mb-2 text-sm font-medium text-texto">¿Dónde es?</legend>
            <div className="grid grid-cols-3 gap-2">
              {UBICACIONES.map((opcion) => (
                <label
                  key={opcion}
                  className="flex h-12 min-w-0 cursor-pointer items-center justify-center rounded-campo border border-borde bg-superficie px-1 text-center text-sm font-medium text-texto transition-colors has-[:checked]:border-violeta has-[:checked]:bg-violeta has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-violeta/40"
                >
                  <input
                    type="radio"
                    name="ubicacion"
                    value={opcion}
                    checked={ubicacion === opcion}
                    onChange={() => setUbicacion(opcion)}
                    className="sr-only"
                  />
                  {TEXTOS_UBICACION[opcion]}
                </label>
              ))}
            </div>
            {err("ubicacion") ? (
              <div className="mt-1.5">
                <MensajeError>{err("ubicacion")}</MensajeError>
              </div>
            ) : null}
          </fieldset>

          {ubicacion === "presencial" ? (
            <>
              <Campo etiqueta="Nombre del lugar" error={err("lugar")} id="lugar">
                <Entrada
                  id="lugar"
                  name="lugar"
                  defaultValue={v.lugar}
                  maxLength={120}
                  placeholder="Deportivo Coyoacán"
                  error={err("lugar")}
                />
              </Campo>
              <Campo
                etiqueta="Dirección (opcional)"
                ayuda="Con dirección, la página muestra un link al mapa."
                error={err("direccion")}
                id="direccion"
              >
                <Entrada
                  id="direccion"
                  name="direccion"
                  defaultValue={v.direccion}
                  maxLength={300}
                  placeholder="Calle, número, colonia y ciudad"
                  error={err("direccion")}
                />
              </Campo>
            </>
          ) : ubicacion === "en_linea" ? (
            <Campo
              etiqueta="Plataforma (opcional)"
              ayuda="No pongas aquí el link para entrar: la página es pública. Mándalo tú a quienes pagaron."
              error={err("plataforma")}
              id="plataforma"
              className="lg:col-span-2"
            >
              <Entrada
                id="plataforma"
                name="plataforma"
                defaultValue={v.plataforma}
                maxLength={80}
                placeholder="Zoom, Google Meet, Discord…"
                error={err("plataforma")}
              />
            </Campo>
          ) : (
            <p className="-mt-3 text-sm text-texto/60 lg:col-span-2">La página no mostrará ubicación.</p>
          )}
        </>
      ) : null}

      <Campo
        className={tipo === "evento" ? "" : "lg:col-span-2"}
        etiqueta={tipo === "evento" ? "Fecha límite para apartar" : "Fecha límite"}
        ayuda={
          conMinimo
            ? "Obligatoria con mínimo: si no se juntan antes, no se cobra a nadie. Hora del centro de México."
            : tipo === "evento"
              ? "Hasta cuándo se puede apartar; puede ser la misma hora del evento, no después."
              : "Hora del centro de México. Después ya nadie puede apartar."
        }
        error={err("fechaLimite")}
        id="fechaLimite"
      >
        <Entrada
          id="fechaLimite"
          name="fechaLimite"
          type="datetime-local"
          defaultValue={v.fechaLimite}
          error={err("fechaLimite")}
        />
      </Campo>

      {tipo === "evento" && oculto("personasPorEquipo") ? (
        <input type="hidden" name="personasPorEquipo" value={personas} />
      ) : tipo === "evento" ? (
        <Campo
          etiqueta="Personas por equipo"
          ayuda={ayudaPersonasPorEquipo(personasN)}
          error={err("personasPorEquipo")}
          id="personasPorEquipo"
        >
          <Entrada
            id="personasPorEquipo"
            name="personasPorEquipo"
            type="number"
            inputMode="numeric"
            step={1}
            min={PERSONAS_POR_EQUIPO.min}
            max={PERSONAS_POR_EQUIPO.max}
            defaultValue={personas}
            onChange={(e) => setPersonas(e.target.value)}
            error={err("personasPorEquipo")}
          />
        </Campo>
      ) : null}

      <Campo
        etiqueta={`Precio por ${u.precioPor}`}
        ayuda={
          totalEquipo
            ? `Total por equipo: ${totalEquipo} (${personasN} integrantes)`
            : personasN >= 2
              ? `El total por equipo es el precio × ${personasN} integrantes.`
              : undefined
        }
        error={err("precio")}
        id="precio"
      >
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-texto/60">
            $
          </span>
          <Entrada
            id="precio"
            name="precio"
            inputMode="decimal"
            defaultValue={precio}
            onChange={(e) => setPrecio(e.target.value)}
            placeholder="250.00"
            className="pl-8"
            error={err("precio")}
          />
        </div>
      </Campo>

      <Campo etiqueta={`${capitalizar(u.plural)} disponibles`} error={err("unidades")} id="unidades">
        <Entrada
          id="unidades"
          name="unidades"
          type="number"
          inputMode="numeric"
          step={1}
          min={UNIDADES.min}
          max={UNIDADES.max}
          defaultValue={v.unidades}
          placeholder="20"
          error={err("unidades")}
        />
      </Campo>

      {individual && !oculto("maximoPorPersona") ? (
        <Campo
          etiqueta="Máximo por persona (opcional)"
          ayuda={`${concordar(u, "Cuántos")} ${u.plural} puede llevarse cada persona en total. Déjalo vacío para no poner límite.`}
          error={err("maximoPorPersona")}
          id="maximoPorPersona"
        >
          <Entrada
            id="maximoPorPersona"
            name="maximoPorPersona"
            type="number"
            inputMode="numeric"
            step={1}
            min={UNIDADES.min}
            max={UNIDADES.max}
            defaultValue={v.maximoPorPersona}
            placeholder="Sin límite"
            error={err("maximoPorPersona")}
          />
        </Campo>
      ) : null}

      {individual && oculto("minimo") ? null : individual ? (
        <Campo
          etiqueta="Mínimo para Todo o nada (opcional)"
          ayuda={`Si no se juntan al menos ${concordar(u, "estos")} ${u.plural}, no se cobra a nadie. Déjalo vacío para cobrar desde ${concordar(u, "el")} ${concordar(u, "primero")}.`}
          error={err("minimo")}
          id="minimo"
        >
          <Entrada
            id="minimo"
            name="minimo"
            type="number"
            inputMode="numeric"
            step={1}
            min={UNIDADES.min}
            max={UNIDADES.max}
            defaultValue={minimo}
            onChange={(e) => setMinimo(e.target.value)}
            placeholder={`Ej. 10 ${u.plural}`}
            error={err("minimo")}
          />
        </Campo>
      ) : oculto("minimo") ? null : (
        <Aviso tipo="neutro">
          <span className="text-texto/70">Todo o nada solo funciona con 1 persona por equipo.</span>
        </Aviso>
      )}

      {sugerirTodoONada ? (
        <p className="text-sm text-texto/70 lg:col-span-2">
          ¿Quieres que el precio baje si se junta más gente?{" "}
          <button
            type="button"
            onClick={cambiarATodoONada}
            className="font-medium text-violeta-texto underline underline-offset-2 hover:no-underline"
          >
            Usa Todo o nada.
          </button>
        </p>
      ) : null}

      {conMinimo ? (
        <Campo
          etiqueta="Tiempo para pagar al llegar al mínimo"
          ayuda="Minutos que tiene cada quien para pagar con CoDi al juntarse el mínimo."
          error={err("minutosQuorum")}
          id="minutosQuorum"
        >
          <Entrada
            id="minutosQuorum"
            name="minutosQuorum"
            type="number"
            inputMode="numeric"
            step={1}
            min={6}
            max={1440}
            defaultValue={v.minutosQuorum || "60"}
            error={err("minutosQuorum")}
          />
        </Campo>
      ) : null}

      {conMinimo ? (
        <fieldset className="flex flex-col gap-4 lg:col-span-2">
          <legend className="font-titulo text-base font-semibold">Precio escalonado (opcional)</legend>
          <p className="-mt-2 text-sm text-texto/70">
            Entre más se junten, más baja el precio para todos. Hasta 2 escalones; el precio base aplica al llegar
            al mínimo. Con escalones, los cobros se envían al cierre (o cuando tú decidas cerrar) con el precio
            alcanzado.
          </p>
          {([1, 2] as const).map((n) => {
            const campoU = `escalon${n}Unidades` as const;
            const campoP = `escalon${n}Precio` as const;
            return (
              <div key={n} className="grid grid-cols-2 gap-3">
                <Campo etiqueta={`Escalón ${n}: si llegamos a`} error={err(campoU)} id={campoU}>
                  <Entrada
                    id={campoU}
                    name={campoU}
                    type="number"
                    inputMode="numeric"
                    step={1}
                    min={UNIDADES.min}
                    max={UNIDADES.max}
                    defaultValue={v[campoU]}
                    placeholder={n === 1 ? `Ej. 20 ${u.plural}` : `Ej. 30 ${u.plural}`}
                    error={err(campoU)}
                  />
                </Campo>
                <Campo etiqueta={`cuesta (por ${u.precioPor})`} error={err(campoP)} id={campoP}>
                  <div className="relative">
                    <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-texto/60">
                      $
                    </span>
                    <Entrada
                      id={campoP}
                      name={campoP}
                      inputMode="decimal"
                      defaultValue={v[campoP]}
                      placeholder={n === 1 ? "80" : "70"}
                      className="pl-8"
                      error={err(campoP)}
                    />
                  </div>
                </Campo>
              </div>
            );
          })}
        </fieldset>
      ) : null}

      <Campo
        etiqueta="Minutos para pagar"
        ayuda={
          personasN >= 2
            ? "Para equipos, te recomendamos 30 minutos o más."
            : `Tiempo que se aparta ${concordar(u, "un")} ${u.singular} mientras la persona paga con CoDi.`
        }
        error={err("minutosPago")}
        id="minutosPago"
      >
        <Entrada
          id="minutosPago"
          name="minutosPago"
          inputMode="numeric"
          defaultValue={v.minutosPago || "15"}
          error={err("minutosPago")}
        />
      </Campo>

      <Campo
        etiqueta="Tu WhatsApp para dudas (opcional)"
        ayuda="10 dígitos. No se muestra en la página: solo abre un chat contigo desde “Escríbele al organizador”."
        error={err("whatsapp")}
        id="whatsapp"
        className="lg:col-span-2"
      >
        <Entrada
          id="whatsapp"
          name="whatsapp"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="55 1234 5678"
          maxLength={30}
          defaultValue={v.whatsapp}
          error={err("whatsapp")}
        />
      </Campo>

      <label className="flex cursor-pointer items-start gap-3 rounded-campo border border-borde bg-superficie p-4 lg:col-span-2">
        <input
          type="checkbox"
          name="publicar"
          // Un duplicado llega como borrador (publicar vacío).
          defaultChecked={"publicar" in v ? v.publicar === "on" : true}
          className="mt-0.5 size-5 accent-violeta"
        />
        <span>
          <span className="block text-sm font-medium text-texto">Publicar ahora</span>
          <span className="block text-sm text-texto/60">
            Si no la publicas, nadie puede abrir el link todavía.
          </span>
        </span>
      </label>

      <div className="lg:col-span-2">
        <label
          className={`flex cursor-pointer items-start gap-3 rounded-campo border bg-superficie p-4 ${err("terminos") ? "border-coral" : "border-borde"}`}
        >
          <input
            id="terminos"
            type="checkbox"
            name="terminos"
            required
            defaultChecked={v.terminos === "on"}
            aria-invalid={err("terminos") ? true : undefined}
            aria-describedby={err("terminos") ? "terminos-error" : undefined}
            className="mt-0.5 size-5 accent-violeta"
          />
          <span className="text-sm text-texto">
            Acepto los <LinkLegal href="/terminos">términos de uso</LinkLegal> y el{" "}
            <LinkLegal href="/privacidad">aviso de privacidad</LinkLegal>. El dinero llega directo a mi cuenta y los
            reembolsos me tocan a mí.
          </span>
        </label>
        {err("terminos") ? (
          <div className="mt-1.5" id="terminos-error">
            <MensajeError>{err("terminos")}</MensajeError>
          </div>
        ) : null}
      </div>

      {hayOcultos ? (
        <p className="-mt-2 text-sm text-texto/70 lg:col-span-2">
          Escondimos lo que esta plantilla no usa.{" "}
          <button
            type="button"
            onClick={() => setVerTodo(true)}
            className="font-medium text-violeta-texto underline underline-offset-2"
          >
            Ver todas las opciones
          </button>
        </p>
      ) : null}

      {estado.errorGeneral ? (
        <div className="lg:col-span-2">
          <Aviso tipo="error">{estado.errorGeneral}</Aviso>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 lg:col-span-2 lg:flex-row-reverse lg:items-center lg:justify-start">
        <Boton type="submit" disabled={enviando} tamano="grande" ancho className="lg:w-auto lg:px-10">
          {enviando ? "Guardando…" : "Crear oferta"}
        </Boton>
        <Link href="/panel" className={claseBoton({ variante: "texto", ancho: true, className: "lg:w-auto" })}>
          Cancelar
        </Link>
      </div>
    </form>

    <aside className="hidden lg:sticky lg:top-8 lg:block" aria-label="Vista previa">
      <VistaPrevia vista={vista} tipo={tipo} personas={personasN} precio={precio} minimo={conMinimo ? minimo : ""} ubicacion={ubicacion} escalonada={conMinimo} />
    </aside>
    </div>
  );
}

const TEXTOS_UBICACION: Record<Ubicacion, string> = {
  presencial: "Presencial",
  en_linea: "En línea",
  no_aplica: "No aplica",
};

const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function leerPersonas(texto: string): number {
  const n = Number(texto);
  return Number.isInteger(n) && n >= PERSONAS_POR_EQUIPO.min && n <= PERSONAS_POR_EQUIPO.max ? n : 1;
}

// Solo para mostrar: el servidor calcula los montos que se cobran.
function totalPorEquipo(precio: string, personas: number): string | null {
  const limpio = precio.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null;
  const [pesos, centavos = ""] = limpio.split(".");
  const unitario = Number(pesos) * 100 + Number(centavos.padEnd(2, "0"));
  return unitario > 0 ? formatearPesos(unitario * personas) : null;
}
