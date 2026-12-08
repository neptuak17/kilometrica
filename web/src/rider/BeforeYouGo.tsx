/**
 * Step 5 (11.6) in the new look (D53, D54): the to-do, the exports (D48) and sharing without accounts (9.4). A plan
 * moves to the phone for Go by its link, shown as a QR code (D49).
 *
 * The to-do is a summary of what's left to decide (D64): the calls not yet answered, the nights not yet settled on
 * their day card, and the other checks not yet ticked. Each line takes the rider to its day, where the detail and the
 * links are; done lines leave the list, and come back if the rider undoes what settled them. What needs time comes
 * first; what can wait for the day before or that morning follows, On the way, day by day (D112, D113).
 */
import { day as dayText, isNightLine, OPENING_REMINDER, type PlanItem, type PlanResult, plural, toDo } from "@dpg/planner";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, cn, Icons, Label } from "@dpg/ui";
import qrcode from "qrcode-generator";
import { type ReactNode, useId, useMemo, useState } from "react";
import { Locked } from "./Locked";

export type ExportKind = "trip-gpx" | "ics" | "plan-file" | "trip-book";

interface Props {
  plan: PlanResult;
  free: boolean;
  readOnly: boolean;
  isPrivate: boolean;
  done: string[];
  onDone: (id: string) => void;
  /** Open a day's card, at its Sleep section for a night's line. */
  onShowDay: (day: number, part?: "sleep") => void;
  onExport: (kind: ExportKind) => void;
  links: { full: string; itinerary: string };
}

/** The to-do's groups, on screen and in the trip book. */
export const GROUPS: { title: string; test: (i: PlanItem) => boolean }[] = [
  { title: "Your decisions", test: (i) => i.kind === "call" },
  { title: "Places to stay", test: isNightLine },
  { title: "Water and food", test: (i) => i.id.startsWith("supply:") },
  { title: "Ferries and transport", test: (i) => i.id.startsWith("ferry") || i.id.startsWith("transport:") },
  { title: "Getting there and back", test: (i) => i.id.startsWith("travel:") },
  { title: "Borders", test: (i) => i.id.startsWith("border:") },
  { title: "Check yourself: data we don't have", test: (i) => i.id.startsWith("data:") },
];

/**
 * What can wait for the road (D112, D113), day by day: the day before or that morning. The Go app will show these on
 * the day itself; until then they're here and on the trip book's day pages.
 */
function OnTheWay({ items, plan, line }: { items: PlanItem[]; plan: PlanResult; line: (i: PlanItem, isDone: boolean) => ReactNode }) {
  const days = [...new Set(items.map((i) => i.day))];
  return (
    <div className="grid gap-3 border-t pt-4">
      <div className="grid gap-0.5">
        <h3 className="text-base font-semibold">On the way</h3>
        <p className="text-sm text-muted-foreground">
          {plural(items.length, "thing")} that can wait for the road: the day before, or that morning.
        </p>
      </div>
      {days.map((n) => {
        const d = plan.days.find((x) => x.number === n);
        return (
          <div key={n ?? "trip"} className="grid gap-1">
            <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{d ? `Day ${d.number} · ${dayText(d.date)}` : "The whole trip"}</h4>
            <ul>{items.filter((i) => i.day === n).map((i) => line(i, false))}</ul>
          </div>
        );
      })}
    </div>
  );
}

/** What a done line says settled it. */
const settledBy = (i: PlanItem) => (i.kind === "call" ? "Kept as it is" : (i.settled ?? "Done"));

const EXPORTS: { kind: ExportKind; title: string; what: string; action: string }[] = [
  { kind: "trip-gpx", title: "Starter GPX for the whole trip", what: "Gaps marked at both ends, for your own route tool to finish. Each day has its own GPX on its card.", action: "GPX" },
  { kind: "ics", title: "Calendar file", what: "One all-day event per day, with the night's stop.", action: "Calendar" },
  { kind: "trip-book", title: "Trip book", what: "The brief and a page per day, to print or save as a PDF for when there's no signal.", action: "Trip book" },
  { kind: "plan-file", title: "Plan file", what: "A copy to keep. Open it again from the Plan page, here or on another device.", action: "Plan file" },
];

export function Qr({ text, className = "size-40 rounded-xl p-1.5" }: { text: string; className?: string }) {
  const svg = useMemo(() => {
    try {
      const qr = qrcode(0, "L");
      qr.addData(text);
      qr.make();
      return qr.createSvgTag({ cellSize: 3, margin: 2, scalable: true });
    } catch {
      return null;
    }
  }, [text]);
  if (!svg) return <p className="text-muted-foreground">This plan is too long for a QR code: send yourself the link instead.</p>;
  return <div className={cn("shrink-0 bg-white ring-1 ring-border", className)} dangerouslySetInnerHTML={{ __html: svg }} />;
}

function Copy({ text, label, variant = "outline" }: { text: string; label: string; variant?: "default" | "outline" }) {
  const [ok, setOk] = useState(false);
  return (
    <Button
      variant={variant}
      size="sm"
      onPress={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        });
      }}
    >
      {ok ? <Icons.Check data-icon="inline-start" /> : <Icons.Share2 data-icon="inline-start" />}
      {ok ? "Copied" : label}
    </Button>
  );
}

/**
 * The to-do (D64): what's left before the trip, by group, then what can wait for the road, day by day (D112, D113), and
 * what's done. On the planning page under Before you go, and on its own in the riding view on the phone (D114).
 */
export function ToDoCard({
  plan,
  readOnly,
  done,
  onDone,
  onShowDay,
}: Pick<Props, "plan" | "readOnly" | "done" | "onDone" | "onShowDay">) {
  const base = useId();
  const list = toDo(plan.items, plan.choices);
  const [showDone, setShowDone] = useState(false);
  // One line: a tick for the checks the rider settles here; nights settle on their day card, calls in the walk-through.
  const line = (i: PlanItem, isDone: boolean) => {
    const id = `${base}-${i.id}`;
    // The food heads-up on the way (D112) is ticked here like a check.
    const ticks = (i.kind === "todo" || i.kind === "headsup") && !isNightLine(i);
    return (
      <li key={i.id} className="flex items-start gap-2.5 border-b py-2.5 last:border-b-0">
        {ticks ? (
          <Checkbox id={id} isSelected={done.includes(i.id)} isDisabled={readOnly} onChange={() => onDone(i.id)} className="mt-0.5" />
        ) : isDone ? (
          <Icons.Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        ) : i.kind === "call" ? (
          <Icons.Route className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        ) : (
          <Icons.Bed className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        <div className="grid min-w-0 flex-1 gap-0.5">
          {ticks ? (
            <Label htmlFor={id} className={cn("leading-snug font-normal", isDone && "text-muted-foreground line-through")}>
              {i.title}
            </Label>
          ) : (
            <span className={cn("leading-snug", isDone && "text-muted-foreground")}>{i.title}</span>
          )}
          {isDone ? (
            !ticks && <span className="text-xs text-muted-foreground">{settledBy(i)}</span>
          ) : (
            i.why && i.kind !== "call" && <span className="text-xs text-muted-foreground">{i.why}</span>
          )}
        </div>
        {i.day !== null && (
          <Button variant="outline" size="xs" onPress={() => onShowDay(i.day!, isNightLine(i) ? "sleep" : undefined)} aria-label={`Go to day ${i.day}`}>
            Day {i.day}
            <Icons.ChevronRight data-icon="inline-end" />
          </Button>
        )}
      </li>
    );
  };
  const groups = (items: PlanItem[], isDone: boolean) =>
    GROUPS.map((g) => {
      const mine = items.filter(g.test);
      if (!mine.length) return null;
      return (
        <div key={g.title} className="grid gap-1">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.title}</h3>
          <ul>{mine.map((i) => line(i, isDone))}</ul>
        </div>
      );
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-semibold">To do</CardTitle>
        <CardDescription>
          {list.open.length > 0 && `${plural(list.open.length, "thing")} to sort out before you go. Each line takes you to its day. `}
          {OPENING_REMINDER}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {list.open.length === 0 ? (
          <div className="flex items-center gap-3 rounded-2xl bg-primary/8 px-4 py-3.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
              <Icons.Check className="size-4" aria-hidden="true" />
            </span>
            <span className="text-base font-semibold">{list.onTheWay.length ? "Hooray! Everything before you go is taken care of!" : "Hooray! Everything is taken care of!"}</span>
          </div>
        ) : (
          groups(list.open, false)
        )}
        {list.onTheWay.length > 0 && <OnTheWay items={list.onTheWay} plan={plan} line={line} />}
        {list.done.length > 0 && (
          <div className="grid gap-4">
            <div>
              <Button variant="link" size="sm" className="px-0" onPress={() => setShowDone(!showDone)}>
                {showDone ? "Hide what's done" : `Show the ${list.done.length} done`}
                <Icons.ChevronDown data-icon="inline-end" className={cn("transition-transform", showDone && "rotate-180")} />
              </Button>
            </div>
            {showDone && groups(list.done, true)}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function BeforeYouGo({ plan, free, readOnly, isPrivate, done, onDone, onShowDay, onExport, links }: Props) {
  const base = useId();
  const list = toDo(plan.items, plan.choices);
  const [qr, setQr] = useState(false);
  if (free) {
    return (
      <Locked title="Before you go">
        {plural(list.open.length, "thing")} to sort out before you go, {list.onTheWay.length} more on the way. The list, the trip book, GPX and calendar files, sharing and sending the plan to your phone,
        with a Trip Pass.
      </Locked>
    );
  }

  return (
    <section aria-labelledby={`${base}-title`} className="grid gap-5">
      <h2 id={`${base}-title`} className="text-2xl font-bold tracking-tight">
        Before you go
      </h2>
      <ToDoCard plan={plan} readOnly={readOnly} done={done} onDone={onDone} onShowDay={onShowDay} />

      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-semibold">Take it with you</CardTitle>
        </CardHeader>
        <CardContent className="grid">
          {EXPORTS.map((x) => (
            <div key={x.kind} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
              <div className="grid min-w-0 flex-[1_1_240px]">
                <span className="font-semibold">{x.title}</span>
                <span className="text-xs text-muted-foreground">{x.what}</span>
              </div>
              <Button variant="outline" size="sm" onPress={() => onExport(x.kind)}>
                <Icons.Download data-icon="inline-start" />
                {x.action}
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-semibold">Share, and send to your phone</CardTitle>
          <CardDescription>
            {isPrivate
              ? "Your own route stays private, so there are no links to share with others."
              : "Read-only links. The link holds the plan itself; nothing is stored on our side."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {!isPrivate && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>The full plan: riding partners can keep their own copy.</span>
                <Copy text={links.full} label="Copy the link" variant="default" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>Where I'll be: dates and nightly stops only.</span>
                <Copy text={links.itinerary} label="Copy the link" />
              </div>
            </>
          )}
          <div className="grid gap-3 rounded-2xl bg-muted px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">Send to my phone</span>
              <Button variant="outline" size="sm" onPress={() => setQr(!qr)}>
                {qr ? "Hide the QR code" : "Show a QR code"}
              </Button>
            </div>
            {qr && (
              <div className="flex flex-wrap items-center gap-4">
                <Qr text={links.full} />
                <p className="max-w-xs text-muted-foreground">
                  {/* A rider's own route on their own phone (D115, 188): the prototype's laptop sends the route. */}
                  {isPrivate && "For your own phone only: your route stays private. "}
                  Scan it with your phone's camera. The plan opens in your phone's browser, with no account. In this prototype the link points to this
                  computer{isPrivate ? ", which sends your route to your phone" : ""}.
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
