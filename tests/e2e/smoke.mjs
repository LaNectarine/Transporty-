// Parcours complet dans un vrai navigateur : accueil, tracé d'une ligne, argent, sauvegarde.
import { mkdirSync } from 'node:fs';
import { check, open } from './serve.mjs';

const { page, errors, close } = await open();
const text = async (sel) => (await page.locator(sel).innerText()).replace(/\s/g, ' ');
const ready = () => page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
mkdirSync('shots', { recursive: true });

try {
  await ready();
  check(await page.locator('[data-action="new"]').isVisible(), "l'accueil propose « Nouvelle partie »");
  check((await page.locator('[data-action="continue"]').count()) === 0, 'pas de « Continuer » sans sauvegarde');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'shots/home.png' });

  await page.click('[data-action="new"]');
  await page.waitForFunction(() => !!window.__game);
  check((await text('#hud-money')).includes('500 000 €'), 'le budget de départ est de 500 000 €');
  check(await page.locator('[data-mode="tram"].locked').isVisible(), 'le tram est verrouillé au départ');
  check(await page.locator('[data-tool="parking"].locked').isDisabled(), 'les parkings relais sont verrouillés au départ');
  await page.waitForTimeout(4000); // arrivée de la caméra

  await page.click('[data-mode="bus"]');
  for (const [x, y] of [[560, 500], [720, 440], [880, 500]]) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(200);
  }
  check((await page.evaluate(() => window.__debug.draftStops())) === 3, 'trois clics posent trois arrêts');
  check((await text('.hint')).includes('€'), 'le coût de la ligne en cours est affiché');

  // clic hors de la ville : rien ne doit être ajouté
  await page.mouse.move(720, 450);
  await page.mouse.wheel(0, 3000);
  await page.waitForTimeout(5000); // le recul de la caméra est lent en rendu logiciel
  await page.mouse.click(40, 150);
  await page.waitForTimeout(200);
  check((await page.evaluate(() => window.__debug.draftStops())) === 3, 'un clic hors de la ville ne pose pas d’arrêt');
  check((await text('.hint')).length > 0, 'un message explique pourquoi');
  await page.mouse.wheel(0, -3000);
  await page.waitForTimeout(1500);

  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__game.state.lines.length === 1, null, { timeout: 5000 });
  check(true, 'Entrée crée la ligne');
  const money = await page.evaluate(() => window.__game.state.money);
  check(money < 500000, `la construction a coûté de l'argent (reste ${Math.round(money)} €)`);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'shots/game.png' });

  await page.click('[data-overlay="population"]');
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'shots/overlay.png' });
  await page.click('[data-overlay="population"]');

  await page.click('[data-layer="transit"]');
  check(await page.locator('[data-layer="transit"].on').isVisible(), 'le calque du réseau réel s’allume');
  await page.click('[data-layer="transit"]');

  const before = await text('#hud-money');
  await page.click('[data-speed="3"]');
  await page.waitForFunction((b) => document.querySelector('#hud-money').innerText.replace(/\s/g, ' ') !== b, before, { timeout: 60000 });
  check(true, "l'argent évolue quand le temps passe");

  await page.reload();
  await ready();
  await page.click('[data-action="continue"]');
  await page.waitForFunction(() => !!window.__game);
  check((await page.evaluate(() => window.__game.state.lines.length)) === 1, '« Continuer » retrouve la ligne');

  await page.evaluate(() => localStorage.setItem('transporty.save.montpellier', '{oops'));
  await page.reload();
  await ready();
  check((await page.locator('[data-action="continue"]').count()) === 0, 'une sauvegarde abîmée est ignorée');
  check(await page.locator('[data-action="new"]').isVisible(), "l'accueil reste utilisable");

  // deuxième ville : on la choisit à l'accueil, la carte change, et le jeu s'y adapte
  await page.click('[data-city="noumea"]');
  await page.waitForFunction(() => document.querySelector('[data-action="new"]')?.textContent === 'Nouvelle partie', null, { timeout: 60000 });
  check(await page.locator('[data-city="noumea"].active').isVisible(), 'Nouméa se choisit à l’accueil');
  await page.click('[data-action="new"]');
  await page.waitForFunction(() => window.__game?.city.id === 'noumea');
  check(true, 'la partie commence à Nouméa');
  check((await page.$$eval('.modes [data-mode]', (b) => b.map((x) => x.dataset.mode).join())) === 'bus,boat,tram,metro', 'pas de RER sans voie ferrée');
  check(/Tanéo · 0\/3/.test(await text('#hud-duel')), 'le duel contre Tanéo compte trois manches');
  check((await page.$$eval('.modes [data-mode]', (b) => b.map((x) => x.dataset.mode).join())).includes('boat'), 'la navette maritime est proposée à Nouméa');
  await page.click('[data-tab="progress"]');
  check(await page.locator('[data-goal="unlock"]').isVisible(), 'le journal montre l’avancée');
  await page.click('[data-tab="quests"]');
  await page.reload();
  await ready();
  check(await page.locator('[data-city="noumea"].active').isVisible(), 'la dernière ville jouée est proposée au retour');
  check(await page.locator('[data-action="continue"]').isVisible(), 'la partie de Nouméa est gardée à part');

  check(errors.length === 0, `aucune erreur console (${errors.join(' | ')})`);
  console.log('SMOKE OK');
} finally {
  await close();
}
