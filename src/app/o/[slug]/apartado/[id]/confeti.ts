// Confeti breve (~1.8 s) en un canvas encima de la página. Sin dependencias.
// Quien lo llame debe revisar antes "reducir movimiento" del sistema.

const COLORES = ["#5B3DF5", "#22C55E", "#F59E0B", "#F43F5E", "#F6F5FB"];
const DURACION_MS = 1800;

type Pieza = { x: number; y: number; vx: number; vy: number; giro: number; vgiro: number; ancho: number; alto: number; color: string };

export function lanzarConfeti() {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50";
  document.body.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);

  const azar = (min: number, max: number) => min + Math.random() * (max - min);
  const piezas: Pieza[] = Array.from({ length: 110 }, (_, i) => {
    const izquierda = i % 2 === 0;
    return {
      x: izquierda ? azar(-10, w * 0.15) : azar(w * 0.85, w + 10),
      y: azar(h * 0.55, h * 0.75),
      vx: (izquierda ? 1 : -1) * azar(2, 7),
      vy: azar(-17, -9),
      giro: azar(0, Math.PI * 2),
      vgiro: azar(-0.3, 0.3),
      ancho: azar(6, 10),
      alto: azar(10, 16),
      color: COLORES[i % COLORES.length],
    };
  });

  const inicio = performance.now();
  let previo = inicio;

  function cuadro(ahora: number) {
    const transcurrido = ahora - inicio;
    const dt = Math.min((ahora - previo) / 16.67, 3);
    previo = ahora;

    ctx!.clearRect(0, 0, w, h);
    ctx!.globalAlpha = transcurrido > DURACION_MS - 450 ? Math.max(0, (DURACION_MS - transcurrido) / 450) : 1;
    for (const p of piezas) {
      p.vy += 0.38 * dt;
      p.vx *= 0.99;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.giro += p.vgiro * dt;
      ctx!.save();
      ctx!.translate(p.x, p.y);
      ctx!.rotate(p.giro);
      ctx!.scale(1, Math.cos(p.giro * 2));
      ctx!.fillStyle = p.color;
      ctx!.fillRect(-p.ancho / 2, -p.alto / 2, p.ancho, p.alto);
      ctx!.restore();
    }

    if (transcurrido < DURACION_MS) requestAnimationFrame(cuadro);
    else canvas.remove();
  }
  requestAnimationFrame(cuadro);
}

export function prefiereMenosMovimiento(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
