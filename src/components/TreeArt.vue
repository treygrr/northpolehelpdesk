<script setup lang="ts">
// A server rack stacked into a Christmas tree. Drawn once; the LEDs blink, the star glows and snow falls, all in CSS.
const pal = ["#ff4b5c", "#ffd23f", "#5ee07a", "#7cc6ff", "#ffffff"];
let s = 11;
const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
let h = "";

/** A flake that falls through the picture on a loop, at its own speed, sway and start (CSS: .fall). */
function flake(size: number, opacity: number, seconds: number) {
  const x = (rnd() * 360).toFixed(0);
  const delay = (-rnd() * seconds).toFixed(1);
  const sway = (8 + rnd() * 14).toFixed(0);

  return `<g class="fall" style="animation-duration:${seconds.toFixed(1)}s;animation-delay:${delay}s;--sway:${sway}px"><circle cx="${x}" cy="0" r="${size.toFixed(1)}" fill="#fff" opacity="${opacity.toFixed(2)}"/></g>`;
}

// Far snow, behind the tree: small, dim and slow.
for (let i = 0; i < 30; i++) h += flake(0.9 + rnd() * 0.9, 0.25 + rnd() * 0.3, 12 + rnd() * 8);
h += '<ellipse cx="180" cy="388" rx="150" ry="9" fill="#062a1c"/>';
h +=
  '<rect x="146" y="346" width="68" height="40" rx="4" fill="#1a2520"/><rect x="146" y="346" width="68" height="5" rx="2" fill="#3b5148"/><rect x="156" y="358" width="30" height="12" rx="2" fill="#0b3b25"/><rect x="159" y="361" width="16" height="6" fill="#5ee07a" opacity=".8"/><circle cx="200" cy="364" r="4" class="led" fill="#5ee07a"/>';

const R: { x: number; y: number; w: number }[] = [];

for (let i = 0; i < 7; i++) {
  const w = 78 + i * 37,
    x = 180 - w / 2,
    y = 70 + i * 39;

  R.push({ x, y, w });
  h += `<rect x="${x}" y="${y + 28}" width="${w}" height="6" fill="#06281a" opacity=".6"/><rect x="${x}" y="${y}" width="${w}" height="32" rx="4" fill="#223129"/><rect x="${x}" y="${y}" width="${w}" height="4" rx="2" fill="#425a4f"/><rect x="${x + 3}" y="${y + 6}" width="5" height="22" rx="1" fill="#8ea39a"/><rect x="${x + w - 8}" y="${y + 6}" width="5" height="22" rx="1" fill="#8ea39a"/>`;

  const n = Math.floor((w - 26) / 15);

  for (let j = 0; j < n; j++) {
    const cx = x + 15 + j * ((w - 30) / Math.max(1, n - 1) || 0);

    if (j % 3 === 2) {
      h += `<rect x="${(cx - 5).toFixed(1)}" y="${y + 10}" width="10" height="12" rx="1.5" fill="#121b17"/>`;
      continue;
    }

    h += `<circle class="led" cx="${cx.toFixed(1)}" cy="${y + 16}" r="4.2" fill="${pal[Math.floor(rnd() * pal.length)]}" style="animation-delay:${(rnd() * 1.8).toFixed(2)}s"/>`;
  }
}

for (const [a, b] of [
  [0, 1],
  [2, 3],
  [4, 5],
]) {
  const A = R[a],
    B = R[b];

  h += `<path d="M${A.x + 4} ${A.y + 30} Q 180 ${B.y + 44} ${B.x + B.w - 4} ${B.y + 26}" fill="none" stroke="#f4b52e" stroke-width="3.5" stroke-linecap="round"/><path d="M${A.x + A.w - 4} ${A.y + 30} Q 180 ${B.y + 40} ${B.x + 4} ${B.y + 28}" fill="none" stroke="#d7263d" stroke-width="3" stroke-linecap="round" opacity=".9"/>`;
}

let st = "";

for (let k = 0; k < 10; k++) {
  const r = k % 2 ? 11 : 26,
    a = -Math.PI / 2 + (k * Math.PI) / 5;

  st += `${(180 + r * Math.cos(a)).toFixed(1)},${(40 + r * Math.sin(a)).toFixed(1)} `;
}

// The star glows: a soft halo behind it pulses, and the star itself brightens with it (CSS: .star).
h += `<defs><radialGradient id="starGlow"><stop offset="0" stop-color="#ffe08a" stop-opacity=".9"/><stop offset=".45" stop-color="#f4b52e" stop-opacity=".35"/><stop offset="1" stop-color="#f4b52e" stop-opacity="0"/></radialGradient></defs>`;
h += `<circle class="star-halo" cx="180" cy="40" r="58" fill="url(#starGlow)"/><polygon class="star" points="${st}" fill="#f4b52e" stroke="#ffe08a" stroke-width="1.5"/><rect x="176" y="62" width="8" height="8" fill="#8ea39a"/>`;

// Near snow, in front of the tree: bigger, brighter and quicker.
for (let i = 0; i < 26; i++) h += flake(1.4 + rnd() * 2.2, 0.55 + rnd() * 0.4, 7 + rnd() * 7);

const svg = h;
</script>

<template>
  <svg
    viewBox="0 0 360 400"
    role="img"
    aria-label="A server rack stacked like a Christmas tree with blinking lights"
    v-html="svg"
  />
</template>
