/**
 * Links made at launch open forever (D112). These fragments were made with link format 1 and plan document version 0
 * on 2026-12-07. Never edit or delete them: if a change breaks one, the change is wrong, not the link. When the link
 * format or the document grows, add new links here beside these.
 */
import { describe, expect, it } from "vitest";
import { readFragment } from "./share";

const PLAN_V0 =
  "p1=hVPBattAEP0VMWdt0cqyZOvmklB6MIU25BATylha2YtXu-ruyokxgZ4Kvba3XvoP_YX-Sb6gn9DZdZL2EAgIpJ1582bmvdURdlK3UNNLmV54Kxtkg0INKeyFddJoqLMUZMRUn_J-flt4pKzGXlBssWlFcv_lW7KwSjiKN1agFwGeZ3nJeM6y6oJndRaeV1mWXRFoHNpnQLye_A-yZvTU4gha-Btjd4QWozV7oUzIio4C55ez8D3qt49knHOiKotZNr36iOtZMS-n66b8N_E5cVwSRzJL7j9_T5ailV5Yi1qgTt7Hnne0sB5G70L3zpp-CXVe8HxSTFPwJpyqspjkPIVWWtH4KBN0xt6gbamV82j9Ga14GqpiPGN8QokWD0RapqAE7QH1JIW13AWYN6OVehOKlRADRXp5-0i1lJrmosppQWY4b4YP_qBCmTa2RxX1cH7R0SZQrybXKeDeyPaNxdimQ-XEQ-z16A5QeztSIDARK1Dv4F3gOIsTcpJAy802SLCKMDagwj06RjazThnKnOoZys1Isd7YMOJD0KHUdGQ9WkmvVjCFrKfpXs6TEZbtepZXGX_qEW8XrdVsjWyCEkdQptmFO3QETis8MwrtsBZtxAaEcX2to4llNZtnMW1MpFhxoj4d3pGTJ_yTcdMAbY0mvVfgo6R1tKVGuv1hqla6XjoXqaBBRflRO-HrAq6DkiaaB7-_etSbhP6Yiy2OCfrkBEv-_PzxC-7-Ag";

const ITINERARY_V0 =
  "i1=fZBBCsIwEEWvIrNuSpu2VLPrxrV7cRFMlNA0kSQWSsnWA3hET-IUKwoWV5lPPm8eM0KrjACGj7adDE4dOVFBGem4GyCBXjqvrAGWJWB4J7HanIVcPW73VeO09NgRfPDA9iMOYSrQjNYkz0he4OfMd0pITCdnuxmBKVicd1zznnuCLLLVNkzEFksVTcAHewE2vjcvVTUPwMoiregaw2RapBtax5j8-pRfPtKHj88S-K8cXuPlZq5ax0N8Ag";

describe("links made at launch (D112)", () => {
  it("opens a full plan made with link format 1, document version 0", () => {
    const read = readFragment(`#${PLAN_V0}`);
    expect(read && "plan" in read).toBe(true);
    const doc = (read as Extract<typeof read, { plan: unknown }>).plan;
    expect(doc).toMatchObject({
      id: "k7q2m9x4ta",
      name: "Agde → Arles",
      updated: "2026-12-07T11:30:00.000Z",
      route: { network: "eurovelo", ref: "EV8", runId: "20261117T164805Z_ab84965bc6" },
      nights: ["stop-palavas-les-flots", "stop-aigues-mortes", "stop-saintes-maries-de-la-mer", "stop-saintes-maries-de-la-mer", "near-km-2701", "stop-arles"],
      notes: "Étang de Thau at sunset 🚲",
    });
    expect(doc.inputs).toMatchObject({ fromM: 2412345, toM: 2764321, startDate: "2027-10-13", days: 6, level: 3, restAfter: [3], avoidBusy: true, restDays: 1 });
    expect(doc.choices).toMatchObject({ locked: { 1: "stop-aigues-mortes" }, beds: { 1: "osm:n1234567890" }, booked: [1], bookedOn: { 1: "2027-10-15" } });
  });

  it("opens an itinerary made with link format 1, version 0", () => {
    const read = readFragment(ITINERARY_V0);
    expect(read && "itinerary" in read).toBe(true);
    const it = (read as Extract<typeof read, { itinerary: unknown }>).itinerary;
    expect(it.name).toBe("Agde → Arles");
    expect(it.days.map((d) => [d.date, d.kind, d.to, d.km])).toEqual([
      ["2027-10-13", "ride", "Palavas-les-Flots", 52],
      ["2027-10-14", "rest", "Palavas-les-Flots", 0],
    ]);
    expect(it.days[0]!.stop).toEqual({ name: "Palavas-les-Flots", lat: 43.528, lon: 3.927 });
  });
});
