import { Icons, StretchCard } from '@dpg/ui';

export const Result = () => (
  <div className="max-w-md">
    <StretchCard
      rank={1}
      name="Valencia → El Vendrell"
      facts="7 days · 344 km · 49 km a day · ↑ 285 m a day · Easy-moderate"
      when="Best in May: best-time 87 of 100"
      why={['Coast & beaches: strong here', 'Villages & heritage: strong here']}
      watch={['a steep 2 km at 7%', '4 audit warnings: details with a Trip Pass']}
      checks={['14 of 120 places to stay publish no opening season: check dates ahead.', 'Climbing is unknown for 2.1 km of this stretch.']}
      planHref="#plan"
      onCompare={() => {}}
    />
  </div>
);

export const Chosen = () => (
  <div className="max-w-md">
    <StretchCard
      rank={2}
      name="Alcossebre → Blanes"
      facts="7 days · 356 km · 51 km a day · ↑ 374 m a day · Easy-moderate"
      when="Best in May: best-time 85 of 100"
      why={['Coast & beaches: strong here']}
      watch={['14 km on busy roads', 'a steep 2 km at 9%']}
      checks={['No climate data for part of this stretch.']}
      chosen
      comparing
      planHref="#plan"
      onCompare={() => {}}
    />
  </div>
);

export const OwnPick = () => (
  <div className="max-w-md">
    <StretchCard
      name="Barcelona → Narbonne"
      facts="7 days · 384 km · 55 km a day · ↑ at least 307 m a day · at least Easy-moderate"
      when="Best in October: best-time 83 of 100"
      why={['Villages & heritage: strong here']}
      watch={['16 km on busy roads', 'a steep 2 km at 7%']}
      checks={[]}
      planHref="#plan"
    />
  </div>
);

/** What goes in the card comes under the checks: here, what there is to read about the stretch, one line until opened. */
export const WithReading = () => (
  <div className="max-w-md">
    <StretchCard
      rank={1}
      name="Mavromati → Astakos"
      facts="7 days: 6 riding, 1 rest · 299 km · 50 km a day · ↑ 442 m a day · Easy-moderate"
      when="Best in April: best-time 82 of 100"
      why={[]}
      watch={['211 km on busy roads', 'a steep 2 km at 6%']}
      checks={['No climate data for part of this stretch.']}
      planHref="#plan"
      onCompare={() => {}}
    >
      <details open className="text-sm">
        <summary className="flex cursor-pointer items-center gap-2 font-medium text-primary">
          <Icons.TextAlignStart className="size-4 shrink-0" aria-hidden />
          1 trip report
          <Icons.ChevronDown className="size-3.5 shrink-0" aria-hidden />
        </summary>
        <div className="mt-3 flex flex-col gap-1">
          <a href="#report" className="font-semibold text-primary underline underline-offset-2">
            Seven days from Igoumenitsa to Patras
          </a>
          <span className="text-xs text-muted-foreground">Trip report · Swissbiking · ridden May 2024</span>
          <span>Distance and climbing for every day, on e-bikes, and honest about trucks, rough tarmac and the few EV8 signs.</span>
        </div>
      </details>
    </StretchCard>
  </div>
);
