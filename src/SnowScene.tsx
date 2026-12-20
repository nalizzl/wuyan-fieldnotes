"use client";
import {memo, useEffect, useRef} from "react";
import {AURORA_PRESETS, type AuroraPresetId, type ThemeMode} from "./aurora-theme";

type SpriteKey =
  | "dotPure"
  | "dotWarm"
  | "dotAurora"
  | "bokehAurora"
  | "bokehAccent"
  | "crystalPure"
  | "crystalWarm"
  | "starGold";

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
 * Pre-renders Aurora-harmonized snowflake, 4-point golden star-flake & festive fairy-bokeh
 * sprites ONCE onto tiny offscreen canvases so the 60fps loop only executes GPU-blitted drawImage().
 */
function buildSprites(preset: AuroraPresetId, mode: ThemeMode): Record<SpriteKey, HTMLCanvasElement> {
  const visual = AURORA_PRESETS[preset][mode];
  const isDark = mode === "dark";
  const pureRgb = isDark ? "246, 243, 238" : "255, 255, 255";
  const warmRgb = visual.snowWarmRgb;
  const auroraRgb = visual.snowAuroraRgb;
  const accentRgb = visual.snowAccentRgb || warmRgb;
  const shadow = visual.snowShadow;

  const makeDot = (tint: string, glowShadow: string) => {
    const c = document.createElement("canvas");
    c.width = 24;
    c.height = 24;
    const g = c.getContext("2d");
    if (g) {
      g.shadowColor = glowShadow;
      g.shadowBlur = isDark ? 4.5 : 3.5;
      g.shadowOffsetY = isDark ? 0 : 0.7;
      const grad = g.createRadialGradient(12, 12, 0, 12, 12, 7.5);
      grad.addColorStop(0, `rgba(${tint}, 1)`);
      grad.addColorStop(0.56, `rgba(${tint}, 0.66)`);
      grad.addColorStop(1, `rgba(${tint}, 0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(12, 12, 7.5, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  };

  const makeBokeh = (tint: string, outerTint: string) => {
    const c = document.createElement("canvas");
    c.width = 40;
    c.height = 40;
    const g = c.getContext("2d");
    if (g) {
      const grad = g.createRadialGradient(20, 20, 0, 20, 20, 18);
      grad.addColorStop(0, `rgba(${tint}, ${isDark ? 0.80 : 0.86})`);
      grad.addColorStop(0.52, `rgba(${outerTint}, ${isDark ? 0.34 : 0.36})`);
      grad.addColorStop(1, `rgba(${tint}, 0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(20, 20, 18, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  };

  const makeCrystal = (tint: string, glowShadow: string) => {
    const c = document.createElement("canvas");
    c.width = 48;
    c.height = 48;
    const g = c.getContext("2d");
    if (g) {
      g.translate(24, 24);
      g.shadowColor = glowShadow;
      g.shadowBlur = isDark ? 5 : 4.2;
      g.shadowOffsetY = isDark ? 0 : 0.8;
      g.strokeStyle = `rgba(${tint}, 0.96)`;
      g.lineWidth = 2.05;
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
      g.fillStyle = `rgba(${pureRgb}, 1)`;
      g.beginPath();
      g.arc(0, 0, 2.1, 0, Math.PI * 2);
      g.fill();
    }
    return c;
  };

  const makeStar = (tint: string) => {
    const c = document.createElement("canvas");
    c.width = 40;
    c.height = 40;
    const g = c.getContext("2d");
    if (g) {
      g.translate(20, 20);
      g.shadowColor = `rgba(${tint}, 0.65)`;
      g.shadowBlur = 5.5;
      g.fillStyle = `rgba(${tint}, 0.98)`;
      const r = 13;
      g.beginPath();
      g.moveTo(0, -r);
      g.quadraticCurveTo(0, 0, r, 0);
      g.quadraticCurveTo(0, 0, 0, r);
      g.quadraticCurveTo(0, 0, -r, 0);
      g.quadraticCurveTo(0, 0, 0, -r);
      g.closePath();
      g.fill();
    }
    return c;
  };

  return {
    dotPure: makeDot(pureRgb, isDark ? `rgba(${auroraRgb}, 0.38)` : shadow),
    dotWarm: makeDot(warmRgb, isDark ? `rgba(${warmRgb}, 0.44)` : shadow),
    dotAurora: makeDot(auroraRgb, isDark ? `rgba(${auroraRgb}, 0.48)` : shadow),
    bokehAurora: makeBokeh(isDark ? auroraRgb : pureRgb, warmRgb),
    bokehAccent: makeBokeh(isDark ? accentRgb : warmRgb, warmRgb),
    crystalPure: makeCrystal(pureRgb, isDark ? `rgba(${auroraRgb}, 0.42)` : shadow),
    crystalWarm: makeCrystal(isDark ? warmRgb : pureRgb, isDark ? `rgba(${warmRgb}, 0.46)` : shadow),
    starGold: makeStar(warmRgb),
  };
}

function makeFlake(w: number, h: number, randomY: boolean, isDark: boolean, isNoel: boolean): Flake {
  const roll = Math.random();
  const tintRoll = Math.random();

  if (isNoel && roll > 0.89) {
    return {
      x: rand(0, w),
      y: randomY ? rand(0, h) : rand(-28, -6),
      size: rand(11, 16.5),
      vy: rand(0.28, 0.62),
      vx: rand(-0.10, 0.16),
      swayAmp: rand(0.20, 0.44),
      swayFreq: rand(0.00042, 0.00086),
      phase: rand(0, Math.PI * 2),
      alpha: isDark ? rand(0.50, 0.84) : rand(0.60, 0.88),
      sprite: "starGold",
      spin: rand(0, Math.PI * 2),
      spinSpeed: rand(-0.0035, 0.0035),
      rotates: true,
    };
  }

  if (roll > 0.78) {
    return {
      x: rand(0, w),
      y: randomY ? rand(0, h) : rand(-32, -8),
      size: rand(14, 23),
      vy: rand(0.26, 0.58),
      vx: rand(-0.10, 0.15),
      swayAmp: rand(0.18, 0.42),
      swayFreq: rand(0.00040, 0.00084),
      phase: rand(0, Math.PI * 2),
      alpha: isDark ? rand(0.16, 0.32) : rand(0.26, 0.44),
      sprite: tintRoll > 0.50 ? "bokehAccent" : "bokehAurora",
      spin: 0,
      spinSpeed: 0,
      rotates: false,
    };
  }

  if (roll > 0.50) {
    return {
      x: rand(0, w),
      y: randomY ? rand(0, h) : rand(-30, -6),
      size: rand(10.5, 17.5),
      vy: rand(0.32, 0.76),
      vx: rand(-0.12, 0.18),
      swayAmp: rand(0.20, 0.46),
      swayFreq: rand(0.00044, 0.00090),
      phase: rand(0, Math.PI * 2),
      alpha: isDark ? rand(0.38, 0.70) : rand(0.62, 0.88),
      sprite: tintRoll > 0.64 ? "crystalWarm" : "crystalPure",
      spin: rand(0, Math.PI * 2),
      spinSpeed: rand(-0.0048, 0.0048),
      rotates: true,
    };
  }

  const dotSprite: SpriteKey =
    tintRoll > 0.78 ? "dotAurora" : tintRoll > 0.54 ? "dotWarm" : "dotPure";

  return {
    x: rand(0, w),
    y: randomY ? rand(0, h) : rand(-24, -4),
    size: rand(5.2, 11),
    vy: rand(0.22, 0.66),
    vx: rand(-0.10, 0.15),
    swayAmp: rand(0.14, 0.38),
    swayFreq: rand(0.00038, 0.00084),
    phase: rand(0, Math.PI * 2),
    alpha: isDark ? rand(0.30, 0.70) : rand(0.50, 0.86),
    sprite: dotSprite,
    spin: 0,
    spinSpeed: 0,
    rotates: false,
  };
}

function SnowSceneInner({
  enabled = true,
  preset = "noel",
  mode = "dark",
}: {
  enabled?: boolean;
  preset?: AuroraPresetId;
  mode?: ThemeMode;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const spritesRef = useRef<Record<SpriteKey, HTMLCanvasElement> | null>(null);
  const modeRef = useRef<ThemeMode>(mode);
  const presetRef = useRef<AuroraPresetId>(preset);

  useEffect(() => {
    modeRef.current = mode;
    presetRef.current = preset;
    spritesRef.current = buildSprites(preset, mode);
  }, [preset, mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (!spritesRef.current) {
      spritesRef.current = buildSprites(preset, mode);
    }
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

      const count = width < 720 ? 34 : 64;
      const isDark = modeRef.current === "dark";
      const isNoel = presetRef.current === "noel";
      flakes = Array.from({length: count}, () => makeFlake(width, height, true, isDark, isNoel));
    };

    const renderFrame = (dt: number, now: number, animate: boolean) => {
      ctx.clearRect(0, 0, width, height);
      if (!enabled) return;

      const sprites = spritesRef.current;
      if (!sprites) return;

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
            flakes[i] = makeFlake(width, height, false, modeRef.current === "dark", presetRef.current === "noel");
            continue;
          }
          if (f.x < -22) f.x = width + 20;
          else if (f.x > width + 22) f.x = -20;
        }

        const spriteKey = f.sprite === "starGold" && presetRef.current !== "noel" ? "crystalWarm" : f.sprite;
        const img = sprites[spriteKey];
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

    if (!enabled) {
      ctx.clearRect(0, 0, width, height);
      return;
    }

    if (reducedMotion) {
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
      targetWind = (e.clientX / width - 0.5) * 0.50;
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
