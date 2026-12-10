import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Regression guard: `next/font/google` downloads its font files from
// fonts.gstatic.com during `next build`, so one flaky fetch fails the whole
// build. Every typeface is self-hosted under app/fonts/ via `next/font/local`.
describe("self-hosted fonts", () => {
  it("no source file loads a font through next/font/google", () => {
    const root = path.resolve(__dirname, "..");
    const offenders = ["app", "components", "lib"].flatMap((dir) =>
      readdirSync(path.join(root, dir), { recursive: true, encoding: "utf8" })
        .filter((file) => /\.tsx?$/.test(file))
        .map((file) => path.join(dir, file))
        .filter((file) => readFileSync(path.join(root, file), "utf8").includes("next/font/google")),
    );
    expect(offenders).toEqual([]);
  });

  // Shipped SIL OFL font artifacts under app/fonts/ (Newsreader + IBM Plex Sans + IBM Plex Mono).
  it.each([
    ["Newsreader-Variable.woff2", "c6e5b0ec6ec3903d31ad2864b08108845dec4182"],
    ["NEWSREADER-LICENSE.txt", "03ad13c32004b5c7c097e404810b0fdf7410d283"],
    ["IBMPlexSans-Regular.woff2", "f0ee65dd7f3ed64dc8d674e5c6007a0e7761bd57"],
    ["IBMPlexSans-Medium.woff2", "6d5527eef47ace16b08cf9932050b83858995e62"],
    ["IBMPlexSans-SemiBold.woff2", "08c0d5adcbdd87d740ed91568f9836134c84bdfb"],
    ["IBMPlexMono-Regular.woff2", "6c936d6503da7f973e86a0e2eb71e11e5fb78a94"],
    ["IBMPlexMono-Medium.woff2", "0d579eeea1049db7b7c7c3cc5f140c96b767c043"],
    ["IBMPLEX-LICENSE.txt", "2ae8ef3cc4a742c2ac6046175e04704fc5e2b58e"],
  ])("app/fonts/%s matches the expected blob", (file, blob) => {
    const bytes = readFileSync(path.resolve(__dirname, "../app/fonts", file));
    const hash = createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
    expect(hash).toBe(blob);
  });
});
