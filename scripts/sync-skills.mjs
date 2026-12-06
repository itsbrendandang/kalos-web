#!/usr/bin/env node
/**
 * Synchronize canonical `.agents/skills/` into `.claude/skills/` and `skills-lock.json`.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CANONICAL_DIR = path.join(ROOT, ".agents", "skills");
const MIRROR_DIR = path.join(ROOT, ".claude", "skills");
const LOCK_FILE = path.join(ROOT, "skills-lock.json");
const CITED_PATH_RE = /`((?:app|lib|scripts|__tests__)\/[A-Za-z0-9_.\[\]/\\-]+)`|(?<![A-Za-z0-9_.-])`(AGENTS\.md)`/g;

function validateSkill(skillDir) {
  const name = path.basename(skillDir);
  const skillMd = path.join(skillDir, "SKILL.md");
  if (!fs.existsSync(skillMd) || !fs.statSync(skillMd).isFile()) {
    return { name, raw: null, errors: [`Missing SKILL.md in ${skillDir}`] };
  }
  const raw = fs.readFileSync(skillMd);
  const text = raw.toString("utf8");
  const errors = [];
  if (!text.endsWith("\n")) {
    errors.push(`${skillMd}: must end with newline`);
  }
  const parts = text.split("---");
  if (parts.length < 3 || parts[0] !== "") {
    errors.push(`${skillMd}: missing YAML frontmatter`);
  } else {
    const fm = parts[1];
    if (!fm.split(/\r?\n/).includes(`name: ${name}`)) {
      errors.push(`${skillMd}: frontmatter missing 'name: ${name}'`);
    }
    if (!/^description:\s*\S.+$/m.test(fm)) {
      errors.push(`${skillMd}: frontmatter missing non-empty description`);
    }
  }
  const seen = new Set();
  for (const match of text.matchAll(CITED_PATH_RE)) {
    const cited = match[1] || match[2];
    if (!cited || seen.has(cited)) continue;
    seen.add(cited);
    if (!fs.existsSync(path.join(ROOT, cited))) {
      errors.push(`${skillMd}: cited path does not exist: ${cited}`);
    }
  }
  return { name, raw, errors };
}

function buildLock(entries) {
  const skills = {};
  for (const name of [...entries.keys()].sort()) {
    const raw = entries.get(name);
    skills[name] = {
      source: "kalos-web",
      sourceType: "local",
      skillPath: `.agents/skills/${name}/SKILL.md`,
      computedHash: createHash("sha256").update(raw).digest("hex"),
      installMode: "copy",
      attribution: "Kalos contributors; Apache-2.0.",
    };
  }
  return `${JSON.stringify({ version: 2, skills }, null, 2)}\n`;
}

function main() {
  const checkOnly = process.argv.includes("--check");
  if (!fs.existsSync(CANONICAL_DIR) || !fs.statSync(CANONICAL_DIR).isDirectory()) {
    console.error(`error: missing canonical skills directory: ${CANONICAL_DIR}`);
    return 1;
  }
  const skillDirs = fs
    .readdirSync(CANONICAL_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => path.join(CANONICAL_DIR, d.name))
    .sort();

  const allErrors = [];
  const entries = new Map();
  for (const skillDir of skillDirs) {
    const { name, raw, errors } = validateSkill(skillDir);
    allErrors.push(...errors);
    if (errors.length === 0 && raw) {
      entries.set(name, raw);
    }
  }
  if (allErrors.length > 0) {
    for (const err of allErrors) console.error(`error: ${err}`);
    return 1;
  }

  const expectedLock = buildLock(entries);

  if (checkOnly) {
    const drift = [];
    if (!fs.existsSync(MIRROR_DIR) || !fs.statSync(MIRROR_DIR).isDirectory()) {
      drift.push(`missing mirror directory: ${MIRROR_DIR}`);
    } else {
      for (const d of fs.readdirSync(MIRROR_DIR, { withFileTypes: true })) {
        if (d.isDirectory() && !entries.has(d.name)) {
          drift.push(`stale mirror directory: ${path.join(MIRROR_DIR, d.name)}`);
        }
      }
    }
    for (const [name, raw] of entries) {
      const mirror = path.join(MIRROR_DIR, name, "SKILL.md");
      if (!fs.existsSync(mirror) || !fs.readFileSync(mirror).equals(raw)) {
        drift.push(`mirror out of sync: ${mirror}`);
      }
    }
    if (!fs.existsSync(LOCK_FILE) || fs.readFileSync(LOCK_FILE, "utf8") !== expectedLock) {
      drift.push(`lockfile out of sync: ${LOCK_FILE}`);
    }
    if (drift.length > 0) {
      for (const item of drift) console.error(`error: ${item}`);
      return 1;
    }
    console.log(`ok: ${entries.size} kalos-web skills verified in sync`);
    return 0;
  }

  fs.mkdirSync(MIRROR_DIR, { recursive: true });
  for (const d of fs.readdirSync(MIRROR_DIR, { withFileTypes: true })) {
    if (d.isDirectory() && !entries.has(d.name)) {
      fs.rmSync(path.join(MIRROR_DIR, d.name), { recursive: true, force: true });
    }
  }
  for (const [name, raw] of entries) {
    const targetDir = path.join(MIRROR_DIR, name);
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(path.join(targetDir, "SKILL.md"), raw);
  }
  fs.writeFileSync(LOCK_FILE, expectedLock, "utf8");
  console.log(`synced ${entries.size} kalos-web skills to ${MIRROR_DIR} and ${LOCK_FILE}`);
  return 0;
}

process.exitCode = main();
