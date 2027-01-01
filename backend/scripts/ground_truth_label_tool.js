import fs from 'fs';
import path from 'path';
import readline from 'readline';

/**
 * Local Private Ground-Truth Labeling Helper (Keeps labels OUTSIDE Git!)
 *
 * Usage:
 *   node scripts/ground_truth_label_tool.js --out "D:/sidana-private-labels/case_study_001_labels.csv"
 *
 * Allows the owner to map P01..P18 -> A, B, A,B, C, or none without guessing.
 */

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outPath = outIdx !== -1
  ? path.resolve(args[outIdx + 1])
  : path.resolve(process.cwd(), 'data/private-labels/case_study_001_labels.csv');
const countIdx = args.indexOf('--count');
const count = countIdx !== -1 ? Math.max(1, parseInt(args[countIdx + 1], 10) || 18) : 18;

const VALID = new Set(['A', 'B', 'C', 'A,B', 'B,A', 'A,C', 'B,C', 'A,B,C', 'NONE', 'SKIP']);

async function main() {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => new Promise((r) => rl.question(q, r));

  console.log(`Owner Ground-Truth Labeling Tool (output OUTSIDE Git: ${outPath})`);
  console.log('Valid labels: A, B, A,B, C, NONE, SKIP\n');

  const lines = ['alias,identities,notes'];
  for (let i = 1; i <= count; i++) {
    const alias = `P${String(i).padStart(2, '0')}`;
    let label = '';
    while (!VALID.has(label)) {
      const ans = (await ask(`${alias} identities [A / B / A,B / C / NONE / SKIP]: `)).trim().toUpperCase();
      if (VALID.has(ans)) label = ans;
      else console.log('  Invalid input. Use A, B, A,B, C, NONE, or SKIP.');
    }
    const note = (await ask(`  optional note for ${alias} (Enter to skip): `)).trim().replace(/"/g, "'");
    lines.push(`${alias},"${label}","${note}"`);
  }

  rl.close();
  fs.writeFileSync(outPath, lines.join('\n') + '\n', 'utf8');
  console.log(`\nSaved ${count} owner-verified labels to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
