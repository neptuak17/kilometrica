import type { Geometry } from "@dpg/planner";
import { describe, expect, it } from "vitest";
import ev15 from "./media/eurovelo-ev15.json";
import ev8 from "./media/eurovelo-ev8.json";
import { type Entry, entryFacts, firstOf, leadPhoto, mediaFor, mediaLine, type Photo, photoPlace, photoUrl, placeMedia, placeOn, type RouteMedia, type Spot, stillThere, stretchMedia } from "./media";

/** A straight route east along the equator, 1,000 km long, with a point every km. */
const KM_DEG = 1000 / ((Math.PI / 180) * 6_371_000);
const at = (km: number, offKm = 0): Spot => ({ lon: km * KM_DEG, lat: offKm * KM_DEG, km });
const line = (fromKm: number, toKm: number, latKm = 0): Geometry["lines"][number] => {
  const n = Math.abs(toKm - fromKm);
  return {
    coords: Array.from({ length: n + 1 }, (_, i) => [(fromKm + Math.sign(toKm - fromKm) * i) * KM_DEG, latKm * KM_DEG] as [number, number]),
    m: Array.from({ length: n + 1 }, (_, i) => i * 1000),
  };
};
const straight: Geometry = { lines: [line(0, 1000)], gaps: [] };

const photo = (id: string, spot: Spot): Photo => ({ id, place: id, alt: id, at: spot, by: "Someone", source: "https://example.com", licence: "Unsplash", width: 1100, height: 700 });
const entry = (id: string, from?: number, to?: number, over: Partial<Entry> = {}): Entry => ({
  id,
  kind: "report",
  title: id,
  url: `https://example.com/${id}`,
  by: "Someone",
  line: "A line.",
  ...(from !== undefined && to !== undefined ? { covers: "A to B", from: at(from), to: at(to) } : {}),
  ...over,
});
const media = (photos: Photo[], reading: Entry[]): RouteMedia => ({ route: "eurovelo/x", runs: "west to east", lead: "a", firstPhotos: [], firstReading: [], photos, reading });
const placed = (photos: Photo[], reading: Entry[]) => placeMedia(media(photos, reading), straight);
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe("placing on the route", () => {
  it("finds the nearest point and how far off it is", () => {
    const p = placeOn(straight, at(400.5, 5))!;
    expect(p.m).toBeCloseTo(400_500, -1);
    expect(p.offM).toBeCloseTo(5000, -1);
  });

  it("follows the line when an audit changes its length", () => {
    // The same road, now 200 km further along the route.
    const longer: Geometry = { lines: [{ ...straight.lines[0]!, m: straight.lines[0]!.m.map((m) => m + 200_000) }], gaps: [] };
    expect(placeOn(longer, at(400))!.m).toBeCloseTo(600_000, -1);
  });

  it("tells two passes of the same place apart by the listed km", () => {
    const back = line(1000, 0, 0.5);
    const there: Geometry = { lines: [straight.lines[0]!, { ...back, m: back.m.map((m) => m + 1_000_000) }], gaps: [] };
    expect(placeOn(there, { ...at(300), km: 300 })!.m).toBeCloseTo(300_000, -1);
    expect(placeOn(there, { ...at(300), km: 1700 })!.m).toBeCloseTo(1_700_000, -1);
  });

  it("places nothing on a route with no line", () => {
    expect(placeOn({ lines: [], gaps: [] }, at(1))).toBeNull();
    expect(placeMedia(media([photo("a", at(1))], [entry("r", 1, 100)]), { lines: [], gaps: [] })).toEqual({ photos: [], along: [], whole: [] });
  });
});

describe("what's about a stretch (question 205)", () => {
  it("takes 25 km in common, or all of a shorter entry", () => {
    const p = placed([], [entry("touches", 0, 120), entry("enough", 0, 126), entry("short", 150, 160), entry("half-short", 195, 210)]);
    expect(ids(stretchMedia(p, 100_000, 200_000).about).sort()).toEqual(["enough", "short"]);
  });

  it("takes an entry that covers all of a short stretch", () => {
    expect(ids(stretchMedia(placed([], [entry("long", 0, 500)]), 100_000, 115_000).about)).toEqual(["long"]);
  });

  it("puts the closest match first, not the longest", () => {
    const p = placed([], [entry("everything", 0, 900), entry("part", 100, 150), entry("same", 105, 295)]);
    expect(ids(stretchMedia(p, 100_000, 300_000).about)).toEqual(["same", "part", "everything"]);
  });

  it("keeps whole-route entries apart, and never borrows from elsewhere", () => {
    const s = stretchMedia(placed([photo("far", at(700))], [entry("far", 600, 800), entry("all")]), 100_000, 200_000);
    expect(s.about).toEqual([]);
    expect(s.photos).toEqual([]);
    expect(ids(s.whole)).toEqual(["all"]);
  });

  it("shows photos in the order they're met", () => {
    const p = placed([photo("b", at(180)), photo("a", at(120)), photo("c", at(300))], []);
    expect(ids(stretchMedia(p, 100_000, 200_000).photos)).toEqual(["a", "b"]);
    expect(ids(stretchMedia(p, 100_000, 200_000, "reverse").photos)).toEqual(["b", "a"]);
  });
});

describe("the words", () => {
  const of = (photos: Photo[], reading: Entry[]) => mediaLine(stretchMedia(placed(photos, reading), 100_000, 200_000));

  it("counts what opens, on one line", () => {
    expect(of([photo("a", at(120))], [entry("r1", 100, 200), entry("r2", 100, 200)])).toBe("1 photo and 2 trip reports");
    expect(of([photo("a", at(120)), photo("b", at(130))], [entry("r", 100, 200), entry("v", 100, 200, { kind: "video" }), entry("g", 100, 200, { kind: "guide" })])).toBe(
      "2 photos, 1 trip report, 1 video and 1 guide",
    );
    expect(of([], [entry("v", 100, 200, { kind: "video", more: [{ label: "Part 2", url: "https://example.com" }] })])).toBe("2 videos");
  });

  it("says when what it opens is about the whole route", () => {
    expect(of([], [entry("w1"), entry("w2")])).toBe("2 about the whole route");
    expect(of([photo("a", at(120))], [entry("w1")])).toBe("1 photo and 1 about the whole route");
    expect(of([], [entry("r", 100, 200), entry("w1")])).toBe("1 trip report");
    expect(of([], [])).toBeNull();
  });

  it("gives an entry's kind, author, language and date", () => {
    expect(entryFacts(entry("r", 0, 1, { when: "ridden May 2024" }))).toBe("Trip report · Someone · ridden May 2024");
    expect(entryFacts(entry("r", 0, 1, { kind: "series", what: "Video series, one per day", language: "German" }))).toBe("Video series, one per day · Someone · in German");
  });

  it("says how far off the route a photo is only when that matters", () => {
    const [near, far] = placed([photo("Near", at(10, 2.8)), photo("Far", at(20, 5.4))], []).photos;
    expect(photoPlace(near!)).toBe("Near");
    expect(photoPlace(far!)).toBe("Far, 5 km from the route");
  });
});

describe("the first few", () => {
  it("shows the chosen ones in route order, topped up when one is gone", () => {
    const xs = ["a", "b", "c", "d"].map((id) => ({ id }));
    expect(ids(firstOf(xs, ["d", "b"]))).toEqual(["b", "d"]);
    expect(ids(firstOf(xs, ["d", "x"]))).toEqual(["a", "d"]);
    expect(ids(firstOf(xs.slice(0, 1), ["a", "b"]))).toEqual(["a"]);
  });
});

describe("what's gone", () => {
  it("hides an entry, or only the part that went", () => {
    const more = [{ label: "Part 2", url: "https://example.com/2", gone: "2027-01-05" }, { label: "Part 3", url: "https://example.com/3" }];
    const left = stillThere([entry("a"), entry("b", 0, 1, { gone: "2027-01-05" }), entry("c", 0, 1, { more })]);
    expect(ids(left)).toEqual(["a", "c"]);
    expect(left[1]!.more).toEqual([{ label: "Part 3", url: "https://example.com/3" }]);
  });
});

const LISTS = [
  { name: "EuroVelo 8", id: "eurovelo/ev8", list: ev8, photos: 11, reading: 16, lead: "Perast, Montenegro", runs: "west to east" },
  { name: "EuroVelo 15", id: "eurovelo/ev15", list: ev15, photos: 15, reading: 16, lead: "Bacharach, Germany", runs: "from the Alps to the sea" },
];

describe.each(LISTS)("$name's list", ({ id, list, photos, reading, lead, runs }) => {
  const m = mediaFor(id)!;

  it("holds its photos and entries, each complete", () => {
    expect(m.route).toBe(id);
    expect(m.runs).toBe(runs);
    expect(list.photos).toHaveLength(photos);
    expect(list.reading).toHaveLength(reading);
    expect(new Set(ids([...list.photos, ...list.reading])).size).toBe(photos + reading);
    for (const p of list.photos) {
      expect(p.source).toMatch(/^https:\/\/unsplash\.com\/photos\//);
      expect([p.place, p.alt, p.by].every(Boolean)).toBe(true);
      expect(p.id).toMatch(/^[a-z0-9-]+$/);
    }
    for (const e of list.reading as Entry[]) {
      expect(["report", "video", "series", "article", "guide", "essay"]).toContain(e.kind);
      expect(e.url).toMatch(/^https:\/\//);
      expect([e.title, e.by, e.line].every(Boolean)).toBe(true);
      expect(!!e.from).toBe(!!e.covers);
      expect(!!e.to).toBe(!!e.covers);
    }
  });

  it("names only photos and entries it has, and first the ones along the route", () => {
    expect(leadPhoto(m)?.place).toBe(lead);
    expect(m.firstPhotos).toHaveLength(5);
    expect(m.firstReading).toHaveLength(4);
    for (const p of m.firstPhotos) expect(ids(list.photos)).toContain(p);
    for (const e of m.firstReading) expect(ids((list.reading as Entry[]).filter((x) => x.from))).toContain(e);
  });

  it("lists photos in the order the route runs", () => {
    const kms = list.photos.map((p) => p.at.km);
    expect(kms).toEqual([...kms].sort((a, b) => a - b));
  });
});

describe("a route's list", () => {
  it("is missing where none is chosen, as on a rider's own route", () => {
    expect(mediaFor("eurovelo/ev6")).toBeNull();
    expect(mediaFor("user/u0123456789")).toBeNull();
  });

  it("serves photos from our own copies", () => {
    const lead = leadPhoto(mediaFor("eurovelo/EV8")!)!;
    expect(photoUrl("eurovelo/EV8", lead)).toBe("/v1/routes/eurovelo/ev8/photos/perast.jpg");
    expect(photoUrl("eurovelo/ev8", lead, "small")).toBe("/v1/routes/eurovelo/ev8/photos/perast-640.jpg");
  });
});
