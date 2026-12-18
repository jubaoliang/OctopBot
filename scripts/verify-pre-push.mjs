#!/usr/bin/env node
/**
 * Local push gate. Runs the same checks CI expects, plus
 * format check, knip, and the light architecture script.
 */

import { spawnSync } from 'node:child_process';

/** @type {{ name: string, args: string[] }[]} */
const steps = [
  { name: 'version', args: ['run', 'check:version'] },
  { name: 'lint', args: ['run', 'lint'] },
  { name: 'fmt', args: ['run', 'fmt:check'] },
  { name: 'architecture', args: ['run', 'architecture:check'] },
  { name: 'typecheck', args: ['run', 'typecheck'] },
  { name: 'test', args: ['test', '--run'] },
  { name: 'knip', args: ['run', 'knip'] },
];

for (const step of steps) {
  console.log(`\n→ verify:pre-push — ${step.name}`);
  const result = spawnSync('pnpm', step.args, { stdio: 'inherit', shell: false });
  if (result.status !== 0) {
    console.error(`\nverify:pre-push failed at: ${step.name}`);
    process.exit(result.status ?? 1);
  }
}

console.log('\nverify:pre-push: ok');
