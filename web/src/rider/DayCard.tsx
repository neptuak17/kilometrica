/**
 * A day card (11.6) in the new look (D53, D54): one day in the rider's own terms. In the teaser it shows the outline
 * only (D45); with the Trip Pass, water and food, heads-ups, highlights, where to sleep (places with their links,
 * D48), plan B and bail-out.
 */
import {
  bedsFor,
  bedKinds,
  bedsKnown,
  bookingSearches,
  CAPS,
  chosenBed,
  clock,
  day as dayText,
  dayItems,
  dayStory,
  directions,
  hours,
  isNightLine,
  isOnTheWay,
  km,
  monthOf,
  nightChoice,
  nightStay,
  opening,
  placeKind,
  placeLinks,
  placeTitle,
  railLinks,
  STEEP,
  WILD_CAMP,
  wikiLinks,
  type DayPlan,
  type Handoff,
  type PlanData,
  type PlanItem,
  type PlanResult,
  sleepNoun,
  stayDates,
  stopName,
} from "@dpg/planner";
import { Badge, Button, Card, CardContent, Checkbox, cn, Icons, Label, LinkButton } from "@dpg/ui";
import { type ReactNode, useId, useState } from "react";
import { dayFacts, dayWeather, MAX_REST_LENGTH, restFacts, restLengthOf } from "@dpg/planner";
import { looksUp, openPhoto } from "./photos";

const EFFORT = { within: "within your level", harder: "a harder day", beyond: "beyond your selected level" } as const;

/**
 * Handoffs to other sites (D41): each opens in a new tab. Street-level photos (D58) come last, after "See it:", and
 * are left off paper, which can't open them.
 */
export function Links({ links, size = "xs" }: { links: Handoff[]; size?: "xs" | "sm" }) {
  const unique = links.filter((l, i) => links.findIndex((x) => x.url === l.url) === i);
  if (!unique.length) return null;
  const button = (l: Handoff) => (
    <LinkButton
      key={l.url}
      href={l.url}
      target="_blank"
      rel="noreferrer noopener"
      variant="outline"
      size={size}
      className="h-auto min-h-6 max-w-full py-1 text-left whitespace-normal"
      // Mapillary and Panoramax: their nearest photo, looked up on tap (D58).
      onClick={looksUp(l) ? (e) => openPhoto(l) && e.preventDefault() : undefined}
    >
      {l.label}
      <Icons.ExternalLink data-icon="inline-end" />
    </LinkButton>
  );
  const street = unique.filter((l) => l.kind === "street");
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {unique.filter((l) => l.kind !== "street").map(button)}
      {street.length > 0 && (
        <span className="flex flex-wrap items-center gap-1.5 print:hidden">
          <span className="text-xs text-muted-foreground">See it:</span>
          {street.map(button)}
        </span>
      )}
    </span>
  );
}

/** A place to sleep: its name on the left, Choose top right on every row, its links on a line of their own (D96). */
const ROW = "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 border-b px-3.5 py-2.5 last:border-b-0";

/**
 * The rider's own decision is a filled button, a handoff an outline one (D96). Once the night is settled, the choice
 * stays filled and the other places' Choose steps back to outline.
 */
function ChooseButton({ chosen, settled, onPress }: { chosen: boolean; settled: boolean; onPress: () => void }) {
  return (
    <Button variant={settled && !chosen ? "outline" : "default"} size="xs" onPress={onPress}>
      {chosen ? (
        <>
          <Icons.Check data-icon="inline-start" />
          Chosen
        </>
      ) : (
        "Choose"
      )}
    </Button>
  );
}

/** A labelled part of the card: the label on the left, the content beside it (stacked when narrow). */
function Part({ icon, label, tone, id, children }: { icon: ReactNode; label: string; tone?: string; id?: string; children: ReactNode }) {
  return (
    <div id={id} className="grid scroll-mt-4 gap-x-5 gap-y-1.5 border-t pt-4 sm:grid-cols-[9.5rem_minmax(0,1fr)]">
      <div className={cn("flex items-center gap-2 self-start font-semibold [&_svg]:size-4", tone)}>
        {icon}
        {label}
      </div>
      <div className="grid min-w-0 gap-2">{children}</div>
    </div>
  );
}

function Done({ id, on, onToggle }: { id: string; on: boolean; onToggle: () => void }) {
  return <Checkbox id={id} isSelected={on} onChange={onToggle} aria-label="Done" className="mt-0.5" />;
}

/** A day's items within the attention budget: `cap` shown, the rest behind "N more" (11.6). Each opens its why. */
function ItemList({ items, cap, done, onDone }: { items: PlanItem[]; cap?: number; done?: string[]; onDone?: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const base = useId();
  const shown = open || cap === undefined ? items : items.slice(0, cap);
  const more = items.length - shown.length;
  return (
    <>
      <ul className="grid gap-2">
        {shown.map((i) => (
          <li key={i.id} className={cn("flex items-start gap-2.5", done?.includes(i.id) && "text-muted-foreground line-through")}>
            {onDone && <Done id={`${base}-${i.id}`} on={done?.includes(i.id) ?? false} onToggle={() => onDone(i.id)} />}
            <div className="grid min-w-0 gap-1.5">
              <details className="group">
                <summary className="cursor-pointer list-none">
                  {i.title}
                  <span className="ml-1.5 text-xs text-primary group-open:hidden">Why</span>
                </summary>
                <div className="mt-1 grid gap-1 text-muted-foreground">
                  <p>{i.why}</p>
                  {i.evidence.source && <p className="text-xs">Source: {i.evidence.source}</p>}
                </div>
              </details>
              <Links links={i.handoffs} />
            </div>
          </li>
        ))}
      </ul>
      {more > 0 && !open && (
        <div>
          <Button variant="link" size="sm" className="px-0" onPress={() => setOpen(true)}>
            +{more} more
          </Button>
        </div>
      )}
    </>
  );
}

interface Props {
  plan: PlanResult;
  data: PlanData;
  day: DayPlan;
  free: boolean;
  readOnly: boolean;
  choices: { done: string[]; booked: number[]; beds: Record<number, string> };
  onLockNight: (night: number, stopId: string) => void;
  onToggleBooked: (night: number) => void;
  onChooseBed: (night: number, placeId: string | null) => void;
  /** Sleep at one of the night's other options: the night moves to its stop (D72). */
  onStay: (night: number, stopId: string, placeId: string) => void;
  /** Move a rest day to after another riding day, or remove it (D74). */
  onMoveRest: (from: number, to: number) => void;
  onRemoveRest: (afterRide: number) => void;
  /** A longer or shorter stay (D80): so many rest days in a row here. */
  onRestLength: (afterRide: number, days: number) => void;
  onToggleRest: (ride: number) => void;
  onDone: (id: string) => void;
  onGpx: (day: DayPlan) => void;
  onClose?: () => void;
  onNext?: () => void;
  /**
   * The riding view on the phone (D114): choosing a place, Booked and ticks stay; moving nights, rest days and longer
   * stays are planning, behind "Change the plan"; places to stay and bail-out stations get Directions.
   */
  riding?: boolean;
}

export function DayCard({
  plan,
  data,
  day: d,
  free,
  readOnly,
  choices,
  onLockNight,
  onToggleBooked,
  onChooseBed,
  onStay,
  onMoveRest,
  onRemoveRest,
  onRestLength,
  onToggleRest,
  onDone,
  onGpx,
  onClose,
  onNext,
  riding = false,
}: Props) {
  const ids = useId();
  const mine = dayItems(plan.items, d.number);
  // The night's own line is settled in Sleep below, so the day's to-dos leave it out (D64).
  const todos = mine.todos.filter((i) => !isNightLine(i));
  // Split by when, as the to-do is (D112): what needs time, and what can wait for the road.
  const todosBefore = todos.filter((i) => !isOnTheWay(i));
  const todosWay = todos.filter(isOnTheWay);
  // Directions come first on the phone (D114).
  const linksOf = (p: Parameters<typeof placeLinks>[0] & { lat: number; lon: number }) => (riding ? [directions(p), ...placeLinks(p)] : placeLinks(p));
  const all = (kind: PlanItem["kind"]) => plan.items.filter((i) => i.day === d.number && i.kind === kind);
  const { night, unloaded, waterFood, thinned, longest, stations, beds, options, bedsUnloaded, month } = dayFacts(plan, data, d, free);
  const range = d.hoursFast !== d.hoursSlow && Math.abs(d.hoursSlow - d.hoursFast) > 0.05;
  const ride = d.kind === "ride";
  const isLastRide = d.ride === plan.days.filter((x) => x.kind === "ride").length;
  // Only a long steep stretch is worth a line (D75).
  const steepShown = !!d.steepest && d.steepest.grade > STEEP(plan.level.level).grade;
  const rest = d.kind === "rest" && !free ? restFacts(plan, data, d) : null;
  const stayLength = rest ? restLengthOf(plan.inputs, rest.afterRide) : 1;
  // The usual weather (D77): climate normals, free like the rest of Dream's data.
  const weather = dayWeather(data, d);
  const next = plan.days.find((x) => x.number === d.number + 1);
  const unloadedText = unloaded.map(([a, b]) => `km ${a}–${b}`).join(", ");
  // The place chosen for the night, while it is still one of this town's (D64).
  const chosen = night ? chosenBed(data, night, choices, plan.inputs.sleep)?.id : undefined;
  const wild = !!night && choices.beds[night.index] === WILD_CAMP;
  // Once the night has the rider's choice (D95), the other places' Choose steps back (D96).
  const settled = !!night && !!nightChoice(data, night, choices, plan.inputs.sleep);
  // When none of our places suit: the big booking sites, searched for the stop and its nights (D60).
  const search = night ? bookingSearches(night, { ...plan.inputs, restAfter: plan.restAfter }) : [];
  const stay = night ? nightStay(night, plan.restAfter, plan.inputs) : undefined;
  const headsups = all("headsup");
  const highlights = all("highlight");

  return (
    <Card id="day-card" className="scroll-mt-4 break-inside-avoid">
      <CardContent className="grid gap-5 px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid min-w-0 gap-1">
            <span className="text-xs text-muted-foreground">
              Day {d.number} · {dayText(d.date)}
            </span>
            <h2 className="text-2xl font-bold tracking-tight text-balance">{ride ? `${d.startName} → ${d.endName}` : `Rest day at ${d.endName}`}</h2>
            {ride && (
              <span className="text-base tabular-nums">
                {km(d.km)} km · {Math.round(d.climbM).toLocaleString("en-GB")} m of climbing
                {d.unknownKm >= 1 && <span className="text-unknown-foreground"> (at least: terrain unknown for {km(d.unknownKm)} km)</span>}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {ride && (
              <span className="inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1 text-xs">
                <span className={cn("size-2.5 rounded-full", d.effort === "within" ? "bg-effort-within" : d.effort === "harder" ? "bg-effort-harder" : "bg-effort-beyond")} />
                {EFFORT[d.effort][0]!.toUpperCase() + EFFORT[d.effort].slice(1)}
              </span>
            )}
            {onClose && (
              <Button variant="ghost" size="icon-sm" aria-label="Back to the trip" onPress={onClose} className="print:hidden">
                <Icons.X />
              </Button>
            )}
          </div>
        </div>

        {ride && (
          <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-muted px-4 py-3.5 tabular-nums sm:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">Riding</dt>
              <dd className="font-semibold">{range ? `${hours(d.hoursFast)}–${hours(d.hoursSlow)}` : hours(d.hoursSlow)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">With stops</dt>
              <dd className="font-semibold">about {hours(d.hoursSlow + d.stopsMin / 60)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Off at, in by</dt>
              <dd className="font-semibold">
                {clock(d.startMinutes)}, {clock(d.endMinutes)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Sunset</dt>
              <dd className="font-semibold">{d.sunset !== null ? `${clock(d.sunset)}${d.clockApprox ? " (approx.)" : ""}` : "–"}</dd>
            </div>
          </dl>
        )}
        {ride && (range || steepShown) && (
          <p className="-mt-2 text-xs text-muted-foreground">
            {range && "A range, since the surface is unknown on part of the day. "}
            {steepShown && `Steepest ${d.steepest!.lengthKm} km: ${Math.round(d.steepest!.grade)}% at km ${Math.round(d.steepest!.atKm)}.`}
          </p>
        )}

        {/* A rest day's card says why it's there instead (D74). */}
        {!rest && <p className="text-base leading-relaxed">{dayStory(data, d, plan.items)}</p>}
        {weather && <p className={cn("text-sm text-muted-foreground", !rest && "-mt-3")}>{weather}</p>}

        {free ? (
          <div className="flex items-start gap-2 rounded-2xl border border-dashed px-4 py-3 text-muted-foreground">
            <Icons.Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Water and food, heads-ups, highlights, where to sleep and the plan B for this day, with a Trip Pass.
          </div>
        ) : (
          <div className="grid gap-4">
            {rest && (
              <>
                <Part icon={<Icons.Bed />} label="Rest day">
                  <span>{d.rest?.why ?? `A day off the bike at ${d.endName}.`} Another night in the same place.</span>
                </Part>
                {rest.sights.length > 0 && (
                  <Part icon={<Icons.Check />} label="What to see">
                    <ul className="grid gap-2">
                      {rest.sights.map((h) => (
                        <li key={h.id} className="grid gap-1">
                          <span>
                            <b>{h.name}</b> <span className="text-muted-foreground">{h.kind.replace("_", " ")}</span>
                          </span>
                          <Links links={wikiLinks(h, plan.languages)} />
                        </li>
                      ))}
                    </ul>
                  </Part>
                )}
                {rest.food.length > 0 && (
                  <Part icon={<Icons.Utensils />} label="Food">
                    <ul className="grid gap-1.5">
                      {rest.food.map(({ p, open }) => (
                        <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>
                            <b>{placeTitle(p, d.endName)}</b> <span className="text-muted-foreground">{p.kind.replace("_", " ")}</span>
                          </span>
                          {open && <Badge variant="secondary">Open that day</Badge>}
                          <Links links={placeLinks(p)} />
                        </li>
                      ))}
                    </ul>
                    <span className="text-xs text-muted-foreground">Open that day from their published hours; check the others.</span>
                  </Part>
                )}
                {rest.services.length > 0 && (
                  <Part icon={<Icons.MapPin />} label="In town">
                    <span>{rest.services.join(" · ")}</span>
                  </Part>
                )}
                {!readOnly && !riding && (
                  <Part icon={<Icons.Calendar />} label="Move it">
                    <ul className="grid gap-1.5">
                      {rest.moves.map((m) => (
                        <li key={m.afterRide} className="flex flex-wrap items-center gap-2">
                          <Button variant={m.current ? "secondary" : "outline"} size="xs" isDisabled={m.current} onPress={() => onMoveRest(rest.afterRide, m.afterRide)}>
                            {m.current && <Icons.Check data-icon="inline-start" />}
                            After day {plan.days.find((x) => x.ride === m.afterRide)?.number}: {stopName(m.stop)}
                          </Button>
                          <span className="text-xs text-muted-foreground">{m.text || "little to see"}</span>
                        </li>
                      ))}
                    </ul>
                    <span className="flex flex-wrap items-center gap-2">
                      {/* A longer stay in one town (D80): up to 3 rest days in a row. */}
                      {stayLength < MAX_REST_LENGTH && (
                        <Button variant="outline" size="xs" onPress={() => onRestLength(rest.afterRide, stayLength + 1)}>
                          Stay another day
                        </Button>
                      )}
                      <Button variant="ghost" size="xs" onPress={() => (stayLength > 1 ? onRestLength(rest.afterRide, stayLength - 1) : onRemoveRest(rest.afterRide))}>
                        {stayLength > 1 ? "One day fewer" : "Remove this rest day"}
                      </Button>
                      <span className="text-xs text-muted-foreground">Moving it changes only dates; a booking whose night moves goes back on the to-do.</span>
                    </span>
                  </Part>
                )}
              </>
            )}
            {ride && (
              <Part icon={<Icons.Droplet />} label="Water, food">
                {unloaded.length ? (
                  <>
                    {waterFood.length > 0 && <span className="tabular-nums">km {thinned.map((w) => Math.round(w.at)).join(" · ")}</span>}
                    <span className="flex items-start gap-1.5 text-unknown-foreground">
                      <Icons.CircleHelp className="mt-0.5 size-4 shrink-0" />
                      Places for {unloadedText} of this day didn't load: any there aren't shown.
                    </span>
                  </>
                ) : waterFood.length ? (
                  <span className="tabular-nums">
                    km {thinned.map((w) => Math.round(w.at)).join(" · ")}, longest gap {Math.round(longest)} km
                  </span>
                ) : (
                  <span>None that counts along this day: you judge what to carry.</span>
                )}
              </Part>
            )}
            {mine.calls.length > 0 && (
              <Part icon={<Icons.Route />} label="Your decision">
                <ItemList items={mine.calls} />
              </Part>
            )}
            {headsups.length > 0 && (
              <Part icon={<Icons.TriangleAlert />} label="Heads-up" tone="text-headsup-foreground">
                <ItemList items={headsups} cap={CAPS.headsup} />
              </Part>
            )}
            {highlights.length > 0 && (
              <Part icon={<Icons.Check />} label="Highlights" tone="text-highlight-foreground">
                <ItemList items={highlights} cap={CAPS.highlight} />
              </Part>
            )}
            {todosBefore.length > 0 && (
              <Part icon={<Icons.Flag />} label="Before you go">
                <ItemList items={todosBefore} done={choices.done} onDone={readOnly ? undefined : onDone} />
              </Part>
            )}
            {todosWay.length > 0 && (
              <Part icon={<Icons.Flag />} label="On the way">
                <ItemList items={todosWay} done={choices.done} onDone={readOnly ? undefined : onDone} />
              </Part>
            )}
            {night && (
              <Part icon={<Icons.Bed />} label="Sleep" id="day-sleep">
                <span>
                  <b>{stopName(night.stop)}</b>: {bedsKnown(night.beds, month, plan.inputs.sleep, !!night.own)}
                  {night.stop.station ? ` · station: ${night.stop.station}` : ""}
                </span>
                <span className="text-muted-foreground">{night.whyOther}</span>
                {night.wildCamp && <span>{night.wildCamp}</span>}
                {beds.length > 0 && (
                  <ul className="overflow-hidden rounded-2xl border">
                    {beds.slice(0, 6).map((p) => {
                      const code = p.months[monthOf(night.date)];
                      const open = code === "o" || code === "p";
                      const links = linksOf(p);
                      return (
                        <li key={p.id} className={cn(ROW, chosen === p.id && "bg-primary/8")}>
                          <div className="grid min-w-0">
                            <span className="font-semibold">
                              {placeTitle(p, stopName(night.stop))}
                              {p.detail.stars ? <span className="font-normal text-muted-foreground"> {String(p.detail.stars)}★</span> : null}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {placeKind(p)} · {km((p.access_m ?? 0) / 1000)} km off the route
                            </span>
                          </div>
                          {!readOnly && <ChooseButton chosen={chosen === p.id} settled={settled} onPress={() => onChooseBed(night.index, chosen === p.id ? null : p.id)} />}
                          {(open || links.length > 0) && (
                            <div className="col-span-full flex flex-wrap items-center gap-1.5">
                              {/* Only what we know: an unknown month is said once, on the night's line above (D61). */}
                              {open && <Badge variant="secondary">{code === "o" ? `Open in ${month}` : `Partly open in ${month}`}</Badge>}
                              <Links links={links} />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {bedsUnloaded && <span className="text-xs text-unknown-foreground">The names of places to stay here didn't load: the count above is from the route's stops.</span>}
                {beds.length > 0 && <span className="text-xs text-muted-foreground">Your kind of place first, then open, then nearest; never by quality: we have no prices or reviews.</span>}
                {search.length > 0 && (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1.5 print:hidden">
                    <span className="text-muted-foreground">
                      {beds.length ? "None of these suit? " : night.beds.count ? "" : `No known ${sleepNoun(plan.inputs.sleep)} here. `}Search for {night.stop.name ?? "places near this stop"},{" "}
                      {stayDates(stay!.checkIn, stay!.checkOut)}:
                    </span>
                    <Links links={search} />
                  </span>
                )}
                {options && (options.others.length > 0 || options.wildCamp) && (
                  <div className="grid gap-1.5">
                    <span className="font-medium">Other options</span>
                    <ul className="overflow-hidden rounded-2xl border">
                      {options.others.map(({ place: p, km: k, stop }) => {
                        const links = linksOf(p);
                        return (
                          <li key={p.id} className={ROW}>
                            <div className="grid min-w-0">
                              <span className="font-semibold">{placeTitle(p, stop ? stopName(stop) : null)}</span>
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {placeKind(p)} · {km(Math.abs(k))} km {k >= 0 ? "on" : "back"} · this day {km(d.km + k)} km
                              </span>
                            </div>
                            {!readOnly && !riding && stop && <ChooseButton chosen={false} settled={settled} onPress={() => onStay(night.index, stop.id, p.id)} />}
                            {links.length > 0 && (
                              <div className="col-span-full">
                                <Links links={links} />
                              </div>
                            )}
                          </li>
                        );
                      })}
                      {options.wildCamp && (
                        <li className={cn(ROW, wild && "bg-primary/8")}>
                          <div className="grid min-w-0">
                            <span className="font-semibold">Wild camp</span>
                            <span className="text-xs text-muted-foreground">If it's allowed and feasible here: your call.</span>
                          </div>
                          {!readOnly && <ChooseButton chosen={wild} settled={settled} onPress={() => onChooseBed(night.index, wild ? null : WILD_CAMP)} />}
                        </li>
                      )}
                    </ul>
                    {options.more > 0 && <span className="text-xs text-muted-foreground">And {options.more} more within 10 km.</span>}
                  </div>
                )}
                {!readOnly && (
                  <div className="grid gap-2.5 print:hidden">
                    <div className="flex items-center gap-2">
                      <Checkbox id={`${ids}-booked`} isSelected={choices.booked.includes(night.index)} onChange={() => onToggleBooked(night.index)} />
                      <Label htmlFor={`${ids}-booked`} className="font-normal">
                        Booked (keeps this night when the plan changes)
                      </Label>
                    </div>
                    {night.alternatives.length > 0 && !riding && (
                      <details className="group">
                        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-primary">
                          Stay somewhere else this night
                          <Icons.ChevronDown className="size-4 transition-transform group-open:rotate-180" />
                        </summary>
                        <ul className="mt-2 grid gap-1.5">
                          {night.alternatives.map((a) => {
                            const b = bedsFor(a.stop, plan.inputs.sleep, monthOf(night.date));
                            return (
                              <li key={a.stop.id} className="flex flex-wrap items-center gap-2">
                                <Button variant="outline" size="xs" onPress={() => onLockNight(night.index, a.stop.id)}>
                                  {stopName(a.stop)}
                                </Button>
                                <span className="text-xs text-muted-foreground tabular-nums">
                                  this day {km(a.dayKm)} km, next day {a.nextKm === null ? "–" : `${km(a.nextKm)} km`} · {b.count - b.closed ? [bedKinds(b.kinds), opening({ ...b, count: b.count - b.closed }, month)].filter(Boolean).join(", ") : `no known ${sleepNoun(plan.inputs.sleep)}`}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      </details>
                    )}
                  </div>
                )}
              </Part>
            )}
            {ride && plan.inputs.bailouts && stations.length > 0 && (
              <Part icon={<Icons.Train />} label="Bail-out">
                {riding ? (
                  <ul className="grid gap-1.5">
                    {stations.slice(0, 6).map((s) => (
                      <li key={s.p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="tabular-nums">
                          {s.p.name} (km {Math.round(s.at)})
                        </span>
                        <Links links={[directions(s.p)]} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="tabular-nums">
                    {stations
                      .slice(0, 6)
                      .map((s) => `${s.p.name} (km ${Math.round(s.at)})`)
                      .join(" · ")}
                  </span>
                )}
                {/* The operator and its bike rules (D63): no site takes the station and date in a link. */}
                <Links links={railLinks(stations.slice(0, 6).map((s) => s.p.country))} />
              </Part>
            )}
          </div>
        )}

        {(ride && !readOnly) || (onNext && next) ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-4 print:hidden">
            {ride && !readOnly && !riding && !isLastRide && !free && (
              <div className="flex items-center gap-2">
                <Checkbox id={`${ids}-rest`} isSelected={plan.restAfter.includes(d.ride!)} onChange={() => onToggleRest(d.ride!)} />
                <Label htmlFor={`${ids}-rest`} className="font-normal">
                  Rest day after this day
                </Label>
              </div>
            )}
            {ride && !readOnly && !free && (
              <Button variant="outline" size="sm" onPress={() => onGpx(d)}>
                <Icons.Download data-icon="inline-start" />
                Day {d.number} GPX
              </Button>
            )}
            <span className="flex-1" />
            {onNext && next && (
              <Button variant="link" className="px-0 font-semibold" onPress={onNext}>
                Day {next.number}: {next.kind === "rest" ? `rest at ${next.endName}` : `→ ${next.endName}`}
                <Icons.ChevronRight data-icon="inline-end" />
              </Button>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
