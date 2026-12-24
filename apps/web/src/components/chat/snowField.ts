import { mulberry32 } from "./heroDots";

/**
 * Falling snow behind the chats in the Snowfall theme. It takes the place of the red dots.
 * Positions are 0..1 so a resize needs no rebuild.
 */
export interface Snowflake {
  x: number;
  y: number;
  /** Fall per second, in screen heights. */
  fall: number;
  /** Side to side drift: how far in CSS pixels, how fast in radians per second, and where it is. */
  sway: number;
  swayRate: number;
  phase: number;
  /** Drawn size in CSS pixels, soft edge included. */
  size: number;
  alpha: number;
  /** A small six-armed crystal. The rest are small round flakes. */
  crystal: boolean;
}

export const SNOWFLAKE_COUNT = 54;
/** One in this many flakes is a crystal. */
const CRYSTAL_EVERY = 6;
/** Flakes enter and leave this far outside the canvas, so none pops in at an edge. */
const MARGIN = 24;

export function createSnowflakes(count = SNOWFLAKE_COUNT, seed = 25): Snowflake[] {
  const random = mulberry32(seed);
  return Array.from({ length: count }, (_, index) => {
    // 0 is far away: small, slow and faint. 1 is near: a little larger, quicker and brighter.
    const depth = random() ** 1.8;
    const crystal = index % CRYSTAL_EVERY === 0;
    return {
      x: random(),
      y: random(),
      fall: 0.018 + depth * 0.034 + random() * 0.006,
      sway: 6 + random() * 16,
      swayRate: 0.25 + random() * 0.45,
      phase: random() * Math.PI * 2,
      size: crystal ? 9 + random() * 6 : 3 + depth * 3.5,
      alpha: crystal ? 0.4 + random() * 0.25 : 0.35 + depth * 0.35,
      crystal,
    };
  });
}

/** Moves every flake by `seconds`. A flake that lands starts again at the top. */
export function stepSnowflakes(flakes: Snowflake[], seconds: number): void {
  for (const flake of flakes) {
    flake.y = (flake.y + flake.fall * seconds) % 1;
    flake.phase = (flake.phase + flake.swayRate * seconds) % (Math.PI * 2);
  }
}

export function drawSnowflakes(
  ctx: CanvasRenderingContext2D,
  flakes: readonly Snowflake[],
  sprites: { readonly flake: HTMLCanvasElement; readonly crystal: HTMLCanvasElement },
  width: number,
  height: number,
): void {
  for (const flake of flakes) {
    const { size } = flake;
    ctx.globalAlpha = flake.alpha;
    ctx.drawImage(
      flake.crystal ? sprites.crystal : sprites.flake,
      flake.x * (width + MARGIN * 2) - MARGIN + Math.sin(flake.phase) * flake.sway - size / 2,
      flake.y * (height + MARGIN * 2) - MARGIN - size / 2,
      size,
      size,
    );
  }
}

/** A small round flake: solid in the middle, soft only at the rim, so it reads as snow and not as a glow. */
export function drawFlake(ctx: CanvasRenderingContext2D, px: number): void {
  const half = px / 2;
  const fade = ctx.createRadialGradient(half, half, 0, half, half, half);
  fade.addColorStop(0, "rgb(0 0 0)");
  fade.addColorStop(0.45, "rgb(0 0 0 / 0.9)");
  fade.addColorStop(1, "rgb(0 0 0 / 0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, px, px);
}

/** Draws one crystal centred in a square of `px` pixels, as an opaque shape to be tinted. */
export function drawCrystal(ctx: CanvasRenderingContext2D, px: number): void {
  const arm = px * 0.44;
  ctx.save();
  ctx.translate(px / 2, px / 2);
  ctx.lineCap = "round";
  ctx.lineWidth = px * 0.07;
  ctx.beginPath();
  for (let index = 0; index < 6; index += 1) {
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -arm);
    for (const side of [-1, 1]) {
      ctx.moveTo(0, -arm * 0.55);
      ctx.lineTo(side * arm * 0.28, -arm * 0.83);
    }
    ctx.rotate(Math.PI / 3);
  }
  ctx.stroke();
  ctx.restore();
}
