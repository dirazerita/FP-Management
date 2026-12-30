import { build } from 'esbuild';
import { cpSync, mkdirSync, readdirSync, rmSync } from 'node:fs';

const common = { bundle: true, sourcemap: false, logLevel: 'info', legalComments: 'none' };
if (process.argv.includes('--tests')) {
  rmSync('dist-tests', { recursive: true, force: true });
  await build({ ...common, entryPoints: readdirSync('tests').filter((f) => f.endsWith('.test.ts')).map((f) => `tests/${f}`), outdir: 'dist-tests', platform: 'node', format: 'cjs', target: 'node22' });
} else {
  rmSync('dist', { recursive: true, force: true });
  mkdirSync('dist');
  await build({ ...common, minify: true, entryPoints: { main: 'src/main/main.ts', preload: 'src/main/preload.ts' }, outdir: 'dist', platform: 'node', format: 'cjs', target: 'node22', external: ['electron'] });
  await build({ ...common, minify: true, entryPoints: { renderer: 'src/renderer/main.tsx', style: 'src/renderer/style.css' }, outdir: 'dist', platform: 'browser', format: 'iife', target: 'chrome140', jsx: 'automatic', loader: { '.woff2': 'file' }, assetNames: '[name]', define: { 'process.env.NODE_ENV': '"production"' } });
  cpSync('src/renderer/index.html', 'dist/index.html');
  cpSync('node_modules/@fontsource-variable/oswald/LICENSE', 'dist/Oswald-OFL.txt');
  cpSync('node_modules/@fontsource-variable/jetbrains-mono/LICENSE', 'dist/JetBrainsMono-OFL.txt');
}
