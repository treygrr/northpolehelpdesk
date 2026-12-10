const pad = (n: number) => String(n).padStart(2, "0");

export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const pDate = (s: string) => {
  const [y, m, d] = String(s).split("-").map(Number);

  return new Date(y, m - 1, d);
};

export const fmtD = (s: string) =>
  pDate(s).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

export const fmtShort = (s: string) =>
  pDate(s).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export const hash = (str: string, seed = 1225) => {
  let a = 0xdeadbeef ^ seed,
    b = 0x41c6ce57 ^ seed;

  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);

    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }

  a = Math.imul(a ^ (a >>> 16), 2246822507);
  a ^= Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507);
  b ^= Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
};

export const nCode = (s: string) =>
  String(s)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

export const okSrc = (s: unknown): s is string => typeof s === "string" && s.startsWith("/api/media/");

/** Same shuffle for everyone on a given day, reshuffled by the seed. */
export const seeded = <T>(arr: T[], seed: number) => {
  let s = (seed % 2147483646) + 1;
  const a = [...arr];

  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647;

    const j = s % (i + 1);

    [a[i], a[j]] = [a[j], a[i]];
  }

  return a;
};

/** Shrinks an image before upload, as a JPEG on white. */
export async function compress(file: File, max: number, q: number): Promise<Blob> {
  const url = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();

      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");

    c.width = Math.round(img.width * s);
    c.height = Math.round(img.height * s);

    const x = c.getContext("2d")!;

    x.fillStyle = "#fff";
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((r, rej) =>
      c.toBlob((b) => (b ? r(b) : rej(new Error("encode failed"))), "image/jpeg", q),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Wordle colours, for hosts (who get the word itself). Players get these from the server. */
export function evalG(g: string, w: string) {
  const r: string[] = Array(w.length).fill("x"),
    c: Record<string, number> = {};

  for (let i = 0; i < w.length; i++) {
    if (g[i] === w[i]) r[i] = "g";
    else c[w[i]] = (c[w[i]] || 0) + 1;
  }

  for (let i = 0; i < w.length; i++)
    if (r[i] !== "g" && c[g[i]]) {
      r[i] = "y";
      c[g[i]]--;
    }

  return r;
}
