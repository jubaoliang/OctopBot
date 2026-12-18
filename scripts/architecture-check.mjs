#!/usr/bin/env node
/**
 * Light architecture gate for OctopBot.
 *
 * Checks:
 * 1. src/core production files must not import react-native / expo.
 * 2. Files outside src/app must not import @/app route modules.
 * 3. Platform.OS / Platform.select must stay inside src/platform.
 *
 * Exit 0 when clean; print violations and exit 1 otherwise.
 */

import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const srcRoot = join(root, 'src');

/** @param {string} dir */
async function walk(dir) {
  /** @type {string[]} */
  const out = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
      out.push(...(await walk(path)));
      continue;
    }
    if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) out.push(path);
  }
  return out;
}

/**
 * @param {string} source
 * @returns {string[]}
 */
function importSpecifiers(source) {
  const specs = [];
  const re =
    /(?:import|export)\s+(?:type\s+)?(?:[^'"\n]+?\s+from\s+)?['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\)/g;
  let match;
  while ((match = re.exec(source)) !== null) {
    specs.push(match[1] ?? match[2]);
  }
  return specs;
}

/**
 * @param {string} rel
 * @param {string} source
 * @param {string} message
 * @param {(s: string) => boolean} test
 */
function collect(rel, source, message, test) {
  /** @type {{ file: string, message: string, detail: string }[]} */
  const hits = [];
  for (const spec of importSpecifiers(source)) {
    if (test(spec)) hits.push({ file: rel, message, detail: spec });
  }
  return hits;
}

const files = await walk(srcRoot);
/** @type {{ file: string, message: string, detail: string }[]} */
const violations = [];

for (const file of files) {
  const rel = relative(root, file).replaceAll('\\', '/');
  const source = await readFile(file, 'utf8');

  if (rel.startsWith('src/core/') && !rel.includes('/__tests__/')) {
    violations.push(
      ...collect(
        rel,
        source,
        'src/core must stay pure TypeScript (no react-native / expo imports)',
        spec =>
          spec === 'react-native' ||
          spec.startsWith('react-native/') ||
          spec === 'expo' ||
          spec.startsWith('expo/') ||
          spec.startsWith('expo-') ||
          spec.startsWith('@expo/'),
      ),
    );
  }

  if (!rel.startsWith('src/app/')) {
    violations.push(
      ...collect(
        rel,
        source,
        'Do not import expo-router route modules outside src/app/',
        spec => spec === '@/app' || spec.startsWith('@/app/'),
      ),
    );
  }

  if (!rel.startsWith('src/platform/') && !rel.includes('/__tests__/')) {
    if (/\bPlatform\s*\.\s*(OS|select)\b/.test(source)) {
      violations.push({
        file: rel,
        message: 'Platform.OS / Platform.select belong in src/platform wrappers',
        detail: 'Platform.OS|select',
      });
    }
  }
}

if (violations.length === 0) {
  console.log('architecture-check: ok');
  process.exit(0);
}

console.error(`architecture-check: ${violations.length} violation(s)\n`);
for (const v of violations) {
  console.error(`- ${v.file}: ${v.message} (${v.detail})`);
}
process.exit(1);
