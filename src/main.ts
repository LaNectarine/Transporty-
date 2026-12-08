import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './ui/styles.css';
import { loadCity } from './city/load';
import type { CityData } from './city/types';
import { createLinesView } from './render/linesView';
import { confetti } from './ui/confetti';
import { createTransitLegend } from './ui/transitLegend';
import { makeVoice } from './sim/voices';
import { createVoices } from './ui/voices';
import { createRideMode } from './ui/rideMode';
import { createAchievementsPanel } from './ui/achievementsPanel';
import { createPhotoMode } from './ui/photoMode';
import { createDuelPanel, roundValue } from './ui/duelPanel';
import { showEnding } from './ui/ending';
import { loadPrefs, savePrefs } from './ui/prefs';
import { createSound } from './ui/sound';
import { createOverlays } from './render/overlays';
import { DAY_SECONDS, momentAt, skyAt } from './render/daylight';
import { createOpeningEffect } from './render/openingEffect';
import { createRequestMarkers } from './render/requestMarkers';
import { createTransitView } from './render/transitView';
import { createRequestsPanel, requestTitle } from './ui/requestsPanel';
import { createView, type View } from './render/scene';
import { BALANCE } from './sim/balance';
import { PERKS, contractTitle } from './sim/goals';
import { Game, dateLabel, type GameState } from './sim/game';
import { migrateState } from './sim/migrate';
import { clearGame, exportSave, importSave, readSave, safeStorage, saveGame } from './sim/save';
import { createBuildTool } from './ui/buildTool';
import { el, euros, int, percent } from './ui/dom';
import { showHome, type HomeCity } from './ui/home';
import { createHud } from './ui/hud';
import { createJournal } from './ui/journal';
import { createLinePanel } from './ui/linePanel';
import { createParkingTool, type ParkingTool } from './ui/parkingTool';
import { transferHubs } from './sim/transfers';
import { createToasts } from './ui/toasts';
import { createTutorial } from './ui/tutorial';
import { createToolbar } from './ui/toolbar';
import { createMobileNav } from './ui/mobile';

declare global {
  interface Window {
    __ready?: boolean;
    __game?: Game;
    __camera?: () => { x: number; z: number; dist: number };
    __debug?: { draftStops(): number; setDay?(t: number): void; frame?(pts: [number, number][]): void };
  }
}

const storage = safeStorage(() => window.localStorage);

/** Les consignes parlent de clics et de touches : au doigt, on touche la carte et on se sert des boutons. */
function touchWording(message: string): string {
  return message
    .replace(/ · (Échap|Entrée) pour (terminer|annuler)/g, '')
    .replace(/ · cliquez pour (valider|construire)/g, ' · validez avec ✓')
    .replace(/^Cliquez pour fermer/, 'Fermer')
    .replace(/Cliquez/g, 'Touchez')
    .replace(/cliquez/g, 'touchez');
}

const MODE_NAME = { bus: 'bus', boat: 'bateau', tram: 'tram', metro: 'métro', rer: 'RER' } as const;

function startGame(app: HTMLElement, view: View, city: CityData, saved: GameState | null, notice?: [string, string]): void {
  const game = new Game(city, saved ?? undefined);
  window.__game = game;
  view.rig.setIdle(false);

  const ui = el('div', 'ui');
  app.appendChild(ui);
  const toasts = createToasts(ui);
  // l'aide de l'outil en main, et ses boutons (indispensables sans clavier)
  const dock = el('div', 'tool-dock');
  const hint = el('div', 'hint panel hidden');
  const toolActions = el('div', 'tool-actions hidden');
  dock.append(hint, toolActions);
  ui.appendChild(dock);
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const showHint = (message: string | null, warn = false) => {
    hint.textContent = message ? (touch ? touchWording(message) : message) : '';
    hint.classList.toggle('hidden', !message);
    hint.classList.toggle('warn', warn);
    showToolActions();
  };
  const showToolActions = () => {
    const c = tool?.controls();
    const park = parking?.active();
    const list: [string, string, string, () => void][] = [];
    if (c?.confirm) list.push(['confirm', '✓ Valider', 'primary', () => tool.confirm()]);
    if (park && parking.pending()) list.push(['confirm', '✓ Valider', 'primary', () => parking.confirm()]);
    if (c?.undo) list.push(['undo', '↩ Retirer le dernier', '', () => tool.undo()]);
    if (c?.finish) list.push(['finish', '✓ Terminer la ligne', 'primary', () => tool.finish()]);
    if (c) list.push(['cancel', c.edit ? 'Terminé' : '✕ Annuler', '', () => tool.cancel()]);
    if (park) list.push(['cancel', 'Terminé', '', () => parking.cancel()]);
    const key = list.map((l) => l[0] + l[1]).join('|');
    if (toolActions.dataset.key === key) return;
    toolActions.dataset.key = key;
    toolActions.replaceChildren(
      ...list.map(([id, label, cls, run]) => {
        const b = el('button', cls, label, { 'data-tool-action': id });
        b.addEventListener('click', run);
        return b;
      }),
    );
    toolActions.classList.toggle('hidden', list.length === 0);
    // sur téléphone, la carte reste dégagée tant qu'un outil est en main
    ui.classList.toggle('tooling', list.length > 0);
    if (list.length > 0) nav?.close();
  };

  const lines = createLinesView(view, game);
  const overlays = createOverlays(view, game.city, game);
  // légende des pôles d'activité, visible avec le calque des destinations
  const poleLegend = el('div', 'pole-legend panel hidden');
  poleLegend.appendChild(el('b', '', 'Pôles d’activité'));
  poleLegend.appendChild(el('span', '', 'part des destinations de la ville'));
  for (const [cls, text] of [['missed', 'à desservir'], ['partial', 'en partie'], ['served', 'desservi']]) {
    const item = el('span');
    item.append(el('i', cls), document.createTextNode(text));
    poleLegend.appendChild(item);
  }
  ui.appendChild(poleLegend);
  // les immeubles montent là où la ville a grandi
  const showGrowth = () => {
    const base = city.grid.pop;
    view.setRise(game.city.grid.pop.map((p, i) => (base[i] > 0 ? 1 + ((p - base[i]) / base[i]) * BALANCE.growthRise : 1)));
  };
  showGrowth();
  let grownThisYear = 0;
  const transit = city.transit?.length ? createTransitView(view, city) : null;
  const legend = transit
    ? createTransitLegend(ui, city.transit!, city.transitName ?? 'Réseau réel', (i) => transit.highlight(i))
    : null;
  const hud = createHud(ui, game);
  createAchievementsPanel(ui, ui.querySelector<HTMLElement>('.hud')!, game);
  if (city.transit?.length) createDuelPanel(ui, ui.querySelector<HTMLElement>('.hud')!, game, city.transitName ?? 'vraie ville');

  const ride = createRideMode(ui, view, lines, game);

  const tool = createBuildTool(view, game, lines, {
    hint: showHint,
    onLineCreated: (id) => panel.select(id),
    onStateChange: () => {
      if (tool.active()) parking?.cancel();
      toolbar?.refresh();
      showToolActions();
    },
  });
  const parking: ParkingTool = createParkingTool(view, game, {
    hint: showHint,
    toast: (message) => toasts.show(message, '', 5),
    onStateChange: () => {
      toolbar?.refresh();
      showToolActions();
    },
  });
  window.__camera = () => ({ x: view.rig.target.x, z: view.rig.target.z, dist: view.rig.distance() });
  window.__debug = { draftStops: () => tool.draftStops(), frame: (pts) => view.rig.frame(pts) };

  const panel = createLinePanel(ui, game, {
    onSelect: (id) => {
      lines.setSelected(id);
      if (id !== null) nav?.close();
    },
    onRide: (id) => {
      panel.select(null);
      ride.board(id);
    },
    onExtend: (id) => tool.startExtend(id),
    onMove: (id) => tool.startMove(id),
    onInsert: (id) => tool.startInsert(id),
    onRemove: (id) => tool.startRemove(id),
    warn: (message) => toasts.show(message, '', 4),
    onHidden: (modes) => lines.setHidden(modes),
  });

  const toolbar = createToolbar(ui, game, {
    onMode: (mode) => {
      parking.cancel();
      tool.start(mode);
    },
    parking: {
      toggle: () => {
        tool.cancel();
        parking.toggle();
      },
      on: () => parking.active(),
    },
    activeMode: () => tool.active(),
    onOverlay: (o) => {
      overlays.set(o);
      poleLegend.classList.toggle('hidden', o !== 'destinations');
      toolbar.refresh();
    },
    overlay: () => overlays.current(),
    transit: transit
      ? {
          label: `${city.transit!.some((l) => l.mode === 'bus') ? 'Réseau' : 'Tram'} ${city.transitName ?? 'réel'}`,
          toggle: () => {
            transit.set(!transit.visible());
            legend?.show(transit.visible());
          },
          on: () => transit.visible(),
        }
      : undefined,
  });

  // correspondances : un repère là où deux lignes se croisent
  let hubKey = '';
  const showHubs = () => {
    const hubs = transferHubs(game.state.lines);
    const name = (id: number) => game.state.lines.find((l) => l.id === id)?.name ?? '';
    const list = hubs.map((h) => ({ x: h.x, y: h.y, label: h.lineIds.map(name).join(' ⇄ ') }));
    const key = JSON.stringify(list);
    if (key === hubKey) return;
    hubKey = key;
    view.setHubs(list);
  };
  game.on((e) => {
    if (e.type === 'changed') showHubs();
  });
  showHubs();

  createOpeningEffect(view, game);

  // réglages d'ambiance, en bas à gauche
  const prefs = loadPrefs(storage);
  const sound = createSound(() => prefs.sound);
  const prefBox = el('div', 'prefs');
  const prefButton = (key: 'cycle' | 'sound' | 'voices', icon: string, label: string) => {
    const b = el('button', '', icon, { 'data-pref': key });
    const sync = () => {
      b.classList.toggle('off', !prefs[key]);
      b.title = `${label} : ${prefs[key] ? 'activé' : 'désactivé'}`;
      b.setAttribute('aria-pressed', String(prefs[key]));
    };
    b.addEventListener('click', () => {
      prefs[key] = !prefs[key];
      savePrefs(storage, prefs);
      sync();
    });
    sync();
    prefBox.appendChild(b);
  };
  prefButton('cycle', '☾', 'Cycle jour/nuit');
  prefButton('sound', '♪', 'Sons');
  prefButton('voices', '💬', 'Paroles d’habitants');
  const photo = createPhotoMode(ui, prefBox, view, {
    caption: () => `${city.name} · ${dateLabel(game.state.month)} · Transporty`,
    onShot: () => game.note('photos'),
    pause: () => {
      // toutes les lignes à pleine couleur sur la photo
      panel.select(null);
      const before = game.state.speed;
      game.setSpeed(0);
      return () => game.setSpeed(before);
    },
  });
  ui.appendChild(prefBox);
  let known = game.state.lines.length;

  const markers = createRequestMarkers(view, game);
  // colonne de gauche : les lignes, puis le journal (quêtes et avancée)
  const side = el('div', 'side');
  ui.appendChild(side);
  side.appendChild(ui.querySelector('.line-list')!);
  const journal = createJournal(side, game, {
    openBook: () => ui.querySelector<HTMLElement>('#hud-book')?.click(),
    showDistrict: (d) => {
      nav?.close();
      view.rig.frame([[d.x - 700, d.y - 700], [d.x + 700, d.y + 700]]);
    },
    openDuel: city.transit?.length ? () => ui.querySelector<HTMLElement>('#hud-duel')?.click() : undefined,
  });
  createRequestsPanel(journal.quests, game, {
    onHover: (id) => markers.highlight(id),
    onShow: (req) => view.rig.frame([req.a, req.b].filter((p) => !!p).map((p) => [p.x, p.y])),
    onShowEvent: (ev) => view.rig.frame([[ev.place.x - 600, ev.place.y - 600], [ev.place.x + 600, ev.place.y + 600]]),
  });

  // clic sur une ligne de la carte quand aucun outil n'est en main
  view.canvas.addEventListener('pointerup', (e) => {
    if (e.button !== 0 || tool.active() || parking.active() || view.rig.dragged()) return;
    // un clic sur un véhicule : on monte à bord
    const vehicle = lines.pickVehicle(e.clientX, e.clientY);
    if (vehicle) return ride.board(vehicle.lineId, vehicle.index);
    if (ride.active()) return;
    panel.select(lines.pickLine(e.clientX, e.clientY));
  });

  ui.appendChild(
    el('div', 'attribution', city.provisional ? 'Carte provisoire' : '© les contributeurs d’OpenStreetMap'),
  );

  const voices = createVoices(ui, view);
  const speak = (lineId: number, fresh: boolean) => {
    const line = game.state.lines.find((l) => l.id === lineId);
    if (!line || !prefs.voices || photo.active() || ui.querySelector('.veil')) return;
    const voice = makeVoice(game.city, line, game.stats.perLine.get(line.id), Math.random, fresh);
    if (voice) voices.show(voice);
  };
  let adviceMonth = -12;
  let freeHintMonth = -12;
  game.on((e) => {
    if (e.type === 'changed') {
      if (game.state.lines.length > known) {
        sound.play('build');
        // un habitant salue la nouvelle ligne
        const line = game.state.lines[game.state.lines.length - 1];
        setTimeout(() => speak(line.id, true), 1800);
      }
      known = game.state.lines.length;
    } else if (e.type === 'unlock') {
      sound.play('unlock');
      confetti(ui);
    } else if (e.type === 'request-done') {
      sound.play('reward');
      confetti(ui, 24);
    } else if (e.type === 'event-served') {
      sound.play('reward');
      confetti(ui, 30);
      toasts.show(`${e.event.title} : merci !`, `${e.event.place.name} est desservi pendant l'événement. Prime de ${euros(e.event.reward)}.`, 8);
    } else if (e.type === 'event-new') {
      toasts.show(
        `Bientôt : ${e.event.title}`,
        `${e.event.place.name}, dans ${e.event.start - game.state.month} mois. Un arrêt tout près, et vous toucherez ${euros(e.event.reward)} — rien d'obligatoire.`,
        10,
      );
    } else if (e.type === 'event-start' && !e.served) {
      toasts.show(`${e.event.title} commence`, `${e.event.place.name} n'a pas encore d'arrêt tout près. Il est encore temps : la prime vous attend jusqu'à la fin.`, 9);
    } else if (e.type === 'growth') {
      grownThisYear += e.added;
      showGrowth();
    } else if (e.type === 'achievement') {
      sound.play('reward');
      toasts.show(`${e.achievement.icon} Succès : ${e.achievement.title}`, e.achievement.text, 6);
    } else if (e.type === 'duel-won') {
      sound.play(e.all ? 'finale' : 'unlock');
      confetti(ui, e.all ? 110 : 50);
      toasts.show(
        e.all ? `Vous avez battu le réseau ${city.transitName} !` : `Badge « ${e.round.badge} »`,
        `${e.round.label} : ${roundValue(e.round, e.round.you)} contre ${roundValue(e.round, e.round.rival)} pour le réseau ${city.transitName}. Prime de ${euros(BALANCE.duel.bonus)}.`,
        10,
      );
    } else if (e.type === 'completed') {
      sound.play('finale');
      confetti(ui, 110);
    }
    if (e.type === 'unlock') {
      toasts.show(`Le ${MODE_NAME[e.mode]} est débloqué !`, `Votre réseau transporte plus de ${int(BALANCE.modes[e.mode].unlockRiders)} voyageurs par mois.`, 9);
    } else if (e.type === 'contract-new') {
      toasts.show('🤝 La métropole propose un contrat', `${contractTitle(e.contract)} d’ici ${BALANCE.goals.months} mois : prime de ${euros(e.contract.reward)}. Sans pénalité s’il n’est pas tenu. Le suivi est dans Avancée.`, 11);
    } else if (e.type === 'contract-kept') {
      sound.play('reward');
      confetti(ui, 60);
      toasts.show('🤝 Contrat tenu !', `${contractTitle(e.contract)} : la métropole verse ${euros(e.contract.reward)}.`, 9);
    } else if (e.type === 'contract-missed') {
      toasts.show('Contrat arrivé à échéance', `${contractTitle(e.contract)} : ce sera pour une autre fois. Un nouveau contrat arrivera dans quelques mois.`, 8);
    } else if (e.type === 'tier') {
      sound.play('reward');
      confetti(ui, 90);
      toasts.show(`⭐ Palier ${e.tier} : ${int(e.tier * BALANCE.goals.tierRiders)} voyageurs par mois`, `Un bonus vous attend dans Avancée : ${PERKS[e.offer[0]].name} ou ${PERKS[e.offer[1]].name}.`, 12);
    } else if (e.type === 'climate') {
      const t = (v: number) => v.toFixed(v < 10 ? 1 : 0).replace('.', ',');
      if (e.kept) {
        confetti(ui, 50);
        toasts.show(`🌿 Objectif climat de l’an ${e.year} tenu`, `${t(e.tonnes)} t de CO₂ évitées pour ${t(e.target)} visées. Prime de ${euros(e.reward)}, et un objectif un peu plus haut cette année.`, 10);
      } else toasts.show(`🌿 Bilan climat de l’an ${e.year}`, `${t(e.tonnes)} t de CO₂ évitées pour ${t(e.target)} visées. L’objectif reste le même cette année.`, 9);
    } else if (e.type === 'milestone') {
      toasts.show(`${percent(e.share)} des habitants desservis`, 'La ville vous remercie : la subvention augmente.');
    } else if (e.type === 'request-new') {
      const st = e.request.story;
      if (st && st.step === 1) toasts.show(`${st.avatar} Une histoire commence : ${st.who}, ${st.role}`, `${st.text} Trois étapes, une prime à chacune, et rien ne presse.`, 12);
      else if (st) toasts.show(`${st.avatar} ${st.who} · étape ${st.step}/${st.of}`, st.text, 10);
      else if (e.request.kind === 'time') toasts.show('⏱️ Un défi de trajet', `${requestTitle(e.request)} — une ligne bien directe, et la prime est à vous.`, 8);
      else toasts.show('Une demande des habitants', `${requestTitle(e.request)} — rien ne presse, la prime attendra.`, 7);
    } else if (e.type === 'request-done') {
      toasts.show('Merci !', `${requestTitle(e.request)} : la demande est exaucée. Prime de ${euros(e.request.reward)}.`, 8);
    } else if (e.type === 'story-done') {
      sound.play('finale');
      confetti(ui, 70);
      toasts.show(`${e.story.avatar} L’histoire de ${e.story.who} finit bien`, `${e.story.outro} Prime de fin : ${euros(e.bonus)}.`, 14);
    } else if (e.type === 'free-offered') {
      toasts.show(
        'Et si les transports devenaient gratuits ?',
        `Votre réseau est prêt. Avec le bouton « Passer à la gratuité », la métropole remplace les billets par ${BALANCE.free.compensation.toFixed(2).replace('.', ',')} € par voyageur. Tenez ${BALANCE.free.monthsToWin} mois sans déficit — et revenez en arrière quand vous voulez.`,
        20,
      );
    } else if (e.type === 'completed') {
      showEnding(ui, game, city.name);
    } else if (e.type === 'advice' && game.state.month - adviceMonth >= 6) {
      adviceMonth = game.state.month;
      const line = game.state.lines.find((l) => l.id === e.lineId);
      if (line) toasts.show('Le budget est dans le rouge', `${line.name} coûte plus qu'elle ne rapporte. Rien ne presse : ajustez-la quand vous voulez.`, 9);
    }
    if (e.type === 'month' && game.state.free.on && !game.state.free.done && e.net < 0 && game.state.month - freeHintMonth >= 6) {
      freeHintMonth = game.state.month;
      toasts.show(
        'La gratuité est en déficit',
        `Le réseau perd ${euros(-e.net)} par mois : le compteur ne démarre que les mois sans déficit. Les lignes à perte sont en rouge dans la liste — allégez-les, ou revenez aux billets le temps d'ajuster.`,
        12,
      );
    }
    if (e.type === 'month' && game.state.month % 12 === 0 && grownThisYear >= 50) {
      toasts.show(
        `${city.name} grandit grâce à vous`,
        `${int(grownThisYear)} nouveaux habitants se sont installés cette année près de vos lignes. La ville compte ${int(game.city.grid.pop.reduce((a, b) => a + b, 0))} habitants.`,
        9,
      );
      grownThisYear = 0;
    }
    // de temps en temps, un habitant donne des nouvelles d'une ligne
    if (e.type === 'month' && game.state.month % BALANCE.voiceEveryMonths === 0 && game.state.lines.length > 0) {
      speak(game.state.lines[Math.floor(Math.random() * game.state.lines.length)].id, false);
    }
    if (e.type === 'month' || e.type === 'changed') saveGame(storage, game.state);
  });

  let dayClock = 0;
  window.__debug!.setDay = (t) => void (dayClock = t * DAY_SECONDS);
  let shownNight = -1;
  view.onFrame((dt) => {
    game.update(dt);
    hud.frame();
    // la journée avance avec le temps du jeu ; sans le cycle, il fait toujours jour
    dayClock += Math.min(dt, 0.25) * game.state.speed;
    hud.moment(
      momentAt(dayClock / DAY_SECONDS).label,
      'Le moment de la semaine : les lignes saturent d’abord aux heures de pointe, et roulent plus légères le soir et le week-end.',
    );
    const posed = photo.time();
    const sky = posed !== null ? skyAt(posed) : prefs.cycle ? skyAt(dayClock / DAY_SECONDS) : { night: 0, dusk: 0 };
    if (Math.abs(sky.night - shownNight) > 0.002 || (sky.night === 0 && shownNight !== 0)) {
      shownNight = sky.night;
      view.setSky(sky);
    }
  });

  const nav = createMobileNav(ui, { onOpen: () => panel.select(null) });
  if (notice) toasts.show(notice[0], notice[1], 16);
  // une première partie est accompagnée ; ensuite, le bouton « ? » rejoue le tutoriel
  let tutorial: { stop(): void } | null = null;
  const teach = () => {
    tutorial?.stop();
    tutorial = createTutorial(ui, game, {
      overlay: () => overlays.current(),
      activeMode: () => tool.active(),
      onEnd: () => {
        tutorial = null;
        savePrefs(storage, { ...loadPrefs(storage), tutorial: true });
      },
    });
  };
  const help = el('button', '', '?', { 'data-action': 'tutorial', title: 'Revoir le tutoriel' });
  help.addEventListener('click', teach);
  prefBox.appendChild(help);
  if (!saved) {
    if (!loadPrefs(storage).tutorial) teach();
    else {
      toasts.show(
        `Bienvenue à ${city.name}`,
        'Regardez où vivent les habitants avec le calque « Habitants », puis tracez votre première ligne de bus.',
        14,
      );
    }
  }
  saveGame(storage, game.state);
}

const CITIES: HomeCity[] = [
  { id: 'montpellier', name: 'Montpellier', note: 'Bus, tram, métro, RER · navettes à Palavas' },
  { id: 'noumea', name: 'Nouméa', note: 'Bus, tram, métro · en bord de lagon' },
];

async function start(): Promise<void> {
  const app = document.getElementById('app')!;
  const prefs = loadPrefs(storage);
  // ?ville=noumea ouvre directement cette ville à l'accueil
  const asked = new URLSearchParams(window.location.search).get('ville') ?? prefs.city;
  let id = CITIES.some((c) => c.id === asked) ? asked! : CITIES[0].id;
  let city = await loadCity(id);
  let view = createView(app, city);
  view.rig.setIdle(true);
  const begin = (fresh: boolean) => {
    if (fresh) clearGame(storage, city.id);
    savePrefs(storage, { ...loadPrefs(storage), city: city.id });
    const saved = fresh ? null : readSave(storage, city.id);
    if (!saved || saved.cityVersion === city.version) return startGame(app, view, city, saved);
    // la carte a changé depuis cette partie : on l'adapte plutôt que de la perdre
    const m = migrateState(saved, city);
    startGame(app, view, city, m.state, [
      `La carte de ${city.name} a été mise à jour`,
      `Votre partie a été adaptée : ${m.kept} ligne${m.kept > 1 ? 's' : ''} retracée${m.kept > 1 ? 's' : ''} sur la nouvelle carte` +
        (m.dropped.length ? `, ${m.dropped.join(', ')} ${m.dropped.length > 1 ? 'retirées et remboursées' : 'retirée et remboursée'} en entier` : '') +
        '. Les demandes en cours repartent de zéro.',
    ]);
  };
  showHome(app, {
    cities: CITIES,
    selected: id,
    // tant qu'une ville n'a pas été ouverte, on ne sait pas si sa partie est encore valable : on regarde juste s'il y en a une
    hasSave: (c) => readSave(storage, c) !== null,
    exportSave: (c) => exportSave(storage, c),
    importSave: (text) => importSave(storage, text, CITIES.map((c) => c.id)),
    onPick: async (next) => {
      const loaded = await loadCity(next);
      view.dispose();
      id = next;
      city = loaded;
      view = createView(app, city);
      view.rig.setIdle(true);
    },
    onContinue: () => begin(false),
    onNew: () => begin(true),
  });
  let frames = 0;
  view.onFrame(() => {
    if (++frames === 2) window.__ready = true;
  });
}

void start().catch((err) => {
  document.getElementById('app')!.textContent = `Impossible de charger la ville : ${String(err)}`;
});
