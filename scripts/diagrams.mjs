#!/usr/bin/env node
/**
 * Renders the Mermaid sources in /docs to themed SVG, then copies both the
 * source and the render into frontend/public.
 *
 * Keeping one authored source (docs/*.mmd) and deriving everything else means
 * the README, the rendered SVGs and the in-app "view source" panel can never
 * drift apart.
 */
import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const docs = join(root, 'docs');
const publicDir = join(root, 'frontend', 'public');
const theme = join(docs, 'mermaid-theme.json');

const DIAGRAMS = ['architecture', 'analysis-pipeline', 'data-model'];

if (!existsSync(publicDir)) mkdirSync(publicDir, { recursive: true });

let failed = 0;

for (const name of DIAGRAMS) {
  const src = join(docs, `${name}.mmd`);
  const out = join(docs, `${name}.svg`);

  process.stdout.write(`rendering ${name}.mmd ... `);
  try {
    // Paths may contain spaces, so quote every one of them.
    const q = (p) => `"${p}"`;
    execSync(
      `npx -y @mermaid-js/mermaid-cli -i ${q(src)} -o ${q(out)} -c ${q(theme)} -b transparent`,
      { stdio: 'pipe' }
    );
  } catch (err) {
    console.log('FAILED');
    const detail = [err.stdout, err.stderr, err.message]
      .map((s) => (s ? String(s).trim() : ''))
      .filter(Boolean)
      .join('\n');
    console.error(detail.slice(0, 800) || 'no output from mermaid-cli');
    failed++;
    continue;
  }

  copyFileSync(out, join(publicDir, `${name}.svg`));
  copyFileSync(src, join(publicDir, `${name}.mmd`));
  console.log('ok');
}

if (failed > 0) {
  console.error(`\n${failed} diagram(s) failed to render`);
  process.exit(1);
}

console.log(`\n${DIAGRAMS.length} diagrams rendered and copied to frontend/public`);
