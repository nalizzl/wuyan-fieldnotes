"use client";
import {useEffect, useRef} from "react";

type Flake = {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  alpha: number;
  kind: "dot" | "bokeh" | "crystal";
  spin: number;
  spinSpeed: number;
  tint: string;
  sunlit: boolean;
};

function rand(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function makeFlake(w: number, h: number, layer: "back" | "front", randomY: boolean): Flake {
  const roll = Math.random();
  const sunlit = Math.random() > 0.78; // ~22% catch warm winter sunlight like diamond dust
  if (layer === "front") {
    const isBokeh = roll > 0.74;
    const isCrystal = !isBokeh && roll > 0.30;
    return {
      x: rand(0, w),
      y: randomY ? rand(0, h) : rand(-40, -6),
      r: isBokeh ? rand(5.4, 8.8) : isCrystal ? rand(4.4, 6.8) : rand(2.2, 3.8),
      vy: isBokeh ? rand(0.42, 0.80) : rand(0.40, 0.88),
      vx: rand(-0.14, 0.22),
      swayAmp: rand(0.24, 0.56),
      swayFreq: rand(0.00048, 0.00095),
      phase: rand(0, Math.PI * 2),
      alpha: isBokeh ? rand(0.42, 0.64) : isCrystal ? rand(0.84, 0.98) : rand(0.84, 0.98),
      kind: isBokeh ? "bokeh" : isCrystal ? "crystal" : "dot",
      spin: rand(0, Math.PI * 2),
      spinSpeed: rand(-0.005, 0.005),
      tint: sunlit ? "255, 246, 222" : "255, 255, 255",
      sunlit,
    };
  }

  const isBokeh = roll > 0.84;
  const isCrystal = !isBokeh && roll > 0.58;
  return {
    x: rand(0, w),
    y: randomY ? rand(0, h) : rand(-36, -4),
    r: isBokeh ? rand(4.8, 8.2) : isCrystal ? rand(3.2, 5.4) : rand(1.5, 3.0),
    vy: isBokeh ? rand(0.22, 0.48) : rand(0.26, 0.74),
    vx: rand(-0.12, 0.18),
    swayAmp: rand(0.18, 0.46),
    swayFreq: rand(0.00042, 0.00090),
    phase: rand(0, Math.PI * 2),
    alpha: isBokeh ? rand(0.40, 0.62) : isCrystal ? rand(0.76, 0.96) : rand(0.76, 0.96),
    kind: isBokeh ? "bokeh" : isCrystal ? "crystal" : "dot",
    spin: rand(0, Math.PI * 2),
    spinSpeed: rand(-0.004, 0.004),
    tint: sunlit ? "255, 245, 220" : "255, 255, 255",
    sunlit,
  };
}

function drawCrystal(ctx: CanvasRenderingContext2D, f: Flake) {
  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.rotate(f.spin);
  // Crisp sky-blue or warm-gold micro-shadow so sunlit white snowflakes sparkle cleanly
  ctx.shadowColor = f.sunlit ? "rgba(218, 152, 64, 0.34)" : "rgba(46, 108, 158, 0.28)";
  ctx.shadowBlur = Math.max(3.2, f.r * 0.85);
  ctx.shadowOffsetY = 0.8;

  ctx.strokeStyle = `rgba(${f.tint}, ${f.alpha})`;
  ctx.lineWidth = Math.max(1.1, f.r * 0.22);
  ctx.lineCap = "round";
  const arm = f.r;
  const branchPos = arm * 0.55;
  const branchLen = arm * 0.36;
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -arm);
    ctx.moveTo(0, -branchPos);
    ctx.lineTo(-branchLen * 0.72, -(branchPos + branchLen * 0.65));
    ctx.moveTo(0, -branchPos);
    ctx.lineTo(branchLen * 0.72, -(branchPos + branchLen * 0.65));
    ctx.stroke();
  }
  ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, f.alpha + 0.06)})`;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(0.8, f.r * 0.22), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFlake(ctx: CanvasRenderingContext2D, f: Flake) {
  if (f.kind === "crystal") {
    drawCrystal(ctx, f);
    return;
  }
  if (f.kind === "bokeh") {
    const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
    grad.addColorStop(0, `rgba(${f.tint}, ${f.alpha})`);
    grad.addColorStop(0.58, `rgba(${f.tint}, ${f.alpha * 0.45})`);
    grad.addColorStop(1, `rgba(${f.tint}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.save();
  ctx.shadowColor = f.sunlit ? "rgba(224, 158, 68, 0.30)" : "rgba(46, 108, 158, 0.24)";
  ctx.shadowBlur = 3.2;
  ctx.shadowOffsetY = 0.7;
  const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 1.42);
  grad.addColorStop(0, `rgba(${f.tint}, ${f.alpha})`);
  grad.addColorStop(0.64, `rgba(${f.tint}, ${f.alpha * 0.60})`);
  grad.addColorStop(1, `rgba(${f.tint}, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(f.x, f.y, f.r * 1.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export default function SnowScene({enabled = true}: {enabled?: boolean}) {
  const backRef = useRef<HTMLCanvasElement>(null);
  const frontRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const backCanvas = backRef.current;
    const frontCanvas = frontRef.current;
    if (!backCanvas || !frontCanvas) return;

    const backCtx = backCanvas.getContext("2d");
    const frontCtx = frontCanvas.getContext("2d");
    if (!backCtx || !frontCtx) return;

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let backFlakes: Flake[] = [];
    let frontFlakes: Flake[] = [];
    let pointerWind = 0;
    let targetWind = 0;
    let rafId = 0;
    let lastTime = performance.now();

    const setup = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      for (const c of [backCanvas, frontCanvas]) {
        c.width = Math.max(1, Math.floor(width * dpr));
        c.height = Math.max(1, Math.floor(height * dpr));
      }
      backCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      frontCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const compact = width < 720;
      const backCount = compact ? 56 : 108;
      const frontCount = compact ? 13 : 24;
      backFlakes = Array.from({length: backCount}, () => makeFlake(width, height, "back", true));
      frontFlakes = Array.from({length: frontCount}, () => makeFlake(width, height, "front", true));
    };

    const renderFrame = (dt: number, now: number, animate: boolean) => {
      backCtx.clearRect(0, 0, width, height);
      frontCtx.clearRect(0, 0, width, height);

      if (animate) {
        pointerWind += (targetWind - pointerWind) * 0.035;
      }
      const gust = animate ? Math.sin(now * 0.00022) * 0.22 + pointerWind : 0;

      const stepList = (ctx: CanvasRenderingContext2D, list: Flake[], layer: "back" | "front") => {
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          if (animate) {
            const sway = Math.sin(now * f.swayFreq + f.phase) * f.swayAmp;
            f.x += (f.vx + sway + gust * (layer === "front" ? 1.15 : 0.72)) * dt;
            f.y += f.vy * dt;
            f.spin += f.spinSpeed * dt;

            if (f.y > height + 16) {
              list[i] = makeFlake(width, height, layer, false);
              continue;
            }
            if (f.x < -20) f.x = width + 18;
            else if (f.x > width + 20) f.x = -18;
          }
          drawFlake(ctx, f);
        }
      };

      stepList(backCtx, backFlakes, "back");
      stepList(frontCtx, frontFlakes, "front");
    };

    setup();

    if (!enabled || reducedMotion) {
      renderFrame(0, performance.now(), false);
      const onResizeStatic = () => {
        setup();
        renderFrame(0, performance.now(), false);
      };
      window.addEventListener("resize", onResizeStatic);
      return () => window.removeEventListener("resize", onResizeStatic);
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!width) return;
      const normalized = (e.clientX / width - 0.5) * 2;
      targetWind = normalized * 0.30;
    };

    const onResize = () => {
      setup();
    };

    const loop = (now: number) => {
      if (document.visibilityState === "hidden") {
        lastTime = now;
        rafId = requestAnimationFrame(loop);
        return;
      }
      const rawDt = (now - lastTime) / 16.6667;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.2), 2.6);
      renderFrame(dt, now, true);
      rafId = requestAnimationFrame(loop);
    };

    window.addEventListener("pointermove", onPointerMove, {passive: true});
    window.addEventListener("resize", onResize);
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
    };
  }, [enabled]);

  return (
    <>
      <canvas ref={backRef} className="snowCanvas snowBack" aria-hidden="true"/>
      <canvas ref={frontRef} className="snowCanvas snowFront" aria-hidden="true"/>
    </>
  );
}
