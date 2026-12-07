/**
 * The plan document (11.6, `schemas/plan-v0.schema.json`): what a plan is, kept on the rider's device and carried by
 * share links and files. It holds the route and audit run it was made on, the rider's inputs, the nights and the
 * rider's choices; everything else is recomputed from the bundle.
 *
 * **The promise, from launch (D112):** every later version of the website and the app reads every version of the
 * document since launch (version 0). A new version only adds fields, never renames one or changes what it means: when a
 * field is added, `DOCUMENT_VERSION` goes up and `parseDocument` still reads the older versions, a missing field taking
 * its default. A reader meeting a newer version than its own asks to be updated rather than guessing, since it would
 * drop the fields it doesn't know. A rider's position or track never goes into a plan.
 *
 * `id` is the plan's identity: kept when a plan is kept from a link, so a plan sent to the phone and back is the same
 * plan (D112). `updated` is when the plan last changed, not when it was last opened.
 */
import type { PlanResult } from "./plan";
import type { PlanChoices, PlanInputs, RouteRef } from "./types";

export const DOCUMENT_KIND = "kilometrica-plan";
/** Version 0 is the launch version (D112). */
export const DOCUMENT_VERSION = 0;

export interface PlanDocument {
  kind: typeof DOCUMENT_KIND;
  version: typeof DOCUMENT_VERSION;
  id: string;
  name: string;
  created: string;
  updated: string;
  /** The route and the audit run the plan was made on (bundles are immutable, principle 7). */
  route: RouteRef;
  inputs: PlanInputs;
  /** Stop id per night, in order. */
  nights: string[];
  choices: Omit<PlanChoices, "nights">;
  notes: string;
}

export function newId(): string {
  let s = "";
  for (let i = 0; i < 10; i++) s += Math.floor(Math.random() * 36).toString(36);
  return s;
}

export function toDocument(
  plan: PlanResult,
  meta: { id?: string; name?: string; created?: string; updated?: string; notes?: string } = {},
): PlanDocument {
  const now = new Date().toISOString();
  const { nights: _nights, ...choices } = plan.choices;
  return {
    kind: DOCUMENT_KIND,
    version: DOCUMENT_VERSION,
    id: meta.id ?? newId(),
    name: meta.name ?? plan.brief.title,
    created: meta.created ?? now,
    updated: meta.updated ?? now,
    route: plan.route,
    inputs: plan.inputs,
    nights: plan.nights.map((n) => n.stop.id),
    choices,
    notes: meta.notes ?? "",
  };
}

export function choicesOf(doc: PlanDocument): PlanChoices {
  return { ...doc.choices, nights: doc.nights };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Checks a document read from a link or file; returns it, or what is wrong. */
export function parseDocument(raw: unknown): PlanDocument | string {
  if (!isObj(raw) || raw.kind !== DOCUMENT_KIND) return "not a Kilometrica plan";
  if (!Number.isInteger(raw.version) || (raw.version as number) < 0) return `unsupported plan version ${String(raw.version)}`;
  if ((raw.version as number) > DOCUMENT_VERSION) return "it comes from a newer version of Kilometrica, so reload the page or update the app";
  const r = raw.route;
  if (!isObj(r) || !isStr(r.network) || !isStr(r.ref) || !isStr(r.runId)) return "the plan has no route";
  const i = raw.inputs;
  if (!isObj(i) || !isNum(i.fromM) || !isNum(i.toM) || !isStr(i.startDate) || !isNum(i.days) || !isNum(i.level)) {
    return "the plan's inputs are incomplete";
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.startDate)) return "the plan's start date is invalid";
  if (!Array.isArray(raw.nights) || !raw.nights.every(isStr)) return "the plan's nights are invalid";
  const c = raw.choices;
  if (!isObj(c)) return "the plan's choices are missing";
  return {
    kind: DOCUMENT_KIND,
    version: DOCUMENT_VERSION,
    id: isStr(raw.id) ? raw.id : newId(),
    name: isStr(raw.name) ? raw.name : "Plan",
    created: isStr(raw.created) ? raw.created : new Date().toISOString(),
    updated: isStr(raw.updated) ? raw.updated : new Date().toISOString(),
    route: { network: r.network, ref: r.ref, runId: r.runId, name: isStr(r.name) ? r.name : r.ref },
    inputs: {
      fromM: i.fromM,
      toM: i.toM,
      direction: i.direction === "reverse" ? "reverse" : "forward",
      startDate: i.startDate,
      days: Math.max(1, Math.round(i.days)),
      level: Math.min(5, Math.max(1, Math.round(i.level))),
      bike: (["road", "touring", "gravel", "ebike", "bikepacking"] as const).find((b) => b === i.bike) ?? "touring",
      sleep: (["camping", "rooms", "mix"] as const).find((s) => s === i.sleep) ?? "mix",
      startMinutes: isNum(i.startMinutes) ? i.startMinutes : 9 * 60,
      stopStyle: (["short", "normal", "long"] as const).find((s) => s === i.stopStyle) ?? "normal",
      restAfter: Array.isArray(i.restAfter) ? i.restAfter.filter(isNum) : [],
      avoidGravel: i.avoidGravel === true,
      avoidBusy: i.avoidBusy === true,
      ...(i.stops === "own" || i.stops === "ours" ? { stops: i.stops } : {}),
      ...(isNum(i.restDays) ? { restDays: Math.max(0, Math.round(i.restDays)) } : {}),
      ...(isObj(i.restLength) ? { restLength: Object.fromEntries(Object.entries(i.restLength).filter(([, v]) => isNum(v))) as Record<number, number> } : {}),
      ...(i.bailouts === true ? { bailouts: true } : {}),
      ...(typeof i.travel === "boolean" ? { travel: i.travel } : {}),
    },
    nights: raw.nights,
    choices: {
      locked: isObj(c.locked) ? (Object.fromEntries(Object.entries(c.locked).filter(([, v]) => isStr(v))) as Record<number, string>) : {},
      beds: isObj(c.beds) ? (Object.fromEntries(Object.entries(c.beds).filter(([, v]) => isStr(v))) as Record<number, string>) : {},
      booked: Array.isArray(c.booked) ? c.booked.filter(isNum) : [],
      ...(isObj(c.bookedOn) ? { bookedOn: Object.fromEntries(Object.entries(c.bookedOn).filter(([, v]) => isStr(v))) as Record<number, string> } : {}),
      done: Array.isArray(c.done) ? c.done.filter(isStr) : [],
      dismissed: Array.isArray(c.dismissed) ? c.dismissed.filter(isStr) : [],
    },
    notes: isStr(raw.notes) ? raw.notes : "",
  };
}
