"use client";

import { claseBoton } from "@/components/ui/boton";

// "Guardar QR": en celular no se puede escanear la propia pantalla, así que se
// guarda la imagen y se lee desde la galería en la app del banco. En iPhone una
// descarga va a Archivos (la app del banco no la ve), así que ahí se abre el
// menú de compartir, que tiene "Guardar imagen". En lo demás, descarga normal.
export function GuardarQr({ base64, nombre }: { base64: string; nombre: string }) {
  const href = `data:image/png;base64,${base64}`;

  async function compartir(e: React.MouseEvent<HTMLAnchorElement>) {
    if (!/iPhone|iPad|iPod/.test(navigator.userAgent) || typeof navigator.canShare !== "function") return;
    try {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const archivo = new File([bytes], nombre, { type: "image/png" });
      if (!navigator.canShare({ files: [archivo] })) return;
      e.preventDefault();
      await navigator.share({ files: [archivo] });
    } catch {
      // Si la persona cierra el menú o no se puede compartir, no pasa nada.
    }
  }

  return (
    <a href={href} download={nombre} onClick={compartir} className={claseBoton({ variante: "principal", ancho: true })}>
      Guardar QR
    </a>
  );
}
