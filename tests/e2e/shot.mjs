import { mkdirSync } from 'node:fs';
import { check, open } from './serve.mjs';

const { page, errors, close } = await open();
try {
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await page.waitForTimeout(3500); // fin de l'arrivée de caméra
  mkdirSync('shots', { recursive: true });
  await page.screenshot({ path: 'shots/city.png' });
  await page.mouse.move(720, 450);
  await page.mouse.wheel(0, -1400);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'shots/city-close.png' });
  check(errors.length === 0, `aucune erreur console (${errors.join(' | ')})`);
  console.log('capture : shots/city.png');
} finally {
  await close();
}
