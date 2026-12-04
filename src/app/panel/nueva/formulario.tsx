"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { TEXTOS_TIPO, TIPOS_OFERTA, type TipoOferta } from "@/lib/ofertas/textos";
import { crearOferta, type EstadoNuevaOferta } from "./acciones";
import type { CampoOferta } from "@/lib/ofertas/esquema";

const inicial: EstadoNuevaOferta = {};

const claseInput =
  "h-12 w-full rounded-xl border bg-white px-4 text-base text-tinta outline-none placeholder:text-tinta/40 focus:border-violeta focus:ring-2 focus:ring-violeta/30";

export function FormularioNuevaOferta() {
  const [estado, accion, enviando] = useActionState(crearOferta, inicial);
  const v = estado.valores ?? {};
  const [tipo, setTipo] = useState<TipoOferta>(
    (TIPOS_OFERTA as readonly string[]).includes(v.tipo ?? "") ? (v.tipo as TipoOferta) : "evento",
  );
  const t = TEXTOS_TIPO[tipo];
  const err = (campo: CampoOferta) => estado.errores?.[campo];

  return (
    // key: al volver con errores, React remonta los campos con los valores enviados.
    <form key={JSON.stringify(v)} action={accion} noValidate className="flex flex-col gap-6">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-tinta">¿Qué vas a ofrecer?</legend>
        <div className="grid grid-cols-3 gap-2">
          {TIPOS_OFERTA.map((opcion) => (
            <label
              key={opcion}
              className="flex h-12 cursor-pointer items-center justify-center rounded-xl border border-tinta/15 bg-white text-sm font-medium text-tinta has-[:checked]:border-violeta has-[:checked]:bg-violeta has-[:checked]:text-white"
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
        <ErrorCampo mensaje={err("tipo")} />
      </fieldset>

      <Campo etiqueta="Nombre" error={err("nombre")} id="nombre">
        <input
          id="nombre"
          name="nombre"
          defaultValue={v.nombre}
          maxLength={120}
          placeholder={t.ejemploNombre}
          className={claseInput + bordeError(err("nombre"))}
          aria-invalid={Boolean(err("nombre"))}
        />
      </Campo>

      <Campo etiqueta="Descripción (opcional)" error={err("descripcion")} id="descripcion">
        <textarea
          id="descripcion"
          name="descripcion"
          defaultValue={v.descripcion}
          maxLength={2000}
          rows={3}
          placeholder="Qué incluye, dónde es, lo que necesiten saber."
          className={
            "w-full rounded-xl border bg-white px-4 py-3 text-base text-tinta outline-none placeholder:text-tinta/40 focus:border-violeta focus:ring-2 focus:ring-violeta/30" +
            bordeError(err("descripcion"))
          }
          aria-invalid={Boolean(err("descripcion"))}
        />
      </Campo>

      <Campo
        etiqueta="Fecha límite"
        ayuda="Hora del centro de México. Después de esta fecha ya no se puede apartar."
        error={err("fechaLimite")}
        id="fechaLimite"
      >
        <input
          id="fechaLimite"
          name="fechaLimite"
          type="datetime-local"
          defaultValue={v.fechaLimite}
          className={claseInput + bordeError(err("fechaLimite"))}
          aria-invalid={Boolean(err("fechaLimite"))}
        />
      </Campo>

      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta={`Precio por ${t.unidad}`} error={err("precio")} id="precio">
          <div className="relative">
            <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-tinta/50">
              $
            </span>
            <input
              id="precio"
              name="precio"
              inputMode="decimal"
              defaultValue={v.precio}
              placeholder="250.00"
              className={claseInput + " pl-8" + bordeError(err("precio"))}
              aria-invalid={Boolean(err("precio"))}
            />
          </div>
        </Campo>

        <Campo etiqueta={capitalizar(t.unidades) + " disponibles"} error={err("unidades")} id="unidades">
          <input
            id="unidades"
            name="unidades"
            inputMode="numeric"
            defaultValue={v.unidades}
            placeholder="20"
            className={claseInput + bordeError(err("unidades"))}
            aria-invalid={Boolean(err("unidades"))}
          />
        </Campo>
      </div>

      {tipo === "evento" ? (
        <Campo
          etiqueta="Tamaño de grupo"
          ayuda="Cuántas personas pueden dividirse el pago de una reservación."
          error={err("tamanoGrupo")}
          id="tamanoGrupo"
        >
          <select
            id="tamanoGrupo"
            name="tamanoGrupo"
            defaultValue={v.tamanoGrupo || "1"}
            className={claseInput + bordeError(err("tamanoGrupo"))}
            aria-invalid={Boolean(err("tamanoGrupo"))}
          >
            <option value="1">1 (cada quien paga lo suyo)</option>
            <option value="2">2 personas</option>
            <option value="3">3 personas</option>
            <option value="4">4 personas</option>
            <option value="5">5 personas</option>
          </select>
        </Campo>
      ) : null}

      <Campo
        etiqueta="Mínimo para Todo o nada (opcional)"
        ayuda={`Si no se juntan al menos estos ${t.unidades}, no se cobra a nadie. Déjalo vacío para cobrar desde el primero.`}
        error={err("minimo")}
        id="minimo"
      >
        <input
          id="minimo"
          name="minimo"
          inputMode="numeric"
          defaultValue={v.minimo}
          placeholder={`Ej. 10 ${t.unidades}`}
          className={claseInput + bordeError(err("minimo"))}
          aria-invalid={Boolean(err("minimo"))}
        />
      </Campo>

      <Campo
        etiqueta="Minutos para pagar"
        ayuda={`Tiempo que se aparta un ${t.unidad} mientras la persona paga con CoDi.`}
        error={err("minutosPago")}
        id="minutosPago"
      >
        <input
          id="minutosPago"
          name="minutosPago"
          inputMode="numeric"
          defaultValue={v.minutosPago || "15"}
          className={claseInput + bordeError(err("minutosPago"))}
          aria-invalid={Boolean(err("minutosPago"))}
        />
      </Campo>

      <label className="flex items-start gap-3 rounded-xl border border-tinta/10 bg-white p-4">
        <input
          type="checkbox"
          name="publicar"
          defaultChecked={estado.valores ? v.publicar === "on" : true}
          className="mt-0.5 size-5 accent-violeta"
        />
        <span>
          <span className="block text-sm font-medium text-tinta">Publicar ahora</span>
          <span className="block text-sm text-tinta/60">
            Si no la publicas, el link no se podrá abrir todavía.
          </span>
        </span>
      </label>

      {estado.errorGeneral ? (
        <p className="rounded-xl border border-coral/30 bg-coral/10 p-3 text-sm text-tinta" role="alert">
          {estado.errorGeneral}
        </p>
      ) : null}

      <div className="flex flex-col gap-3">
        <button
          type="submit"
          disabled={enviando}
          className="h-12 rounded-xl bg-violeta font-titulo text-base font-semibold text-white transition active:scale-[0.98] disabled:opacity-60"
        >
          {enviando ? "Guardando…" : "Crear oferta"}
        </button>
        <Link href="/panel" className="py-2 text-center text-sm font-medium text-tinta/70">
          Cancelar
        </Link>
      </div>
    </form>
  );
}

function Campo({
  etiqueta,
  ayuda,
  error,
  id,
  children,
}: {
  etiqueta: string;
  ayuda?: string;
  error?: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium text-tinta">
        {etiqueta}
      </label>
      {children}
      {error ? <ErrorCampo mensaje={error} /> : ayuda ? <p className="text-xs text-tinta/60">{ayuda}</p> : null}
    </div>
  );
}

function ErrorCampo({ mensaje }: { mensaje?: string }) {
  if (!mensaje) return null;
  return (
    <p className="mt-1 text-sm text-coral" role="alert">
      {mensaje}
    </p>
  );
}

const bordeError = (error?: string) => (error ? " border-coral" : " border-tinta/15");
const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
