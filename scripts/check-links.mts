/**
 * Check every "Read and watch" link in Dream (D116), with each audit: `npm run links`. What's gone is marked in its
 * route's list (packages/dream/src/media/), which hides it from riders at once; the rest is only reported. Tell the
 * owner what was hidden, and suggest a replacement. `-- --dry` marks nothing.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { type Answer, askFor, judge, markGone, type Verdict } from "../packages/dream/src/links";
import type { RouteMedia } from "../packages/dream/src/media";

const DIR = resolve(import.meta.dirname, "../packages/dream/src/media");
const TIMEOUT_MS = 20_000;
/** When a link looks dead, one of these must answer, or it's our connection that is down and nothing is judged. */
const CONTROL = ["https://www.wikipedia.org/", "https://www.cloudflare.com/"];

async function answerOf(url: string): Promise<Answer> {
  try {
    // A plain, unnamed client; only the headers are read, never the page (the handbook alone is 30 MB).
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "user-agent": "Mozilla/5.0 (compatible; link check)" } });
    await res.body?.cancel();
    return { status: res.status, finalUrl: res.url };
  } catch (e) {
    const cause = (e as { cause?: { code?: string } }).cause;
    return { status: null, error: (e as Error).name === "TimeoutError" ? "timeout" : (cause?.code ?? (e as Error).message) };
  }
}

/** One address, tried again before it counts as anything but there. */
async function check(url: string): Promise<{ verdict: Verdict; answer: Answer }> {
  let answer = await answerOf(askFor(url));
  if (judge(url, answer) === "unsure" || judge(url, answer) === "gone") {
    await new Promise((r) => setTimeout(r, 3000));
    answer = await answerOf(askFor(url));
  }
  return { verdict: judge(url, answer), answer };
}

const online = async () => (await Promise.all(CONTROL.map(answerOf))).some((a) => a.status !== null && a.status < 500);

const dry = process.argv.includes("--dry");
const day = new Date().toISOString().slice(0, 10);
const WORDS: Record<Verdict, string> = { there: "there", refused: "refuses automatic checks, kept", gone: "GONE", unsure: "couldn't tell, kept: look at it by hand" };

for (const file of readdirSync(DIR).filter((f) => f.endsWith(".json"))) {
  const at = join(DIR, file);
  let text = readFileSync(at, "utf-8");
  const media = JSON.parse(text) as RouteMedia;
  const links = media.reading.flatMap((e) => [
    { id: e.id, title: e.title, url: e.url, gone: e.gone },
    ...(e.more ?? []).map((m) => ({ id: e.id, title: `${e.title}, ${m.label}`, url: m.url, gone: m.gone })),
  ]);
  const checked = await Promise.all(links.map(async (l) => ({ ...l, ...(await check(l.url)) })));
  const looksGone = checked.filter((l) => l.verdict === "gone" && !l.gone);
  if (looksGone.length && !(await online())) {
    console.log(`${media.route}: no connection here, so nothing is judged. Run it again later.`);
    process.exitCode = 1;
    continue;
  }
  console.log(`\n${media.route}: ${links.length} links`);
  for (const l of checked) {
    const back = l.gone && l.verdict === "there" ? ` (hidden since ${l.gone}, but it answers again: take out its "gone" to show it)` : l.gone ? ` (hidden since ${l.gone})` : "";
    console.log(`  ${l.id.padEnd(4)} ${WORDS[l.verdict]}${l.verdict === "there" ? "" : ` [${l.answer.status ?? l.answer.error}]`}  ${l.title}${back}`);
  }
  if (!looksGone.length || dry) continue;
  for (const l of looksGone) text = markGone(text, l.url, day);
  JSON.parse(text);
  writeFileSync(at, text);
  console.log(`  Hidden from today: ${looksGone.map((l) => `${l.id} ${l.title}`).join("; ")}. Tell the owner, and commit the list.`);
}
