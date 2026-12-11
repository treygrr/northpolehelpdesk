/*
 * Cuts a short clip out of a song on the server, so players only ever download the clip. Reads MP3 (with
 * mpg123, compiled to WebAssembly) and WAV, and writes the clip as a mono 16-bit WAV.
 */

import { MPEGDecoder } from "mpg123-decoder";

/** Mono audio: one sample per frame, from -1 to 1. */
interface Pcm {
  samples: Float32Array;
  sampleRate: number;
}

/** A problem with the uploaded song, worded for the host. */
export class AudioError extends Error {}

/** Each end of a clip fades over this long, so it doesn't start or stop with a click. */
const FADE_SECONDS = 0.01;

const text = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length));

export const isWav = (bytes: Uint8Array) => text(bytes, 0, 4) === "RIFF" && text(bytes, 8, 4) === "WAVE";

/** Averages the channels into one. */
function mixDown(channels: Float32Array[], length: number): Float32Array {
  if (channels.length === 1) return channels[0].subarray(0, length);

  const mono = new Float32Array(length);

  for (const channel of channels) {
    for (let i = 0; i < length; i++) mono[i] += channel[i] / channels.length;
  }

  return mono;
}

async function decodeMp3(bytes: Uint8Array): Promise<Pcm> {
  const decoder = new MPEGDecoder();

  await decoder.ready;

  try {
    const { channelData, samplesDecoded, sampleRate } = decoder.decode(bytes);

    if (!samplesDecoded) throw new AudioError("That file isn't an MP3 or WAV song.");

    return { samples: mixDown(channelData, samplesDecoded), sampleRate };
  } finally {
    decoder.free();
  }
}

/** Where each chunk of a WAV file starts, by its four-letter id. */
function wavChunks(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks = new Map<string, { start: number; size: number }>();

  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true);

    chunks.set(text(bytes, at, 4), { start: at + 8, size: Math.min(size, bytes.length - at - 8) });
    at += 8 + size + (size % 2);
  }

  return { view, chunks };
}

/** Reads one sample: 8-bit is unsigned, 16, 24 and 32-bit are signed integers, or 32-bit floats. */
function readSample(view: DataView, at: number, bits: number, isFloat: boolean): number {
  if (isFloat) return view.getFloat32(at, true);

  if (bits === 8) return (view.getUint8(at) - 128) / 128;

  if (bits === 16) return view.getInt16(at, true) / 32768;

  if (bits === 24) return ((view.getUint8(at + 2) << 24) | (view.getUint16(at, true) << 8)) / 2147483648;

  return view.getInt32(at, true) / 2147483648;
}

/** How a WAV file stores its samples. */
function readWavFormat(view: DataView, format: { start: number; size: number }) {
  const encoding = view.getUint16(format.start, true);
  const bits = view.getUint16(format.start + 14, true);
  // 1 is integer PCM and 3 is float. 0xfffe (extensible) names the real one in its sub-format.
  const subFormat =
    encoding === 0xfffe && format.size >= 40 ? view.getUint16(format.start + 24, true) : encoding;

  if (![1, 3].includes(subFormat) || ![8, 16, 24, 32].includes(bits)) {
    throw new AudioError("That WAV file uses a format the server can't read. Try an MP3.");
  }

  return {
    channels: view.getUint16(format.start + 2, true),
    sampleRate: view.getUint32(format.start + 4, true),
    bits,
    isFloat: subFormat === 3,
  };
}

function decodeWav(bytes: Uint8Array): Pcm {
  const { view, chunks } = wavChunks(bytes);
  const format = chunks.get("fmt ");
  const data = chunks.get("data");

  if (!format || !data) throw new AudioError("That WAV file is damaged.");

  const { channels, sampleRate, bits, isFloat } = readWavFormat(view, format);
  const frameBytes = (bits / 8) * channels;
  const samples = new Float32Array(Math.floor(data.size / frameBytes));

  for (let frame = 0; frame < samples.length; frame++) {
    let sum = 0;

    for (let channel = 0; channel < channels; channel++) {
      sum += readSample(view, data.start + frame * frameBytes + (channel * bits) / 8, bits, isFloat);
    }

    samples[frame] = sum / channels;
  }

  return { samples, sampleRate };
}

/** A song's audio, mixed to mono. */
export const decodeSong = (bytes: Uint8Array): Promise<Pcm> =>
  isWav(bytes) ? Promise.resolve(decodeWav(bytes)) : decodeMp3(bytes);

/** Writes mono audio as a 16-bit WAV file. */
function encodeWav({ samples, sampleRate }: Pcm): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const writeText = (at: number, value: string) =>
    [...value].forEach((char, i) => (bytes[at + i] = char.charCodeAt(0)));

  writeText(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeText(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) =>
    view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true),
  );

  return bytes;
}

/** Song length in seconds. */
export const durationOf = ({ samples, sampleRate }: Pcm) => samples.length / sampleRate;

/** Cuts `seconds` of audio starting `from` seconds in, with a short fade at each end, as a WAV file. */
export function cutClip(song: Pcm, from: number, seconds: number): Uint8Array {
  const { samples, sampleRate } = song;
  const first = Math.round(from * sampleRate);

  if (from < 0 || first >= samples.length) throw new AudioError("The start is past the end of the song.");

  const clip = samples.slice(first, Math.min(samples.length, first + Math.round(seconds * sampleRate)));
  const fade = Math.min(Math.round(FADE_SECONDS * sampleRate), Math.floor(clip.length / 2));

  for (let i = 0; i < fade; i++) {
    clip[i] *= i / fade;
    clip[clip.length - 1 - i] *= i / fade;
  }

  return encodeWav({ samples: clip, sampleRate });
}
