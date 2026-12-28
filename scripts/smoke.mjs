// Menjalankan aplikasi (dari sumber atau paket jadi) dalam mode uji asap dan mencetak hasilnya.
// node scripts/smoke.mjs <folder hasil> [berkas aplikasi jadi]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const out = resolve(process.argv[2] ?? 'screenshots');
const packaged = process.argv[3];
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const bin = packaged ? resolve(packaged) : createRequire(import.meta.url)('electron');
const args = [...(packaged ? [] : ['.']), `--uji-asap=${out}`, ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-gpu'] : [])];
const r = spawnSync(bin, args, { stdio: 'inherit', timeout: 120_000 });
const file = `${out}/hasil.json`;
if (existsSync(file)) console.log(readFileSync(file, 'utf8'));
console.log(`kode keluar ${r.status}`);
process.exit(r.status === 0 && existsSync(file) ? 0 : 1);
