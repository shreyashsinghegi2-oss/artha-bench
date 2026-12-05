/**
 * Reproduce the deterministic baseline in results/.
 *
 *   npm run baseline         write results/deterministic-baseline.{json,md}
 *   npm run baseline:check   exit 1 if the committed files differ from a fresh run
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { baselineToMarkdown, runDeterministicBaseline } from '../src/engine/deterministicBaseline.js';

const resultsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'results');
const report = runDeterministicBaseline();
const outputs: Record<string, string> = {
  'deterministic-baseline.json': JSON.stringify(report, null, 2) + '\n',
  'deterministic-baseline.md': baselineToMarkdown(report),
};

if (process.argv.includes('--check')) {
  const stale = Object.entries(outputs).filter(([name, content]) => {
    try {
      return readFileSync(join(resultsDir, name), 'utf8') !== content;
    } catch {
      return true;
    }
  });
  if (stale.length > 0) {
    console.error(`Out of date: ${stale.map(([name]) => `results/${name}`).join(', ')}. Run \`npm run baseline\` and commit.`);
    process.exit(1);
  }
  console.log('results/ matches a fresh deterministic run.');
} else {
  mkdirSync(resultsDir, { recursive: true });
  for (const [name, content] of Object.entries(outputs)) writeFileSync(join(resultsDir, name), content);
  const s = report.summary;
  console.log(
    `${s.scenarios} scenarios, ${s.checkable} checkable: ${s.passed} passed, ${s.failed} failed, ${s.skipped} skipped. Wrote results/.`
  );
}
