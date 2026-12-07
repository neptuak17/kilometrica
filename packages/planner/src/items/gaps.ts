/**
 * Gaps in the route (D47, D50): a day's ferries, published public-transport links, and unfilled gaps, which count as
 * ridden and are the rider's to cross.
 */
import type { PlanCore } from "../plan";
import { day as dayText, km } from "../text";
import { type Add, dayKm } from "./shared";

export function gapItems(core: PlanCore, add: Add) {
  for (const d of core.days.filter((x) => x.kind === "ride")) {
    // A day's ferries are one line, ticked once (the Dutch delta has four in a day); the id names its ferries, so a
    // tick stays with them.
    const ferries = d.gaps.filter((g) => g.type === "ferry");
    if (ferries.length) {
      const at = ferries.map((g) => Math.round(dayKm(core, d, g.atM)));
      const lens = ferries.map((g) => g.km);
      const one = ferries.length === 1;
      const kms = at.length > 1 ? `${at.slice(0, -1).join(", ")} and ${at[at.length - 1]}` : `${at[0]}`;
      const ids = ferries.map((g) => Math.round(g.atM)).join("+");
      const where = one
        ? `A ${km(lens[0]!)} km crossing at km ${kms} of the day`
        : `Crossings at km ${kms} of the day (${km(Math.min(...lens))} to ${km(Math.max(...lens))} km)`;
      // Whether it sails that day is for before the trip; its times can wait for the road (D112).
      add({
        id: `ferry:${ids}`,
        kind: "todo",
        day: d.number,
        fromM: ferries[0]!.atM,
        toM: ferries[ferries.length - 1]!.atM,
        title: one ? `Ferry on day ${d.number}: check it sails on ${dayText(d.date)}` : `${ferries.length} ferries on day ${d.number}: check they sail on ${dayText(d.date)}`,
        short: one ? "Ferry: check it sails" : `${ferries.length} ferries: check they sail`,
        why: `${where}. Some ferries sail only in season, or not every day.`,
        rank: 38,
        topic: "prepare",
        evidence: { source: "OSM ferry route (effort.json gaps)" },
        handoffs: [],
      });
      add({
        id: `ferry-times:${ids}`,
        kind: "todo",
        day: d.number,
        fromM: ferries[0]!.atM,
        toM: ferries[ferries.length - 1]!.atM,
        title: one ? `Ferry on day ${d.number}: check the sailing times` : `${ferries.length} ferries on day ${d.number}: check the sailing times`,
        short: "Ferry: check times",
        why: `${where}; we have no timetables, so ${one ? "it isn't" : "they aren't"} timed.`,
        rank: 37,
        topic: "prepare",
        evidence: { source: "OSM ferry route (effort.json gaps)" },
        handoffs: [],
        when: "way",
      });
    }
    for (const g of d.gaps) {
      const at = Math.round(dayKm(core, d, g.atM));
      if (g.type === "ferry") {
        continue;
      } else if (g.type === "public_transport") {
        add({
          id: `transport:${Math.round(g.atM)}`,
          kind: "todo",
          day: d.number,
          fromM: g.atM,
          toM: g.atM,
          title: `Public-transport link on day ${d.number}: check times and bike rules`,
          short: "Transport link",
          why: `The network advises public transport across ${km(g.km)} km at km ${at} of the day.`,
          rank: 38,
          topic: "prepare",
          evidence: { source: "network's published advice" },
          handoffs: [],
          when: "way",
        });
      } else if (g.type === "missing" || g.type === "unclassified") {
        add({
          id: `gap:${Math.round(g.atM)}`,
          kind: "note",
          day: d.number,
          fromM: g.atM,
          toM: g.atM,
          title: `the route has a ${km(g.km)} km gap at km ${at}, counted as ridden: draw your own line across it in your route tool`,
          short: `Route gap ${km(g.km)} km`,
          why: `At km ${at} of the day the official track stops: no track, ferry or published link. Draw your own line across it in your route tool.`,
          rank: 52,
          topic: "risk",
          evidence: { source: "effort.json gaps (D50)" },
          handoffs: [],
        });
      }
    }
  }
}
