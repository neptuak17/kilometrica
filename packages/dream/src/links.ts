/**
 * Checking that what "Read and watch" links to is still there (D116; `npm run links`, run with each audit). Only an
 * entry that is clearly gone is hidden. A site that refuses automatic checks is there, so its entry stays (as D51),
 * and so does one we couldn't reach, which is reported to look at by hand.
 */

export type Verdict = "there" | "refused" | "gone" | "unsure";

export interface Answer {
  /** The HTTP status, or null when there was no answer. */
  status: number | null;
  /** The address answered from, after redirects. */
  finalUrl?: string;
  /** Why there was no answer: "ENOTFOUND", "timeout"… */
  error?: string;
}

const REFUSED = [401, 403, 405, 406, 429, 451, 999];

/** What to ask for an address: YouTube's pages answer 200 for missing videos, its oEmbed address doesn't. */
export function askFor(url: string): string {
  return /^https:\/\/(www\.)?youtube\.com\//.test(url) ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}` : url;
}

const path = (url: string) => new URL(url).pathname.replace(/\/+$/, "");

export function judge(url: string, a: Answer): Verdict {
  if (a.status === null) return a.error === "ENOTFOUND" ? "gone" : "unsure";
  if (a.status === 404 || a.status === 410) return "gone";
  if (REFUSED.includes(a.status)) return "refused";
  if (a.status < 200 || a.status >= 300) return "unsure";
  // Sent to the site's front page: the page itself has probably been taken down.
  if (a.finalUrl && askFor(url) === url && path(url) !== "" && path(a.finalUrl) === "") return "unsure";
  return "there";
}

/** The list's text with one address marked gone, and nothing else touched. */
export function markGone(text: string, url: string, day: string): string {
  const key = `"url": ${JSON.stringify(url)}`;
  const at = text.indexOf(key);
  if (at < 0 || text.indexOf(key, at + 1) >= 0) throw new Error(`${url} isn't in the list exactly once`);
  const indent = text.slice(text.lastIndexOf("\n", at) + 1, at);
  return `${text.slice(0, at + key.length)},\n${indent}"gone": "${day}"${text.slice(at + key.length)}`;
}
