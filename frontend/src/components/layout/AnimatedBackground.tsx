import { useEffect, useRef } from 'react';

interface Ripple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
}

/**
 * Creative Off-White (#FAF7F2) & Terracotta (#C2593F) Topographic Soil-Contour
 * and Subsurface Drip-Ripple Background. Interactive to cursor movement.
 */
export function AnimatedBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const mouse = { x: width * 0.65, y: height * 0.35, active: false };

    const onResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    const onMove = (e: MouseEvent) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('mousemove', onMove, { passive: true });

    const ripples: Ripple[] = [
      { x: width * 0.25, y: height * 0.4, r: 16, maxR: 185, alpha: 0.26 },
      { x: width * 0.74, y: height * 0.62, r: 58, maxR: 220, alpha: 0.2 },
    ];

    let t = 0;
    let frameCount = 0;

    const draw = () => {
      t += 0.009;
      frameCount += 1;
      ctx.clearRect(0, 0, width, height);

      // 1. Subtle interactive cursor warmth
      if (mouse.active) {
        const grad = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, 240);
        grad.addColorStop(0, 'rgba(194, 89, 63, 0.08)');
        grad.addColorStop(0.55, 'rgba(212, 163, 115, 0.04)');
        grad.addColorStop(1, 'rgba(250, 247, 242, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      // 2. Morphing Terracotta & Warm Clay Topographic Contour Isobars
      const bands = 10;
      for (let b = 0; b < bands; b++) {
        const baseY = (height / (bands + 1)) * (b + 1);
        const isTerracottaBand = b % 3 === 1;
        ctx.beginPath();

        for (let x = 0; x <= width; x += 20) {
          const wave1 = Math.sin(x * 0.003 + t + b * 0.7) * 24;
          const wave2 = Math.cos(x * 0.006 - t * 0.75 + b * 1.15) * 13;
          let cursorLift = 0;
          if (mouse.active) {
            const dx = x - mouse.x;
            const dy = baseY - mouse.y;
            const d = Math.hypot(dx, dy);
            if (d < 210) {
              cursorLift = ((210 - d) / 210) * -16;
            }
          }
          const y = baseY + wave1 + wave2 + cursorLift;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        ctx.strokeStyle = isTerracottaBand
          ? 'rgba(194, 89, 63, 0.13)'
          : 'rgba(140, 115, 95, 0.08)';
        ctx.lineWidth = isTerracottaBand ? 1.35 : 1;
        ctx.stroke();
      }

      // 3. Expanding Concentric Subsurface Drip Ripples
      if (frameCount % 100 === 0 && ripples.length < 5) {
        ripples.push({
          x: width * (0.14 + Math.random() * 0.72),
          y: height * (0.18 + Math.random() * 0.65),
          r: 4,
          maxR: 135 + Math.random() * 105,
          alpha: 0.25,
        });
      }

      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += 0.78;
        const progress = rp.r / rp.maxR;
        const currentAlpha = rp.alpha * (1 - progress);

        if (currentAlpha <= 0.008 || rp.r >= rp.maxR) {
          ripples.splice(i, 1);
          continue;
        }

        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(194, 89, 63, ${currentAlpha})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        if (rp.r > 24) {
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, rp.r * 0.56, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(168, 71, 48, ${currentAlpha * 0.55})`;
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(rp.x, rp.y, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(194, 89, 63, ${currentAlpha * 1.5})`;
        ctx.fill();
      }

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('mousemove', onMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#FAF7F2]">
      {/* Soft warm sandstone & terracotta ambient watercolor washes */}
      <div
        className="warm-wash absolute -top-36 -left-24 h-[480px] w-[620px] rounded-full blur-[110px]"
        style={{ background: 'radial-gradient(circle, rgba(194,89,63,0.11) 0%, rgba(250,247,242,0) 72%)' }}
      />
      <div
        className="warm-wash absolute bottom-[-160px] right-[-100px] h-[520px] w-[580px] rounded-full blur-[120px]"
        style={{
          animationDelay: '-7s',
          background: 'radial-gradient(circle, rgba(212,163,115,0.16) 0%, rgba(250,247,242,0) 70%)',
        }}
      />

      {/* Subtle architectural dot pattern */}
      <div
        className="absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage: 'radial-gradient(rgba(140,115,95,0.22) 1px, transparent 1px)',
          backgroundSize: '30px 30px',
        }}
      />

      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
