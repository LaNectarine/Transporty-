// Lance `vite preview` sur un port libre et ouvre une page Playwright dessus.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

// Playwright est fourni par la machine (installation globale), pas par ce projet.
const { chromium } = createRequire(import.meta.url)('playwright');

export async function open({ width = 1440, height = 900, scale = 2, touch = false } = {}) {
  const port = 4300 + Math.floor(Math.random() * 500);
  const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort'], { stdio: 'pipe' });
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => String(d).includes('localhost') && resolve());
    server.on('exit', () => reject(new Error('vite preview a quitté')));
    setTimeout(() => reject(new Error('vite preview ne démarre pas')), 20000);
  });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  // touch : un téléphone (écran tactile, pas de survol)
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${port}/`);
  const close = async () => {
    await browser.close();
    server.kill();
  };
  return { page, errors, close };
}

export function check(cond, msg) {
  if (!cond) throw new Error(`ÉCHEC : ${msg}`);
  console.log(`ok  ${msg}`);
}
