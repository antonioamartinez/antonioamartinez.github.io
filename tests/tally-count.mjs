// Fails when the integration test count on the tally card doesn't match
// the count in tally's README on main. Run with: npm run test:tally-count
import { readFile } from "node:fs/promises";

const README_URL =
  "https://raw.githubusercontent.com/antonioamartinez/tally/main/README.md";
const PATTERN = /(\d+) integration tests/g;

function onlyCount(text, where) {
  const counts = [...text.matchAll(PATTERN)].map((m) => Number(m[1]));
  if (counts.length !== 1) {
    throw new Error(
      `expected one "<n> integration tests" in ${where}, found ${counts.length}`,
    );
  }
  return counts[0];
}

const site = onlyCount(
  await readFile(new URL("../index.html", import.meta.url), "utf8"),
  "index.html",
);

const res = await fetch(README_URL, { signal: AbortSignal.timeout(30_000) });
if (!res.ok) {
  throw new Error(`fetching tally's README failed: HTTP ${res.status}`);
}
const tally = onlyCount(await res.text(), "tally's README");

if (site !== tally) {
  console.error(
    `index.html says ${site} integration tests, tally's README says ${tally}. Update the tally card.`,
  );
  process.exit(1);
}
console.log(`tally card and tally's README agree: ${site} integration tests`);
