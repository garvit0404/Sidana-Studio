'use client';

import { useEffect, useRef } from 'react';

interface MandapCanvasOverlayProps {
  reducedMotion: boolean;
  /** 'scene' renders fire, firelight & chandelier shimmer locked to the mandap image; 'atmosphere' renders foreground drifting petals */
  layer: 'scene' | 'atmosphere';
}

// Natural dimensions measured from /images/cinematic/mandap-real.webp (1536 x 1024)
const IMG_W = 1536;
const IMG_H = 1024;
const OBJ_POS_X = 0.5;
const OBJ_POS_Y = 0.52;

// Exact normalized coordinates measured via pixel-intensity clustering
const FIRE_POS = { x: 0.6472, y: 0.6545 };
const CHANDELIERS = [
  { x: 0.5151, y: 0.3608, r: 0.042, phase: 0.4 },
  { x: 0.5882, y: 0.3999, r: 0.056, phase: 1.7 },
  { x: 0.6426, y: 0.2838, r: 0.058, phase: 2.9 },
  { x: 0.7150, y: 0.3747, r: 0.046, phase: 4.1 },
];
const LANTERNS = [
  { x: 0.305, y: 0.79, r: 0.030, phase: 0.9 },
  { x: 0.382, y: 0.855, r: 0.025, phase: 2.1 },
  { x: 0.675, y: 0.905, r: 0.028, phase: 3.4 },
  { x: 0.808, y: 0.875, r: 0.030, phase: 5.0 },
  { x: 0.935, y: 0.835, r: 0.026, phase: 1.3 },
];

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

interface Petal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  wobble: number;
  vwobble: number;
  alpha: number;
  kind: 'rose' | 'marigold' | 'mote';
}

function mapImgPoint(
  nx: number,
  ny: number,
  cw: number,
  ch: number
): { x: number; y: number; scale: number } {
  const imgRatio = IMG_W / IMG_H;
  const viewRatio = cw / Math.max(1, ch);
  let drawW: number;
  let drawH: number;
  if (viewRatio > imgRatio) {
    drawW = cw;
    drawH = cw / imgRatio;
  } else {
    drawH = ch;
    drawW = ch * imgRatio;
  }
  const offsetX = (cw - drawW) * OBJ_POS_X;
  const offsetY = (ch - drawH) * OBJ_POS_Y;
  return {
    x: offsetX + nx * drawW,
    y: offsetY + ny * drawH,
    scale: drawW / IMG_W,
  };
}

export default function MandapCanvasOverlay({ reducedMotion, layer }: MandapCanvasOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let visible = true;
    let destroyed = false;
    let lastTime = performance.now();

    const embers: Ember[] = [];
    const petals: Petal[] = [];

    const spawnEmber = (scale: number): Ember => ({
      x: (Math.random() - 0.5) * 34 * scale,
      y: (Math.random() * 6 - 3) * scale,
      vx: (Math.random() - 0.5) * 26 * scale,
      vy: -(28 + Math.random() * 52) * scale,
      life: Math.random() * 1.6,
      maxLife: 1.1 + Math.random() * 1.5,
      size: (1.4 + Math.random() * 2.1) * Math.max(0.7, scale),
    });

    const seedParticles = () => {
      embers.length = 0;
      petals.length = 0;
      if (layer === 'scene') {
        for (let i = 0; i < 22; i++) embers.push(spawnEmber(1));
      } else {
        const isMobile = window.innerWidth <= 640;
        const count = isMobile ? 16 : 28;
        for (let i = 0; i < count; i++) {
          const r = Math.random();
          const kind: Petal['kind'] = r < 0.36 ? 'rose' : r < 0.62 ? 'marigold' : 'mote';
          petals.push({
            x: Math.random() * Math.max(320, width),
            y: Math.random() * Math.max(320, height),
            vx: kind === 'mote' ? 6 + Math.random() * 10 : -14 - Math.random() * 22,
            vy: kind === 'mote' ? -(8 + Math.random() * 16) : 16 + Math.random() * 24,
            size: kind === 'mote' ? 1.4 + Math.random() * 2.2 : 5 + Math.random() * 7.5,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 1.8,
            wobble: Math.random() * Math.PI * 2,
            vwobble: 1.1 + Math.random() * 1.6,
            alpha: kind === 'mote' ? 0.3 + Math.random() * 0.45 : 0.38 + Math.random() * 0.42,
            kind,
          });
        }
      }
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width));
      height = Math.max(1, Math.round(rect.height));
      const dprCap = window.innerWidth <= 768 ? 1.5 : 2;
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (petals.length === 0 && embers.length === 0) seedParticles();
    };

    const drawSceneLayer = (t: number, dt: number) => {
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'screen';

      const fire = mapImgPoint(FIRE_POS.x, FIRE_POS.y, width, height);
      const s = Math.max(0.55, fire.scale);

      // Organic multi-harmonic firelight flicker
      const flick =
        0.86 +
        0.10 * Math.sin(t * 7.3) +
        0.06 * Math.sin(t * 13.7 + 1.2) +
        0.04 * Math.cos(t * 21.1);

      // 1. Broad warm firelight bounce onto surrounding carved pillars, chairs & carpet
      const bounceR = 340 * s * (0.95 + 0.08 * flick);
      const bounce = ctx.createRadialGradient(fire.x, fire.y - 6 * s, 8 * s, fire.x, fire.y, bounceR);
      bounce.addColorStop(0, `rgba(255, 196, 102, ${(0.28 * flick).toFixed(3)})`);
      bounce.addColorStop(0.32, `rgba(235, 128, 42, ${(0.14 * flick).toFixed(3)})`);
      bounce.addColorStop(0.7, `rgba(180, 74, 24, ${(0.05 * flick).toFixed(3)})`);
      bounce.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bounce;
      ctx.beginPath();
      ctx.arc(fire.x, fire.y, bounceR, 0, Math.PI * 2);
      ctx.fill();

      // 2. Layered sacred flame tongues (outer crimson/orange, mid amber, hot ivory core)
      const tongues = [
        { dx: -10 * s, w: 14 * s, h: 42 * s, speed: 9.2, phase: 0.2, color: 'rgba(255, 118, 28, 0.58)' },
        { dx: 11 * s, w: 13 * s, h: 38 * s, speed: 10.6, phase: 2.1, color: 'rgba(255, 128, 34, 0.54)' },
        { dx: 0, w: 20 * s, h: 58 * s, speed: 8.4, phase: 0.9, color: 'rgba(255, 180, 68, 0.65)' },
        { dx: -3 * s, w: 11 * s, h: 38 * s, speed: 12.1, phase: 1.5, color: 'rgba(255, 244, 192, 0.80)' },
      ];

      for (const tg of tongues) {
        const sway = Math.sin(t * tg.speed + tg.phase) * 5.5 * s;
        const stretch = 0.88 + 0.18 * Math.sin(t * (tg.speed * 1.3) + tg.phase * 1.7);
        const bx = fire.x + tg.dx;
        const by = fire.y + 12 * s;
        const tipY = by - tg.h * stretch;
        const g = ctx.createLinearGradient(bx, by, bx + sway, tipY);
        g.addColorStop(0, tg.color);
        g.addColorStop(0.55, tg.color);
        g.addColorStop(1, 'rgba(255, 120, 20, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(bx - tg.w * 0.55, by);
        ctx.quadraticCurveTo(bx - tg.w * 0.72 + sway * 0.3, by - tg.h * 0.45 * stretch, bx + sway, tipY);
        ctx.quadraticCurveTo(bx + tg.w * 0.72 + sway * 0.3, by - tg.h * 0.45 * stretch, bx + tg.w * 0.55, by);
        ctx.closePath();
        ctx.fill();
      }

      // 3. Rising glowing embers from the havan kund
      for (let i = 0; i < embers.length; i++) {
        const em = embers[i];
        em.life += dt;
        if (em.life >= em.maxLife) {
          embers[i] = spawnEmber(s);
          continue;
        }
        const progress = em.life / em.maxLife;
        em.x += (em.vx + Math.sin(t * 4.5 + i) * 14 * s) * dt;
        em.y += em.vy * dt;
        const alpha = Math.sin(progress * Math.PI) * 0.85;
        ctx.fillStyle = `rgba(255, 224, 148, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(fire.x + em.x, fire.y - 14 * s + em.y, em.size * (1 - progress * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Subtle chandelier shimmer + gentle silk-drape light wave
      for (const ch of CHANDELIERS) {
        const pt = mapImgPoint(ch.x, ch.y, width, height);
        const pulse = 0.78 + 0.22 * Math.sin(t * 2.4 + ch.phase) * Math.cos(t * 1.1 + ch.phase);
        const rad = ch.r * IMG_W * pt.scale;
        const g = ctx.createRadialGradient(pt.x, pt.y, 2, pt.x, pt.y, rad);
        g.addColorStop(0, `rgba(255, 232, 168, ${(0.24 * pulse).toFixed(3)})`);
        g.addColorStop(0.45, `rgba(244, 190, 96, ${(0.10 * pulse).toFixed(3)})`);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Soft breathing glow on floor glass candle lanterns
      for (const ln of LANTERNS) {
        const pt = mapImgPoint(ln.x, ln.y, width, height);
        const pulse = 0.74 + 0.26 * Math.sin(t * 5.2 + ln.phase);
        const rad = ln.r * IMG_W * pt.scale;
        const g = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, rad);
        g.addColorStop(0, `rgba(255, 214, 128, ${(0.22 * pulse).toFixed(3)})`);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = 'source-over';
    };

    const drawAtmosphereLayer = (t: number, dt: number) => {
      ctx.clearRect(0, 0, width, height);

      for (const p of petals) {
        p.wobble += p.vwobble * dt;
        p.rot += p.vrot * dt;

        if (p.kind === 'mote') {
          p.x += (p.vx + Math.sin(p.wobble) * 10) * dt;
          p.y += p.vy * dt;
          if (p.y < -12) {
            p.y = height + 12;
            p.x = Math.random() * width;
          }
          if (p.x > width + 12) p.x = -12;

          const twinkle = p.alpha * (0.65 + 0.35 * Math.sin(t * 2.8 + p.wobble));
          ctx.fillStyle = `rgba(248, 206, 134, ${twinkle.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Gentle tumbling rose / marigold petal drift
          p.x += (p.vx + Math.sin(p.wobble) * 18) * dt;
          p.y += (p.vy + Math.cos(p.wobble * 0.7) * 6) * dt;

          if (p.y > height + 20 || p.x < -30) {
            p.y = -18 - Math.random() * 40;
            p.x = Math.random() * width * 1.15;
          }

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, 0.52 + 0.36 * Math.abs(Math.sin(p.wobble)));
          ctx.fillStyle =
            p.kind === 'rose'
              ? `rgba(196, 62, 74, ${p.alpha.toFixed(3)})`
              : `rgba(232, 138, 38, ${p.alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.bezierCurveTo(p.size * 0.9, -p.size * 0.5, p.size * 0.85, p.size * 0.8, 0, p.size * 0.95);
          ctx.bezierCurveTo(-p.size * 0.85, p.size * 0.8, -p.size * 0.9, -p.size * 0.5, 0, -p.size);
          ctx.fill();
          ctx.restore();
        }
      }
    };

    const tick = (now: number) => {
      if (destroyed) return;
      rafId = 0;
      if (!visible) return;
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;
      const t = now * 0.001;
      if (layer === 'scene') {
        drawSceneLayer(t, dt);
      } else {
        drawAtmosphereLayer(t, dt);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const start = () => {
      if (!rafId && visible && !destroyed) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries.some((e) => e.isIntersecting);
        if (visible) {
          start();
        } else if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      { rootMargin: '120px 0px' }
    );

    resize();
    observer.observe(canvas);
    window.addEventListener('resize', resize, { passive: true });
    start();

    return () => {
      destroyed = true;
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [reducedMotion, layer]);

  if (reducedMotion) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
