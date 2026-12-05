"use client";

import { useEffect, useRef } from "react";

const COLORES = ["#5B3DF5", "#22C55E", "#F59E0B", "#F43F5E", "#F6F5FB"];
const DURACION_MS = 5000;

// Confeti en un canvas encima de todo (sin bloquear clics). Con "reducir
// movimiento" no se dibuja nada: la celebración queda solo en el texto.
export function Confeti({ onTerminar }: { onTerminar: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const terminar = useRef(onTerminar);
  useEffect(() => {
    terminar.current = onTerminar;
  });

  useEffect(() => {
    const lienzo = canvas.current;
    const ctx = lienzo?.getContext("2d");
    if (!lienzo || !ctx || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      terminar.current();
      return;
    }
    const escala = window.devicePixelRatio || 1;
    const ajustar = () => {
      lienzo.width = window.innerWidth * escala;
      lienzo.height = window.innerHeight * escala;
    };
    ajustar();
    window.addEventListener("resize", ajustar);

    const ancho = () => lienzo.width;
    const piezas = Array.from({ length: 220 }, () => ({
      x: Math.random() * ancho(),
      y: -Math.random() * lienzo.height * 0.6,
      vx: (Math.random() - 0.5) * 3 * escala,
      vy: (2 + Math.random() * 4) * escala,
      giro: Math.random() * Math.PI,
      vGiro: (Math.random() - 0.5) * 0.3,
      tam: (8 + Math.random() * 10) * escala,
      color: COLORES[Math.floor(Math.random() * COLORES.length)],
    }));

    const inicio = performance.now();
    let cuadro = 0;
    const dibujar = (ahora: number) => {
      const t = ahora - inicio;
      ctx.clearRect(0, 0, lienzo.width, lienzo.height);
      ctx.globalAlpha = t > DURACION_MS - 1000 ? Math.max(0, (DURACION_MS - t) / 1000) : 1;
      for (const p of piezas) {
        p.x += p.vx + Math.sin(t / 400 + p.giro) * 0.6 * escala;
        p.y += p.vy;
        p.vy += 0.03 * escala;
        p.giro += p.vGiro;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.giro);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.tam / 2, -p.tam / 4, p.tam, p.tam / 2);
        ctx.restore();
      }
      if (t < DURACION_MS) cuadro = requestAnimationFrame(dibujar);
      else terminar.current();
    };
    cuadro = requestAnimationFrame(dibujar);
    return () => {
      cancelAnimationFrame(cuadro);
      window.removeEventListener("resize", ajustar);
    };
  }, []);

  return <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 z-50 size-full" />;
}
