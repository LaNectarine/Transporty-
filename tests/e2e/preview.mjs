// Capture de la carte seule (accueil masqué), pour juger du rendu d'une ville.
import { mkdirSync } from 'node:fs';
import { check, open } from './serve.mjs';

const { page, errors, close } = await open();
try {
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
  await page.addStyleTag({ content: '.home { display: none !important; }' });
  await page.waitForTimeout(5000);
  mkdirSync('shots', { recursive: true });
  await page.screenshot({ path: 'shots/map-wide.png' });
  await page.click('[data-action="new"]', { force: true }).catch(() => {});
  await page.evaluate(() => document.querySelector('[data-action="new"]')?.click());
  await page.waitForTimeout(6000);
  await page.mouse.move(720, 450);
  await page.mouse.wheel(0, -900);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'shots/map-close.png' });
  check(errors.length === 0, `aucune erreur console (${errors.join(' | ')})`);
} finally {
  await close();
}
