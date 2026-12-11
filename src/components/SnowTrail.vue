<script setup lang="ts">
/*
 * Snowflakes fall from the mouse as it moves. One canvas over the page that ignores clicks; it draws only
 * while flakes are falling. Off for touch screens and for people who ask for reduced motion.
 */

import { onBeforeUnmount, onMounted, ref } from "vue";

interface Flake {
  x: number;
  y: number;
  driftX: number;
  fallY: number;
  size: number;
  spin: number;
  turn: number;
  life: number;
}

/** Most flakes on screen at once, so a fast mouse can't slow the page down. */
const MAX_FLAKES = 140;
/** A new flake every this many pixels the mouse moves. */
const SPACING_PX = 14;
/** How long a flake lasts, in frames (about 1.5 seconds). */
const LIFE_FRAMES = 90;

const canvas = ref<HTMLCanvasElement>();
const flakes: Flake[] = [];
let context: CanvasRenderingContext2D | null = null;
let frame = 0;
let travelled = 0;
let last: { x: number; y: number } | null = null;

const random = (min: number, max: number) => min + Math.random() * (max - min);

function resize() {
  const el = canvas.value;

  if (!el) return;

  const ratio = window.devicePixelRatio || 1;

  el.width = innerWidth * ratio;
  el.height = innerHeight * ratio;
  context?.setTransform(ratio, 0, 0, ratio, 0, 0);
}

/** A six-armed flake, white with a soft dark edge so it shows on light and dark backgrounds. */
function drawFlake(ctx: CanvasRenderingContext2D, flake: Flake) {
  ctx.save();
  ctx.translate(flake.x, flake.y);
  ctx.rotate(flake.turn);
  ctx.globalAlpha = Math.min(1, flake.life / 30);

  for (const [color, width] of [
    ["rgba(8, 20, 15, 0.45)", 2.6],
    ["#ffffff", 1.2],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();

    for (let arm = 0; arm < 3; arm++) {
      const angle = (arm * Math.PI) / 3;
      const dx = Math.cos(angle) * flake.size;
      const dy = Math.sin(angle) * flake.size;

      ctx.moveTo(-dx, -dy);
      ctx.lineTo(dx, dy);
    }

    ctx.stroke();
  }

  ctx.restore();
}

function tick() {
  const ctx = context;

  frame = 0;

  if (!ctx) return;

  ctx.clearRect(0, 0, innerWidth, innerHeight);

  for (let i = flakes.length - 1; i >= 0; i--) {
    const flake = flakes[i];

    flake.life--;
    flake.x += flake.driftX + Math.sin(flake.life / 12) * 0.3;
    flake.y += flake.fallY;
    flake.turn += flake.spin;

    if (flake.life <= 0 || flake.y > innerHeight + 10) flakes.splice(i, 1);
    else drawFlake(ctx, flake);
  }

  if (flakes.length) frame = requestAnimationFrame(tick);
}

function onMove(event: PointerEvent) {
  if (event.pointerType !== "mouse") return;

  const here = { x: event.clientX, y: event.clientY };

  travelled += last ? Math.hypot(here.x - last.x, here.y - last.y) : 0;
  last = here;

  if (travelled < SPACING_PX) return;

  travelled = 0;

  if (flakes.length >= MAX_FLAKES) flakes.shift();

  flakes.push({
    // From around the snowflake in the cursor, just below and right of the pointer tip.
    x: here.x + random(14, 26),
    y: here.y + random(14, 26),
    driftX: random(-0.4, 0.4),
    fallY: random(0.8, 1.8),
    size: random(2.5, 5),
    spin: random(-0.04, 0.04),
    turn: random(0, Math.PI),
    life: LIFE_FRAMES,
  });

  if (!frame) frame = requestAnimationFrame(tick);
}

const calm = matchMedia("(prefers-reduced-motion: reduce)");

onMounted(() => {
  if (calm.matches) return;

  context = canvas.value?.getContext("2d") ?? null;
  resize();
  addEventListener("resize", resize);
  addEventListener("pointermove", onMove, { passive: true });
});

onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  removeEventListener("resize", resize);
  removeEventListener("pointermove", onMove);
});
</script>

<template>
  <canvas ref="canvas" class="snow-trail" aria-hidden="true" />
</template>
