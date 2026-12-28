import { useEffect, useRef } from "react";
import { observeResize } from "~/lib/observeResize";
import { useClientSettings } from "../../hooks/useSettings";
import { useSnowTheme } from "../../hooks/useSnowTheme";
import { cn } from "../../lib/utils";
import { createHeroDots, stepHeroDots } from "./heroDots";
import {
  createSnowflakes,
  drawCrystal,
  drawFlake,
  drawSnowflakes,
  stepSnowflakes,
} from "./snowField";

// 30 frames a second is plenty for a slow drift and halves the cost.
const FRAME_MS = 1000 / 30;

// The soft sprite is drawn this many dot radii wide, so the edge fades out.
const HALO = 3;
const SPRITE_PX = 64;

type Paint = (ctx: CanvasRenderingContext2D, px: number) => void;

// A soft-edged dot: a black fade as the shape.
const paintSoftDot: Paint = (ctx, px) => {
  const half = px / 2;
  const fade = ctx.createRadialGradient(half, half, 0, half, half, half);
  fade.addColorStop(0, "rgb(0 0 0)");
  fade.addColorStop(0.25, "rgb(0 0 0 / 0.6)");
  fade.addColorStop(1, "rgb(0 0 0 / 0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, px, px);
};

function createSprite(): HTMLCanvasElement {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = SPRITE_PX;
  return sprite;
}

/** Draws the shape, then paints the theme color into it. */
function tintSprite(sprite: HTMLCanvasElement, paint: Paint, color: string): void {
  const ctx = sprite.getContext("2d");
  if (!ctx) return;
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, SPRITE_PX, SPRITE_PX);
  paint(ctx, SPRITE_PX);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, SPRITE_PX, SPRITE_PX);
}

/**
 * Slow soft red dots behind every chat, dimmer behind an active chat. They
 * always drift (Jake's choice: the drift is slow, so it ignores the system
 * reduced-motion setting). The Calm motion setting is the one switch that
 * freezes them: they are drawn once and stay still. The loop also stops while
 * the canvas is off screen or the window is hidden. The Snowfall theme swaps the
 * dots for falling snow, under the same rules.
 */
export function DraftHeroDots({ dim = false }: { readonly dim?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const calmMotion = useClientSettings((settings) => settings.calmMotion);

  const snow = useSnowTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dots = snow ? [] : createHeroDots();
    const flakes = snow ? createSnowflakes() : [];
    const round = createSprite();
    const crystal = createSprite();
    let width = 0;
    let height = 0;
    let frame = 0;
    let last = 0;

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      for (const dot of dots) {
        const size = dot.r * HALO * 2;
        ctx.globalAlpha = dot.alpha;
        ctx.drawImage(round, dot.x * width - size / 2, dot.y * height - size / 2, size, size);
      }
      drawSnowflakes(ctx, flakes, { flake: round, crystal }, width, height);
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < FRAME_MS) return;
      // A long gap (tab came back) must not make the field jump.
      const seconds = Math.min(now - last, 100) / 1000;
      stepHeroDots(dots, seconds);
      stepSnowflakes(flakes, seconds);
      last = now;
      draw();
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    const start = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    // Calm motion and a phone draw the dots once and keep them still: a 30 fps canvas drains the battery.
    const still = calmMotion || window.matchMedia("(pointer: coarse)").matches;
    let onScreen = false;
    // A maximized side panel squeezes the chat to zero width, which the screen
    // observer still counts as on screen, so the size is checked too.
    const sync = () =>
      !still &&
      onScreen &&
      width > 0 &&
      height > 0 &&
      !document.hidden &&
      // Another program has the focus: this canvas took frames from a game on the next screen.
      document.hasFocus()
        ? start()
        : stop();
    const resize = () => {
      // shortcut: 1x pixel ratio, soft dots do not need more, upgrade if they look blocky.
      // Snow at 2x more than doubled the idle main thread time without a GPU.
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width;
      canvas.height = height;
      ctx.imageSmoothingQuality = "high";
      const { color } = getComputedStyle(canvas);
      tintSprite(round, snow ? drawFlake : paintSoftDot, color);
      if (snow) tintSprite(crystal, drawCrystal, color);
      draw();
      sync();
    };

    const unobserve = observeResize(canvas, resize);
    const screenObserver = new IntersectionObserver((entries) => {
      onScreen = entries.at(-1)?.isIntersecting ?? false;
      sync();
    });
    if (!still) {
      screenObserver.observe(canvas);
      document.addEventListener("visibilitychange", sync);
      window.addEventListener("focus", sync);
      window.addEventListener("blur", sync);
    }
    return () => {
      stop();
      unobserve();
      screenObserver.disconnect();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
      window.removeEventListener("blur", sync);
    };
  }, [calmMotion, snow]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 -z-10 size-full transition-opacity duration-500",
        snow ? "text-(--snow-flake)" : "text-primary",
        dim && "opacity-50",
      )}
    />
  );
}
