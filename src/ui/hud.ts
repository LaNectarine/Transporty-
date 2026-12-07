import { BALANCE } from '../sim/balance';
import { monthlyBalance } from '../sim/economy';
import { dateLabel, type Game, type Speed } from '../sim/game';
import { co2SavedKg } from '../sim/co2';
import { el, euros, int, percent, signedEuros } from './dom';
import { setLabel } from './icons';

/** « 850 kg », « 12,4 t », « 1 240 t » */
function tonnes(kg: number): string {
  if (kg < 1000) return `${Math.round(kg)} kg`;
  const t = kg / 1000;
  return `${t < 100 ? t.toFixed(1).replace('.', ',') : int(t)} t`;
}

export function createHud(parent: HTMLElement, game: Game): { refresh(): void; frame(): void; moment(text: string, title: string): void } {
  const hud = el('div', 'hud panel');
  const stat = (label: string, id: string) => {
    const box = el('div', 'stat');
    box.appendChild(el('span', 'label', label));
    const value = el('b', '', '', { id });
    box.appendChild(value);
    hud.appendChild(box);
    return { box, value };
  };
  const money = stat('Budget', 'hud-money');
  const net = el('small', '', '', { id: 'hud-net' });
  money.box.appendChild(net);
  const riders = stat('Voyageurs / mois', 'hud-riders');
  // le bon côté de tout ça : les voitures restées au garage
  const co2 = el('small', 'co2', '', { id: 'hud-co2' });
  const co2Month = el('span');
  const co2More = el('span', 'more', ' en moins / mois');
  const co2Total = el('span', 'more');
  co2.append(co2Month, co2More, co2Total);
  riders.box.appendChild(co2);
  const served = stat('Habitants desservis', 'hud-served');
  const people = el('small', '', '', { id: 'hud-pop' });
  served.box.appendChild(people);

  // Gratuité : n'apparaît qu'une fois proposée par le jeu
  const free = el('button', 'free hidden', '', { id: 'hud-free' });
  free.addEventListener('click', () => game.setFreeFares(!game.state.free.on));
  hud.appendChild(free);

  const date = el('div', 'stat date');
  const dateText = el('b', '', '', { id: 'hud-date' });
  const bar = el('div', 'month-bar');
  const fill = el('i');
  bar.appendChild(fill);
  const momentText = el('small', 'moment', '', { id: 'hud-moment' });
  date.append(dateText, bar, momentText);
  hud.appendChild(date);

  const speeds = el('div', 'speeds');
  const buttons: [Speed, string, string][] = [[0, '❙❙', 'Pause (Espace)'], [1, '▶', 'Vitesse normale'], [3, '▶▶', 'Vitesse rapide']];
  for (const [speed, label, title] of buttons) {
    const b = el('button', '', label, { 'data-speed': String(speed), title });
    b.addEventListener('click', () => game.setSpeed(speed));
    speeds.appendChild(b);
  }
  hud.appendChild(speeds);
  parent.appendChild(hud);

  let lastSpeed: Speed = 1;
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || (e.target as HTMLElement)?.tagName === 'BUTTON') return;
    e.preventDefault();
    if (game.state.speed === 0) game.setSpeed(lastSpeed);
    else {
      lastSpeed = game.state.speed;
      game.setSpeed(0);
    }
  });

  const refresh = () => {
    const s = game.state;
    money.value.textContent = euros(s.money);
    money.value.classList.toggle('low', s.money < 0);
    const balance = monthlyBalance(game.stats);
    net.textContent = `${signedEuros(balance.net)} / mois`;
    net.classList.toggle('low', balance.net < 0);
    riders.value.textContent = int(game.stats.totalRiders);
    const saved = co2SavedKg(s.lines, game.stats.perLine);
    co2.classList.toggle('hidden', saved <= 0 && !s.co2);
    setLabel(co2Month, `🌿 ${tonnes(saved)} de CO₂`);
    co2Total.textContent = s.co2 ? ` · ${tonnes(s.co2)} en tout` : '';
    co2.title = `Un voyageur sur trois aurait pris la voiture. Par kilomètre, un tram ou un métro épargne environ 150 g de CO₂ par voyageur, un bus 40 g (facteurs ADEME). Ce mois-ci : ${tonnes(saved)} ; depuis le début : ${tonnes(s.co2 ?? 0)}.`;
    served.value.textContent = percent(game.stats.servedShare);
    const pop = game.city.grid.pop.reduce((a, b) => a + b, 0);
    const gained = pop - game.baseCity.grid.pop.reduce((a, b) => a + b, 0);
    people.textContent = `${int(pop)} hab.${gained >= 1 ? ` (+${int(gained)})` : ''}`;
    people.title = gained >= 1 ? `La ville a gagné ${int(gained)} habitants depuis le début, là où votre réseau passe.` : 'Les quartiers desservis attirent de nouveaux habitants, surtout autour du tram et du métro.';
    const f = s.free;
    const goal = BALANCE.free.monthsToWin;
    free.classList.toggle('hidden', !f.offered);
    free.classList.toggle('on', f.on);
    const deficit = f.on && !f.done && balance.net < 0;
    free.classList.toggle('deficit', deficit);
    free.textContent = !f.on
      ? 'Passer à la gratuité'
      : f.done
        ? 'Gratuité ✓'
        : `Gratuité · ${Math.min(f.months, goal)}/${goal} mois${deficit ? ' · en déficit' : ''}`;
    free.title = deficit
      ? 'Le réseau est en déficit : le compteur ne démarre que les mois sans déficit. Les lignes à perte sont en rouge dans la liste. Cliquez pour revenir aux billets.'
      : f.on
      ? 'Transports gratuits : la métropole verse une compensation par voyageur. Cliquez pour revenir aux billets.'
      : `Plus de billets : la métropole verse ${BALANCE.free.compensation.toFixed(2).replace('.', ',')} € par voyageur et la fréquentation augmente. Tenez ${goal} mois de suite sans déficit. Réversible à tout moment.`;
    dateText.textContent = dateLabel(s.month);
    speeds.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.speed === String(s.speed)));
  };
  game.on(refresh);
  let shownMoment = '';
  refresh();

  return {
    refresh,
    frame: () => void (fill.style.width = `${game.state.monthProgress * 100}%`),
    moment(text, title) {
      if (shownMoment !== text) {
        setLabel(momentText, text);
        shownMoment = text;
        momentText.title = title;
      }
    },
  };
}
