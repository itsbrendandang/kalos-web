import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");
const EXPECTED_SKILLS = [
  "kalos-web-engine-contracts",
  "kalos-web-ui-workflows",
];

describe("local kalos-web agent skills", () => {
  it("keeps skills-lock.json, .claude/skills mirrors, frontmatter, and cited paths in sync", () => {
    const lock = JSON.parse(
      fs.readFileSync(path.join(ROOT, "skills-lock.json"), "utf8")
    );
    expect(lock.version).toBe(2);
    expect(Object.keys(lock.skills).sort()).toEqual([...EXPECTED_SKILLS].sort());

    for (const name of EXPECTED_SKILLS) {
      const entry = lock.skills[name];
      expect(entry.source).toBe("kalos-web");
      expect(entry.sourceType).toBe("local");
      expect(entry.installMode).toBe("copy");
      expect(entry.attribution).toBeTruthy();
      expect(entry.skillPath).toBe(`.agents/skills/${name}/SKILL.md`);

      const canonical = fs.readFileSync(path.join(ROOT, entry.skillPath));
      const mirror = fs.readFileSync(
        path.join(ROOT, ".claude", "skills", name, "SKILL.md")
      );
      expect(canonical.equals(mirror)).toBe(true);
      expect(createHash("sha256").update(canonical).digest("hex")).toBe(
        entry.computedHash
      );

      const text = canonical.toString("utf8");
      const parts = text.split("---");
      expect(parts[0]).toBe("");
      expect(parts[1].split(/\r?\n/)).toContain(`name: ${name}`);
      expect(parts[1]).toMatch(/^description:\s*\S.+$/m);

      const cited = [
        ...text.matchAll(
          /`((?:app|lib|scripts|__tests__)\/[A-Za-z0-9_.\[\]/\\-]+)`/g
        ),
      ].map((m) => m[1]);
      expect(cited.length).toBeGreaterThan(0);
      for (const rel of cited) {
        expect(fs.existsSync(path.join(ROOT, rel)), `${name}: ${rel}`).toBe(true);
      }
    }
  });

  it("passes scripts/sync-skills.mjs --check", () => {
    const out = execFileSync(
      process.execPath,
      [path.join(ROOT, "scripts", "sync-skills.mjs"), "--check"],
      { encoding: "utf8" }
    );
    expect(out).toContain("verified in sync");
  });
});
