import { describe, expect, it } from "vitest";
import { askFor, judge, markGone } from "./links";
import type { RouteMedia } from "./media";

const page = "https://example.com/trip/day-1";

describe("dead links (question 207)", () => {
  it("calls an entry gone only when its page clearly is", () => {
    expect(judge(page, { status: 200, finalUrl: page })).toBe("there");
    expect(judge(page, { status: 404 })).toBe("gone");
    expect(judge(page, { status: 410 })).toBe("gone");
    expect(judge(page, { status: null, error: "ENOTFOUND" })).toBe("gone");
  });

  it("keeps a site that refuses automatic checks", () => {
    for (const status of [401, 403, 429]) expect(judge(page, { status })).toBe("refused");
  });

  it("isn't sure when the site is down, slow, or sends us to its front page", () => {
    expect(judge(page, { status: 503 })).toBe("unsure");
    expect(judge(page, { status: null, error: "timeout" })).toBe("unsure");
    expect(judge(page, { status: 200, finalUrl: "https://example.com/" })).toBe("unsure");
    expect(judge("https://example.com/", { status: 200, finalUrl: "https://example.com/" })).toBe("there");
  });

  it("asks YouTube's oEmbed address, which answers 404 for a missing video", () => {
    const video = "https://www.youtube.com/watch?v=abc";
    expect(askFor(video)).toBe("https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dabc");
    expect(judge(video, { status: 200, finalUrl: askFor(video) })).toBe("there");
    expect(judge(video, { status: 404, finalUrl: askFor(video) })).toBe("gone");
    expect(askFor(page)).toBe(page);
  });

  it("marks one address in the list and changes nothing else", () => {
    const text = `{\n  "reading": [\n    {\n      "id": "R1",\n      "url": "${page}",\n      "more": [\n        {\n          "label": "Part 2",\n          "url": "${page}/2"\n        }\n      ]\n    }\n  ]\n}\n`;
    const main = JSON.parse(markGone(text, page, "2027-01-05")) as RouteMedia;
    expect(main.reading[0]).toMatchObject({ id: "R1", url: page, gone: "2027-01-05" });
    const part = markGone(text, `${page}/2`, "2027-01-05");
    expect((JSON.parse(part) as RouteMedia).reading[0]!.more).toEqual([{ label: "Part 2", url: `${page}/2`, gone: "2027-01-05" }]);
    expect(part.replace(',\n          "gone": "2027-01-05"', "")).toBe(text);
    expect(() => markGone(text, "https://example.com/other", "2027-01-05")).toThrow();
  });
});
