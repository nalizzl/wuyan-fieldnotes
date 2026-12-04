"use client";
import {memo, useEffect, useRef} from "react";

type SpriteKey = "dotW" | "dotS" | "bokehW" | "crystalW" | "crystalS";

type Flake = {
  x: number;
  y: number;
  size: number;
  vy: number;
  vx: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  alpha: number;
  sprite: SpriteKey;
  spin: number;
  spinSpeed: number;
  rotates: boolean;
};

function rand(min: number, max: number) {
  return min + Math.random() * (max - min);
}

/**
 * Pre-renders all snowflake shapes (with baked soft halo / glow) ONCE onto tiny
 * offscreen canvases so the 60fps loop only executes fast GPU-blitted drawImage()
 * calls — zero shadowBlur, zero createRadialGradient, zero vector stroke per frame.
 */
function buildSprites(): Record<SpriteKey, HTMLCanvasElement> {
  const makeDot = (tint: string, shadow: string) => {
    const c = document.createElement("canvas");
    c.width = 24;
    c.height = 24;
    const g = c.getContext("2d");
    if (g) {
      g.shadowColor = shadow;
      g.shadowBlur = 3.5;
      g.shadowOffsetY = 0.7;
      const grad = g.createRadialGradient(12, 12, 0, 12, 12, 7.5);
      grad.addColorStop(0, `rgba(${tint}, 1)`);
      grad.addColorStop(0.58, `rgba(${tint}, 0.68)`);
      grad.addColorStop(1, `rgba(${tint}, 0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(12, 12, 7.5, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  };

  const makeBokeh = () => {
    const c = document.createElement("canvas");
    c.width = 40;
    c.height = 40;
    const g = c.getContext("2d");
    if (g) {
      const grad = g.createRadialGradient(20, 20, 0, 20, 20, 18);
      grad.addColorStop(0, "rgba(255, 255, 255, 0.92)");
      grad.addColorStop(0.52, "rgba(255, 252, 246, 0.42)");
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      g.fillStyle = grad;
      g.beginPath();
      g.arc(20, 20, 18, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  };

  const makeCrystal = (tint: string, shadow: string) => {
    const c = document.createElement("canvas");
    c.width = 48;
    c.height = 48;
    const g = c.getContext("2d");
    if (g) {
      g.translate(24, 24);
      g.shadowColor = shadow;
      g.shadowBlur = 4.5;
      g.shadowOffsetY = 0.8;
      g.strokeStyle = `rgba(${tint}, 0.98)`;
      g.lineWidth = 2.1;
      g.lineCap = "round";
      const arm = 16;
      const branchPos = arm * 0.56;
      const branchLen = arm * 0.36;
      for (let i = 0; i < 6; i++) {
        g.rotate(Math.PI / 3);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, -arm);
        g.moveTo(0, -branchPos);
        g.lineTo(-branchLen * 0.72, -(branchPos + branchLen * 0.65));
        g.moveTo(0, -branchPos);
        g.lineTo(branchLen * 0.72, -(branchPos + branchLen * 0.65));
        g.stroke();
      }
      g.fillStyle = "rgba(255, 255, 255, 1)";
      g.beginPath();
      g.arc(0, 0, 2.2, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  };

  return {
    dotW: makeDot("255, 255, 255", "rgba(46, 108, 158, 0.30)"),
    dotS: makeDot("255, 246, 222", "rgba(222, 156, 66, 0.34)"),
    bokehW: makeBokeh(),
    crystalW: makeCrystal("255, 255, 255", "rgba(46, 108, 158, 0.34)"),
    crystalS: makeCrystal("255, 246, 222", "rgba(218, 152, 64, 0.38)"),
  };
}

function makeFlake(w: number, h: number, randomY: boolean): Flake {
  const roll = Math.random();
  const sunlit = Math.random() > 0.76;

  if (roll > 0.86) {
    // Soft foreground bokeh puff
    return {
      x: rand(0, w),
      y: randomY ? rand(0, h) : rand(-32, -8),
      size: rand(14, 22),
      vy: rand(0.32, 0.66),
      vx: rand(-0.10, 0.16),
      swayAmp: rand(0.18, 0.44),
      swayFreq: rand(0.00042, 0.00086),
      phase: rand(0, Math.PI * 2),
      alpha: rand(0.30, 0.50),
      sprite: "bokehW",
      spin: 0,
      spinSpeed: 0,
      rotates: false,
    };
  }

  if (roll > 0.56) {
    // Crisp rotating 6-pointed frost crystal
    return {
      x: rand(0, w),
      y: randomY ? rand(0, h) : rand(-30, -6),
      size: rand(11, 18),
      vy: rand(0.34, 0.80),
      vx: rand(-0.12, 0.20),
      swayAmp: rand(0.20, 0.48),
      swayFreq: rand(0.00046, 0.00094),
      phase: rand(0, Math.PI * 2),
      alpha: rand(0.68, 0.94),
      sprite: sunlit ? "crystalS" : "crystalW",
      spin: rand(0, Math.PI * 2),
      spinSpeed: rand(-0.005, 0.005),
      rotates: true,
    };
  }

  // Delicate far & mid snow dust
  return {
    x: rand(0, w),
    y: randomY ? rand(0, h) : rand(-24, -4),
    size: rand(5.5, 11.5),
    vy: rand(0.24, 0.70),
    vx: rand(-0.10, 0.16),
    swayAmp: rand(0.14, 0.40),
    swayFreq: rand(0.00040, 0.00088),
    phase: rand(0, Math.PI * 2),
    alpha: rand(0.55, 0.92),
    sprite: sunlit ? "dotS" : "dotW",
    spin: 0,
    spinSpeed: 0,
    rotates: false,
  };
}

function SnowSceneInner({enabled = true}: {enabled?: boolean}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const sprites = buildSprites();
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let flakes: Flake[] = [];
    let pointerWind = 0;
    let targetWind = 0;
    let rafId = 0;
    let lastTime = performance.now();
    let resizeTimer = 0;

    const setup = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = width < 720 ? 32 : 62;
      flakes = Array.from({length: count}, () => makeFlake(width, height, true));
    };

    const renderFrame = (dt: number, now: number, animate: boolean) => {
      ctx.clearRect(0, 0, width, height);

      if (animate) {
        pointerWind += (targetWind - pointerWind) * 0.035;
      }
      const gust = animate ? Math.sin(now * 0.00022) * 0.20 + pointerWind : 0;

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        if (animate) {
          const sway = Math.sin(now * f.swayFreq + f.phase) * f.swayAmp;
          f.x += (f.vx + sway + gust) * dt;
          f.y += f.vy * dt;
          if (f.rotates) f.spin += f.spinSpeed * dt;

          if (f.y > height + 18) {
            flakes[i] = makeFlake(width, height, false);
            continue;
          }
          if (f.x < -22) f.x = width + 20;
          else if (f.x > width + 22) f.x = -20;
        }

        const img = sprites[f.sprite];
        const half = f.size * 0.5;
        ctx.globalAlpha = f.alpha;
        if (f.rotates) {
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.spin);
          ctx.drawImage(img, -half, -half, f.size, f.size);
          ctx.restore();
        } else {
          ctx.drawImage(img, f.x - half, f.y - half, f.size, f.size);
        }
      }
      ctx.globalAlpha = 1;
    };

    setup();

    if (!enabled || reducedMotion) {
      renderFrame(0, performance.now(), false);
      const onResizeStatic = () => {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => {
          setup();
          renderFrame(0, performance.now(), false);
        }, 120);
      };
      window.addEventListener("resize", onResizeStatic, {passive: true});
      return () => {
        window.clearTimeout(resizeTimer);
        window.removeEventListener("resize", onResizeStatic);
      };
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!width) return;
      targetWind = (e.clientX / width - 0.5) * 0.52;
    };

    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(setup, 120);
    };

    const loop = (now: number) => {
      if (document.visibilityState === "hidden") {
        lastTime = now;
        rafId = requestAnimationFrame(loop);
        return;
      }
      const rawDt = (now - lastTime) / 16.6667;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.2), 2.5);
      renderFrame(dt, now, true);
      rafId = requestAnimationFrame(loop);
    };

    window.addEventListener("pointermove", onPointerMove, {passive: true});
    window.addEventListener("resize", onResize, {passive: true});
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(resizeTimer);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
    };
  }, [enabled]);

  return <canvas ref={canvasRef} className="snowCanvas" aria-hidden="true"/>;
}

export default memo(SnowSceneInner);
