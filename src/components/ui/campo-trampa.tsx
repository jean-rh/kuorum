import { CAMPO_TRAMPA } from "@/lib/trampa";

// Va dentro de cada <form> público. Fuera de la vista, del orden del teclado,
// del lector de pantalla y del autollenado. Ver src/lib/trampa.ts.
export function CampoTrampa() {
  return (
    <div aria-hidden="true" className="sr-only">
      <label>
        No llenes este campo
        <input type="text" name={CAMPO_TRAMPA} tabIndex={-1} autoComplete="off" defaultValue="" />
      </label>
    </div>
  );
}
