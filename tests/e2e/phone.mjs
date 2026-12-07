// Le jeu au doigt, sur un écran de téléphone : tracer une ligne, ouvrir les volets, zoomer à deux doigts.
// Usage : npm run build && node tests/e2e/phone.mjs [dossier de captures]
import { open, check } from './serve.mjs';

const shots = process.argv[2];
const { page, errors, close } = await open({ width: 390, height: 844, scale: 1, touch: true });
const shot = async (name) => shots && page.screenshot({ path: `${shots}/phone-${name}.png` });
const tap = async (x, y) => {
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(350);
};
const inView = (selector) =>
  page.locator(selector).first().evaluate((n) => {
    const r = n.getBoundingClientRect();
    return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1;
  });
try {
  await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('transporty.prefs', JSON.stringify({ cycle: true, sound: false, voices: false, tutorial: true }));
  });
  await page.reload();
  await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
  check(await inView('.home-card'), 'l’accueil tient dans l’écran');
  await shot('home');
  await page.tap('[data-action="new"]');
  await page.waitForFunction(() => window.__game);
  await page.waitForTimeout(2500);
  for (const s of ['.hud', '.mobile-nav', '[data-mode="bus"]']) check(await inView(s), `${s} tient dans l’écran`);
  check(!(await page.locator('.side').isVisible()), 'la colonne de gauche est repliée');
  await shot('game');

  // tracer une ligne : trois appuis sur la carte, puis le bouton
  await page.tap('[data-mode="bus"]');
  check(!/Échap|liquez/.test(await page.textContent('.hint')), 'la consigne ne parle ni de clavier ni de clic');
  await tap(120, 420);
  await tap(200, 520);
  await tap(290, 600);
  check((await page.evaluate(() => window.__debug.draftStops())) === 3, 'trois appuis posent trois arrêts');
  await page.tap('[data-tool-action="undo"]');
  check((await page.evaluate(() => window.__debug.draftStops())) === 2, 'le bouton retire le dernier arrêt');
  await tap(290, 600);
  await shot('draw');
  await page.tap('[data-tool-action="finish"]');
  await page.waitForTimeout(600);
  check((await page.evaluate(() => window.__game.state.lines.length)) === 1, 'le bouton termine la ligne');
  check(await inView('.line-panel'), 'la fiche de la ligne tient dans l’écran');
  await shot('line');

  // prolonger : un appui montre le prix, le bouton valide
  const before = await page.evaluate(() => window.__game.state.lines[0].stops.length);
  await page.locator('.line-panel button', { hasText: 'Prolonger' }).tap();
  check(!(await page.locator('.line-panel').isVisible()), 'la fiche s’efface pendant qu’on trace');
  await tap(330, 470);
  check((await page.evaluate(() => window.__game.state.lines[0].stops.length)) === before, 'le premier appui ne construit pas');
  await shot('extend');
  await page.tap('[data-tool-action="confirm"]');
  check((await page.evaluate(() => window.__game.state.lines[0].stops.length)) === before + 1, 'le bouton valide le prolongement');
  await page.tap('[data-tool-action="cancel"]');
  check(await page.locator('.tool-actions').isHidden(), 'les boutons de l’outil disparaissent');

  // un glissement déplace la carte sans rien poser
  const target = () => page.evaluate(() => JSON.stringify(window.__camera()));
  const cam0 = await target();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [[200, 290]]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [[200 + i * 12, 290 + i * 4]]);
  await touch('touchEnd', []);
  await page.waitForTimeout(300);
  const cam1 = await target();
  check(cam1 !== cam0, 'un doigt déplace la carte');
  // deux doigts qui s'écartent : on zoome
  const d0 = await page.evaluate(() => window.__camera().dist);
  await touch('touchStart', [[170, 290], [220, 290]]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [[170 - i * 8, 290], [220 + i * 8, 290]]);
  await touch('touchEnd', []);
  await page.waitForTimeout(500);
  const d1 = await page.evaluate(() => window.__camera().dist);
  check(d1 < d0 * 0.6, `deux doigts zooment (${Math.round(d0)} → ${Math.round(d1)} m)`);
  check((await page.evaluate(() => window.__game.state.lines.length)) === 1, 'aucun geste n’a rien construit');

  // volets
  await page.tap('[data-sheet="lines"]');
  check(await inView('.side .line-list'), 'le volet des lignes s’ouvre');
  await shot('lines');
  await page.locator('.chip').first().tap();
  await page.waitForTimeout(300);
  check((await page.locator('.line-panel').isVisible()) && !(await page.locator('.side').isVisible()), 'choisir une ligne ouvre sa fiche et referme le volet');
  await page.tap('[data-sheet="journal"]');
  check(await inView('.journal'), 'le volet du journal s’ouvre');
  check(!(await page.locator('.line-panel').isVisible()), 'et la fiche se referme');
  await shot('journal');
  await page.tap('[data-sheet="prefs"]');
  check(await inView('.prefs'), 'les réglages s’ouvrent');
  await page.tap('[data-sheet="prefs"]');
  check(errors.length === 0, `aucune erreur (${errors.join(' | ')})`);
  console.log('PHONE OK');
} finally {
  await close();
}
