import type { Climb, DailySection, DreamSection, EffortFile, Finding, Highlight, Place, ServiceType, Stop, UserPlace } from "@dpg/contracts";
import { describe, expect, it } from "vitest";
import { applyAction, bookedAction, daysAnswer, optionOutcome, type PlanAction, plannerRests, type PlanState, restAfterAction, restInAction, restLengthAction, restMoveAction, withRestDays, withTotalDays } from "./actions";
import { TripAxis } from "./axis";
import { carryChoices, carryStop } from "./carry";
import { dayStory } from "./brief";
import { planChanges } from "./changes";
import { choicesOf, DOCUMENT_VERSION, parseDocument, toDocument } from "./document";
import { calendarFile, dayGpx, tripGpx } from "./exports";
import { dayWeather, ridingDay } from "./facts";
import { bearing, type Geometry } from "./geometry";
import {
  bookingSearches,
  dayItems,
  directions,
  isNightLine,
  mapsSearch,
  nightChoice,
  nightOfDay,
  nightOptions,
  nightStay,
  railLinks,
  streetPhotos,
  toDo,
  WILD_CAMP,
  wikiLinks,
} from "./items";
import { LEVEL_FLAT_KMH, riderFor, speed, usualDay } from "./pace";
import { makePlan, ownNightBeds } from "./plan";
import { ridingDays, suggestedRest, suggestedRestDays } from "./rest";
import { endOf, planTowns, startOf, withEnds } from "./ends";
import { secondThoughts } from "./thoughts";
import { fromUtf8, ITINERARY_VERSION, itineraryOf, packLink, readFragment, shareFragment, unpackLink, utf8 } from "./share";
import { bedsFor } from "./stages";
import { addDays, clock, dayIndex, seasonDayIndex, sunTimes, weekday } from "./sun";
import { usualWeather } from "./weather";
import { bedKinds, bedsKnown, listable, placeKind, placeTitle, stayDates, stopName } from "./text";
import { NO_CHOICES, type NightPlan, type PlanData, type PlanInputs } from "./types";

const LEVELS = [
  { level: 1, name: "Leisurely", km_min: 20, km_max: 40, climb_max_m: 300 },
  { level: 2, name: "Easy-moderate", km_min: 40, km_max: 60, climb_max_m: 500 },
  { level: 3, name: "Moderate", km_min: 50, km_max: 80, climb_max_m: 850 },
  { level: 4, name: "Challenging", km_min: 70, km_max: 100, climb_max_m: 1200 },
  { level: 5, name: "Tough", km_min: 90, km_max: 130, climb_max_m: 1500 },
];
const twelve = <T>(v: T) => Array.from({ length: 12 }, () => v);
const LAT = 43.5;
const DEG_PER_M = 1 / 80_700; // roughly, at this latitude

function section(n: number, from: number, to: number): DreamSection {
  return {
    number: n,
    from_m: from,
    to_m: to,
    length_m: to - from,
    country: "FR",
    climate: {
      point: [0, LAT],
      distance_m: 0,
      tmax_c: twelve(21),
      tmin_c: twelve(12),
      rain_days: twelve(0.2),
      rain_mm: twelve(1),
      heat_days: twelve(0),
      windy_days: twelve(0.1),
      wind_along_ms: twelve(0),
      headwind_days_fwd: twelve(0),
      headwind_days_rev: twelve(0),
    },
    themes: { coast: { score: 0.9, note: "" } },
    crowding: { country: "FR", school_days: twelve(0), school_year: 2027, public_holidays: twelve(0), public_year: 2027, tourism_index: twelve(1), tourism_years: "x" },
    findings: { warning: 2 },
  } as unknown as DreamSection;
}

function stop(km: number, over: Partial<Stop> = {}): Stop {
  return {
    id: `s${km}`,
    name: `Town ${km}`,
    name_en: null,
    near: null,
    place_kind: "town",
    at_m: km * 1000,
    lon: km * 1000 * DEG_PER_M,
    lat: LAT,
    country: "FR",
    time_zone: null,
    detour_m: 200,
    beds: [
      { kind: "hotel", count: 2, seasons: [["????????????", 2]] },
      { kind: "campsite", count: 1, seasons: [["oooooooooooo", 1]] },
    ],
    services: { food: 2, water: 1 },
    station: km % 50 === 0 ? `Gare ${km}` : null,
    station_at_m: km % 50 === 0 ? km * 1000 : null,
    ...over,
  };
}

interface Opts {
  lengthKm?: number;
  hill?: number;
  gapAtKm?: number;
  gapType?: string;
  stopsEvery?: number;
  stops?: Stop[];
}

function data({ lengthKm = 300, hill = 0, gapAtKm, gapType = "missing", stopsEvery = 10, stops }: Opts = {}): PlanData {
  const L = lengthKm * 1000;
  const mk = (from: number, to: number) => {
    const n = Math.ceil((to - from) / 100);
    const ele = Array.from({ length: n + 1 }, (_, i) => Math.round(100 + hill * Math.sin((from + i * 100) / 4000)));
    return { from_m: from, to_m: to, ele, surface: "c".repeat(n), up: null, down: null };
  };
  const gap = gapAtKm !== undefined ? gapAtKm * 1000 : null;
  const effort: EffortFile = {
    step_m: 100,
    parts: gap === null ? [mk(0, L)] : [mk(0, gap), mk(gap, L)],
    gaps: gap === null ? [] : [{ at_m: gap, after_section: 1, type: gapType, straight_distance_m: 20_000, basis: null, confidence: "medium" }],
  };
  const all = stops ?? Array.from({ length: Math.floor(lengthKm / stopsEvery) - 1 }, (_, i) => stop((i + 1) * stopsEvery));
  return {
    route: { network: "test", ref: "t1", runId: "20270101T000000Z_0000000000", name: "Test route" },
    dream: {
      profile: "dream-v0",
      season_year: 2027,
      climate_source: "test",
      levels: LEVELS,
      themes: [{ id: "coast", title: "Coast & beaches", measures: "" }],
      sections: Array.from({ length: Math.ceil(lengthKm / 50) }, (_, i) => section(i + 1, i * 50_000, Math.min(L, (i + 1) * 50_000))),
      breaks: [],
    },
    stops: { season_year: 2027, reach_m: 2500, stops: all },
    effort,
    calendar: {
      season_year: 2027,
      countries: [{ country: "FR", public_year: 2027, public: [{ date: "2027-11-01", name: "All Saints' Day", nationwide: true, regions: [] }], school_year: 2027, school: [] }],
    },
    daily: [],
    full: null,
  };
}

const inputs = (over: Partial<PlanInputs> = {}): PlanInputs => ({
  fromM: 0,
  toM: 300_000,
  direction: "forward",
  startDate: "2027-10-13",
  days: 5,
  level: 3,
  bike: "touring",
  sleep: "rooms",
  startMinutes: 9 * 60,
  stopStyle: "normal",
  restAfter: [],
  avoidGravel: false,
  avoidBusy: false,
  ...over,
});

describe("pace", () => {
  it("rides each level's flat speed on a touring bike, slower uphill, faster down", () => {
    for (const level of [1, 3, 5]) {
      const r = riderFor(level, "touring");
      expect(speed(r, 0, "paved") * 3.6).toBeCloseTo(LEVEL_FLAT_KMH[level]!, 1);
    }
    const r = riderFor(3, "touring");
    expect(speed(r, 0.05, "paved")).toBeLessThan(speed(r, 0, "paved") / 2);
    expect(speed(r, -0.05, "paved")).toBeGreaterThan(speed(r, 0, "paved"));
    expect(speed(r, 0, "gravel")).toBeLessThan(speed(r, 0, "paved"));
    expect(speed(r, 0, "paved", 3)).toBeGreaterThan(speed(r, 0, "paved", 0)); // tailwind
  });

  it("assists an e-bike up to 25 km/h, never beyond on the flat", () => {
    const e = riderFor(3, "ebike");
    expect(speed(e, 0.06, "paved")).toBeGreaterThan(speed(riderFor(3, "touring"), 0.06, "paved") * 1.5);
    expect(speed(e, 0, "paved") * 3.6).toBeLessThanOrEqual(25.01);
  });

  it("climbs at the level's climbing power: no pushing on moderate grades from level 2 (D111)", () => {
    // km/h at 4% and 6% with luggage on a touring bike; 4 km/h means pushing.
    const kmh = (level: number, g: number) => speed(riderFor(level, "touring"), g, "paved") * 3.6;
    expect(kmh(1, 0.04)).toBeCloseTo(6.1, 1);
    expect(kmh(3, 0.04)).toBeCloseTo(9.2, 1);
    expect(kmh(5, 0.04)).toBeCloseTo(12.6, 1);
    expect(kmh(2, 0.06)).toBeGreaterThan(5);
    expect(kmh(1, 0.08)).toBeCloseTo(4, 1); // a leisurely rider with luggage pushes at 8%
    // The flat is unchanged: each level's cruising speed.
    expect(kmh(3, 0)).toBeCloseTo(LEVEL_FLAT_KMH[3]!, 1);
  });

  it("makes a Moderate usual day roughly 4-5 hours of riding", () => {
    const m = LEVELS[2]!;
    const u = usualDay(riderFor(3, "touring"), m.km_min, m.km_max, m.climb_max_m);
    expect(u.hours).toBeGreaterThan(3.6);
    expect(u.hours).toBeLessThan(5.2);
  });
});

describe("sun", () => {
  it("gives local sunset times through the country's time zone", () => {
    const s = sunTimes("2027-10-13", 43.6, 3.88, "FR"); // Montpellier
    expect(s.approximate).toBe(false);
    expect(s.sunset!).toBeGreaterThan(18 * 60 + 50);
    expect(s.sunset!).toBeLessThan(19 * 60 + 20);
    expect(s.sunrise!).toBeLessThan(8 * 60 + 15);
    expect(sunTimes("2027-10-13", 43.6, 3.88, null).approximate).toBe(true);
    // A stop's own time zone wins (D68): Hope, BC in July is on Pacific Daylight Time (UTC−7), an hour later than
    // its longitude alone (UTC−8) would say.
    const hope = sunTimes("2027-07-15", 49.38, -121.44, "CA", "America/Vancouver");
    const guess = sunTimes("2027-07-15", 49.38, -121.44, "CA");
    expect(hope.approximate).toBe(false);
    expect(guess.approximate).toBe(true);
    expect(hope.sunset! - guess.sunset!).toBe(60);
    expect(clock(19 * 60 + 5)).toBe("19:05");
    expect(weekday("2027-10-17")).toBe(6); // a Sunday
  });

  it("reads another year's date as the same weekday nearest it in the audit's year (D110)", () => {
    const iso = (i: number) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
    expect(seasonDayIndex("2027-10-17", 2027)).toBe(dayIndex("2027-10-17"));
    // Sunday 18 October 2026 reads Sunday 17 October 2027; Tuesday 17 October 2028 reads Tuesday 19 October 2027.
    expect(iso(seasonDayIndex("2026-10-18", 2027))).toBe("2027-10-17");
    expect(iso(seasonDayIndex("2028-10-17", 2027))).toBe("2027-10-19");
    // 29 February, and dates near the year's ends, stay inside the year on the right weekday.
    for (const date of ["2028-02-29", "2026-01-01", "2028-12-31", "2026-12-30"]) {
      const i = seasonDayIndex(date, 2027);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(365);
      expect(weekday(iso(i))).toBe(weekday(date));
    }
  });
});

describe("trip axis", () => {
  const r = riderFor(3, "touring");
  const secs = data().dream.sections;
  it("measures the same distance either way, and counts an unfilled gap as ridden (D50)", () => {
    const d = data({ gapAtKm: 155 });
    const fwd = new TripAxis(d.effort, 0, 300_000, "forward", r, secs, () => 0);
    const rev = new TripAxis(d.effort, 0, 300_000, "reverse", r, secs, () => 0);
    expect(fwd.length).toBeCloseTo(320_000, 0);
    expect(rev.length).toBeCloseTo(320_000, 0);
    expect(fwd.tOf(200_000)).toBeCloseTo(220_000, 0);
    expect(rev.tOf(200_000)).toBeCloseTo(100_000, 0);
    const st = fwd.stats(140_000, 180_000);
    expect(st.gaps).toEqual([{ type: "missing", km: 20, atM: 155_000 }]);
    expect(st.unknownKm).toBeCloseTo(20, 1);
  });

  it("leaves a ferry out of the ridden distance", () => {
    const d = data({ gapAtKm: 155, gapType: "ferry" });
    const axis = new TripAxis(d.effort, 0, 300_000, "forward", r, secs, () => 0);
    expect(axis.length).toBeCloseTo(300_000, 0);
  });

  it("counts climbing as the audit does, each way, when the audit gives it (D110)", () => {
    // Small wiggles every step: 1 m up and down. The audit ignores them, so its steps say 0 up forward; in reverse,
    // one 50 m rise at km 100.
    const n = 3000;
    const ele = Array.from({ length: n + 1 }, (_, i) => 100 + (i % 2));
    const up = Array.from({ length: n }, () => 0);
    const down = Array.from({ length: n }, (_, i) => (i === 1000 ? 50 : 0));
    const base = data();
    const audited = { ...base.effort, parts: [{ from_m: 0, to_m: 300_000, ele, surface: "c".repeat(n), up, down }] };
    const older = { ...base.effort, parts: [{ from_m: 0, to_m: 300_000, ele, surface: "c".repeat(n), up: null, down: null }] };
    const fwd = new TripAxis(audited, 0, 300_000, "forward", r, secs, () => 0);
    const rev = new TripAxis(audited, 0, 300_000, "reverse", r, secs, () => 0);
    expect(fwd.quick(0, fwd.length).climbM).toBe(0);
    expect(rev.quick(0, rev.length).climbM).toBeCloseTo(50, 6);
    // A stretch that ends halfway through a step keeps half of that step's climbing.
    const half = new TripAxis(audited, 100_050, 200_000, "reverse", r, secs, () => 0);
    expect(half.quick(0, half.length).climbM).toBeCloseTo(25, 6);
    // An audit from before D110 has no steps' climbing: every rise counts, as before.
    const old = new TripAxis(older, 0, 300_000, "forward", r, secs, () => 0);
    expect(old.quick(0, old.length).climbM).toBe(1500);
  });
});

describe("makePlan", () => {
  it("plans days close to the rider's usual day, with a stop each night", () => {
    const p = makePlan(data(), inputs());
    expect(p.days).toHaveLength(5);
    expect(p.nights).toHaveLength(4);
    expect(p.days.every((d) => d.effort === "within")).toBe(true);
    expect(p.days.map((d) => d.date)).toEqual(["2027-10-13", "2027-10-14", "2027-10-15", "2027-10-16", "2027-10-17"]);
    expect(p.days.reduce((a, d) => a + d.km, 0)).toBeCloseTo(300, 0);
    for (const d of p.days) expect(d.km).toBeGreaterThan(45);
    expect(p.brief.lines.map((l) => l.question)).toEqual([
      "Can I do it?",
      "Where will I sleep?",
      "What should I look out for?",
      "What do I sort out before I go?",
      "What will it be like?",
    ]);
    expect(p.mode).toBe("free");
  });

  it("asks for a call when the days are too few, and offers a day more", () => {
    const p = makePlan(data(), inputs({ days: 3 }));
    expect(p.items.some((i) => i.kind === "call" && i.id.startsWith("effort:beyond:"))).toBe(true);
    expect(p.offers.some((o) => o.days === 4)).toBe(true);
    expect(p.brief.lines[0]!.answer).toMatch(/beyond your selected level/);
  });

  it("inserts rest days and keeps locked nights", () => {
    const base = makePlan(data(), inputs());
    const lockedId = "s120";
    const p = makePlan(data(), inputs({ restAfter: [2] }), { ...NO_CHOICES, locked: { 1: lockedId } });
    expect(p.days).toHaveLength(6);
    expect(p.days[2]!.kind).toBe("rest");
    expect(p.days[3]!.date).toBe("2027-10-16");
    expect(p.nights[1]!.stop.id).toBe(lockedId);
    expect(base.nights.map((n) => n.stop.id)).not.toContain(undefined);
  });

  it("keeps a locked night with no bed of the rider's kind, and plans the rest around it", () => {
    const stops = Array.from({ length: 29 }, (_, i) =>
      stop((i + 1) * 10, (i + 1) * 10 === 120 ? { beds: [{ kind: "hotel", count: 1, seasons: [["????????????", 1]] }] } : {}),
    );
    const p = makePlan(data({ stops }), inputs({ sleep: "camping" }), { ...NO_CHOICES, locked: { 1: "s120" } });
    expect(p.nights[1]!.stop.id).toBe("s120");
    expect(p.nights.every((n) => !n.stop.id.startsWith("none-"))).toBe(true);
    expect(p.items.find((i) => i.id === "bed:1:s120")?.why).toMatch(/^Wild camp if it.s feasible and allowed/);
  });

  it("gives every night one line in the to-do, with a nudge where the day card needs more of the rider (D64)", () => {
    const rooms = makePlan(data(), inputs({ sleep: "rooms", restAfter: [1] }));
    const lines = rooms.items.filter(isNightLine);
    expect(lines).toHaveLength(rooms.nights.length);
    expect(lines[0]!.title).toMatch(/^Find accommodation at Town \d+ for \w{3} \d+ \w{3}, 2 nights$/);
    expect(lines[1]!.title).not.toContain("2 nights");
    // Unknown dates never decide when a night is sorted (D113): two hotels with no dates can wait for the road.
    expect(lines.some((i) => i.why.includes("Check ahead"))).toBe(false);
    for (const i of lines) {
      if (i.when === "way") expect(i.why).toBe("2 places here: book the day before if you like.");
      else expect(i.why).toMatch(/Book ahead/);
    }
    expect(lines.some((i) => i.when === "way")).toBe(true);
    expect(lines.every((i) => i.handoffs.length === 0)).toBe(true); // the day card has the places and their links
    // One campsite a stop: only one place keeps every night before the trip.
    const camping = makePlan(data(), inputs({ sleep: "camping" }));
    expect(camping.items.filter(isNightLine).every((i) => i.when === undefined && i.why.startsWith("Only one place nearby"))).toBe(true);
    const noCamps = data({ stops: Array.from({ length: 29 }, (_, i) => stop((i + 1) * 10, { beds: [{ kind: "hotel", count: 1, seasons: [["????????????", 1]] }] })) });
    const p = makePlan(noCamps, inputs({ sleep: "camping" }));
    expect(p.items.filter(isNightLine).some((i) => i.why.startsWith("Wild camp if it's feasible"))).toBe(true);
    expect(bedsFor(stop(10), "camping", 9)).toEqual({ count: 1, open: 1, partly: 0, closed: 0, unknown: 0, unmanaged: 0, kinds: [{ kind: "campsite", count: 1 }] });
  });

  it("settles a night when a place there is chosen or it's booked, only in that town; the plan is complete when nothing's left (D64)", () => {
    const base = data();
    const first = makePlan(base, inputs({ sleep: "rooms" }));
    const n0 = first.nights[0]!;
    const hotel = { id: "h1", service: "accommodation", kind: "hotel", name: "Hôtel Un", lon: 0, lat: 0, access_at_m: n0.stop.at_m, access_m: 100, counts: true, months: "????????????", detail: {} } as unknown as Place;
    const full: PlanData = { ...base, full: { findings: [], places: [hotel], placesMissing: [], highlights: [], climbs: [], serviceTypes: [] } };
    const lineOf = (p: ReturnType<typeof makePlan>, k: number) => p.items.find((i) => i.id === `bed:${k}:${p.nights[k]!.stop.id}`)!;
    const chosen = makePlan(full, inputs({ sleep: "rooms" }), { ...NO_CHOICES, beds: { 0: "h1" } });
    expect(lineOf(chosen, 0).settled).toBe("Chosen: Hôtel Un");
    expect(toDo(chosen.items, chosen.choices).open.some((i) => i.id === lineOf(chosen, 0).id)).toBe(false);
    // The night moved 10 km: the choice stays with its town and the line is open again, under a new id.
    const moved = makePlan(full, inputs({ sleep: "rooms" }), { ...NO_CHOICES, beds: { 0: "h1" }, locked: { 0: `s${n0.stop.at_m / 1000 - 10}` } });
    expect(lineOf(moved, 0).id).not.toBe(lineOf(chosen, 0).id);
    expect(lineOf(moved, 0).settled).toBeUndefined();
    const booked = makePlan(full, inputs({ sleep: "rooms" }), { ...NO_CHOICES, booked: [1], locked: { 1: first.nights[1]!.stop.id } });
    expect(lineOf(booked, 1).settled).toBe("Booked");
    // Everything settled: nights booked, other to-dos ticked, calls answered.
    const all = { ...NO_CHOICES, booked: first.nights.map((n) => n.index), locked: Object.fromEntries(first.nights.map((n) => [n.index, n.stop.id])) };
    const settled = makePlan(full, inputs({ sleep: "rooms" }), all);
    const rest = { ...all, done: settled.items.filter((i) => i.kind === "todo").map((i) => i.id), dismissed: settled.items.filter((i) => i.kind === "call").map((i) => i.id) };
    const complete = makePlan(full, inputs({ sleep: "rooms" }), rest);
    expect(toDo(complete.items, complete.choices).open).toEqual([]);
    expect(complete.brief.readiness).toBe("Ready to go: everything is taken care of");
    expect(complete.brief.lines.find((l) => l.topic === "prepare")!.answer).toBe("Nothing: everything is taken care of.");
    // Unticking reopens it.
    const start = rest.done.find((id) => id.startsWith("travel:start:"))!;
    const reopened = makePlan(full, inputs({ sleep: "rooms" }), { ...rest, done: rest.done.filter((id) => id !== start) });
    expect(toDo(reopened.items, reopened.choices).open.map((i) => i.id)).toEqual([start]);
  });

  it("splits the to-do into before you go and on the way; ready when nothing's left before (D112, D113)", () => {
    const p = makePlan(data(), inputs({ sleep: "rooms" }));
    const t = toDo(p.items, p.choices);
    expect(t.onTheWay.length).toBeGreaterThan(0);
    expect(t.onTheWay.every((i) => i.when === "way")).toBe(true);
    expect(t.open.some((i) => i.when === "way")).toBe(false);
    const prepare = (q: typeof p) => q.brief.lines.find((l) => l.topic === "prepare")!;
    expect(prepare(p).answer).toMatch(new RegExp(`; ${t.onTheWay.length} more on the way\\.$`));
    expect(prepare(p).more).toBe(t.open.length + t.onTheWay.length);
    // Everything before the trip settled: its nights booked, its checks ticked, its decisions answered.
    const nights = t.open.filter(isNightLine).map((i) => Number(i.id.split(":")[1]));
    const before = {
      ...NO_CHOICES,
      booked: nights,
      locked: Object.fromEntries(nights.map((k) => [k, p.nights[k]!.stop.id])),
      done: t.open.filter((i) => i.kind === "todo" && !isNightLine(i)).map((i) => i.id),
      dismissed: t.open.filter((i) => i.kind === "call").map((i) => i.id),
    };
    const ready = makePlan(data(), inputs({ sleep: "rooms" }), before);
    const left = toDo(ready.items, ready.choices);
    expect(left.open).toEqual([]);
    expect(left.onTheWay.length).toBe(t.onTheWay.length);
    expect(ready.brief.readiness).toBe("Ready to go: nothing left to sort out before you leave");
    expect(prepare(ready).answer).toBe(`Nothing before you go; ${left.onTheWay.length} things on the way.`);
  });

  it("highlights an unfilled gap and counts it as ridden; a ferry becomes a check (D50)", () => {
    const gap = makePlan(data({ gapAtKm: 155 }), inputs({ toM: 300_000 }));
    expect(gap.items.some((i) => i.id === "gap:155000" && i.kind === "note")).toBe(true);
    expect(gap.days.reduce((a, d) => a + d.km, 0)).toBeCloseTo(320, 0);
    const ferry = makePlan(data({ gapAtKm: 155, gapType: "ferry" }), inputs());
    expect(ferry.items.some((i) => i.id === "ferry:155000" && i.kind === "todo")).toBe(true);
    // Several on a day: one line, counted (the Dutch delta has four in a day).
    const two = data({ gapAtKm: 155, gapType: "ferry" });
    two.effort.gaps[0] = { ...two.effort.gaps[0]!, straight_distance_m: 1000 };
    two.effort.gaps.push({ ...two.effort.gaps[0]!, at_m: 158_000 });
    const p2 = makePlan(two, inputs());
    const lines = p2.items.filter((i) => i.id.startsWith("ferry:"));
    expect(lines.map((i) => i.id)).toEqual(["ferry:155000+158000"]);
    expect(lines[0]!.title).toMatch(/^2 ferries on day \d: check they sail on \w{3} \d+ \w{3}$/);
    expect(lines[0]!.when).toBeUndefined(); // before the trip
    // Their times can wait for the road (D112).
    const times = p2.items.find((i) => i.id === "ferry-times:155000+158000")!;
    expect(times.title).toMatch(/^2 ferries on day \d: check the sailing times$/);
    expect(times.when).toBe("way");
    const day = p2.days.find((d) => d.number === lines[0]!.day)!;
    expect(dayStory(two, day, p2.items)).toContain("; 2 ferry crossings.");
  });

  it("flags a day that ends after sunset at the rider's pace", () => {
    const p = makePlan(data(), inputs({ days: 4, startMinutes: 14 * 60 }));
    expect(p.items.some((i) => i.id.startsWith("sunset:"))).toBe(true);
  });

  it("plans the reverse direction from the far end", () => {
    const p = makePlan(data(), inputs({ direction: "reverse" }));
    expect(p.days[0]!.fromM).toBe(300_000);
    expect(p.days[p.days.length - 1]!.toM).toBe(0);
    expect(p.nights.map((n) => n.stop.at_m)).toEqual([...p.nights.map((n) => n.stop.at_m)].sort((a, b) => b - a));
  });

  it("says nothing about water or food where places didn't load (D37)", () => {
    const service = (id: string): ServiceType => ({ id, title: id, count_m: 5000, count_min: null, show_m: 5000, costing: "bicycle", gap_m: 20_000, gap_also: [] });
    // One café at km 5, with known hours; no water anywhere else.
    const cafe = { id: "cafe", service: "food", kind: "cafe", name: "Café", access_at_m: 5000, counts: true, months: "????????????", opening_hours: null, detail: { days: "o".repeat(366) } } as unknown as Place;
    const withFull = (placesMissing: { fromM: number; toM: number }[]): PlanData => ({
      ...data(),
      full: { findings: [], places: [cafe], placesMissing, highlights: [], climbs: [], serviceTypes: [service("water"), service("food")] },
    });
    const all = makePlan(withFull([]), inputs());
    const part = makePlan(withFull([{ fromM: 150_000, toM: 300_000 }]), inputs());
    const gapDays = (p: typeof all) => p.items.filter((i) => i.id.startsWith("water:gap:")).map((i) => i.day);
    // No water on any day: one piece of advice for the trip instead of a warning a day (D70).
    expect(gapDays(all)).toEqual([]);
    expect(all.items.find((i) => i.id === "supply:sparse")?.title).toBe("Long stretches without water or food on 5 of 5 days, up to 70 km");
    // Days touching the part that didn't load make no claim; the others still do.
    expect(gapDays(part)).toEqual(part.days.filter((d) => Math.max(d.fromM, d.toM) <= 150_000).map((d) => d.number));
    expect(gapDays(part).length).toBeGreaterThan(0);
    expect(all.brief.confidence).toContain("All the food places along the way are open on your days");
    expect(part.brief.confidence.some((c) => c.includes("food places"))).toBe(false);
  });

  it("keeps a day's heads-ups and highlights within the attention budget", () => {
    const p = makePlan(data(), inputs());
    for (const d of p.days) {
      const mine = dayItems(p.items, d.number);
      expect(mine.headsups.shown.length).toBeLessThanOrEqual(3);
      expect(mine.highlights.shown.length).toBeLessThanOrEqual(3);
    }
  });
});

describe("plan actions and what changed (11.7)", () => {
  const state = (over: Partial<PlanInputs> = {}): PlanState => ({ inputs: inputs(over), choices: { ...NO_CHOICES, nights: ["s60", "s120", "s180", "s240"] } });

  it("re-plans on new answers and nights, and keeps the nights for a bed or a tick", () => {
    const s = state();
    const more = applyAction(s, { type: "add-day" });
    expect(more.inputs.days).toBe(6);
    expect(more.choices.nights).toBeUndefined();
    const bed = applyAction(s, { type: "bed", night: 1, place: "p1" });
    expect(bed.choices.beds).toEqual({ 1: "p1" });
    expect(bed.choices.nights).toEqual(s.choices.nights);
    expect(applyAction(bed, { type: "bed", night: 1, place: null }).choices.beds).toEqual({});
    expect(applyAction(s, { type: "set", inputs: { days: 0 } }).inputs.days).toBe(1);
    expect(applyAction(state({ startMinutes: 5 * 60 + 10 }), { type: "start-earlier", minutes: 30 }).inputs.startMinutes).toBe(5 * 60);
  });

  it("sets rather than toggles, so an action twice changes nothing more", () => {
    const once = applyAction(state({ restAfter: [3] }), { type: "rest", afterRide: 1, on: true });
    expect(once.inputs.restAfter).toEqual([1, 3]);
    expect(applyAction(once, { type: "rest", afterRide: 1, on: true }).inputs.restAfter).toEqual([1, 3]);
    expect(applyAction(once, { type: "rest", afterRide: 1, on: false }).inputs.restAfter).toEqual([3]);
    const booked = applyAction(state(), { type: "booked", night: 2, stop: "s170", on: true });
    expect(booked.choices.booked).toEqual([2]);
    expect(booked.choices.locked).toEqual({ 2: "s170" });
    const released = applyAction(booked, { type: "release-night", night: 2 });
    expect(released.choices.locked).toEqual({});
    expect(released.choices.booked).toEqual([]);
    const done = applyAction(state(), { type: "done", item: "x", on: true });
    expect(applyAction(done, { type: "done", item: "x", on: true }).choices.done).toEqual(["x"]);
  });

  it("turns a call's options into actions", () => {
    const call = { id: "effort:beyond:2" } as never;
    expect(optionOutcome(call, "keep")).toEqual({ action: { type: "dismiss", item: "effort:beyond:2" } });
    expect(optionOutcome(call, "add-day")).toEqual({ action: { type: "add-day" } });
    expect(optionOutcome(call, "days:6")).toEqual({ action: { type: "ride-days", days: 6 } });
    expect(optionOutcome(call, "earlier:30")).toEqual({ action: { type: "start-earlier", minutes: 30 } });
    expect(optionOutcome(call, "rest:2")).toEqual({ action: { type: "rest", afterRide: 2, on: true } });
    expect(optionOutcome(call, "move:3")).toEqual({ showDay: 3 });
    expect(optionOutcome(call, "fly:1")).toBeNull();
  });

  it("says what changed, most important first", () => {
    const plan = (s: PlanState) => makePlan(data(), s.inputs, s.choices);
    const s = { inputs: inputs({ days: 3 }), choices: NO_CHOICES };
    const before = plan(s);
    expect(planChanges(before, before)).toMatchObject({ lines: [], summary: "", days: [] });
    const after = plan(applyAction(s, { type: "add-day" }));
    const c = planChanges(before, after);
    expect(c.lines[0]).toBe("One riding day more (4)");
    expect(c.days).toContain(4);
    expect(c.settled.length).toBeGreaterThan(0);
    expect(c.summary).toMatch(/^One riding day more \(4\); /);
    // A night kept at another stop moves that day's end, and the next day's start.
    const base = plan({ inputs: inputs(), choices: NO_CHOICES });
    const moved = plan({ inputs: inputs(), choices: { ...NO_CHOICES, locked: { 0: "s40" } } });
    const m = planChanges(base, moved);
    expect(m.lines.some((l) => l.startsWith("Day 1 now ends at Town 40, 40 km"))).toBe(true);
    expect(m.days).toContain(1);
  });
});

describe("plan document and share links", () => {
  it("round-trips a plan through its link, and the nights stay put", () => {
    const d = data();
    const p = makePlan(d, inputs());
    const doc = toDocument(p, { name: "Lagoons → Arles" });
    const frag = shareFragment(doc);
    expect(frag.startsWith("p1=")).toBe(true);
    const read = readFragment(`#${frag}`);
    expect(read && "plan" in read).toBe(true);
    const back = (read as { plan: typeof doc }).plan;
    expect(back.name).toBe("Lagoons → Arles");
    const again = makePlan(d, back.inputs, choicesOf(back));
    expect(again.nights.map((n) => n.stop.id)).toEqual(p.nights.map((n) => n.stop.id));
    expect(back.id).toBe(doc.id);
    expect(back.updated).toBe(doc.updated);
    expect(frag.length).toBeLessThan(1000); // compressed (D112): an easy QR code
  });

  it("keeps when the plan last changed, not when it was last turned into a document", () => {
    const p = makePlan(data(), inputs());
    expect(toDocument(p, { updated: "2027-10-03T09:12:00.000Z" }).updated).toBe("2027-10-03T09:12:00.000Z");
  });

  it("compresses a long plan enough for a QR code (D112)", () => {
    const d = data();
    const p = makePlan(d, inputs());
    const doc = toDocument(p, { notes: "Ask the campsite about the late gate. ".repeat(20) });
    const nights = Array.from({ length: 29 }, (_, i) => `stop-saintes-maries-de-la-mer-${i + 2}`);
    const long = {
      ...doc,
      inputs: { ...doc.inputs, days: 30 },
      nights,
      choices: {
        ...doc.choices,
        locked: Object.fromEntries(nights.map((s, i) => [i, s])),
        beds: Object.fromEntries(nights.map((_, i) => [i, `osm:n${1234567890 + i}`])),
        booked: nights.map((_, i) => i),
        bookedOn: Object.fromEntries(nights.map((_, i) => [i, `2027-10-${String((i % 28) + 1).padStart(2, "0")}`])),
      },
    };
    const frag = shareFragment(long);
    expect(frag.length).toBeLessThan(2000);
    const read = readFragment(frag);
    expect(read && "plan" in read && read.plan.nights).toEqual(nights);
  });

  it("shares an itinerary with dates and stops only", () => {
    const p = makePlan(data(), inputs());
    const read = readFragment(shareFragment(itineraryOf(p)));
    expect(read && "itinerary" in read && read.itinerary.days).toHaveLength(5);
    expect(JSON.stringify(read)).not.toContain("level");
  });

  it("rejects damaged links and foreign documents", () => {
    expect(readFragment("#p1=!!!")).toBeNull();
    expect(readFragment("#plan=1")).toBeNull();
    expect(readFragment(`#p1=${packLink({})}`)).toEqual({ error: "not a Kilometrica plan" });
    expect(readFragment("#p1=e30")).toEqual({ error: "the link is damaged" }); // "{}" uncompressed
    expect(readFragment(`#i1=${packLink({ kind: "kilometrica-itinerary" })}`)).toEqual({ error: "not a Kilometrica itinerary" });
    expect(parseDocument({ kind: "kilometrica-plan", version: -1 })).toMatch(/version/);
    expect(parseDocument({ kind: "kilometrica-plan", version: "0" })).toMatch(/version/);
    expect(fromUtf8(utf8("Étang → Aigues-Mortes 🚲"))).toBe("Étang → Aigues-Mortes 🚲");
  });

  it("says when a link is from a newer Kilometrica, or from the prototype (D112)", () => {
    const p = makePlan(data(), inputs());
    const newer = { ...toDocument(p), version: DOCUMENT_VERSION + 1, ridden: "2027-10-16" };
    expect(readFragment(`#p1=${packLink(newer)}`)).toEqual({ error: expect.stringMatching(/newer version/) });
    expect(readFragment(`#i1=${packLink({ ...itineraryOf(p), version: ITINERARY_VERSION + 1 })}`)).toEqual({ error: expect.stringMatching(/newer version/) });
    expect(readFragment("#p2=abc")).toEqual({ error: expect.stringMatching(/newer version/) });
    expect(readFragment("#p0=abc")).toEqual({ error: "the link is damaged" });
    expect(readFragment("#p=e30")).toEqual({ error: expect.stringMatching(/prototype/) });
    expect(readFragment("#i=e30")).toEqual({ error: expect.stringMatching(/prototype/) });
  });

  it("refuses a payload too long to be a plan", () => {
    expect(unpackLink("A".repeat(16_001))).toBeNull();
    expect(readFragment(`#p1=${"A".repeat(16_001)}`)).toEqual({ error: "the link is damaged" });
    expect(fromUtf8(utf8("Étang → Aigues-Mortes 🚲"))).toBe("Étang → Aigues-Mortes 🚲");
  });
});

describe("links", () => {
  const h = (over: Partial<Highlight> = {}): Highlight => ({
    id: "osm:n1",
    kind: "castle",
    name: "Château de Bielle",
    lon: 0,
    lat: 0,
    at_m: 0,
    offset_m: 0,
    ele: null,
    wikidata: "Q1",
    wikipedia: "fr:Château de Bielle",
    articles: { fr: "Château de Bielle", en: "Bielle Castle", eu: "Bielleko gaztelua" },
    commons: "Category:Château de Bielle",
    unesco: false,
    rank: 0.5,
    ...over,
  });

  it("opens the riding view on today's day, day 1 before the trip, and the trip after it (D114)", () => {
    const days = [
      { number: 1, date: "2027-09-15" },
      { number: 2, date: "2027-09-16" },
      { number: 3, date: "2027-09-17" },
    ];
    expect(ridingDay(days, "2027-03-01")).toBe(1);
    expect(ridingDay(days, "2027-09-16")).toBe(2);
    expect(ridingDay(days, "2027-09-17")).toBe(3);
    expect(ridingDay(days, "2027-09-18")).toBeNull();
    expect(ridingDay([], "2027-09-16")).toBeNull();
  });

  it("gives directions by bike from wherever the rider is, carrying only the place's position (D114)", () => {
    const d = directions({ lat: 43.5280123, lon: 3.9270456 });
    expect(d).toEqual({ kind: "directions", label: "Directions", url: "https://www.google.com/maps/dir/?api=1&destination=43.528012,3.927046&travelmode=bicycling" });
    expect(d.url).not.toContain("origin");
  });

  it("links Wikipedia in the rider's language, else English, else the local article, and adds photos", () => {
    const [wiki, photos] = wikiLinks(h(), ["de-DE", "en"]);
    expect(wiki).toEqual({ kind: "wiki", label: "Wikipedia (in English)", url: "https://en.wikipedia.org/wiki/Bielle_Castle" });
    expect(photos?.url).toBe("https://commons.wikimedia.org/wiki/Category:Ch%C3%A2teau_de_Bielle");
    expect(wikiLinks(h(), ["eu"])[0]?.label).toBe("Wikipedia");
    const french = wikiLinks(h({ articles: { fr: "Château de Bielle", eu: "Bielleko gaztelua" } }), ["en-GB"]);
    expect(french[0]?.label).toBe("Wikipedia (in French)");
    expect(french[0]?.url).toContain("fr.wikipedia.org");
  });

  it("never links a bare Wikidata page", () => {
    expect(wikiLinks(h({ wikipedia: null, articles: {}, commons: null }), ["en"])).toEqual([]);
  });

  it("searches Google Maps by kind, name and town, else by coordinates", () => {
    const q = (url: string) => decodeURIComponent(url.split("query=")[1]!);
    expect(q(mapsSearch({ name: "La Corniche", kind: "campsite", lat: 43.37, lon: -1.73 }, "Hendaye"))).toBe("Camping La Corniche, Hendaye");
    expect(q(mapsSearch({ name: "Hôtel Lafon", kind: "hotel", lat: 43.37, lon: -1.77 }, "Hendaye"))).toBe("Hôtel Lafon, Hendaye");
    expect(q(mapsSearch({ name: "Camping Hendaye Plage", kind: "campsite", lat: 1, lon: 2 }, "Hendaye"))).toBe("Camping Hendaye Plage");
    expect(q(mapsSearch({ name: "Hotel Eaux Bonnes Gourette", kind: "hotel", lat: 1, lon: 2 }, "Eaux-Bonnes"))).toBe("Hotel Eaux Bonnes Gourette");
    expect(q(mapsSearch({ name: null, kind: "hotel", lat: 43.371181, lon: -1.781962 }, "Hendaye"))).toBe("43.371181,-1.781962");
    expect(q(mapsSearch({ name: "La Corniche", kind: "campsite", lat: 43.37, lon: -1.73 }, null))).toBe("43.370000,-1.730000");
    // The place's own town (named by the audit) wins over a stop's.
    expect(q(mapsSearch({ name: "chic&basic Born", kind: "hotel", lat: 41.38, lon: 2.18, detail: { town: "Barcelona" } }))).toBe(
      "Hotel chic&basic Born, Barcelona",
    );
  });
});

describe("exports", () => {
  const d = data({ gapAtKm: 155 });
  const geo: Geometry = {
    lines: [
      { coords: Array.from({ length: 156 }, (_, i) => [i * 1000 * DEG_PER_M, LAT] as [number, number]), m: Array.from({ length: 156 }, (_, i) => i * 1000) },
      { coords: Array.from({ length: 146 }, (_, i) => [(155 + 20 + i) * 1000 * DEG_PER_M, LAT] as [number, number]), m: Array.from({ length: 146 }, (_, i) => 155_000 + i * 1000) },
    ],
    gaps: [{ atM: 155_000, type: "missing", km: 20, start: [155_000 * DEG_PER_M, LAT], end: [175_000 * DEG_PER_M, LAT] }],
  };
  it("writes a starter GPX per day with the gap marked at both ends (D47)", () => {
    const p = makePlan(d, inputs());
    const withGap = p.days.find((x) => x.gaps.length)!;
    const gpx = dayGpx(p, geo, withGap);
    expect(gpx).toContain("<trkpt");
    expect(gpx).toContain("Gap start: 20 km");
    expect(gpx).toContain("Gap end");
    expect((gpx.match(/<trkseg>/g) ?? []).length).toBe(2);
    expect(tripGpx(p, geo)).toContain(`<name>Day ${p.days.length}:`);
  });

  it("links street-level photos where a heads-up about the way begins, facing the way the rider rides (D58)", () => {
    const street = (p: ReturnType<typeof makePlan>, prefix: string) =>
      p.items.find((i) => i.id.startsWith(prefix))!.handoffs.filter((h) => h.kind === "street");
    const fwd = makePlan(d, inputs(), NO_CHOICES, { geometry: geo });
    // The test route runs east through France, so Panoramax is offered too.
    expect(street(fwd, "gap:").map((h) => h.label)).toEqual(["Street View", "Mapillary", "Panoramax"]);
    expect(street(fwd, "gap:")[0]!.url).toContain("&heading=90");
    const rev = makePlan(d, inputs({ fromM: 300_000, toM: 0, direction: "reverse" }), NO_CHOICES, { geometry: geo });
    expect(street(rev, "gap:")[0]!.url).toContain("&heading=270");
    // Mapillary and Panoramax carry the point and heading to find their nearest photo by, on tap.
    expect(street(fwd, "gap:")[1]!.photoAt).toMatchObject({ service: "mapillary", lat: LAT });
    expect(street(fwd, "gap:")[1]!.photoAt!.heading).toBeCloseTo(90, 0);
    expect(street(fwd, "gap:")[2]!.photoAt?.service).toBe("panoramax");
    // None without the geometry, and none on items that aren't about the way.
    const has = (p: ReturnType<typeof makePlan>, f: (id: string) => boolean) =>
      p.items.filter((i) => f(i.id)).some((i) => i.handoffs.some((h) => h.kind === "street"));
    expect(has(makePlan(d, inputs()), () => true)).toBe(false);
    expect(has(fwd, (id) => id.startsWith("bed:") || id.startsWith("effort:") || id.startsWith("sunset:"))).toBe(false);
  });

  it("offers Panoramax in France only, and reads bearings clockwise from north", () => {
    expect(streetPhotos(geo, 10_000, "forward", "ES").map((h) => h.label)).toEqual(["Street View", "Mapillary"]);
    expect(streetPhotos(geo, 10_000, "forward", "ES")[1]!.url).toBe(`https://www.mapillary.com/app/?lat=${LAT.toFixed(6)}&lng=${(10_000 * DEG_PER_M).toFixed(6)}&z=17`);
    expect(bearing([0, 0], [0, 1])).toBeCloseTo(0);
    expect(bearing([0, 0], [1, 0])).toBeCloseTo(90);
    expect(bearing([0, 0], [0, 0])).toBeNull();
  });

  it("searches the big booking sites for each night, two nights before a rest day, never for campers (D60)", () => {
    const p = makePlan(d, inputs({ restAfter: [2], sleep: "mix" }));
    const [n1, n2] = p.nights as [NightPlan, NightPlan];
    const [booking, expedia] = bookingSearches(n1, p.inputs);
    const next = addDays(n1.date, 1);
    expect(booking!.url).toBe(`https://www.booking.com/searchresults.html?ss=${encodeURIComponent(`${n1.stop.name}, France`)}&checkin=${n1.date}&checkout=${next}`);
    expect(expedia!.url).toBe(`https://www.expedia.com/Hotel-Search?destination=${encodeURIComponent(`${n1.stop.name}, France`)}&startDate=${n1.date}&endDate=${next}`);
    expect(nightStay(n2, p.inputs.restAfter).checkOut).toBe(addDays(n2.date, 2));
    expect(bookingSearches(n1, { ...p.inputs, sleep: "camping" })).toEqual([]);
    // A stop with no town name: by its position, nearest first.
    const unnamed = bookingSearches({ ...n1, stop: { ...n1.stop, name: null } }, p.inputs);
    expect(unnamed[0]!.url).toContain(`latitude=${LAT.toFixed(5)}&`);
    expect(unnamed[0]!.url).toContain("dest_type=latlong&order=distance_from_search");
    expect(unnamed[1]!.url).toContain("sort=DISTANCE");
    expect(stayDates("2027-05-14", "2027-05-15")).toBe("14–15 May");
    expect(stayDates("2027-05-31", "2027-06-02")).toBe("31 May – 2 June");
  });

  it("links rail operators and their bike rules, once each (D63)", () => {
    expect(railLinks(["IT", "IT", "MC", "FR", "XX", null]).map((h) => h.label)).toEqual(["Trenitalia", "Trenitalia's bike rules", "SNCF Connect", "TER Sud's bike rules"]);
    expect(railLinks([undefined])).toEqual([]);
  });

  it("names a night's places by kind and says once what we know of their opening (D61, D62)", () => {
    const kinds = [
      { kind: "hotel", count: 2 },
      { kind: "campsite", count: 1 },
    ];
    const b = (count: number, open: number, partly = 0) => ({ count, open, partly, kinds });
    expect(bedsKnown(b(3, 0), "May", "mix")).toBe("1 campsite and 2 hotels nearby, check ahead if they're open");
    expect(bedsKnown(b(3, 1, 1), "May", "mix")).toBe("1 campsite and 2 hotels nearby, 2 open in May: check ahead for the others");
    expect(bedsKnown(b(3, 3), "May", "mix")).toBe("1 campsite and 2 hotels nearby, all open in May");
    expect(bedsKnown({ count: 1, open: 0, partly: 0, kinds: [{ kind: "guest_house", count: 1 }] }, "May", "rooms")).toBe("1 guest house nearby, check ahead if it's open");
    expect(bedsKnown({ count: 0, open: 0, partly: 0, kinds: [] }, "May", "camping")).toBe("no known campsite nearby");
    // Recreation sites are unmanaged: no season, so nothing to check (D71).
    const rec = { count: 2, open: 0, partly: 0, unmanaged: 2, kinds: [{ kind: "campsite", count: 2 }] };
    expect(bedsKnown(rec, "July", "camping")).toBe("2 campsites nearby");
    expect(bedsKnown({ ...rec, count: 3, unmanaged: 1, kinds: [{ kind: "campsite", count: 3 }] }, "July", "camping")).toBe(
      "3 campsites nearby, 1 open in July: check ahead for the others",
    );
    const recStop = stop(10, { beds: [{ kind: "campsite", count: 2, seasons: [["aaaaaaaaaaaa", 2]] }] });
    expect(bedsFor(recStop, "camping", 6)).toMatchObject({ count: 2, unknown: 0, unmanaged: 2 });
    expect(placeKind({ kind: "campsite", detail: { official: "BC Recreation Site", sites: 12 } })).toBe("BC Recreation Site, 12 sites");
    expect(placeKind({ kind: "guest_house", detail: {} })).toBe("guest house");
    expect(bedKinds([{ kind: "hostel", count: 1 }, { kind: "hut", count: 2 }, { kind: "hotel", count: 1 }])).toBe("1 hotel, 1 hostel and 2 huts");
    // The night's why, with and without its beds (the day card says them just above it).
    const night = makePlan(d, inputs({ sleep: "mix" })).nights[0]!;
    expect(night.why).toMatch(/^Stopping at Town \d+: 1 campsite and 2 hotels nearby, /);
    expect(night.whyOther).toMatch(/^Stopping at Town \d+: (food(?: and a station)?; )?makes a \d+ km day\.$/);
    // Known-closed places drop out of the kinds.
    expect(bedsFor(stop(10, { beds: [{ kind: "hotel", count: 2, seasons: [["cccccccccccc", 1], ["????????????", 1]] }] }), "rooms", 4).kinds).toEqual([{ kind: "hotel", count: 1 }]);
  });

  it("writes one calendar event per day", () => {
    const p = makePlan(d, inputs({ restAfter: [2] }));
    const ics = calendarFile(p, "abc", new Date("2027-01-01T00:00:00Z"));
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBe(6);
    expect(ics).toContain("DTSTART;VALUE=DATE:20271013");
    expect(ics).toContain("rest day");
    const bytes = (l: string) => [...l].reduce((a, ch) => a + (ch.codePointAt(0)! < 0x80 ? 1 : ch.codePointAt(0)! < 0x800 ? 2 : 3), 0);
    expect(ics.split("\r\n").every((l) => bytes(l) <= 75)).toBe(true);
  });
});

describe("sparse country and the rider's own stops (D69, D70)", () => {
  const wp = (id: string, km: number, name: string | null, kind = "shelter", note = "lodging"): UserPlace => ({
    id,
    name,
    kind,
    note,
    lon: km * 1000 * DEG_PER_M,
    lat: LAT,
    ele: null,
    at_m: km * 1000,
    offset_m: 100,
    section: null,
  });
  const own = (): PlanData => ({
    ...data(),
    userPlaces: [wp("w1", 61, "Best Western"), wp("w2", 135, "Cabins"), wp("w3", 200.5, null, "generic", "generic"), wp("w4", 299.5, "Selkirk Inn")],
  });

  it("takes the nights the rider's file marks, on our stop when it's close, and shows what they bring", () => {
    const p = makePlan(own(), inputs({ sleep: "camping" }));
    expect(p.days).toHaveLength(3); // two nights in the file (a generic waypoint and one at the finish aren't)
    expect(p.nights[0]!.stop.id).toBe("s60");
    expect(p.nights[0]!.why).toContain("Stopping at Town 60 (your stop: Best Western): 1 campsite nearby");
    expect(p.nights[1]!.stop.name).toBe("Cabins");
    expect(p.nights[1]!.why).toContain("Stopping at Cabins (your stop): no other campsite known nearby");
    expect(p.nights[1]!.wildCamp).toBeNull(); // they have a place in mind
    expect(p.items.find((i) => i.id === `bed:1:${p.nights[1]!.stop.id}`)?.why).toBe("");
    expect(p.offers).toEqual([]);
    // Our stops instead, for the rider's days; choosing a number of days means ours.
    expect(makePlan(own(), inputs({ stops: "ours" })).days).toHaveLength(5);
    const state: PlanState = { inputs: inputs(), choices: NO_CHOICES };
    expect(applyAction(state, { type: "set", inputs: { ...inputs(), days: 6 } }).inputs.stops).toBe("ours");
    expect(applyAction(state, { type: "set", inputs: { ...inputs(), bike: "gravel" } }).inputs.stops).toBeUndefined();
    // What Dream says of those nights (D86): as Plan finds them, by the stop's town or the rider's own name.
    expect(ownNightBeds(own(), 0, 300_000, "camping", 9)).toEqual([
      { name: "Town 60", at_m: 61_000, count: p.nights[0]!.beds.count },
      { name: "Cabins", at_m: 135_000, count: 0 },
    ]);
  });

  it("lets a rider who camps wild camp only where no campsite is in reach, with pushing on as the other choice", () => {
    const sparse = data({ stops: [10, 20, 30, 40, 50, 60, 240, 250, 260, 270, 280, 290].map((k) => stop(k)) });
    const p = makePlan(sparse, inputs({ sleep: "camping" }));
    const wild = p.nights.filter((n) => n.stop.id.startsWith("wild-"));
    expect(wild.length).toBeGreaterThan(0);
    expect(p.days.filter((d) => d.effort === "beyond")).toEqual([]);
    expect(wild[0]!.wildCamp).toMatch(/^Wild camp if it's feasible and allowed \(your call\), push on to Town 240, \d+ km more, for a longer day than your usual, or change the plan\.$/);
    expect(wild[0]!.why).toMatch(/^Stopping \d+ km from Town (60|240): no known campsite nearby/);
    // Known campsites win wherever they're in reach, and riders who take rooms never get a spot to wild camp.
    expect(makePlan(data(), inputs({ sleep: "camping" })).nights.some((n) => n.wildCamp)).toBe(false);
    expect(makePlan(sparse, inputs({ sleep: "rooms" })).nights.some((n) => n.stop.id.startsWith("wild-"))).toBe(false);
  });

  it("says once that getting home is the rider's own affair where most of the way has no trains", () => {
    const noTrains = { id: "f1", rule_id: "services.bail_out", from_m: 20_000, to_m: 280_000 } as unknown as Finding;
    const withFull = (findings: Finding[]): PlanData => ({ ...data(), full: { findings, places: [], placesMissing: [], highlights: [], climbs: [], serviceTypes: [] } });
    const p = makePlan(withFull([noTrains]), inputs());
    expect(p.items.find((i) => i.id.startsWith("travel:end:"))?.why).toBe("No trains that carry bikes along most of this route: you organise your own way there and back.");
    expect(p.items.some((i) => i.id.startsWith("finding:f1:"))).toBe(false);
    const short = { ...noTrains, to_m: 80_000 } as Finding;
    expect(makePlan(withFull([short]), inputs({ bailouts: true })).items.some((i) => i.id.startsWith("finding:f1:"))).toBe(true);
  });

  it("plans a bikepacking bike slower than a touring bike on tarmac and faster on gravel", () => {
    const b = riderFor(3, "bikepacking");
    const t = riderFor(3, "touring");
    expect(b.massKg).toBe(75 + 13 + 12);
    expect(speed(b, 0, "paved")).toBeLessThan(speed(t, 0, "paved") * 1.02);
    expect(speed(b, 0, "gravel")).toBeGreaterThan(speed(t, 0, "gravel"));
  });
});

describe("where to sleep: a preference, with every night's options (D72)", () => {
  const bed = (id: string, kind: string, km: number, access = 300): Place =>
    ({ id, service: "accommodation", kind, name: id, access_at_m: km * 1000, access_m: access, counts: true, months: "o".repeat(12), detail: {} }) as unknown as Place;
  const withBeds = (beds: Place[]): PlanData => ({
    ...data(),
    full: { findings: [], places: beds, placesMissing: [], highlights: [], climbs: [], serviceTypes: [] },
  });

  it("lists every kind here, the rider's first, and up to 5 other options with one of each other kind", () => {
    const camp = makePlan(withBeds([]), inputs({ sleep: "camping" }));
    const at = camp.nights[0]!.stop.at_m / 1000;
    const beds = [
      bed("hotel-here", "hotel", at, 100),
      bed("camp-here", "campsite", at + 1, 400),
      ...[6, 7, 8, -9].map((k, i) => bed(`camp-${i}`, "campsite", at + k)),
      bed("hotel-near", "hotel", at + 6.5),
      bed("guest-back", "guest_house", at - 7),
      bed("hostel-far", "hostel", at + 9.5),
      bed("too-far", "hotel", at + 12),
    ];
    const p = makePlan(withBeds(beds), inputs({ sleep: "camping" }));
    const o = nightOptions(withBeds(beds), p, p.nights[0]!);
    expect(o.here.map((b) => b.id)).toEqual(["camp-here", "hotel-here"]); // a preference, never a filter
    expect(o.others.map((x) => x.place.id)).toEqual(["camp-0", "camp-1", "camp-2", "hotel-near", "guest-back"]);
    expect(o.more).toBe(2); // camp-3 and the hostel; the hotel 12 km on is beyond reach
    expect(o.others[4]!.km).toBeCloseTo(-7, 0);
    expect(o.wildCamp).toBe(true);
    expect(nightOptions(withBeds(beds), p, p.nights[0]!).others[0]!.stop?.id).toBe(`s${at + 10}`);
    const rooms = makePlan(withBeds(beds), inputs({ sleep: "rooms" }));
    expect(nightOptions(withBeds(beds), rooms, rooms.nights[0]!).wildCamp).toBe(false); // no tent, no camping
  });

  it("moves the night to a chosen option, and a wild camp settles a night for a rider with a tent", () => {
    const state: PlanState = { inputs: inputs(), choices: NO_CHOICES };
    const moved = applyAction(state, { type: "stay", night: 1, stop: "s130", place: "c9" }).choices;
    expect(moved.locked[1]).toBe("s130");
    expect(moved.beds[1]).toBe("c9");
    const wild = { ...NO_CHOICES, beds: { 0: WILD_CAMP } };
    const line = (sleep: "camping" | "rooms") => makePlan(withBeds([]), inputs({ sleep }), wild).items.find((i) => isNightLine(i) && i.id.startsWith("bed:0:"));
    expect(line("camping")?.settled).toBe("Wild camp");
    expect(line("rooms")?.settled).toBeUndefined();
  });

  it("says what the rider chose for each night in the day list, a rest day included, and nothing while nothing is (D95)", () => {
    const camp = inputs({ sleep: "camping", days: 4, restDays: 1, restAfter: [2] });
    const p0 = makePlan(withBeds([]), camp);
    const locked = Object.fromEntries(p0.nights.map((n) => [n.index, n.stop.id]));
    const full = withBeds([bed("Camping Eins", "campsite", p0.nights[0]!.stop.at_m / 1000), bed("Camping Zwei", "campsite", p0.nights[1]!.stop.at_m / 1000)]);
    const p = makePlan(full, camp, { ...NO_CHOICES, locked, beds: { 0: "Camping Eins", 1: "Camping Zwei" }, booked: [0, 2] });
    expect(p.days.map((d) => d.kind)).toEqual(["ride", "ride", "rest", "ride", "ride"]);
    const said = p.days.map((d) => {
      const n = nightOfDay(p, d);
      return n ? (nightChoice(full, n, p.choices, p.inputs.sleep)?.text ?? null) : null;
    });
    // A chosen place by name only, booked or not; Booked alone is the rider's own place; the last day has no night.
    expect(said).toEqual(["Camping Eins", "Camping Zwei", "Camping Zwei", "Own accommodation found", null]);
    // A campsite or a wild camp is a tent; anywhere else, a bed.
    expect(p.nights.map((n) => nightChoice(full, n, p.choices, p.inputs.sleep)?.camp)).toEqual([true, true, false]);
    const wild = { ...p.choices, beds: { 0: WILD_CAMP }, booked: [] };
    expect(nightChoice(full, p.nights[0]!, wild, "camping")).toEqual({ kind: "wild-camp", text: "Wild camp", camp: true });
    expect(nightChoice(full, p.nights[0]!, wild, "rooms")).toBeNull(); // no tent, no camping
    expect(nightChoice(full, p.nights[1]!, wild, "camping")).toBeNull(); // nothing chosen: the To do's job
    // A chosen place that no longer counts leaves Booked as the rider's own; one whose part didn't load isn't guessed at.
    const gone = withBeds([]);
    const unloaded: PlanData = { ...gone, full: { ...gone.full!, placesMissing: [{ fromM: 0, toM: 1e9 }] } };
    expect(nightChoice(gone, p.nights[0]!, p.choices, "camping")?.kind).toBe("own");
    expect(nightChoice(unloaded, p.nights[0]!, p.choices, "camping")).toBeNull();
  });
});

describe("rest days: placed where they help, moved as life happens (D74)", () => {
  it("places the rest days asked for, spaced, never after day 1 or the last day, each with its reason", () => {
    const p = makePlan(data({ lengthKm: 900 }), inputs({ toM: 900_000, days: 12, restDays: 2 }));
    expect(p.restAfter).toHaveLength(2);
    expect(p.restAfter.every((r) => r >= 2 && r <= 11)).toBe(true);
    expect(p.restAfter[1]! - p.restAfter[0]!).toBeGreaterThanOrEqual(3);
    const rests = p.days.filter((d) => d.kind === "rest");
    expect(rests).toHaveLength(2);
    expect(p.days).toHaveLength(14);
    expect(rests.every((d) => d.rest?.why.startsWith("Rest at Town ") && d.rest.own === false)).toBe(true);
    expect(p.brief.lines[0]!.answer).toContain("2 rest days, after riding days");
    expect(suggestedRestDays(12)).toBe(2);
    expect(suggestedRestDays(6)).toBe(0);
  });

  it("keeps the end date: a rest day takes a riding day away, and a move changes only dates", () => {
    const state: PlanState = { inputs: inputs({ days: 8, restDays: 1 }), choices: NO_CHOICES };
    const added = applyAction(state, { type: "rest", afterRide: 2, on: true, current: [5], night: 1, stop: "s120" });
    // The planner's rest day after day 5 stays the planner's (D83).
    expect(added.inputs).toMatchObject({ days: 7, restDays: 2, restAfter: [2] });
    expect(added.choices.locked[1]).toBe("s120");
    const removed = applyAction(added, { type: "rest", afterRide: 5, on: false, current: [2, 5] });
    expect(removed.inputs).toMatchObject({ days: 8, restDays: 1, restAfter: [2] });
    const moved = applyAction(state, { type: "rest-move", from: 5, to: 3, current: [5], nights: ["a", "b"] });
    expect(moved.inputs.restAfter).toEqual([3]);
    expect(moved.choices.nights).toEqual(["a", "b"]);
  });

  it("keeps the planner's rest days in their towns when something else changes (D83)", () => {
    const d = data({ lengthKm: 900 });
    const state: PlanState = { inputs: inputs({ toM: 900_000, days: 12, restDays: 2 }), choices: NO_CHOICES };
    const p = makePlan(d, state.inputs, state.choices);
    const towns = plannerRests(p).map((x) => x.stop);
    expect(towns).toHaveLength(2);
    // Another level, the night after day 1 moved: the rest days stay where they were.
    for (const action of [{ type: "set", inputs: { level: 4 } }, { type: "lock-night", night: 0, stop: p.nights[0]!.stop.id === "s70" ? "s80" : "s70" }] as PlanAction[]) {
      const next = applyAction(state, action, p);
      expect(next.choices.restStops).toEqual(towns);
      expect(plannerRests(makePlan(d, next.inputs, next.choices)).map((x) => x.stop)).toEqual(towns);
    }
    // Another stretch is another trip.
    expect(applyAction(state, { type: "set", inputs: { toM: 800_000 } }, p).choices.restStops).toBeUndefined();
  });

  it("leaves the other nights where they were when the rider moves one (D85)", () => {
    const d = data({ lengthKm: 900 });
    const state: PlanState = { inputs: inputs({ toM: 900_000, days: 12 }), choices: NO_CHOICES };
    const p = makePlan(d, state.inputs, state.choices);
    const ids = p.nights.map((n) => n.stop.id);
    const stopAt = (m: number) => p.candidates.find((c) => c.stop.at_m === m)!.stop.id;
    const at = p.nights[4]!.stop.at_m;
    // 10 km earlier: only the days either side of it change.
    const near = applyAction(state, { type: "lock-night", night: 4, stop: stopAt(at - 10_000) }, p);
    expect(near.choices.keepNights).toEqual(ids);
    expect(makePlan(d, near.inputs, near.choices).nights.map((n) => n.stop.id)).toEqual(ids.map((id, k) => (k === 4 ? stopAt(at - 10_000) : id)));
    // 60 km earlier would make the next day beyond the level: the days are planned again around it.
    const far = applyAction(state, { type: "lock-night", night: 4, stop: stopAt(at - 60_000) }, p);
    const q = makePlan(d, far.inputs, far.choices);
    expect(q.nights[4]!.stop.id).toBe(stopAt(at - 60_000));
    expect(q.nights.map((n) => n.stop.id).filter((id, k) => k !== 4 && id !== ids[k]).length).toBeGreaterThan(0);
    // Anything else plans the days afresh.
    expect(applyAction(near, { type: "set", inputs: { level: 4 } }, makePlan(d, near.inputs, near.choices)).choices.keepNights).toBeUndefined();
  });

  it("lets a rest day the rider places take the place of the planner's nearby (D83)", () => {
    const state: PlanState = { inputs: inputs({ days: 8, restDays: 1 }), choices: NO_CHOICES };
    // Within 2 riding days: the planner's gives way, so the count and the end date hold.
    expect(applyAction(state, { type: "rest", afterRide: 4, on: true, current: [5] }).inputs).toMatchObject({ days: 8, restDays: 1, restAfter: [4] });
    expect(applyAction(state, { type: "rest-in", night: 2, stop: "s90", add: true, current: [5], days: 2 }).inputs).toMatchObject({ days: 7, restDays: 2, restAfter: [3], restLength: { 3: 2 } });
    // Further away: one more, as before.
    expect(applyAction(state, { type: "rest", afterRide: 2, on: true, current: [5] }).inputs).toMatchObject({ days: 7, restDays: 2, restAfter: [2] });
  });

  it("puts a booking back on the to-do when its night moves to another date", () => {
    const p0 = makePlan(data(), inputs({ restAfter: [3] }));
    const n1 = p0.nights[1]!;
    const choices = { ...NO_CHOICES, booked: [1], locked: { 1: n1.stop.id }, bookedOn: { 1: n1.date } };
    const line = (p: ReturnType<typeof makePlan>) => p.items.find((i) => isNightLine(i) && i.id.startsWith("bed:1:"))!;
    expect(line(makePlan(data(), inputs({ restAfter: [3] }), choices)).settled).toBe("Booked");
    const p1 = makePlan(data(), inputs({ restAfter: [1] }), choices);
    expect(line(p1).settled).toBeUndefined();
    expect(line(p1).why).toMatch(/^Your booking was for .+; this night is now .+: change it with them\.$/);
  });
});

describe("what riders are told (D75)", () => {
  it("adds a riding day from a rest day when there is one, else a day to the trip; one fewer becomes a rest day", () => {
    const at = (restDays: number) => ({ inputs: inputs({ days: 10, restDays }), choices: NO_CHOICES }) as PlanState;
    expect(applyAction(at(2), { type: "ride-days", days: 11 }).inputs).toMatchObject({ days: 11, restDays: 1 });
    expect(applyAction(at(0), { type: "ride-days", days: 11 }).inputs).toMatchObject({ days: 11, restDays: 0 });
    expect(applyAction(at(1), { type: "ride-days", days: 9 }).inputs).toMatchObject({ days: 9, restDays: 2 });
  });

  it("says nothing about more days when every day is within the rider's level, and moves data gaps to the note", () => {
    const easy = makePlan(data(), inputs({ days: 6 }));
    expect(easy.days.every((d) => d.effort !== "beyond")).toBe(true);
    expect(easy.offers).toEqual([]);
    const gap = makePlan(data({ gapAtKm: 155 }), inputs());
    expect(gap.items.some((i) => i.id === "gap:155000" && i.kind === "headsup")).toBe(false);
    expect(gap.brief.confidence.some((c) => /the route has a 20 km gap at km \d+, counted as ridden/.test(c))).toBe(true);
    expect(gap.brief.lines.map((l) => l.question)).toContain("What should I look out for?");
  });
});

describe("places without a name", () => {
  it("are never shown as Unnamed: what they are and where, and only when there's a way to reach them", () => {
    expect(placeTitle({ name: null, kind: "hotel", detail: { stars: 2 } }, "Santomera")).toBe("2★ hotel near Santomera");
    expect(placeTitle({ name: null, kind: "guest_house", detail: {} })).toBe("Guest house");
    expect(placeTitle({ name: "Hotel Santos", kind: "hotel", detail: {} }, "Santomera")).toBe("Hotel Santos");
    expect(listable({ name: null, detail: { phone: "+34 968 850022" } })).toBe(true);
    expect(listable({ name: null, detail: {} })).toBe(false);
  });
});

describe("Dream and Plan agree (2026-10-23)", () => {
  const daily = (n: number, from: number, to: number, start: string, end: string): DailySection => ({
    id: `d${n}`,
    number: n,
    title: `${start} – ${end}`,
    start_name: start,
    end_name: end,
    from_m: from,
    to_m: to,
    length_m: to - from,
    status: { development: "developed", signage: "signed", label: "" },
    reversed_in_source: false,
    point_count: 2,
    start: [0, LAT],
    end: [0, LAT],
  });

  it("names the trip's ends by the daily sections, as Dream names the stretch, either way round", () => {
    const d = { ...data(), daily: [daily(1, 0, 150_000, "Alpha", "Bravo"), daily(2, 150_000, 300_000, "Bravo Sud", "Charlie")] };
    expect(makePlan(d, inputs({ fromM: 150_000 })).brief.title).toBe("Bravo Sud → Charlie");
    expect(makePlan(d, inputs({ toM: 150_000, days: 3 })).brief.title).toBe("Alpha → Bravo");
    expect(makePlan(d, inputs({ fromM: 150_000, direction: "reverse", days: 3 })).brief.title).toBe("Charlie → Bravo Sud");
    // Not at a section's end: the nearest named stop, as before.
    expect(makePlan(d, inputs({ fromM: 60_000 })).days[0]!.startName).toBe("Town 60");
  });

  it("suggests rest days as Dream splits the days at its default pace", () => {
    expect(ridingDays(7, "steady")).toBe(6);
    expect(suggestedRest(7)).toBe(1);
    expect(suggestedRest(14)).toBe(2);
    expect(suggestedRest(6)).toBe(0);
    // The rider's file sets the riding days (D70): by those.
    expect(suggestedRest(13, 11)).toBe(1);
  });
});

describe("the usual weather, one wording everywhere (D77)", () => {
  it("says night lows to day highs, how often it rains and the wind along the way", () => {
    const d = data();
    const p = makePlan(d, inputs({ restAfter: [2] }));
    const like = p.brief.lines.find((l) => l.topic === "like")!.answer;
    expect(like.startsWith("In October: typically 12–21 °C, rain 1 day in 5, little wind along the way.")).toBe(true);
    expect(dayWeather(d, p.days[0]!)).toBe("Typically 12–21 °C, rain 1 day in 5, little wind along the way.");
    // A rest day stays in town: no wind along the way.
    expect(dayWeather(d, p.days.find((x) => x.kind === "rest")!)).toBe("Typically 12–21 °C, rain 1 day in 5.");
    expect(usualWeather([], 9)).toBeNull();
  });
});

describe("second thoughts: a question about an unusual choice, right after it (D77)", () => {
  const d = data({ lengthKm: 900 });
  const at = (over: Partial<PlanInputs>, choices = NO_CHOICES) => makePlan(d, inputs({ toM: 900_000, days: 12, ...over }), choices);

  it("asks about two rest days close together, offering to space them, and only when the change brought it up", () => {
    const before = at({ restAfter: [4] });
    const after = at({ restAfter: [4, 5] });
    const [t, ...more] = secondThoughts(d, before, after);
    expect(more).toEqual([]);
    expect(t!.question).toBe("Two rest days close together?");
    expect(t!.why).toMatch(/^Only 1 riding day between your rest days in Town \d+ and Town \d+\. /);
    expect(t!.options).toHaveLength(1);
    expect(t!.options[0]!.label).toMatch(/^Rest in Town \d+ instead, after day \d+$/);
    expect(t!.keep).toBe("Keep both");
    // The option spaces them; the plan it makes asks nothing more.
    const moved = applyAction({ inputs: after.inputs, choices: after.choices }, t!.options[0]!.action);
    expect(moved.inputs.restAfter).toEqual([4, 7]);
    expect(secondThoughts(d, after, makePlan(d, moved.inputs, moved.choices))).toEqual([]);
    // Already so before the change: nothing new to ask. Dismissed ("Keep both"): never again.
    expect(secondThoughts(d, after, at({ restAfter: [4, 5], startMinutes: 8 * 60 }))).toEqual([]);
    expect(secondThoughts(d, before, at({ restAfter: [4, 5] }, { ...NO_CHOICES, dismissed: [t!.id] }))).toEqual([]);
  });

  it("asks about a rest day straight after day 1, and never about the planner's own rest days", () => {
    const [t] = secondThoughts(d, at({}), at({ restAfter: [1] }));
    expect(t!.question).toBe("A rest day straight after day 1?");
    expect(applyAction({ inputs: inputs({ restAfter: [1] }), choices: NO_CHOICES }, t!.options[0]!.action).inputs.restAfter).toEqual([2]);
    expect(secondThoughts(d, at({}), at({ restDays: 2 }))).toEqual([]);
  });

  it("asks about a rest day at a spot with nothing there, offering a better town nearby", () => {
    const stops = Array.from({ length: 89 }, (_, i) => stop((i + 1) * 10, (i + 1) * 10 === 230 ? { name: null } : {}));
    const sparse = data({ lengthKm: 900, stops });
    const plain = makePlan(sparse, inputs({ toM: 900_000, days: 12 }));
    const night = plain.nights.find((n) => n.stop.at_m === 230_000) ?? plain.nights[2]!;
    const locked = { ...NO_CHOICES, locked: { [night.index]: "s230" } };
    const before = makePlan(sparse, inputs({ toM: 900_000, days: 12 }), locked);
    const after = makePlan(sparse, inputs({ toM: 900_000, days: 12, restAfter: [night.afterRide] }), locked);
    const t = secondThoughts(sparse, before, after).find((x) => x.id.startsWith("thought:place:"));
    // A spot with no name is named by where it is (here the fixture has no "near"); real stops say "12 km past Tulameen".
    expect(t!.question).toBe("A rest day near km 230?");
    expect(t!.why).toBe("It's a spot between towns, with nothing we know of for a day off.");
    expect(t!.options[0]!.label).toMatch(/^Rest in Town \d+ instead, after day \d+$/);
  });
});

describe("trains are the rider's choice (D79)", () => {
  it("leaves getting to the start and home out when the rider doesn't want it, and keeps it for plans saved before", () => {
    const d = data();
    const travel = (p: ReturnType<typeof makePlan>) => p.items.filter((i) => i.id.startsWith("travel:"));
    const off = makePlan(d, inputs({ travel: false }));
    expect(travel(off)).toEqual([]);
    expect(off.brief.lines.find((l) => l.topic === "prepare")!.answer).not.toMatch(/train/);
    // Unset: a plan saved before the choice existed, as it was.
    expect(travel(makePlan(d, inputs()))).toHaveLength(2);
    expect(travel(makePlan(d, inputs({ travel: true })))).toHaveLength(2);
    const lines = planChanges(makePlan(d, inputs()), off).lines;
    expect(lines).toContain("Getting to the start and home is left out");
    expect(planChanges(off, makePlan(d, inputs({ travel: false, bailouts: true }))).lines).toContain("Each day's stations for going home early are shown");
    const doc = parseDocument(JSON.parse(JSON.stringify(toDocument(off))));
    expect(typeof doc === "string" ? doc : doc.inputs.travel).toBe(false);
  });
});

describe("the screen's ways in, shared with the assistant (D77)", () => {
  it("take rest days from the total, and keep them when the total changes, as the questions always did", () => {
    expect(daysAnswer(inputs({ days: 12, restDays: 2 }), 0)).toEqual({ own: false, rest: 2, riding: 12, total: 14 });
    expect(withRestDays(inputs({ days: 12, restDays: 2 }), 3, 0)).toMatchObject({ days: 11, restDays: 3 });
    expect(withTotalDays(inputs({ days: 12, restDays: 2 }), 10, 0).days).toBe(8);
    // A file that marks nights sets the riding days (D70): rest days add to them.
    expect(daysAnswer(inputs({ days: 5 }), 9)).toEqual({ own: true, rest: 0, riding: 10, total: 10 });
    expect(withRestDays(inputs({ days: 5, restAfter: [3, 6] }), 1, 9)).toMatchObject({ days: 5, restDays: 1, restAfter: [3] });
  });

  it("build the day card's and the questions' actions", () => {
    const p = makePlan(data({ lengthKm: 900 }), inputs({ toM: 900_000, days: 12 }));
    expect(restAfterAction(p, 4, true)).toEqual({ type: "rest", afterRide: 4, on: true, current: p.restAfter, night: 3, stop: p.nights[3]!.stop.id });
    expect(restMoveAction(p, 4, 7)).toMatchObject({ type: "rest-move", from: 4, to: 7, nights: p.nights.map((n) => n.stop.id) });
    const target = p.nights[5]!.stop;
    expect(restInAction(p, target)).toEqual({ type: "rest-in", night: 5, stop: target.id, add: true, current: p.restAfter });
    expect(bookedAction(p, 2, true)).toEqual({ type: "booked", night: 2, stop: p.nights[2]!.stop.id, on: true, date: p.nights[2]!.date });
  });
});

describe("a longer stay: several rest days in one town (D80)", () => {
  it("rests 2 or 3 days in a row there, taking them from the total, booked for all its nights", () => {
    const d = data({ lengthKm: 900 });
    const base = inputs({ toM: 900_000, days: 12 });
    const p = makePlan(d, base);
    const stop = p.nights[4]!.stop;
    const state = applyAction({ inputs: base, choices: NO_CHOICES }, restInAction(p, stop, 2)!);
    expect(state.inputs).toMatchObject({ days: 10, restDays: 2, restAfter: [5], restLength: { 5: 2 } });
    const q = makePlan(d, state.inputs, state.choices);
    expect(q.days).toHaveLength(12);
    const rests = q.days.filter((x) => x.kind === "rest");
    expect(rests.map((x) => x.endName)).toEqual([stopName(stop), stopName(stop)]);
    expect(rests[1]!.date).toBe(addDays(rests[0]!.date, 1));
    expect(q.items.find((i) => i.id.startsWith("bed:4:"))!.title).toMatch(/, 3 nights$/);
    expect(nightStay(q.nights[4]!, q.restAfter, q.inputs)).toEqual({ checkIn: q.nights[4]!.date, checkOut: addDays(q.nights[4]!.date, 3) });
    expect(q.brief.lines[0]!.answer).toContain("2 rest days in a row, after riding day 5.");

    // Another day, then one fewer: the end date holds.
    const three = applyAction(state, restLengthAction(q, 5, 3));
    expect(three.inputs).toMatchObject({ days: 9, restDays: 3, restLength: { 5: 3 } });
    const r3 = makePlan(d, three.inputs, three.choices);
    expect(planChanges(q, r3).lines).toContain(`3 rest days in a row at ${stopName(stop)} (was 2)`);
    expect(r3.days).toHaveLength(12);
    const two = applyAction(three, restLengthAction(r3, 5, 2));
    expect(two.inputs).toMatchObject({ days: 10, restDays: 2, restLength: { 5: 2 } });
    // Removing it gives all its days back.
    expect(applyAction(state, restAfterAction(q, 5, false)).inputs).toMatchObject({ days: 12, restDays: 0, restAfter: [], restLength: {} });
    // The count of rest days and trimming them keep the longer stay's days.
    expect(daysAnswer(state.inputs, 0)).toMatchObject({ rest: 2, riding: 10, total: 12 });
    expect(withRestDays(three.inputs, 2, 0)).toMatchObject({ restDays: 2, restAfter: [5], restLength: { 5: 2 } });
  });
});

describe("a plan on a newer audit of its route (D111)", () => {
  // The old audit's stops every 10 km, ids by km as before D111; the new audit's by town, one town gone, two moved.
  const oldStops = Array.from({ length: 29 }, (_, i) => stop((i + 1) * 10, { id: `stop-${(i + 1) * 100}` }));
  const newStops = oldStops
    .filter((s) => s.name !== "Town 140")
    .map((s) => ({ ...s, id: `stop-town-${s.at_m / 1000}`, at_m: s.name === "Town 70" ? s.at_m + 4000 : s.at_m }));
  const before = makePlan(data({ stops: oldStops }), inputs());
  const after = data({ stops: newStops });
  // As a saved plan holds them: its nights by id.
  const saved = { ...before.choices, nights: before.nights.map((n) => n.stop.id) };

  it("keeps each night at its town, by name near where it was, and plans the others again", () => {
    const nights = before.nights.map((n) => n.stop.name);
    expect(nights).toContain("Town 140"); // the town that's gone holds a night
    expect(nights).toContain("Town 70"); // and the one that moved
    const { choices, kept, planned } = carryChoices(saved, before.inputs, after, oldStops);
    const p = makePlan(after, before.inputs, choices);
    expect(p.nights.length).toBe(before.nights.length);
    for (const k of kept) expect(p.nights[k]!.stop.name).toBe(nights[k]);
    // A town gone from the new audit is the only night planned again.
    expect(planned.map((k) => nights[k])).toEqual(nights.filter((n) => n === "Town 140"));
    expect(Object.keys(choices.locked)).toEqual([]); // nothing the rider locked, nothing locked now
  });

  it("finds the town of an older plan's km id without the old audit", () => {
    expect(carryStop("stop-700", newStops, null)).toBe(null); // km 70: Town 70 moved 4 km, beyond 3 km
    expect(carryStop("stop-500", newStops, null)).toBe("stop-town-50");
    expect(carryStop("stop-town-50", newStops, null)).toBe("stop-town-50");
    // With the old audit it goes by name: Town 70, 4 km on, is still Town 70.
    expect(carryStop("stop-700", newStops, oldStops)).toBe("stop-town-70");
  });
});

describe("the day's big climb, a day's own part of it (D75, D82)", () => {
  // 2% from km 30 to km 90 (+1,200 m) of a 300 km route, flat either side; mirrored for riding in reverse.
  const climbing = (direction: "forward" | "reverse"): PlanData => {
    const base = data();
    const n = 3000;
    const rise = (m: number) => Math.min(Math.max(m - 30_000, 0), 60_000) * 0.02;
    const ele = Array.from({ length: n + 1 }, (_, i) => 100 + (direction === "forward" ? rise(i * 100) : 1200 - rise(i * 100)));
    const climb: Climb = { from_m: 30_000, to_m: 90_000, length_m: 60_000, gain_m: 1200, avg_grade: 2, max_grade_500m: 2.4, top_m: 1300, fiets: 2.7, direction };
    return {
      ...base,
      effort: { ...base.effort, parts: [{ from_m: 0, to_m: 300_000, ele, surface: "c".repeat(n), up: null, down: null }] },
      full: { findings: [], places: [], placesMissing: [], highlights: [], climbs: [climb], serviceTypes: [] },
    };
  };

  it("gives each day its own part of a climb across a night stop, and says where the rest of it is", () => {
    const p = makePlan(climbing("forward"), inputs());
    const rides = p.days.filter((d) => d.kind === "ride");
    const cut = rides.find((d) => d.fromM < 30_000 + 20_000 && d.toM > 30_000 && d.toM < 90_000)!;
    const next = rides[rides.indexOf(cut) + 1]!;
    expect(next.toM).toBeGreaterThanOrEqual(90_000); // the climb ends on the next day: two parts
    const card = (n: number) => p.items.find((i) => i.id === `climb:${n}`);
    const first = card(cut.number)!;
    const upFirst = Math.round((cut.toM - 30_000) * 0.02);
    expect(first.fromM).toBe(30_000);
    expect(first.toM).toBeCloseTo(cut.toM, 0);
    expect(first.title).toMatch(/^The day's big climb: [\d.]+ km at 2\.0% from km \d+, to the day's end at \d+ m$/);
    expect(first.title.endsWith(`to the day's end at ${100 + upFirst} m`)).toBe(true);
    expect(first.why).toBe(`${upFirst} m up today, the first part of a 60 km climb that goes on past ${cut.endName} to 1300 m; steepest 500 m 2%.`);
    const rest = card(next.number)!;
    expect(rest.title).toMatch(/^The day's big climb: [\d.]+ km at 2\.0% from km 0, to 1300 m$/);
    expect(rest.why).toBe(`${1200 - upFirst} m up today, the rest of a 60 km climb that starts before ${next.startName}; steepest 500 m 2%.`);
  });

  it("leaves a whole climb as it was, and counts only the day's part against the level", () => {
    const base = climbing("forward");
    const short: Climb = { from_m: 30_000, to_m: 50_000, length_m: 20_000, gain_m: 400, avg_grade: 2, max_grade_500m: 2.4, top_m: 500, fiets: 0.8, direction: "forward" };
    const whole = makePlan({ ...base, full: { ...base.full!, climbs: [short] } }, inputs());
    const day = whole.days.find((d) => d.fromM <= 30_000 && d.toM >= 50_000)!;
    expect(whole.items.find((i) => i.id === `climb:${day.number}`)?.why).toBe("400 m up; steepest 500 m 2%.");
    // Under 400 m of the climb on a day isn't that day's big climb at level 3.
    const p = makePlan(base, inputs());
    for (const d of p.days.filter((x) => x.kind === "ride")) {
      const lo = Math.max(d.fromM, 30_000);
      const hi = Math.min(d.toM, 90_000);
      expect(p.items.some((i) => i.id === `climb:${d.number}`)).toBe(hi > lo && (hi - lo) * 0.02 >= 400);
    }
  });

  it("works the same riding the route in reverse", () => {
    const p = makePlan(climbing("reverse"), inputs({ fromM: 0, toM: 300_000, direction: "reverse" }));
    const cards = p.items.filter((i) => i.id.startsWith("climb:"));
    expect(cards.length).toBeGreaterThan(0);
    const ups = cards.map((i) => Number(/^(\d+) m up/.exec(i.why)![1]));
    expect(ups.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1200);
    expect(cards.at(-1)!.title).toMatch(/to 1300 m$/);
  });
});

describe("where a trip starts and ends (D104)", () => {
  it("lists the stage towns and the towns with beds in route order, a stop by a stage town's name folded into it", () => {
    const d = data({
      stops: [
        stop(2, { id: "athina", name: "Αθήνα", name_en: "Athens" }),
        stop(50),
        stop(60, { id: "korinthos", name: "Κόρινθος", name_en: "Corinth" }),
      ],
    });
    d.daily = [
      { number: 1, start_name: "Athens", end_name: "Mid", from_m: 0, to_m: 100_000 } as DailySection,
      { number: 2, start_name: "Mid", end_name: "End", from_m: 100_000, to_m: 300_000 } as DailySection,
    ];
    const towns = planTowns(d);
    expect(towns.map((t) => [t.name, t.alt, t.m, t.station])).toEqual([
      ["Athens", "Αθήνα", 0, null],
      ["Town 50", null, 50_000, "Gare 50"],
      ["Κόρινθος", "Corinth", 60_000, "Gare 50"], // the station is within 10 km
      ["Mid", null, 100_000, null],
      ["End", null, 300_000, null],
    ]);
  });

  it("rides from the start to the end, whichever way along the route", () => {
    const i = withEnds(inputs(), 200_000, 50_000);
    expect([i.fromM, i.toM, i.direction]).toEqual([50_000, 200_000, "reverse"]);
    expect([startOf(i), endOf(i)]).toEqual([200_000, 50_000]);
  });

  it("offers a town with a station when the start or end has none, and moves the end there", () => {
    const d = data();
    const p = makePlan(d, inputs({ fromM: 35_000, toM: 280_000, travel: true }));
    const start = p.items.find((i) => i.id === "travel-town:start")!;
    expect(start.options!.map((o) => [o.id, o.label, o.effect])).toEqual([
      ["start-at:40000", "Start in Town 40", "day 1 5 km shorter"], // Gare 50 is 10 km from it
      ["keep", "Keep it", "start in Town 30"],
    ]);
    const end = p.items.find((i) => i.id === "travel-town:end")!;
    expect(end.options!.map((o) => o.id)).toEqual(["end-at:260000", "keep"]); // Gare 250 is 10 km from it
    expect(end.options![0]!.effect).toBe("the last day 20 km shorter");
    const out = optionOutcome(end, "end-at:260000");
    expect(out).toEqual({ action: { type: "ends", end: 260_000 } });
    const next = applyAction({ inputs: p.inputs, choices: NO_CHOICES }, (out as { action: PlanAction }).action);
    expect([next.inputs.fromM, next.inputs.toM, next.inputs.direction]).toEqual([35_000, 260_000, "forward"]);
    // Not when the rider leaves getting there and home out of the plan (D79).
    expect(makePlan(d, inputs({ fromM: 35_000, toM: 280_000, travel: false })).items.some((i) => i.id.startsWith("travel-town:"))).toBe(false);
  });

  it("asks once about more riding days when a longer stretch makes days harder than the level", () => {
    const d = data({ lengthKm: 420 });
    const before = makePlan(d, inputs({ toM: 200_000, days: 4 }));
    const after = makePlan(d, inputs({ toM: 400_000, days: 4 }));
    const t = secondThoughts(d, before, after).find((x) => x.id.startsWith("thought:days:"))!;
    const days = (t.options[0]!.action as { inputs: { days: number } }).inputs.days;
    const within = (n: number) => makePlan(d, inputs({ toM: 400_000, days: n })).days.every((x) => x.effort === "within");
    expect(within(days)).toBe(true);
    expect(within(days - 1)).toBe(false);
    expect(t.keep).toBe("Keep 4 riding days");
    // Not when the start and end stay where they were.
    expect(secondThoughts(d, after, after).some((x) => x.id.startsWith("thought:days:"))).toBe(false);
  });
});
