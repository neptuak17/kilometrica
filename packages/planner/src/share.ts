/**
 * Share links without accounts (9.4, 11.6, D48): the plan travels in the link's fragment (after `#`), which browsers
 * never send to a server. The link is the plan; nothing is stored anywhere, and anyone holding it can read it.
 *
 * Two levels: the full plan (`#p1=`), or the itinerary only (`#i1=`: dates and nightly stops, for family and friends).
 *
 * **Link format 1, from launch (D112):** the document's JSON, as UTF-8, deflated (raw DEFLATE), in base64url. A month's
 * plan with every night booked is about 1,400 characters, which fits a QR code. The digit is the link format; the
 * document carries its own version inside. The promise: every later version of the website and the app reads every
 * link made since launch (`share.golden.test.ts` holds some that must always open). A new link format gets a new digit,
 * and format 1 stays readable. Format 0 (`#p=`, `#i=`: plain JSON) was the prototype's and is no longer read.
 *
 * No TextEncoder, btoa or compression APIs: the deflate is fflate (pure JavaScript, MIT), so the same code runs in the
 * app later.
 */
import { deflateSync, inflateSync } from "fflate";
import { type PlanDocument, parseDocument } from "./document";
import type { PlanResult } from "./plan";
import { stopName } from "./text";

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function utf8(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else {
      out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
  }
  return out;
}

export function fromUtf8(bytes: number[]): string {
  let s = "";
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i]!;
    let c: number;
    if (b < 0x80) {
      c = b;
      i += 1;
    } else if (b < 0xe0) {
      c = ((b & 31) << 6) | (bytes[i + 1]! & 63);
      i += 2;
    } else if (b < 0xf0) {
      c = ((b & 15) << 12) | ((bytes[i + 1]! & 63) << 6) | (bytes[i + 2]! & 63);
      i += 3;
    } else {
      c = ((b & 7) << 18) | ((bytes[i + 1]! & 63) << 12) | ((bytes[i + 2]! & 63) << 6) | (bytes[i + 3]! & 63);
      i += 4;
    }
    s += String.fromCodePoint(c);
  }
  return s;
}

export function toBase64Url(bytes: number[]): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    s += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
    if (i + 1 < bytes.length) s += B64[(n >> 6) & 63]!;
    if (i + 2 < bytes.length) s += B64[n & 63]!;
  }
  return s;
}

export function fromBase64Url(text: string): number[] | null {
  const out: number[] = [];
  let buf = 0;
  let bits = 0;
  for (const ch of text) {
    const v = B64.indexOf(ch);
    if (v < 0) return null;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 255);
    }
  }
  return out;
}

export const ITINERARY_VERSION = 0;

export interface Itinerary {
  kind: "kilometrica-itinerary";
  version: typeof ITINERARY_VERSION;
  name: string;
  days: { date: string; kind: "ride" | "rest"; from: string; to: string; km: number; stop: { name: string; lat: number; lon: number } | null }[];
}

export function itineraryOf(plan: PlanResult, name = plan.brief.title): Itinerary {
  return {
    kind: "kilometrica-itinerary",
    version: ITINERARY_VERSION,
    name,
    days: plan.days.map((d) => ({
      date: d.date,
      kind: d.kind,
      from: d.startName,
      to: d.endName,
      km: Math.round(d.km),
      stop: d.stop ? { name: stopName(d.stop), lat: d.stop.lat, lon: d.stop.lon } : null,
    })),
  };
}

/** The longest payload read (characters): far above any real plan, low enough that a crafted link can't inflate to much. */
const MAX_PAYLOAD = 16_000;
/** The most a payload may inflate to (bytes). */
const MAX_JSON = 1_000_000;

/** Link format 1 (D112): UTF-8 JSON, deflated, in base64url. */
export function packLink(value: unknown): string {
  return toBase64Url(Array.from(deflateSync(Uint8Array.from(utf8(JSON.stringify(value))), { level: 9 })));
}

export function unpackLink(text: string): unknown {
  if (text.length > MAX_PAYLOAD) return null;
  const bytes = fromBase64Url(text);
  if (!bytes) return null;
  try {
    const json = inflateSync(Uint8Array.from(bytes));
    if (json.length > MAX_JSON) return null;
    return JSON.parse(fromUtf8(Array.from(json)));
  } catch {
    return null;
  }
}

/** The fragment for a share link: `p1=` with the plan, or `i1=` with the itinerary only. */
export function shareFragment(doc: PlanDocument | Itinerary): string {
  return doc.kind === "kilometrica-plan" ? `p1=${packLink(doc)}` : `i1=${packLink(doc)}`;
}

export type Shared = { plan: PlanDocument } | { itinerary: Itinerary } | { error: string } | null;

const NEWER = "it comes from a newer version of Kilometrica, so reload the page or update the app";

/** Reads a link's fragment (with or without the leading `#`). Null when it carries nothing. */
export function readFragment(fragment: string): Shared {
  const f = fragment.replace(/^#/, "");
  if (/^(p|i)=[A-Za-z0-9_-]+$/.test(f)) return { error: "it comes from Kilometrica's prototype, before launch, and isn't read any more" };
  const m = /^(p|i)(\d+)=([A-Za-z0-9_-]+)$/.exec(f);
  if (!m) return null;
  if (m[2] !== "1") return Number(m[2]) > 1 ? { error: NEWER } : { error: "the link is damaged" };
  const value = unpackLink(m[3]!);
  if (value === null) return { error: "the link is damaged" };
  if (m[1] === "p") {
    const doc = parseDocument(value);
    return typeof doc === "string" ? { error: doc } : { plan: doc };
  }
  return parseItinerary(value);
}

function parseItinerary(value: unknown): Shared {
  const it = value as Itinerary;
  if (it?.kind !== "kilometrica-itinerary" || !Array.isArray(it.days)) return { error: "not a Kilometrica itinerary" };
  if (typeof it.version !== "number" || it.version > ITINERARY_VERSION) return { error: NEWER };
  return { itinerary: it };
}
