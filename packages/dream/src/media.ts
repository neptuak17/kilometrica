/**
 * Photos and "Read and watch" on published routes (D116): a hand-picked list per route, kept apart from its audit. Each
 * photo and entry is placed by its coordinates on the route's line as it is now, so a new audit can't shift it. The
 * route page shows the whole list; a stretch shows what's about it, and says so when nothing is.
 */
import type { Geometry } from "@dpg/planner";
import { and } from "./ask";
import ev15 from "./media/eurovelo-ev15.json";
import ev8 from "./media/eurovelo-ev8.json";

/** A place on the route: where it is, and its km when it was listed, to tell two passes of the route apart. */
export interface Spot {
  lon: number;
  lat: number;
  km: number;
}

export interface Photo {
  id: string;
  place: string;
  alt: string;
  at: Spot;
  /** The photographer, as they ask to be credited. */
  by: string;
  byUrl?: string;
  /** The photo's own page. */
  source: string;
  licence: string;
  /** The large copy's size, in pixels. */
  width: number;
  height: number;
  /** What to keep in view when it's cropped, as CSS object-position. */
  focus?: string;
}

export type EntryKind = "report" | "video" | "series" | "article" | "guide" | "essay";

export interface Entry {
  id: string;
  kind: EntryKind;
  /** The kind in words, when it says more than the kind itself: "Video, 4 minutes". */
  what?: string;
  title: string;
  url: string;
  /** Further parts of the same entry, each hidden on its own when it goes. */
  more?: { label: string; url: string; gone?: string }[];
  by: string;
  /** "ridden May 2024", or "published June 2024" when it doesn't say when it was ridden. */
  when?: string;
  /** The language, when it isn't English. */
  language?: string;
  /** What it's about, in our words. */
  line: string;
  /** The towns it covers; absent when it's about the whole route. */
  covers?: string;
  from?: Spot;
  to?: Spot;
  /** The day its page was found gone (`npm run links`): hidden from riders from then on. */
  gone?: string;
}

export interface RouteMedia {
  /** "eurovelo/ev8" */
  route: string;
  /** The way the route runs, over the entries along it: "west to east". */
  runs: string;
  /** The photo on the route's card and beside its description. */
  lead: string;
  /** What the route page shows before "Show all". */
  firstPhotos: string[];
  firstReading: string[];
  photos: Photo[];
  reading: Entry[];
}

export interface PlacedPhoto extends Photo {
  m: number;
  offM: number;
}

export interface PlacedEntry extends Entry {
  fromM: number;
  toM: number;
}

/** A route's list with its photos and entries on the route's line, in the order the route runs. */
export interface PlacedMedia {
  photos: PlacedPhoto[];
  /** About one part of the route. */
  along: PlacedEntry[];
  /** About the whole route. */
  whole: Entry[];
}

export interface StretchMedia {
  photos: PlacedPhoto[];
  /** About this stretch, closest match first. */
  about: PlacedEntry[];
  whole: Entry[];
}

const ROUTES: Record<string, RouteMedia> = { "eurovelo/ev8": ev8 as RouteMedia, "eurovelo/ev15": ev15 as RouteMedia };

/** The entries whose page is still there, each with the parts that are. */
export const stillThere = (reading: Entry[]): Entry[] =>
  reading.filter((e) => !e.gone).map((e) => (e.more?.some((m) => m.gone) ? { ...e, more: e.more.filter((m) => !m.gone) } : e));

/** A route's photos and reading, without what's gone; null when none are chosen, as on every rider's own route. */
export function mediaFor(route: string): RouteMedia | null {
  const media = ROUTES[route.toLowerCase()];
  return media ? { ...media, reading: stillThere(media.reading) } : null;
}

export const leadPhoto = (media: RouteMedia): Photo | null => media.photos.find((p) => p.id === media.lead) ?? null;

/** An entry is about a stretch when they share this much, or all of the shorter of the two (question 205). */
export const SHARED_M = 25_000;
/** From here, a photo's caption says how far off the route it is. */
export const OFF_ROUTE_M = 3_000;
/** Where the route passes a spot twice, about as close each time, the pass near the spot's listed km is meant. */
const SAME_SPOT_M = 1_000;
const NEAR_LISTED_M = 50_000;

const RAD = Math.PI / 180;
const EARTH_M = 6_371_000;

/** Where a spot meets the route: the nearest point of its line, and how far off that is. */
export function placeOn(geo: Geometry, spot: Spot): { m: number; offM: number } | null {
  let best: { m: number; offM: number } | null = null;
  let listed: { m: number; offM: number } | null = null;
  const kx = Math.cos(spot.lat * RAD) * RAD * EARTH_M;
  const ky = RAD * EARTH_M;
  for (const line of geo.lines) {
    let ax = 0;
    let ay = 0;
    for (let i = 0; i < line.coords.length; i++) {
      const bx = (line.coords[i]![0] - spot.lon) * kx;
      const by = (line.coords[i]![1] - spot.lat) * ky;
      if (i > 0) {
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const f = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
        const offM = Math.sqrt((ax + f * dx) ** 2 + (ay + f * dy) ** 2);
        const m = line.m[i - 1]! + f * (line.m[i]! - line.m[i - 1]!);
        if (!best || offM < best.offM) best = { m, offM };
        if (Math.abs(m - spot.km * 1000) <= NEAR_LISTED_M && (!listed || offM < listed.offM)) listed = { m, offM };
      }
      ax = bx;
      ay = by;
    }
  }
  return best && listed && listed.offM <= best.offM + SAME_SPOT_M ? listed : best;
}

/** The list placed on the route's line. What can't be placed is left out rather than guessed. */
export function placeMedia(media: RouteMedia, geo: Geometry): PlacedMedia {
  const photos: PlacedPhoto[] = [];
  for (const p of media.photos) {
    const at = placeOn(geo, p.at);
    if (at) photos.push({ ...p, ...at });
  }
  const along: PlacedEntry[] = [];
  const whole: Entry[] = [];
  for (const e of media.reading) {
    if (!e.from || !e.to) {
      whole.push(e);
      continue;
    }
    const a = placeOn(geo, e.from);
    const b = placeOn(geo, e.to);
    if (a && b) along.push({ ...e, fromM: Math.min(a.m, b.m), toM: Math.max(a.m, b.m) });
  }
  // Entries that start together keep the list's order.
  return { photos: photos.sort((a, b) => a.m - b.m), along: along.sort((a, b) => a.fromM - b.fromM), whole };
}

/** The first few to show, in their order: those chosen, topped up when one of them is gone. */
export function firstOf<T extends { id: string }>(items: T[], ids: string[]): T[] {
  const chosen = new Set(items.filter((x) => ids.includes(x.id)).map((x) => x.id));
  for (const x of items) if (chosen.size < ids.length) chosen.add(x.id);
  return items.filter((x) => chosen.has(x.id));
}

/** What's about a stretch: photos taken along it, and entries that share enough of it, closest match first. */
export function stretchMedia(media: PlacedMedia, fromM: number, toM: number, way: "forward" | "reverse" = "forward"): StretchMedia {
  const photos = media.photos.filter((p) => p.m >= fromM && p.m <= toM);
  const about = media.along
    .map((e) => {
      const shared = Math.min(toM, e.toM) - Math.max(fromM, e.fromM);
      const enough = Math.min(SHARED_M, e.toM - e.fromM, toM - fromM);
      const either = Math.max(toM, e.toM) - Math.min(fromM, e.fromM);
      return { e, fits: shared > 0 && shared >= enough - 1, match: shared / either };
    })
    .filter((x) => x.fits)
    .sort((a, b) => b.match - a.match)
    .map((x) => x.e);
  // In the order they're met.
  return { photos: way === "reverse" ? [...photos].reverse() : photos, about, whole: media.whole };
}

const NOUNS: [EntryKind, string, string][] = [
  ["report", "trip report", "trip reports"],
  ["video", "video", "videos"],
  ["series", "video series", "video series"],
  ["article", "article", "articles"],
  ["guide", "guide", "guides"],
  ["essay", "essay", "essays"],
];

/** The one line on a stretch's card: "1 photo and 2 trip reports"; null when there's nothing at all to show. */
export function mediaLine(s: StretchMedia): string | null {
  const parts = s.photos.length ? [`${s.photos.length} ${s.photos.length === 1 ? "photo" : "photos"}`] : [];
  for (const [kind, one, many] of NOUNS) {
    const n = s.about.filter((e) => e.kind === kind).reduce((sum, e) => sum + 1 + (e.more?.length ?? 0), 0);
    if (n) parts.push(`${n} ${n === 1 ? one : many}`);
  }
  if (!s.about.length && s.whole.length) parts.push(`${s.whole.length} about the whole route`);
  return parts.length ? and(parts) : null;
}

const KIND: Record<EntryKind, string> = {
  report: "Trip report",
  video: "Video",
  series: "Video series",
  article: "Article",
  guide: "Guide",
  essay: "Essay",
};

/** An entry's facts: "Video series, one per day · mal woanders · in German · ridden 2021". */
export const entryFacts = (e: Entry): string =>
  [e.what ?? KIND[e.kind], e.by, e.language && `in ${e.language}`, e.when].filter(Boolean).join(" · ");

/** A photo's place, and how far off the route it is when that matters: "Parga, Greece, 5 km from the route". */
export const photoPlace = (p: PlacedPhoto): string => (p.offM >= OFF_ROUTE_M ? `${p.place}, ${Math.round(p.offM / 1000)} km from the route` : p.place);

/** Where the API serves a photo we keep: the large copy, or the small one for grids and phones. */
export const photoUrl = (route: string, p: Photo, size: "large" | "small" = "large"): string =>
  `/v1/routes/${route.toLowerCase()}/photos/${p.id}${size === "small" ? "-640" : ""}.jpg`;
