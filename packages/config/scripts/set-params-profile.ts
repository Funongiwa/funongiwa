import { copyFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const profile = process.argv[2];

if (profile !== 'testnet' && profile !== 'prod') {
  console.error('Usage: tsx scripts/set-params-profile.ts <testnet|prod>');
  process.exit(1);
}

const sourcePath = resolve(__dirname, `../params.${profile}.json`);
const targetPath = resolve(__dirname, '../params.json');

if (!existsSync(sourcePath)) {
  console.error(`Missing parameter profile: ${sourcePath}`);
  process.exit(1);
}

copyFileSync(sourcePath, targetPath);
console.log(`Activated parameter profile "${profile}" -> ${targetPath}`);

execFileSync(process.execPath, ['--import', 'tsx', resolve(__dirname, 'gen-params.ts')], {
  stdio: 'inherit',
});
