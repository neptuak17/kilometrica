/**
 * The riding view on the phone (D112's 178, D114): a kept or shared plan opened on a narrow screen, read on the road.
 * Three screens, as drawn on the R1 canvas: the trip, the days, and a day; and Before you go, the to-do on its own.
 * It opens on today's day during the trip, day 1 before it, and the trip after it. The back arrow goes day → days →
 * trip, and the phone's own back button does the same: each screen is an entry in the browser's history.
 *
 * Choosing a place, Booked and ticks work here; moving nights, rest days and longer stays are planning, behind "Change
 * the plan". Changes stay on the phone (D49). It needs a signal, and says so; the trip book is for when there's none.
 */
import { type DayPlan, day as dayText, type Geometry, hours, km, type PlanData, type PlanResult, plural, ridingDay, toDo } from "@dpg/planner";
import { Button, cn, Icons } from "@dpg/ui";
import { type ReactNode, useEffect, useState } from "react";
import { Brief, EffortChart } from "./Brief";
import { ToDoCard } from "./BeforeYouGo";
import { DayCard } from "./DayCard";
import { Locked } from "./Locked";
import { PlanMap } from "./PlanMap";

export type Screen = { s: "trip" } | { s: "days" } | { s: "day"; n: number } | { s: "todo" };

/** The key each history entry keeps its screen under. */
export const RIDING = "riding";

const pad = (n: number) => String(n).padStart(2, "0");
/** The phone's own date, "YYYY-MM-DD". */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const screenOf = (state: unknown): Screen | null => ((state as Record<string, Screen> | null)?.[RIDING] ?? null);

const DOT = { within: "bg-effort-within", harder: "bg-effort-harder", beyond: "bg-effort-beyond" } as const;
const EFFORT_WORD = { within: "Within your level", harder: "A harder day", beyond: "Beyond your level" } as const;

interface Props {
  plan: PlanResult;
  data: PlanData;
  geometry: Geometry;
  attribution: string[];
  free: boolean;
  readOnly: boolean;
  /** The plan page's notices: a shared plan's choices (D112), a newer audit, places that didn't load. */
  notices: ReactNode;
  /** The plan's title and figures, as the planning page shows them. */
  title: ReactNode;
  onToggleBooked: (night: number) => void;
  onChooseBed: (night: number, place: string | null) => void;
  onDone: (id: string) => void;
  onGpx: (d: DayPlan) => void;
  onTripBook: () => void;
  onChangePlan: () => void;
}

export function RidingView(props: Props) {
  const { plan, data, geometry, attribution, free, readOnly, notices, title, onToggleBooked, onChooseBed, onDone, onGpx, onTripBook, onChangePlan } = props;
  const [screen, setScreen] = useState<Screen>(() => {
    const kept = screenOf(window.history.state);
    if (kept) return kept;
    const n = ridingDay(plan.days, today());
    return n === null ? { s: "trip" } : { s: "day", n };
  });

  // The screens as history entries: the trip first, then the days and a day when it opens on one, so the phone's back
  // button walks back the way the arrows do. An entry kept from before (back from the planning page) is used as it is.
  useEffect(() => {
    if (!screenOf(window.history.state)) {
      window.history.replaceState({ [RIDING]: { s: "trip" } }, "");
      if (screen.s === "day") {
        window.history.pushState({ [RIDING]: { s: "days" } }, "");
        window.history.pushState({ [RIDING]: screen }, "");
      }
    }
    const onPop = (e: PopStateEvent) => {
      const s = screenOf(e.state);
      if (s) {
        setScreen(s);
        window.scrollTo(0, 0);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // Once, when the view opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = (s: Screen) => {
    window.history.pushState({ [RIDING]: s }, "");
    setScreen(s);
    window.scrollTo(0, 0);
  };
  /** The next day takes this day's place, so back still goes to the days. */
  const swap = (s: Screen) => {
    window.history.replaceState({ [RIDING]: s }, "");
    setScreen(s);
    window.scrollTo(0, 0);
  };
  /** From the trip, a day opens over the days, so its back arrow leads there. */
  const openDay = (n: number) => {
    window.history.pushState({ [RIDING]: { s: "days" } }, "");
    go({ s: "day", n });
  };
  const back = () => window.history.back();

  const list = toDo(plan.items, plan.choices);
  const rides = plan.days.filter((d) => d.kind === "ride");
  const riding = rides.reduce((a, d) => a + d.hoursSlow, 0);
  const daysLine = `${plural(plan.days.length, "day")} · ${km(plan.brief.km)} km · about ${hours(riding)} riding`;
  const todoLine = list.open.length
    ? `${plural(list.open.length, "thing")} to sort out before you go${list.onTheWay.length ? `, ${list.onTheWay.length} on the way` : ""}`
    : list.onTheWay.length
      ? `Nothing before you go, ${list.onTheWay.length} on the way`
      : "Everything is taken care of";

  const bar = (label: string, right?: ReactNode) => (
    <div className="flex items-center gap-1 border-b px-2 py-1.5">
      <Button variant="ghost" size="sm" onPress={back} className="min-h-11 px-2 font-medium">
        <Icons.ChevronLeft data-icon="inline-start" />
        {label}
      </Button>
      <span className="flex-1" />
      {right}
    </div>
  );
  const link = (label: string, sub: string, onPress: () => void) => (
    <button
      type="button"
      onClick={onPress}
      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left hover:bg-muted"
    >
      <span className="grid">
        <span className="font-semibold">{label}</span>
        <span className="text-sm text-muted-foreground">{sub}</span>
      </span>
      <Icons.ChevronRight className="size-5 shrink-0" aria-hidden="true" />
    </button>
  );

  if (screen.s === "days")
    return (
      <>
        {bar(plan.brief.title)}
        <main className="grid gap-3.5 px-4 pt-5 pb-10">
          <div className="grid gap-0.5">
            <h1 className="text-2xl font-bold tracking-tight">The days</h1>
            <span className="text-muted-foreground tabular-nums">{daysLine}</span>
          </div>
          <nav aria-label="The days" className="overflow-hidden rounded-2xl border">
            {plan.days.map((d) => (
              <button
                key={d.number}
                type="button"
                onClick={() => go({ s: "day", n: d.number })}
                className="grid min-h-16 w-full cursor-pointer grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-2.5 border-b px-3.5 py-2.5 text-left last:border-b-0 hover:bg-muted"
              >
                <span className="grid leading-tight">
                  <span className="font-semibold">Day {d.number}</span>
                  <span className="text-xs text-muted-foreground">{dayText(d.date)}</span>
                </span>
                <span className="grid min-w-0 leading-snug">
                  <span className="truncate">{d.kind === "rest" ? `Rest day at ${d.endName}` : `→ ${d.endName}`}</span>
                  {d.kind === "ride" && (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {km(d.km)} km · {hours(d.hoursSlow)}
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2">
                  {d.kind === "ride" && <span title={EFFORT_WORD[d.effort]} className={cn("size-2.5 rounded-full", DOT[d.effort])} />}
                  <Icons.ChevronRight className="size-[18px]" aria-hidden="true" />
                </span>
              </button>
            ))}
          </nav>
          <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-muted-foreground">
            {(["within", "harder", "beyond"] as const)
              .filter((e) => e === "within" || rides.some((d) => d.effort === e))
              .map((e) => (
                <span key={e} className="inline-flex items-center gap-1.5">
                  <span className={cn("size-2.5 rounded-full", DOT[e])} />
                  {EFFORT_WORD[e]}
                </span>
              ))}
          </div>
        </main>
      </>
    );

  if (screen.s === "day") {
    const d = plan.days.find((x) => x.number === screen.n) ?? plan.days[0]!;
    const next = plan.days.find((x) => x.number === d.number + 1);
    const none = () => {};
    return (
      <>
        {bar(
          "The days",
          <span className="pr-2 text-xs text-muted-foreground">
            Day {d.number} of {plan.days.length}
          </span>,
        )}
        {notices && <div className="grid gap-3 px-4 pt-4">{notices}</div>}
        <PlanMap geometry={geometry} plan={plan} selectedDay={d.number} onSelectDay={none} attribution={attribution} className="h-[38vh] min-h-56 w-full" />
        <main className="grid gap-4 px-3 pt-4 pb-10">
          <DayCard
            plan={plan}
            data={data}
            day={d}
            free={free}
            readOnly={readOnly}
            choices={plan.choices}
            riding
            onLockNight={none}
            onToggleBooked={onToggleBooked}
            onChooseBed={onChooseBed}
            onStay={none}
            onMoveRest={none}
            onRemoveRest={none}
            onRestLength={none}
            onToggleRest={none}
            onDone={onDone}
            onGpx={onGpx}
            onNext={next ? () => swap({ s: "day", n: next.number }) : undefined}
          />
        </main>
      </>
    );
  }

  if (screen.s === "todo")
    return (
      <>
        {bar(plan.brief.title)}
        <main className="grid gap-4 px-4 pt-5 pb-10">
          <h1 className="text-2xl font-bold tracking-tight">Before you go</h1>
          {free ? (
            <Locked title="To do">
              {todoLine}. The list, the trip book and the rest, with a Trip Pass.
            </Locked>
          ) : (
            <>
              <ToDoCard plan={plan} readOnly={readOnly} done={plan.choices.done} onDone={onDone} onShowDay={(n) => go({ s: "day", n })} />
              <Button variant="outline" size="lg" onPress={onTripBook} className="w-full">
                <Icons.Printer data-icon="inline-start" />
                Trip book
              </Button>
            </>
          )}
        </main>
      </>
    );

  return (
    <main className="grid gap-5 px-4 pt-5 pb-10">
      {notices}
      {title}
      <div className="flex gap-2.5 rounded-2xl bg-muted px-4 py-3.5">
        <Icons.Info className="mt-0.5 size-[18px] shrink-0 text-primary" aria-hidden="true" />
        <span className="font-semibold">{plan.brief.readiness}</span>
      </div>
      <Brief plan={plan} free={free} onShowDay={openDay} />
      {/* The kit's chart carries its own heading, "Effort, day by day". */}
      <EffortChart plan={plan} selected={null} onPick={openDay} />
      <div className="grid gap-2.5">
        {link("The days", daysLine, () => go({ s: "days" }))}
        {link("Before you go", todoLine, () => go({ s: "todo" }))}
      </div>
      <Button variant="outline" size="lg" onPress={onChangePlan} className="w-full">
        <Icons.Route data-icon="inline-start" />
        {readOnly ? "The whole plan" : "Change the plan"}
      </Button>
      <div className="grid gap-2.5 rounded-2xl border border-dashed px-4 py-3.5">
        <p className="flex items-start gap-2 text-sm">
          <Icons.Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          This needs a signal. For when there's none, keep the trip book on your phone.
        </p>
        {!free && (
          <Button variant="outline" size="sm" onPress={onTripBook} className="justify-self-start">
            <Icons.Printer data-icon="inline-start" />
            Trip book
          </Button>
        )}
      </div>
      {!readOnly && <p className="text-xs text-muted-foreground">This plan is kept on this phone. Changes you make here stay here.</p>}
    </main>
  );
}
