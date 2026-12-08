/**
 * The rider view (M4, DESIGN.md 11.6) in the new look (D53, D54): Plan for riders, apart from the audit viewer, which
 * is ours (D43, D48). Built for the web first (D49); a plan opened from its link on a phone shows the phone-width
 * view, where Go starts.
 *
 *   /plan?route=<network>/<ref>&first=&last=&way=&days=&month=&level=…   a stretch from Dream (or any range)
 *   /plan?plan=<id>                                                      a plan kept in this browser
 *   /plan#p1=…  /plan#i1=…                                               a shared plan or itinerary (read-only; D112)
 */
import {
  applyAction,
  beInBy,
  bookedAction,
  calendarFile,
  carryChoices,
  choicesOf,
  clock,
  dayGpx,
  type DayPlan,
  day as dayText,
  itineraryOf,
  km,
  makePlan,
  NO_CHOICES,
  ownNights,
  newId,
  numberList,
  optionOutcome,
  parseDocument,
  type PlanAction,
  planChanges,
  plural,
  planFigures,
  type PlanChoices,
  type PlanData,
  type PlanDocument,
  type PlanInputs,
  type PlanItem,
  type PlanResult,
  type PlanState,
  placesMissing,
  readFragment,
  restAfterAction,
  planTowns,
  restInAction,
  restLengthAction,
  restMoveAction,
  secondThoughts,
  shareFragment,
  type Itinerary,
  toDocument,
  tripGpx,
} from "@dpg/planner";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
  Button,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ChangeBar,
  cn,
  Icons,
  Label,
  LinkButton,
  Switch,
} from "@dpg/ui";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Header } from "../shared/Header";
import { BeforeYouGo, type ExportKind } from "./BeforeYouGo";
import { Brief, DayList, EffortChart } from "./Brief";
import { Calls } from "./Calls";
import { latestRun, loadFull, loadRoute, runGone, type FullFiles, type RouteFiles } from "@dpg/routes";

/** "17 November 2026": when an audit was made. */
const auditDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
/** When a plan last changed, in this browser's time zone: "Mon 7 Dec, 14:35". */
const changedAt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** Which of two copies of a plan changed last (D112). */
function newerOf(link: string | undefined, kept: string): string {
  if (!link || link === kept) return "They're the same.";
  return link > kept ? "This link is newer." : "Your copy is newer.";
}
import { DayCard } from "./DayCard";
import { type Step, usePlanHistory } from "./history";
import { PlanMap } from "./PlanMap";
import { Profile } from "./Profile";
import { TripBook } from "./TripBook";
import { Questions } from "./Questions";
import { RIDING, RidingView } from "./RidingView";
import { useRouteList } from "./routes";
import { deletePlan, download, fileSafe, savedPlans, savePlan } from "./storage";

const PASS_KEY = "dpg.tripPass";

function readPass(): boolean {
  try {
    return localStorage.getItem(PASS_KEY) !== "0";
  } catch {
    return true;
  }
}

interface Start {
  network: string;
  ref: string;
  inputs: Partial<PlanInputs> & { first?: number; last?: number; month?: number | null };
  doc: PlanDocument | null;
  readOnly: boolean;
  /** A shared plan this browser already keeps, by its id (D112): the rider replaces it, keeps both or just looks. */
  kept?: PlanDocument;
}

function readStart(): { start: Start | null; itinerary: Itinerary | null; error: string | null } {
  const shared = readFragment(window.location.hash);
  if (shared && "error" in shared) return { start: null, itinerary: null, error: `This link can't be opened: ${shared.error}.` };
  if (shared && "itinerary" in shared) return { start: null, itinerary: shared.itinerary, error: null };
  if (shared && "plan" in shared) {
    const d = shared.plan;
    const kept = savedPlans().find((p) => p.id === d.id);
    return { start: { network: d.route.network, ref: d.route.ref, inputs: d.inputs, doc: d, readOnly: true, kept }, itinerary: null, error: null };
  }
  const q = new URLSearchParams(window.location.search);
  const id = q.get("plan");
  if (id) {
    const d = savedPlans().find((p) => p.id === id);
    if (!d) return { start: null, itinerary: null, error: "That plan isn't kept in this browser any more." };
    return { start: { network: d.route.network, ref: d.route.ref, inputs: d.inputs, doc: d, readOnly: false }, itinerary: null, error: null };
  }
  const route = q.get("route");
  if (!route || !/^[a-z0-9-]+\/[a-z0-9-]+$/i.test(route)) return { start: null, itinerary: null, error: null };
  const [network = "", ref = ""] = route.toLowerCase().split("/");
  const num = (k: string) => (q.get(k) === null || q.get(k) === "" ? undefined : Number(q.get(k)));
  const stay = q.get("stay");
  return {
    start: {
      network,
      ref,
      inputs: {
        first: num("first"),
        last: num("last"),
        direction: q.get("way") === "reverse" ? "reverse" : "forward",
        // From Dream (D74): days in all and the rest days among them; riding days are the difference.
        days: num("days") === undefined ? undefined : Math.max(1, num("days")! - (num("rest") ?? 0)),
        restDays: num("rest"),
        month: num("month") ?? null,
        level: num("level"),
        avoidGravel: q.get("gravel") === "avoid",
        avoidBusy: q.get("busy") === "1",
        sleep: stay === "camping" ? "camping" : stay === "rooms" ? "rooms" : "mix",
        // Days chosen in Dream on a route whose file marks nights: our stops (D70).
        ...(q.get("stops") === "ours" ? { stops: "ours" as const } : {}),
        // Getting to the start and home is in a new plan only when Dream asked for trains at both ends (D79).
        travel: q.get("train") === "1",
      },
      doc: null,
      readOnly: false,
    },
    itinerary: null,
    error: null,
  };
}

function initialInputs(files: RouteFiles, s: Start["inputs"]): { inputs: PlanInputs; suggested: number | null } {
  const daily = [...files.sections.daily].sort((a, b) => a.from_m - b.from_m);
  // A rider's own route is planned whole by default; a network route from its first week of sections.
  const own = files.manifest.visibility === "private";
  const first = daily.find((d) => d.number === s.first) ?? daily[0]!;
  const last = daily.find((d) => d.number === s.last) ?? daily[own ? daily.length - 1 : Math.min(daily.length - 1, 6)]!;
  const year = files.free.dream.season_year;
  const month = s.month ?? null;
  const startDate = s.startDate ?? `${year}-${String((month ?? 8) + 1).padStart(2, "0")}-15`;
  return {
    suggested: s.startDate ? null : month,
    inputs: {
      fromM: s.fromM ?? Math.min(first.from_m, last.from_m),
      toM: s.toM ?? Math.max(first.to_m, last.to_m),
      direction: s.direction ?? "forward",
      startDate,
      days: s.days ?? 7,
      level: s.level ?? 3,
      bike: s.bike ?? "touring",
      sleep: s.sleep ?? "mix",
      startMinutes: s.startMinutes ?? 9 * 60,
      stopStyle: s.stopStyle ?? "normal",
      restAfter: s.restAfter ?? [],
      ...(s.restDays !== undefined ? { restDays: s.restDays } : {}),
      avoidGravel: s.avoidGravel ?? false,
      avoidBusy: s.avoidBusy ?? false,
      ...(s.stops ? { stops: s.stops } : {}),
      ...(s.bailouts ? { bailouts: true } : {}),
      ...(s.travel !== undefined ? { travel: s.travel } : {}),
    },
  };
}

/** The page around every Plan view: the header and a centred column. */
function Page({ header, children, wide = true }: { header?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-screen bg-background font-sans text-sm text-foreground">
      {header ?? <Header phase="plan" />}
      <main className={cn("mx-auto flex flex-col gap-6 px-4 pt-7 pb-14 sm:px-8", wide ? "max-w-[1440px]" : "max-w-4xl")}>{children}</main>
    </div>
  );
}

// --- start page ---------------------------------------------------------------------------------------------

/**
 * Open a plan file (D115): it opens as its link would, by the same steps (D112), so a plan already kept here offers
 * Replace your copy, Keep both or Just look. The link stays in this browser: what follows # is never sent anywhere.
 * Returns why the file can't be opened, or null once the plan is opening.
 */
async function openPlanFile(file: File): Promise<string | null> {
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    raw = null;
  }
  const d = parseDocument(raw);
  if (typeof d === "string") return d === "not a Kilometrica plan" ? "it isn't a Kilometrica plan file" : d;
  window.history.pushState(null, "", `/plan#${shareFragment(d)}`);
  window.location.reload();
  return null;
}

function OpenPlanFile({ onError }: { onError: (e: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant="outline" size="sm" onPress={() => input.current?.click()}>
        Open a plan file
      </Button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void openPlanFile(f).then(onError);
        }}
      />
    </>
  );
}

function StartPage() {
  const routes = useRouteList();
  const [plans, setPlans] = useState(savedPlans);
  const [fileError, setFileError] = useState<string | null>(null);
  const opener = <OpenPlanFile onError={setFileError} />;
  const fileProblem = fileError && <p className="text-destructive">This file can't be opened: {fileError}.</p>;
  return (
    <Page wide={false}>
      <div className="grid gap-1.5">
        <h1 className="text-3xl font-bold tracking-tight">Plan a trip</h1>
        <p className="text-base text-muted-foreground">
          Pick a route, then the stretch, the dates and how you ride. Not sure which stretch?{" "}
          <a href="/dream" className="text-primary hover:underline">
            Find one in Dream
          </a>
          .
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {routes.map((r) => (
          <Card key={r.route.id} size="sm">
            <CardHeader>
              <CardTitle className="font-semibold">{r.route.name}</CardTitle>
              <CardDescription>
                {km(r.summary.ride_length_m / 1000)} km{r.route.network === "user" ? " · your own route" : ""}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <LinkButton href={`/plan?route=${r.route.network}/${r.route.ref.toLowerCase()}`} size="sm">
                Plan on this route
                <Icons.ArrowRight data-icon="inline-end" />
              </LinkButton>
            </CardContent>
          </Card>
        ))}
      </div>
      {plans.length === 0 && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-muted-foreground">Kept a plan as a file?</span>
            {opener}
          </div>
          {fileProblem}
        </div>
      )}
      {plans.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-semibold">Plans kept in this browser</CardTitle>
            <CardAction>{opener}</CardAction>
            {fileProblem}
          </CardHeader>
          <CardContent className="grid">
            {plans.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b py-2.5 first:pt-0 last:border-b-0 last:pb-0">
                <div className="grid min-w-0 flex-[1_1_240px]">
                  <a href={`/plan?plan=${p.id}`} className="font-semibold text-primary hover:underline">
                    {p.name}
                  </a>
                  <span className="text-xs text-muted-foreground">
                    {dayText(p.inputs.startDate)} · {p.inputs.days} days · {p.route.name} · changed {changedAt(p.updated)}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={() => {
                    deletePlan(p.id);
                    setPlans(savedPlans());
                  }}
                >
                  Delete
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </Page>
  );
}

function ItineraryView({ it }: { it: Itinerary }) {
  return (
    <Page wide={false} header={<Header phase="plan" />}>
      <div className="grid gap-1.5">
        <span className="text-xs text-muted-foreground">Where I'll be</span>
        <h1 className="text-3xl font-bold tracking-tight">{it.name}</h1>
      </div>
      <Card>
        <CardContent className="grid">
          {it.days.map((d) => (
            <div key={d.date} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b py-2.5 first:pt-0 last:border-b-0 last:pb-0">
              <span className="w-28 font-semibold">{dayText(d.date)}</span>
              <span className="min-w-0 flex-1">{d.kind === "rest" ? `Rest day at ${d.to}` : `${d.from} → ${d.to}, ${d.km} km`}</span>
              {d.stop && (
                <LinkButton
                  href={`https://www.google.com/maps/search/?api=1&query=${d.stop.lat},${d.stop.lon}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  variant="outline"
                  size="xs"
                >
                  Map
                  <Icons.ExternalLink data-icon="inline-end" />
                </LinkButton>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">Shared from Kilometrica: dates and nightly stops only.</p>
    </Page>
  );
}

// --- compare ------------------------------------------------------------------------------------------------

interface Pinned {
  label: string;
  inputs: PlanInputs;
  choices: PlanChoices;
}

function Compare({ data, current, pinned, onPin, onUnpin, readOnly }: {
  data: PlanData;
  current: PlanResult;
  pinned: Pinned[];
  onPin: () => void;
  onUnpin: (i: number) => void;
  readOnly: boolean;
}) {
  const plans = useMemo(() => pinned.map((p) => makePlan(data, p.inputs, p.choices, { languages: [...navigator.languages] })), [data, pinned]);
  if (readOnly) return null;
  const cols = [...plans.map((p, i) => ({ label: pinned[i]!.label, m: planFigures(p), i })), { label: "Yours now", m: planFigures(current), i: -1 }];
  const rows: [keyof ReturnType<typeof planFigures>, string][] = [
    ["days", "Days"],
    ["hardest", "Hardest day"],
    ["hours", "Riding in all"],
    ["beyond", "Days beyond your selected level"],
    ["nights", "Nights with no known-open place"],
    ["calls", "Your decisions"],
    ["busy", "Busy roads"],
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-semibold">Compare plans</CardTitle>
        <CardDescription>Keep this version, then change the days, how you sleep or the direction, and see the two side by side.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div>
          <Button variant="outline" size="sm" onPress={onPin}>
            <Icons.Plus data-icon="inline-start" />
            Keep this version to compare
          </Button>
        </div>
        {pinned.length > 0 && (
          <div className="overflow-x-auto rounded-2xl border">
            <table className="w-full min-w-[480px] border-collapse text-sm">
              <thead>
                <tr className="border-b">
                  <th scope="col" />
                  {cols.map((c) => (
                    <th key={c.label} scope="col" className="border-l px-3 py-2.5 text-left align-top font-semibold">
                      <span className="flex items-start justify-between gap-2">
                        {c.label}
                        {c.i >= 0 && (
                          <Button variant="ghost" size="icon-xs" aria-label={`Remove ${c.label}`} onPress={() => onUnpin(c.i)}>
                            <Icons.X />
                          </Button>
                        )}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(([k, title]) => {
                  const values = cols.map((c) => c.m[k]);
                  const differ = new Set(values).size > 1;
                  return (
                    <tr key={k} className={cn("border-b last:border-b-0", differ && "bg-secondary/60")}>
                      <th scope="row" className="px-3 py-2 text-left font-normal text-muted-foreground">
                        {title}
                      </th>
                      {cols.map((c) => (
                        <td key={c.label} className="border-l px-3 py-2 tabular-nums">
                          {c.m[k]}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// --- the trip book (print) ----------------------------------------------------------------------------------

function TitleBlock({ plan }: { plan: PlanResult }) {
  const b = plan.brief;
  return (
    <div className="grid gap-1.5">
      <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{b.title}</h1>
      <p className="text-base tabular-nums">
        {plan.days.length} days · {b.dates} · {km(b.km)} km · {Math.round(b.climbM).toLocaleString("en-GB")} m of climbing ·{" "}
        {b.direction === "forward" ? "as the route runs" : "the other way"}
      </p>
    </div>
  );
}

// --- the plan -----------------------------------------------------------------------------------------------

/** A call's option shown on the plan before the rider applies it (11.7). */
interface Preview {
  label: string;
  state: PlanState;
  callId: string;
  optionId: string;
}

function PlanPage({ start }: { start: Start }) {
  const [files, setFiles] = useState<RouteFiles | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Every change is a plan action (D52); the history keeps the states for undo and redo.
  const history = usePlanHistory();
  const { reset, apply: applyStep, commit, undo, redo } = history;
  const [preview, setPreview] = useState<Preview | null>(null);
  const [hidden, setHidden] = useState<Step | null>(null);
  const inputs = history.present?.inputs ?? null;
  const choices = history.present?.choices ?? NO_CHOICES;
  const [suggested, setSuggested] = useState<number | null>(null);
  const [datesConfirmed, setDatesConfirmed] = useState(Boolean(start.doc));
  const [meta, setMeta] = useState(() => ({ id: start.doc?.id ?? newId(), name: start.doc?.name ?? "", created: start.doc?.created, notes: start.doc?.notes ?? "" }));
  const [readOnly, setReadOnly] = useState(start.readOnly);
  // "Just look" at a shared plan this browser already keeps (D112).
  const [looking, setLooking] = useState(false);
  // The riding view (D114): a kept or shared plan opened on a screen narrower than a tablet; a new plan opens planning.
  const narrow = useNarrow();
  const [riding, setRiding] = useState(() => !!start.doc && window.matchMedia(NARROW).matches);
  useEffect(() => {
    // The phone's back button moves between the riding view and the planning page as the buttons do.
    const onPop = (e: PopStateEvent) => {
      const state = e.state as Record<string, unknown> | null;
      if (state?.[RIDING]) setRiding(true);
      else if (state?.planning) setRiding(false);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const [pass, setPass] = useState(readPass);
  const [full, setFull] = useState<FullFiles | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  // A day opened from elsewhere on the page (the to-do, a call): its card is scrolled into view, at Sleep for a night.
  const [focus, setFocus] = useState<{ part: "card" | "sleep"; at: number } | null>(null);
  const showDay = useCallback((n: number, part: "card" | "sleep" = "card") => {
    setSelected(n);
    setFocus({ part, at: Date.now() });
  }, []);
  useEffect(() => {
    if (!focus) return;
    const el = (focus.part === "sleep" && document.getElementById("day-sleep")) || document.getElementById("day-card");
    el?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }, [focus]);
  const [pinned, setPinned] = useState<Pinned[]>([]);
  const [printing, setPrinting] = useState(false);
  const [editing, setEditing] = useState(!start.doc);

  // A newer audit of the route than the plan's own (D111), and what the last update did.
  const [newer, setNewer] = useState<{ runId: string; createdAt: string } | null>(null);
  const [auditNote, setAuditNote] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  // A saved or shared plan opens on the audit it was made on, while it's kept (D111); a new one on the latest.
  useEffect(() => {
    let live = true;
    const pinned = start.doc?.route.runId;
    (async () => {
      let f: RouteFiles;
      let gone = false;
      try {
        f = await loadRoute(start.network, start.ref, pinned ? { run: pinned } : {});
      } catch (e) {
        if (!pinned || !runGone(e)) throw e;
        f = await loadRoute(start.network, start.ref);
        gone = true;
      }
      if (!live) return;
      const init = initialInputs(f, start.inputs);
      let choices = start.doc ? choicesOf(start.doc) : NO_CHOICES;
      if (gone) {
        // Its audit isn't kept: the plan moves to the latest, each night to its town where it can (D111).
        const carried = carryChoices(choices, init.inputs, { ...f.free, full: null }, null);
        choices = carried.choices;
        setAuditNote(
          `The audit this plan was made on is no longer kept, so it now uses the audit of ${auditDate(f.manifest.created_at)}. ` +
            (carried.planned.length ? `${plural(carried.planned.length, "night")} couldn't stay at ${carried.planned.length === 1 ? "its town" : "their towns"} and ${carried.planned.length === 1 ? "was" : "were"} planned again.` : "Every night kept its town."),
        );
      }
      setFiles(f);
      reset({ inputs: init.inputs, choices });
      setSuggested(init.suggested);
      document.title = `${f.manifest.route.name} · Kilometrica Plan`;
      if (pinned && !gone) {
        const latest = await latestRun(start.network, start.ref);
        if (live && latest.runId !== f.manifest.run_id) setNewer(latest);
      }
    })().catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [start, reset]);

  const blockKey = inputs ? `${Math.floor(Math.min(inputs.fromM, inputs.toM) / 50_000)}-${Math.ceil(Math.max(inputs.fromM, inputs.toM) / 50_000)}` : "";
  useEffect(() => {
    if (!files || !inputs || !pass) return;
    let live = true;
    loadFull(start.network, start.ref, files.manifest.run_id, inputs.fromM, inputs.toM)
      .then((f) => live && setFull(f))
      .catch((e: Error) => live && setError(e.message))
      .finally(() => live && setRetrying(false));
    return () => {
      live = false;
    };
    // Re-fetched only when the stretch crosses into other 50 km blocks (D31), or the rider tries again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, blockKey, pass, attempt]);

  const data: PlanData | null = useMemo(() => (files ? { ...files.free, full: pass && full ? full.full : null } : null), [files, full, pass]);
  // Every town to start or end in (D104), worked out once per route.
  const routeTowns = useMemo(() => (files ? planTowns(files.free) : []), [files]);
  // The device's languages pick Wikipedia articles (they stay on the device, D30); the route's lines place the
  // street-level photo links (D58).
  const options = useMemo(() => ({ languages: [...navigator.languages], geometry: files?.geometry }), [files]);
  // Each state is planned once: undo, previews and "what changed" reuse the plans.
  const plans = useMemo(() => new WeakMap<PlanState, PlanResult>(), [data]);
  const planFor = useCallback(
    (s: PlanState) => {
      let p = plans.get(s);
      if (!p) {
        p = makePlan(data!, s.inputs, s.choices, options);
        plans.set(s, p);
      }
      return p;
    },
    [plans, data, options],
  );
  const plan = useMemo(() => (data && history.present ? planFor(history.present) : null), [data, history.present, planFor]);
  // What the screen shows: the preview while there is one, else the plan.
  const shown = useMemo(() => (preview && data ? planFor(preview.state) : plan), [preview, data, planFor, plan]);
  const changes = useMemo(() => {
    if (!plan || !data) return null;
    if (preview) return planChanges(plan, planFor(preview.state));
    return history.last ? planChanges(planFor(history.last.before), planFor(history.last.after)) : null;
  }, [plan, data, preview, history.last, planFor]);
  // When the plan last changed (D112): kept from the document it opened with, and moved on only when what the document
  // holds changes, so opening or sharing a plan doesn't make it look newer.
  const stamp = useRef<{ key: string; updated: string } | null>(null);
  const doc = useMemo(() => {
    if (!plan) return null;
    const d = toDocument(plan, { ...meta, name: meta.name || plan.brief.title });
    const key = JSON.stringify({ ...d, id: "", created: "", updated: "" });
    if (!stamp.current) stamp.current = { key, updated: start.doc?.updated ?? d.updated };
    else if (stamp.current.key !== key) stamp.current = { key, updated: d.updated };
    return { ...d, updated: stamp.current.updated };
  }, [plan, meta, start.doc]);
  // A second thought about the change just made (D77): one at a time, until the rider answers or makes another change.
  const thought = useMemo(() => {
    if (!data || preview || !history.last || history.last.undone) return null;
    return secondThoughts(data, planFor(history.last.before), planFor(history.last.after))[0] ?? null;
  }, [data, preview, history.last, planFor]);

  // Plans stay on this device (principle 5); a shared plan is kept only when the rider asks.
  useEffect(() => {
    if (!doc || readOnly) return;
    savePlan(doc);
    if (!new URLSearchParams(window.location.search).has("plan")) window.history.replaceState(window.history.state, "", `/plan?plan=${doc.id}`);
  }, [doc, readOnly]);

  // The plan on the newer audit (D111): each night at its town where the new audit has it, the others planned again,
  // and what changed said once. Compared without the Trip Pass detail on both sides, so only the audit's changes show.
  const updateAudit = useCallback(async () => {
    const state = history.present;
    if (!files || !state || !newer) return;
    setUpdating(true);
    try {
      const f = await loadRoute(start.network, start.ref, { run: newer.runId });
      const next: PlanData = { ...f.free, full: null };
      const carried = carryChoices(state.choices, state.inputs, next, files.free.stops.stops);
      const before = makePlan({ ...files.free, full: null }, state.inputs, state.choices);
      const after = makePlan(next, state.inputs, carried.choices);
      const lines = planChanges(before, after).lines.filter((l) => !/decision/.test(l));
      setPreview(null);
      setFull(null);
      setFiles(f);
      reset({ inputs: state.inputs, choices: carried.choices });
      setNewer(null);
      setAuditNote(
        `Now on the audit of ${auditDate(f.manifest.created_at)}. ` +
          (lines.length ? `${lines.slice(0, 3).join("; ")}${lines.length > 3 ? `; and ${plural(lines.length - 3, "more change")}` : ""}.` : "Every night is where it was."),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUpdating(false);
    }
  }, [files, history.present, newer, reset, start.network, start.ref]);

  // A change from the screen applies at once (with Undo) and ends any preview.
  const apply = useCallback(
    (a: PlanAction) => {
      setPreview(null);
      applyStep(a, plan ?? undefined);
    },
    [applyStep, plan],
  );
  const edit = useCallback(
    (next: PlanInputs, confirm?: boolean) => {
      apply({ type: "set", inputs: next });
      if (confirm) setDatesConfirmed(true);
    },
    [apply],
  );
  const back = useCallback(() => {
    setPreview(null);
    undo();
  }, [undo]);
  const forward = useCallback(() => {
    setPreview(null);
    redo();
  }, [redo]);

  // A call's option is previewed first; "Keep it" changes nothing on the plan, so it applies at once.
  const onOption = (item: PlanItem, id: string) => {
    const out = optionOutcome(item, id);
    if (!out || !history.present) return;
    if ("showDay" in out) return showDay(out.showDay);
    if (out.action.type === "dismiss") return apply(out.action);
    const label = item.options?.find((o) => o.id === id)?.label ?? "a change";
    setPreview({ label, state: applyAction(history.present, out.action, plan ?? undefined), callId: item.id, optionId: id });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName))) return;
      if (e.key === "Escape") return setPreview(null);
      if (readOnly || !(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        back();
      } else if (k === "y" || (k === "z" && e.shiftKey)) {
        e.preventDefault();
        forward();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back, forward, readOnly]);

  if (error)
    return (
      <Page>
        {/* The plan needs a signal to open (D114): said plainly, not as a technical error. */}
        <p className="text-destructive">{navigator.onLine ? error : "No signal: this plan needs one to open. The trip book works without one."}</p>
      </Page>
    );
  if (!files || !inputs || !plan || !shown || !data || !doc)
    return (
      <Page>
        <p className="text-muted-foreground">Loading the route…</p>
      </Page>
    );

  const free = !data.full;
  const calls = plan.items.filter((i) => i.kind === "call" && !choices.dismissed.includes(i.id));
  const day = shown.days.find((d) => d.number === selected) ?? null;
  const origin = window.location.origin;
  const links = { full: `${origin}/plan#${shareFragment(doc)}`, itinerary: `${origin}/plan#${shareFragment(itineraryOf(plan, doc.name))}` };
  const isPrivate = files.manifest.visibility === "private";
  const lockNight = (k: number, id: string) => apply({ type: "lock-night", night: k, stop: id });
  const toggleDone = (id: string) => apply({ type: "done", item: id, on: !choices.done.includes(id) });
  const unloaded = data.full
    ? shown.days.filter((d) => d.kind === "ride" && placesMissing(data.full!, Math.min(d.fromM, d.toM), Math.max(d.fromM, d.toM)).length).map((d) => d.number)
    : [];
  const levelName = data.dream.levels.find((l) => l.level === inputs.level)?.name ?? `level ${inputs.level}`;
  const routeName = files.manifest.route.name;
  if (printing)
    return (
      <TripBook
        plan={plan}
        data={data}
        geometry={files.geometry}
        attribution={files.manifest.attribution}
        auditedAt={files.manifest.created_at}
        routeName={routeName}
        levelName={levelName}
        link={isPrivate ? null : links.full}
        onDone={() => setPrinting(false)}
      />
    );

  const onExport = (k: ExportKind) => {
    const name = fileSafe(doc.name);
    if (k === "trip-book") return setPrinting(true);
    if (k === "trip-gpx") return download(`${name}.gpx`, "application/gpx+xml", tripGpx(plan, files.geometry));
    if (k === "ics") return download(`${name}.ics`, "text/calendar", calendarFile(plan, doc.id));
    download(`${name}.kilometrica.json`, "application/json", JSON.stringify(doc, null, 2));
  };
  const onGpx = (d: DayPlan) => download(`${fileSafe(doc.name)}-day-${d.number}.gpx`, "application/gpx+xml", dayGpx(plan, files.geometry, d));
  const setPassOn = (on: boolean) => {
    setPass(on);
    try {
      localStorage.setItem(PASS_KEY, on ? "1" : "0");
    } catch {
      /* not remembered */
    }
  };
  const answer = (icon: ReactNode, label: string) => (
    <Button variant="outline" size="sm" isDisabled={readOnly} onPress={() => setEditing(true)}>
      {icon}
      {label}
    </Button>
  );

  const header = (
    <Header phase="plan" dreamHref={`/dream?route=${start.network}/${start.ref}`}>
      <span className="hidden text-muted-foreground lg:inline">{routeName}</span>
      {!readOnly && (
        <span className="flex gap-1">
          <Button variant="ghost" size="sm" isDisabled={!history.canUndo} onPress={back} aria-label="Undo (Ctrl+Z)">
            <Icons.Undo2 data-icon="inline-start" />
            Undo
          </Button>
          <Button variant="ghost" size="sm" isDisabled={!history.canRedo} onPress={forward} aria-label="Redo (Ctrl+Y)">
            <Icons.Undo2 data-icon="inline-start" className="-scale-x-100" />
            Redo
          </Button>
        </span>
      )}
      <span className="flex items-center gap-2" title="Prototype switch: the teaser shows the outline only (D45)">
        <Switch id="trip-pass" isSelected={pass} onChange={setPassOn} />
        <Label htmlFor="trip-pass" className="font-normal">
          Trip Pass <span className="text-muted-foreground">(prototype)</span>
        </Label>
      </span>
    </Header>
  );

  const changeBar = !readOnly && (preview || (history.last && history.last !== hidden && changes?.summary)) && (
        <div className="sticky top-0 z-20">
          {preview ? (
            <ChangeBar
              mode="preview"
              label={preview.label}
              summary={changes?.summary || "The days stay as they are."}
              lines={changes?.lines ?? []}
              onApply={() => {
                commit(preview.state);
                setPreview(null);
              }}
              onDiscard={() => setPreview(null)}
            />
          ) : (
            <ChangeBar
              mode={history.last!.undone ? "undone" : "changed"}
              summary={changes!.summary}
              lines={changes!.lines}
              onUndo={back}
              onHide={() => setHidden(history.last)}
              thought={
                thought && history.present
                  ? {
                      question: thought.question,
                      why: thought.why,
                      // Each way to change it is previewed first, as a call's option is (D77).
                      options: thought.options.map((o) => ({
                        label: o.label,
                        onPress: () => setPreview({ label: o.label, state: applyAction(history.present!, o.action, plan ?? undefined), callId: thought.id, optionId: o.label }),
                      })),
                      keep: thought.keep,
                      onKeep: () => apply({ type: "dismiss", item: thought.id }),
                    }
                  : undefined
              }
            />
          )}
        </div>
      );

  const notices = (
    <>
        {readOnly && start.kept && !looking ? (
          // The same plan, by its id, already kept here (D112): sent to the phone and back, or shared again.
          <Alert>
            <Icons.Share2 />
            <AlertTitle>You already keep this plan in this browser</AlertTitle>
            <AlertDescription>
              This link was last changed {changedAt(start.doc?.updated ?? start.kept.updated)}, your copy {changedAt(start.kept.updated)}.{" "}
              {newerOf(start.doc?.updated, start.kept.updated)}
            </AlertDescription>
            <div className="col-start-2 mt-2 flex flex-wrap gap-2">
              <Button size="sm" onPress={() => setReadOnly(false)}>
                Replace your copy
              </Button>
              <Button
                size="sm"
                variant="outline"
                onPress={() => {
                  setMeta((m) => ({ ...m, id: newId() }));
                  setReadOnly(false);
                }}
              >
                Keep both
              </Button>
              <Button size="sm" variant="ghost" onPress={() => setLooking(true)}>
                Just look
              </Button>
            </div>
          </Alert>
        ) : readOnly && start.kept ? (
          <Alert>
            <Icons.Share2 />
            <AlertTitle>A shared plan, read-only</AlertTitle>
            <AlertDescription>Your own copy stays as it was.</AlertDescription>
            <AlertAction>
              <LinkButton href={`/plan?plan=${start.kept.id}`} size="sm" variant="outline">
                Open your copy
              </LinkButton>
            </AlertAction>
          </Alert>
        ) : (
          readOnly && (
            <Alert>
              <Icons.Share2 />
              <AlertTitle>A shared plan, read-only</AlertTitle>
              <AlertDescription>Keep a copy on this device to change it. Without a Trip Pass you see it as shared.</AlertDescription>
              <AlertAction>
                {/* The copy keeps the plan's id (D112), so a plan sent to the phone and back stays one plan. */}
                <Button size="sm" onPress={() => setReadOnly(false)}>
                  Keep a copy
                </Button>
              </AlertAction>
            </Alert>
          )
        )}
        {newer && (
          <Alert>
            <Icons.Info />
            <AlertTitle>A newer audit of this route</AlertTitle>
            <AlertDescription>
              This plan uses the audit of {auditDate(files.manifest.created_at)}; the route was audited again on {auditDate(newer.createdAt)}. Update to
              use it: each night stays at its town where it can, and we say what changed.
            </AlertDescription>
            <AlertAction>
              <Button size="sm" isDisabled={updating} onPress={() => void updateAudit()}>
                {updating ? "Updating…" : "Update"}
              </Button>
            </AlertAction>
          </Alert>
        )}
        {auditNote && (
          <Alert>
            <Icons.Info />
            <AlertDescription>{auditNote}</AlertDescription>
            <AlertAction>
              <Button variant="ghost" size="sm" onPress={() => setAuditNote(null)}>
                OK
              </Button>
            </AlertAction>
          </Alert>
        )}
        {unloaded.length > 0 && (
          <Alert>
            <Icons.TriangleAlert className="text-headsup-foreground" />
            <AlertTitle>Some places didn't load for {dayList(unloaded)}</AlertTitle>
            <AlertDescription>Water, food and places to stay may be missing there. We don't say "none" where we don't know.</AlertDescription>
            <AlertAction>
              <Button
                variant="outline"
                size="sm"
                isDisabled={retrying}
                onPress={() => {
                  setRetrying(true);
                  setAttempt((a) => a + 1);
                }}
              >
                {retrying ? "Trying…" : "Try again"}
              </Button>
            </AlertAction>
          </Alert>
        )}
    </>
  );

  // The riding view on the phone (D114), with the same header, change bar and notices.
  if (riding && narrow)
    return (
      <div className="min-h-screen bg-background font-sans text-sm text-foreground">
        {header}
        {changeBar}
        <RidingView
          plan={plan}
          data={data}
          geometry={files.geometry}
          attribution={files.manifest.attribution}
          free={free}
          readOnly={readOnly}
          notices={notices}
          title={<TitleBlock plan={plan} />}
          onToggleBooked={(k) => {
            const action = bookedAction(plan, k, !choices.booked.includes(k));
            if (action) apply(action);
          }}
          onChooseBed={(k, id) => apply({ type: "bed", night: k, place: id })}
          onDone={toggleDone}
          onGpx={onGpx}
          onTripBook={() => onExport("trip-book")}
          onChangePlan={() => {
            window.history.pushState({ planning: true }, "");
            setRiding(false);
            window.scrollTo(0, 0);
          }}
        />
      </div>
    );

  return (
    <div className="min-h-screen bg-background font-sans text-sm text-foreground">
      {header}
      {changeBar}

      <main className="mx-auto flex max-w-[1440px] flex-col gap-6 px-4 pt-7 pb-14 sm:px-8">
        {notices}

        {narrow && !editing && (
          <Button
            variant="outline"
            size="lg"
            className="w-full"
            onPress={() => {
              if ((window.history.state as Record<string, unknown> | null)?.planning) window.history.back();
              else setRiding(true);
              window.scrollTo(0, 0);
            }}
          >
            <Icons.ChevronLeft data-icon="inline-start" />
            Back to the riding view
          </Button>
        )}

        <div className="grid gap-3">
          <TitleBlock plan={shown} />
          {!editing && (
            <div role="group" aria-label="Your answers" className="flex flex-wrap items-center gap-2">
              {answer(<Icons.Calendar />, `Starts ${dayText(inputs.startDate)}`)}
              {answer(null, `${inputs.days} riding ${inputs.days === 1 ? "day" : "days"}`)}
              {answer(<Icons.Bike />, `${levelName}, ${inputs.bike === "ebike" ? "e-bike" : `${inputs.bike} bike`}`)}
              {answer(<Icons.Bed />, inputs.sleep === "mix" ? "Rooms or camping" : inputs.sleep === "rooms" ? "Rooms" : "Camping")}
              {answer(<Icons.Clock />, `Off at ${clock(inputs.startMinutes)}`)}
            </div>
          )}
        </div>

        <Alert className={calls.length ? "border-primary/30 bg-primary/5" : ""}>
          <Icons.Info className="text-primary" />
          <AlertTitle className="font-semibold">{plan.brief.readiness}</AlertTitle>
          {pass && !full && <AlertDescription>Loading the Trip Pass detail for this stretch…</AlertDescription>}
        </Alert>

        {free && !readOnly && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-3xl bg-muted px-5 py-4">
            <Icons.Info className="size-5 shrink-0 text-primary" />
            <div className="grid min-w-0 flex-[1_1_360px] gap-0.5">
              <span className="font-semibold">This is the outline of your trip</span>
              <span className="text-muted-foreground">
                A Trip Pass adds each day in full, the places to stay with their links, your decisions, moving stops, the exports and sharing.
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-start gap-7">
          <div className="flex max-w-[620px] min-w-0 flex-[1_1_480px] flex-col gap-5">
            {editing && !readOnly && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg font-semibold">A few questions</CardTitle>
                  <CardDescription>We draft the whole trip from these. Each has a default; change any of them later.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-5">
                  <Questions
                    inputs={inputs}
                    levels={data.dream.levels}
                    routeTowns={routeTowns}
                    suggestedMonth={suggested}
                    datesConfirmed={datesConfirmed}
                    ownNights={ownNights(data, inputs.fromM, inputs.toM).length}
                    onBeInBy={plan ? (by) => apply({ type: "set", inputs: { startMinutes: beInBy(plan, by).start } }) : undefined}
                    dayEnds={(plan?.days ?? []).filter((d) => d.kind === "ride").map((d) => ({ day: d.number, end: d.endMinutes }))}
                    towns={data.stops.stops
                      .filter((s) => s.name && s.at_m > Math.min(inputs.fromM, inputs.toM) && s.at_m < Math.max(inputs.fromM, inputs.toM))
                      .sort((a, b) => (inputs.direction === "reverse" ? b.at_m - a.at_m : a.at_m - b.at_m))
                      .map((s) => ({ id: s.id, name: s.name! }))}
                    onRestIn={
                      plan
                        ? (id) => {
                            const stop = data.stops.stops.find((s) => s.id === id);
                            const action = stop && restInAction(plan, stop);
                            if (action) apply(action);
                          }
                        : undefined
                    }
                    readOnly={readOnly}
                    onChange={edit}
                  />
                  <div className="flex flex-wrap items-center gap-3 border-t pt-4">
                    <Button size="lg" onPress={() => setEditing(false)}>
                      Show the plan
                      <Icons.ArrowRight data-icon="inline-end" />
                    </Button>
                    <span className="text-xs text-muted-foreground">Your answers stay in this browser. No account needed.</span>
                  </div>
                </CardContent>
              </Card>
            )}
            <Brief plan={shown} free={free} onShowDay={showDay} />
            <Calls
              calls={calls}
              free={free}
              readOnly={readOnly}
              previewing={preview ? `${preview.callId}/${preview.optionId}` : null}
              onOption={onOption}
              onShowDay={showDay}
            />
            <DayList plan={shown} data={data} selected={selected} onPick={(n) => setSelected(selected === n ? null : n)} free={free} changed={preview ? changes?.days : undefined} />
            <BeforeYouGo
              plan={plan}
              free={free}
              readOnly={readOnly}
              isPrivate={isPrivate}
              done={choices.done}
              onDone={toggleDone}
              onShowDay={showDay}
              onExport={onExport}
              links={links}
            />
            <Compare
              data={data}
              current={plan}
              pinned={pinned}
              readOnly={readOnly}
              onUnpin={(i) => setPinned((p) => p.filter((_, j) => j !== i))}
              onPin={() =>
                setPinned((p) => [
                  ...p.slice(-1),
                  {
                    label: `${String.fromCharCode(65 + p.length)}: ${inputs.days} days, ${inputs.sleep === "mix" ? "rooms or camping" : inputs.sleep}`,
                    inputs,
                    choices,
                  },
                ])
              }
            />
          </div>

          <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
            <Card className="gap-0 overflow-hidden py-0">
              <PlanMap
                geometry={files.geometry}
                plan={shown}
                selectedDay={selected}
                onSelectDay={setSelected}
                attribution={files.manifest.attribution}
                className="h-[min(52vh,520px)] min-h-64 w-full"
              />
              <div className="border-t">
                <Profile
                  plan={shown}
                  effort={files.free.effort}
                  range={day && day.kind === "ride" ? { t0: day.fromT, t1: day.toT } : null}
                  onMoveStop={readOnly || free || day ? undefined : lockNight}
                  onPickDay={setSelected}
                />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-2.5 text-xs text-muted-foreground">
                {day ? (
                  <>
                    <span>
                      Day {day.number} on the map and the profile.
                    </span>
                    <Button variant="link" size="xs" className="px-0" onPress={() => setSelected(null)}>
                      Show the whole trip
                    </Button>
                  </>
                ) : (
                  <span>Pick a day for its card.{!readOnly && !free ? " Drag a night's number along the profile to move it; that night is then kept." : ""}</span>
                )}
              </div>
            </Card>
            {day && (
              <DayCard
                plan={shown}
                data={data}
                day={day}
                free={free}
                readOnly={readOnly}
                choices={shown.choices}
                onLockNight={lockNight}
                onToggleBooked={(k) => {
                  const action = bookedAction(plan, k, !choices.booked.includes(k));
                  if (action) apply(action);
                }}
                onChooseBed={(k, id) => apply({ type: "bed", night: k, place: id })}
                onStay={(k, stop, place) => apply({ type: "stay", night: k, stop, place })}
                onToggleRest={(r) => apply(restAfterAction(plan, r, !plan.restAfter.includes(r)))}
                onMoveRest={(from, to) => apply(restMoveAction(plan, from, to))}
                onRemoveRest={(r) => apply(restAfterAction(plan, r, false))}
                onRestLength={(r, n) => apply(restLengthAction(plan, r, n))}
                onDone={toggleDone}
                onGpx={onGpx}
                onClose={() => setSelected(null)}
                onNext={() => setSelected(day.number + 1)}
              />
            )}
            <Card>
              <CardContent>
                <EffortChart plan={shown} selected={selected} onPick={(n) => setSelected(selected === n ? null : n)} changed={preview ? changes?.days : undefined} />
              </CardContent>
            </Card>
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          Ends {dayText(shown.endDate)}. Kilometrica doesn't navigate or book: it hands you to the apps and sites that do.
        </p>
      </main>
    </div>
  );
}

/** Narrower than a tablet: where a plan opens in the riding view (D114). */
const NARROW = "(max-width: 767px)";

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const m = window.matchMedia(NARROW);
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
}

/** "day 4", "days 15–21", "days 3, 7–9 and 12". */
const dayList = (ns: number[]) => `${ns.length === 1 ? "day" : "days"} ${numberList(ns)}`;

export function RiderApp() {
  const [{ start, itinerary, error }] = useState(readStart);
  useEffect(() => {
    if (!start) document.title = itinerary ? `${itinerary.name} · Kilometrica` : "Kilometrica Plan";
  }, [start, itinerary]);
  if (error)
    return (
      <Page wide={false}>
        <p className="text-destructive">{error}</p>
      </Page>
    );
  if (itinerary) return <ItineraryView it={itinerary} />;
  if (!start) return <StartPage />;
  return <PlanPage start={start} />;
}
