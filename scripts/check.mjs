// Runs the type, style and logic checks side by side: npm run check
import { spawn } from 'node:child_process';

const checks = { types: 'npx tsc --noEmit', style: 'npx eslint .', tests: 'npx jest --maxWorkers=2' };

const results = await Promise.all(
  Object.entries(checks).map(
    ([name, command]) =>
      new Promise((done) => {
        const child = spawn(command, { shell: true, env: { ...process.env, FORCE_COLOR: '0' } });
        let output = '';
        child.stdout.on('data', (data) => (output += data));
        child.stderr.on('data', (data) => (output += data));
        child.on('close', (code) => done({ name, code, output }));
      }),
  ),
);

for (const { name, code, output } of results) {
  const summary = output.match(/^Tests:.*$/m)?.[0] ?? '';
  console.log(`${code === 0 ? 'PASS' : 'FAIL'}  ${name}  ${summary}`);
  if (code !== 0) console.log(output.trim());
}
process.exit(results.every((r) => r.code === 0) ? 0 : 1);
