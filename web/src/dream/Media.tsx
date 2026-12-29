/**
 * Photos and "Read and watch" in Dream (D116): the route's lead photo, the section under the route's calendar and map,
 * and what opens from the one line on a stretch's card. Photos are our own copies, each naming its place and
 * photographer. Entries are other people's pages and videos, always links in a new tab, never players.
 */
import {
  type Entry,
  entryFacts,
  firstOf,
  mediaLine,
  type Photo,
  photoPlace,
  photoUrl,
  type PlacedEntry,
  type PlacedMedia,
  type RouteMedia,
  type StretchMedia,
} from "@dpg/dream";
import { Button, cn, Icons } from "@dpg/ui";
import { type ReactNode, useState } from "react";

/** Where riders and authors can write to us; the line shows once an address is chosen (D116, L1). */
const CONTACT: string | undefined = import.meta.env.VITE_CONTACT_EMAIL || undefined;

const out = { target: "_blank", rel: "noreferrer noopener" };
const link = "underline underline-offset-2 hover:text-foreground";

/** One of our photos, filling its box; nothing at all when its file isn't there. */
function Img({ route, photo, sizes, eager, onGone, className }: { route: string; photo: Photo; sizes: string; eager?: boolean; onGone: () => void; className?: string }) {
  return (
    <img
      src={photoUrl(route, photo, "small")}
      srcSet={`${photoUrl(route, photo, "small")} 640w, ${photoUrl(route, photo)} ${photo.width}w`}
      sizes={sizes}
      alt={photo.alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={onGone}
      style={{ objectPosition: photo.focus }}
      className={cn("block w-full bg-muted object-cover", className)}
    />
  );
}

/** A photo with its place and photographer under it. */
export function PhotoFigure({ route, photo, place = photo.place, sizes, eager, className, ratio }: {
  route: string;
  photo: Photo;
  place?: string;
  sizes: string;
  eager?: boolean;
  className?: string;
  ratio: string;
}) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <figure className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Img route={route} photo={photo} sizes={sizes} eager={eager} onGone={() => setGone(true)} className={cn("rounded-2xl", ratio)} />
      <figcaption className="text-xs text-muted-foreground">
        <span className="text-foreground">{place}</span> · Photo:{" "}
        <a href={photo.byUrl ?? photo.source} {...out} className={link}>
          {photo.by}
        </a>
      </figcaption>
    </figure>
  );
}

/** The lead photo across the top of a route's card, with its credit on it. */
export function CardPhoto({ route, photo }: { route: string; photo: Photo }) {
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <figure className="relative -mt-(--card-spacing)">
      <Img route={route} photo={photo} sizes="(min-width: 640px) 510px, 100vw" eager onGone={() => setGone(true)} className="aspect-video" />
      <figcaption className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] rounded-full bg-black/60 px-2.5 py-1 text-xs text-white">
        {photo.place} · Photo:{" "}
        <a href={photo.byUrl ?? photo.source} {...out} className="underline underline-offset-2">
          {photo.by}
        </a>
      </figcaption>
    </figure>
  );
}

const KIND_ICON = { report: Icons.TextAlignStart, article: Icons.TextAlignStart, essay: Icons.TextAlignStart, guide: Icons.BookOpen, video: Icons.CirclePlay, series: Icons.CirclePlay };

function Reading({ entry }: { entry: Entry | PlacedEntry }) {
  const Icon = KIND_ICON[entry.kind];
  return (
    <li className="flex gap-3 border-t py-3.5">
      <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
      <div className="flex min-w-0 flex-col gap-0.5 text-sm">
        <span>
          <a href={entry.url} {...out} className="font-semibold text-primary underline underline-offset-2 hover:no-underline">
            {entry.title}
            <Icons.ExternalLink className="ml-1 inline size-3.5 align-[-2px]" aria-label="opens in a new tab" />
          </a>
          {entry.more?.map((m) => (
            <span key={m.url}>
              {" · "}
              <a href={m.url} {...out} className="text-primary underline underline-offset-2 hover:no-underline">
                {m.label}
                <Icons.ExternalLink className="ml-1 inline size-3.5 align-[-2px]" aria-label="opens in a new tab" />
              </a>
            </span>
          ))}
        </span>
        <span className="text-xs text-muted-foreground">{entryFacts(entry)}</span>
        <span className="text-pretty">{entry.line}</span>
        {entry.covers && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Icons.MapPin className="size-3.5 shrink-0" aria-hidden />
            {entry.covers}
          </span>
        )}
      </div>
    </li>
  );
}

/** Entries under a heading, in one column or, on the route page, two. */
function ReadingList({ title, entries, wide }: { title: ReactNode; entries: Entry[]; wide?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      {title}
      <ul className={cn("grid", wide && "lg:grid-cols-2 lg:gap-x-10")}>
        {entries.map((e) => (
          <Reading key={e.id} entry={e} />
        ))}
      </ul>
    </div>
  );
}

/** "See it, read about it": the route's photos and reading, on the route page before the rider asks for a stretch. */
export function RouteMediaSection({ media, placed }: { media: RouteMedia; placed: PlacedMedia }) {
  const [allPhotos, setAllPhotos] = useState(false);
  const [allReading, setAllReading] = useState(false);
  const photos = allPhotos ? placed.photos : firstOf(placed.photos, media.firstPhotos);
  const along = allReading ? placed.along : firstOf(placed.along, media.firstReading);
  return (
    <section aria-labelledby="media-title" className="flex flex-col gap-6">
      <div className="flex flex-col gap-3.5">
        <h2 id="media-title" className="text-xl font-semibold">
          See it, read about it
        </h2>
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
          {photos.map((p) => (
            <PhotoFigure key={p.id} route={media.route} photo={p} place={photoPlace(p)} sizes="(min-width: 1024px) 20vw, (min-width: 640px) 33vw, 50vw" ratio="aspect-4/3" />
          ))}
        </div>
        {placed.photos.length > firstOf(placed.photos, media.firstPhotos).length && (
          <Button variant="outline" size="sm" className="w-fit" onPress={() => setAllPhotos(!allPhotos)}>
            {allPhotos ? "Show fewer photos" : `Show all ${placed.photos.length} photos`}
          </Button>
        )}
      </div>
      {placed.whole.length > 0 && <ReadingList wide title={<h3 className="text-base font-semibold">About the whole route</h3>} entries={placed.whole} />}
      {along.length > 0 && (
        <div className="flex flex-col gap-2">
          <ReadingList wide title={<h3 className="text-base font-semibold">Along the way, west to east</h3>} entries={along} />
          {placed.along.length > firstOf(placed.along, media.firstReading).length && (
            <Button variant="outline" size="sm" className="w-fit" onPress={() => setAllReading(!allReading)}>
              {allReading ? "Show fewer" : `Show all ${placed.along.length}`}
            </Button>
          )}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        These open other people's sites and videos. We chose them; we don't run them.
        {CONTACT && (
          <>
            {" "}
            Is this yours, or is something wrong?{" "}
            <a href={`mailto:${CONTACT}`} className={link}>
              Write to us
            </a>
            .
          </>
        )}
      </p>
    </section>
  );
}

/** The one line on a stretch's card, and what it opens in place. */
export function StretchFold({ route, media }: { route: string; media: StretchMedia }) {
  const [whole, setWhole] = useState(false);
  const line = mediaLine(media);
  if (!line) return null;
  const Icon = media.photos.length ? Icons.Camera : Icons.TextAlignStart;
  return (
    <details className="group/media text-sm">
      <summary className="flex cursor-pointer items-center gap-2 font-medium text-primary">
        <Icon className="size-4 shrink-0" aria-hidden />
        {line}
        <Icons.ChevronDown className="size-3.5 shrink-0 transition-transform group-open/media:rotate-180" aria-hidden />
      </summary>
      <div className="mt-3 flex flex-col gap-4">
        {media.photos.map((p) => (
          <PhotoFigure key={p.id} route={route} photo={p} place={photoPlace(p)} sizes="(min-width: 640px) 560px, 100vw" ratio="aspect-video" />
        ))}
        {media.about.length > 0 ? (
          <div className="flex flex-col gap-1">
            <ReadingList title={<h3 className="font-semibold">About this stretch</h3>} entries={media.about} />
            {media.whole.length > 0 &&
              (whole ? (
                <ReadingList title={<h3 className="mt-2 font-semibold">About the whole route</h3>} entries={media.whole} />
              ) : (
                <Button variant="outline" size="sm" className="w-fit" onPress={() => setWhole(true)}>
                  And {media.whole.length} about the whole route
                </Button>
              ))}
          </div>
        ) : (
          media.whole.length > 0 && (
            <ReadingList
              title={
                <>
                  <p className="text-muted-foreground">We haven't found anything to read or watch about this stretch itself.</p>
                  <h3 className="font-semibold">About the whole route</h3>
                </>
              }
              entries={media.whole}
            />
          )
        )}
      </div>
    </details>
  );
}
