import { afterEach, describe, expect, it } from 'vitest';
import type { CityData, Pt } from '../../src/city/types';
import { BALANCE } from '../../src/sim/balance';
import { buildCost, extendCost, refund } from '../../src/sim/economy';
import { dateLabel, Game, newGameState, type GameEvent } from '../../src/sim/game';
import { toyCity } from './helpers';

/** Une avenue est-ouest de 14 nœuds (y = 125), habitants à l'ouest, destinations à l'est. */
function avenue(): CityData {
  const nodes: Pt[] = Array.from({ length: 14 }, (_, i) => [125 + i * 250, 125]);
  const city = toyCity({
    cols: 14,
    rows: 1,
    roads: { nodes, edges: nodes.slice(1).map((_, i) => ({ a: i, b: i + 1, cls: 'tertiary' as const })) },
  });
  city.grid.pop[0] = 20_000;
  city.grid.dest[4] = 0.5;
  return city;
}
const stop = (i: number) => ({ x: 125 + i * 250, y: 125 });
const record = (game: Game) => {
  const events: GameEvent[] = [];
  game.on((e) => events.push(e));
  return events;
};
const passMonth = (game: Game) => {
  for (let i = 0; i < 161; i++) game.update(0.25);
};

const tramUnlock = BALANCE.modes.tram.unlockRiders;
const freeRules = { ...BALANCE.free };
const subsidyMax = BALANCE.subsidyMax;
afterEach(() => {
  BALANCE.subsidyMax = subsidyMax;
  Object.assign(BALANCE.free, freeRules);
  BALANCE.modes.tram.unlockRiders = tramUnlock;
});

describe('partie', () => {
  it('commence avec le budget de départ et le bus seulement', () => {
    const game = new Game(avenue());
    expect(game.state.money).toBe(BALANCE.startMoney);
    expect(game.state.unlocked).toEqual(['bus']);
    expect(game.state.speed).toBe(1);
  });

  it('refuse un mode encore verrouillé', () => {
    const game = new Game(avenue());
    expect(game.createLine('tram', [stop(0), stop(4)])).toEqual({ ok: false, reason: 'locked' });
  });

  it("refuse une ligne trop chère sans rien changer", () => {
    const game = new Game(avenue(), { ...newGameState('jouet'), money: 1000 });
    expect(game.createLine('bus', [stop(0), stop(4)])).toEqual({ ok: false, reason: 'funds' });
    expect(game.state.money).toBe(1000);
    expect(game.state.lines).toEqual([]);
  });

  it("refuse une ligne d'un seul arrêt ou de deux arrêts au même endroit", () => {
    const game = new Game(avenue());
    expect(game.createLine('bus', [stop(0)])).toEqual({ ok: false, reason: 'invalid' });
    expect(game.createLine('bus', [stop(0), stop(0)])).toEqual({ ok: false, reason: 'invalid' });
    expect(game.createLine('bus', [stop(0), stop(2), stop(2)])).toEqual({ ok: false, reason: 'invalid' });
    expect(game.state.lines).toEqual([]);
  });

  it('accepte une boucle qui revient à son premier arrêt', () => {
    const game = new Game(avenue());
    expect(game.createLine('bus', [stop(0), stop(2), stop(4), stop(0)]).ok).toBe(true);
  });

  it("refuse une ligne sans chemin possible", () => {
    const game = new Game(avenue());
    expect(game.createLine('bus', [stop(0), { x: 9000, y: 9000 }])).toEqual({ ok: false, reason: 'no-route' });
  });

  it('fait payer la construction, avec un véhicule inclus', () => {
    const game = new Game(avenue());
    const res = game.createLine('bus', [stop(0), stop(4)]);
    expect(res.ok).toBe(true);
    const line = game.state.lines[0];
    expect(line.name).toBe('Ligne 1');
    expect(line.vehicles).toBe(1);
    expect(line.lengthM).toBeCloseTo(1000, 5);
    expect(game.state.money).toBe(BALANCE.startMoney - buildCost('bus', 1000, 2, 1));
  });

  it('rembourse la moitié à la suppression', () => {
    const game = new Game(avenue());
    game.createLine('bus', [stop(0), stop(4)]);
    const before = game.state.money;
    const back = refund(game.state.lines[0]);
    expect(game.deleteLine(game.state.lines[0].id).ok).toBe(true);
    expect(game.state.money).toBe(before + back);
    expect(game.state.lines).toEqual([]);
  });

  it('ajoute et retire des véhicules, jamais moins de un', () => {
    const game = new Game(avenue());
    game.createLine('bus', [stop(0), stop(4)]);
    const id = game.state.lines[0].id;
    const before = game.state.money;
    expect(game.setVehicles(id, 3).ok).toBe(true);
    expect(game.state.money).toBe(before - 2 * BALANCE.modes.bus.costVehicle);
    game.setVehicles(id, 2);
    expect(game.state.money).toBe(before - 2 * BALANCE.modes.bus.costVehicle + BALANCE.modes.bus.costVehicle * BALANCE.refundShare);
    expect(game.setVehicles(id, 0)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('prolonge une ligne par une extrémité', () => {
    const game = new Game(avenue());
    game.createLine('bus', [stop(2), stop(4)]);
    const id = game.state.lines[0].id;
    expect(game.extendLine(id, 'end', stop(6)).ok).toBe(true);
    expect(game.extendLine(id, 'start', stop(0)).ok).toBe(true);
    const line = game.state.lines[0];
    expect(line.stops).toEqual([stop(0), stop(2), stop(4), stop(6)]);
    expect(line.lengthM).toBeCloseTo(1500, 5);
    expect(game.extendLine(id, 'end', stop(6))).toEqual({ ok: false, reason: 'invalid' });
  });

  it("annonce le prix d'un prolongement, depuis l'extrémité la plus proche, sans rien dépenser", () => {
    const game = new Game(avenue());
    game.createLine('bus', [stop(2), stop(4)]);
    const id = game.state.lines[0].id;
    const before = game.state.money;
    const east = game.extendPreview(id, stop(7))!;
    expect(east.end).toBe('end');
    expect(east.cost).toBe(extendCost('bus', 750, 1));
    expect(east.path).toEqual([[1125, 125], [1375, 125], [1625, 125], [1875, 125]]);
    expect(game.extendPreview(id, stop(0))!.end).toBe('start');
    expect(game.extendPreview(id, stop(4))).toBeNull();
    expect(game.extendPreview(id, { x: 9000, y: 9000 })).toBeNull();
    expect(game.state.money).toBe(before);
    expect(game.state.lines[0].stops.length).toBe(2);
  });

  it("donne un aperçu du coût et de la population avant de construire", () => {
    const game = new Game(avenue());
    const p = game.preview('bus', [stop(0), stop(4)]);
    expect(p).toEqual({ cost: buildCost('bus', 1000, 2, 1), popCaptured: 20_000, lengthM: 1000 });
    expect(game.preview('bus', [stop(0)])).toBeNull();
    expect(game.state.lines).toEqual([]);
  });

  it("plafonne le temps pris en compte par image", () => {
    const game = new Game(avenue());
    game.update(40);
    expect(game.state.month).toBe(0);
    expect(game.state.monthProgress).toBeCloseTo(BALANCE.maxFrameDt / BALANCE.monthSeconds, 9);
  });

  it('fait passer un mois en 40 secondes à vitesse 1, et rien en pause', () => {
    const game = new Game(avenue());
    const events = record(game);
    game.setSpeed(0);
    passMonth(game);
    expect(game.state.month).toBe(0);
    game.setSpeed(1);
    passMonth(game);
    expect(game.state.month).toBe(1);
    expect(events.filter((e) => e.type === 'month').length).toBe(1);
  });

  it('encaisse le solde mensuel', () => {
    const game = new Game(avenue());
    game.createLine('bus', [stop(0), stop(4)]);
    const before = game.state.money;
    const events = record(game);
    passMonth(game);
    const month = events.find((e) => e.type === 'month') as Extract<GameEvent, { type: 'month' }>;
    expect(month.net).toBeGreaterThan(0);
    expect(game.state.money).toBeCloseTo(before + month.net, 6);
  });

  it('débloque le tram une seule fois quand le seuil est franchi', () => {
    BALANCE.modes.tram.unlockRiders = 10;
    const game = new Game(avenue());
    const events = record(game);
    game.createLine('bus', [stop(0), stop(4)]);
    passMonth(game);
    passMonth(game);
    expect(events.filter((e) => e.type === 'unlock')).toEqual([{ type: 'unlock', mode: 'tram' }]);
    expect(game.state.unlocked).toEqual(['bus', 'tram']);
  });

  it('annonce une seule fois chaque jalon de population desservie', () => {
    const game = new Game(avenue());
    const events = record(game);
    game.createLine('bus', [stop(0), stop(4)]);
    passMonth(game);
    passMonth(game);
    const shares = events.filter((e) => e.type === 'milestone').map((e) => (e as { share: number }).share);
    expect(shares).toEqual([0.25, 0.5, 0.75]);
  });

  it("ne punit jamais : dans le rouge on ne peut plus construire, et un conseil arrive", () => {
    const game = new Game(avenue(), { ...newGameState('jouet'), money: 50_000 });
    game.createLine('bus', [stop(8), stop(12)]); // ni habitants ni destinations : la ligne ne rapporte rien
    game.state.money = -500;
    const events = record(game);
    expect(game.canBuild()).toBe(false);
    expect(game.createLine('bus', [stop(0), stop(4)])).toEqual({ ok: false, reason: 'funds' });
    expect(() => passMonth(game)).not.toThrow();
    expect(events).toContainEqual({ type: 'advice', lineId: game.state.lines[0].id });
    expect(game.state.lines.length).toBe(1);
  });

  it('nomme les lignes par mode et les mois en français', () => {
    const state = newGameState('jouet');
    state.unlocked = ['bus', 'tram', 'metro', 'rer'];
    state.money = 1e9;
    const game = new Game(avenue(), state);
    game.createLine('bus', [stop(0), stop(4)]);
    game.createLine('bus', [stop(0), stop(6)]);
    game.createLine('tram', [stop(0), stop(4)]);
    game.createLine('metro', [stop(0), stop(4)]);
    expect(game.state.lines.map((l) => l.name)).toEqual(['Ligne 1', 'Ligne 2', 'Tram A', 'Métro M1']);
    expect(new Set(game.state.lines.map((l) => l.color)).size).toBe(4);
    expect(dateLabel(0)).toBe('Janvier, an 1');
    expect(dateLabel(14)).toBe('Mars, an 2');
  });
});

describe('gratuité', () => {
  /** Une partie avancée : une ligne rentable, le dernier mode de la ville débloqué (pas de rails ici, donc le métro). */
  const advanced = () => {
    const game = new Game(avenue());
    game.createLine('bus', [stop(0), stop(4)]);
    game.state.unlocked.push('tram', 'metro');
    return game;
  };

  it("n'est pas proposée en début de partie", () => {
    const game = new Game(avenue());
    game.createLine('bus', [stop(0), stop(4)]);
    passMonth(game);
    expect(game.state.free.offered).toBe(false);
    expect(game.setFreeFares(true)).toMatchObject({ ok: false, reason: 'locked' });
    expect(game.state.free.on).toBe(false);
  });

  it('est proposée une seule fois, quand le dernier mode est débloqué et assez d’habitants desservis', () => {
    const game = advanced();
    const events = record(game);
    BALANCE.free.unlockShare = game.stats.servedShare + 0.01;
    passMonth(game);
    expect(game.state.free.offered).toBe(false);
    BALANCE.free.unlockShare = game.stats.servedShare;
    passMonth(game);
    passMonth(game);
    expect(game.state.free.offered).toBe(true);
    expect(events.filter((e) => e.type === 'free-offered')).toHaveLength(1);
  });

  it('remplace le billet par la compensation et attire plus de monde', () => {
    const game = advanced();
    game.state.free.offered = true;
    const before = [...game.stats.perLine.values()][0];
    expect(game.setFreeFares(true).ok).toBe(true);
    const after = [...game.stats.perLine.values()][0];
    expect(after.demand).toBeCloseTo(before.demand * BALANCE.free.demandBoost, 5);
    expect(after.revenue).toBeCloseTo(after.riders * BALANCE.free.compensation, 5);
    game.setFreeFares(false);
    expect([...game.stats.perLine.values()][0].revenue).toBeCloseTo(before.revenue, 5);
  });

  it('est réussie après douze mois de suite sans déficit, annoncée une seule fois', () => {
    const game = advanced();
    const events = record(game);
    game.state.free.offered = true;
    BALANCE.free.compensation = 0.6; // la ligne reste bénéficiaire
    game.setFreeFares(true);
    for (let i = 0; i < 11; i++) passMonth(game);
    expect(game.state.free).toMatchObject({ months: 11, done: false });
    passMonth(game);
    passMonth(game);
    expect(game.state.free.done).toBe(true);
    expect(events.filter((e) => e.type === 'completed')).toHaveLength(1);
  });

  it('repart de zéro après un mois en déficit ou un retour aux billets', () => {
    const game = advanced();
    game.state.free.offered = true;
    BALANCE.free.compensation = 0.6;
    game.setFreeFares(true);
    passMonth(game);
    passMonth(game);
    expect(game.state.free.months).toBe(2);
    BALANCE.free.compensation = 0; // plus aucune recette ni subvention : déficit
    BALANCE.subsidyMax = 0;
    game.setFreeFares(false);
    game.setFreeFares(true);
    expect(game.state.free.months).toBe(0);
    passMonth(game);
    expect(game.state.free.months).toBe(0);
    expect(game.state.free.done).toBe(false);
  });

  it('accepte une partie sauvegardée avant la gratuité', () => {
    const old = newGameState('toy');
    delete (old as Partial<typeof old>).free;
    const game = new Game(avenue(), old);
    expect(game.state.free).toEqual({ offered: false, on: false, months: 0, done: false });
  });
});

describe('déplacer un arrêt', () => {
  const setup = () => {
    const game = new Game(avenue());
    const id = game.createLine('bus', [stop(0), stop(2), stop(4)]).lineId!;
    return { game, id };
  };

  it('déplace un arrêt intermédiaire sans frais quand la ligne ne s’allonge pas', () => {
    const { game, id } = setup();
    const money = game.state.money;
    expect(game.movePreview(id, 1, stop(3))).toMatchObject({ cost: 0, lengthM: 1000 });
    expect(game.moveStop(id, 1, stop(3)).ok).toBe(true);
    const line = game.state.lines[0];
    expect(line.stops.map((s) => s.x)).toEqual([stop(0).x, stop(3).x, stop(4).x]);
    expect(game.state.money).toBe(money);
  });

  it('fait payer l’allongement, et seulement lui', () => {
    const { game, id } = setup();
    const money = game.state.money;
    const preview = game.movePreview(id, 2, stop(7))!;
    expect(preview.cost).toBe(extendCost('bus', 750, 0));
    game.moveStop(id, 2, stop(7));
    expect(game.state.lines[0].lengthM).toBe(1750);
    expect(game.state.money).toBe(money - preview.cost);
    // raccourcir ne rembourse pas
    game.moveStop(id, 2, stop(4));
    expect(game.state.money).toBe(money - preview.cost);
  });

  it('refuse un arrêt collé à son voisin, hors réseau, ou trop cher', () => {
    const { game, id } = setup();
    expect(game.movePreview(id, 1, stop(0))).toBeNull();
    expect(game.moveStop(id, 1, stop(0))).toEqual({ ok: false, reason: 'invalid' });
    expect(game.moveStop(id, 1, { x: 9000, y: 9000 })).toEqual({ ok: false, reason: 'no-route' });
    expect(game.moveStop(id, 7, stop(3))).toEqual({ ok: false, reason: 'invalid' });
    game.state.money = 10;
    expect(game.moveStop(id, 2, stop(13))).toEqual({ ok: false, reason: 'funds' });
    expect(game.state.lines[0].stops.map((s) => s.x)).toEqual([stop(0).x, stop(2).x, stop(4).x]);
  });

  it('recalcule la fréquentation', () => {
    const { game, id } = setup();
    const events = record(game);
    const before = game.stats.perLine.get(id)!.demand;
    game.moveStop(id, 1, stop(3));
    game.moveStop(id, 0, stop(2)); // on quitte le quartier habité
    expect(game.stats.perLine.get(id)!.demand).toBeLessThan(before);
    expect(events.some((e) => e.type === 'changed')).toBe(true);
  });
});

describe('ajouter ou retirer un arrêt', () => {
  const setup = () => {
    const game = new Game(avenue());
    const id = game.createLine('bus', [stop(0), stop(4), stop(8)]).lineId!;
    return { game, id, line: game.state.lines[0] };
  };
  const xs = (game: Game) => game.state.lines[0].stops.map((s) => s.x);

  it('insère l’arrêt entre ses deux voisins et ne fait payer que l’arrêt quand le tracé ne change pas', () => {
    const { game, id } = setup();
    const money = game.state.money;
    const preview = game.insertPreview(id, stop(6))!;
    expect(preview).toMatchObject({ index: 2, cost: BALANCE.modes.bus.costStop, lengthM: 2000 });
    expect(game.insertStop(id, stop(6)).ok).toBe(true);
    expect(xs(game)).toEqual([stop(0).x, stop(4).x, stop(6).x, stop(8).x]);
    expect(game.state.money).toBe(money - BALANCE.modes.bus.costStop);
    game.insertStop(id, stop(1));
    expect(xs(game)).toEqual([stop(0).x, stop(1).x, stop(4).x, stop(6).x, stop(8).x]);
  });

  it('compte les habitants gagnés ou perdus par un changement d’arrêts, toutes lignes confondues', () => {
    const { game, id, line } = setup();
    game.city.grid.pop[10] = 3_000;
    expect(game.servedChange(id, [...line.stops, stop(6)])).toBe(0);
    expect(game.servedChange(id, [...line.stops, stop(10)])).toBe(3_000);
    expect(game.servedChange(id, line.stops.slice(1))).toBe(-20_000);
    // une autre ligne dessert déjà ces habitants : les rejoindre n'en gagne aucun
    game.state.money = 10_000_000;
    game.createLine('bus', [stop(10), stop(12)]);
    expect(game.servedChange(id, [...line.stops, stop(10)])).toBe(0);
  });

  it('refuse un arrêt collé à un autre, ou trop cher', () => {
    const { game, id } = setup();
    expect(game.insertPreview(id, stop(4))).toBeNull();
    expect(game.insertStop(id, stop(4))).toEqual({ ok: false, reason: 'invalid' });
    game.state.money = 10;
    expect(game.insertStop(id, stop(6))).toEqual({ ok: false, reason: 'funds' });
    expect(xs(game)).toHaveLength(3);
  });

  it('retire un arrêt du milieu en rendant la moitié de son prix', () => {
    const { game, id } = setup();
    const money = game.state.money;
    expect(game.removePreview(id, 1)).toMatchObject({ refund: BALANCE.modes.bus.costStop * BALANCE.refundShare, lengthM: 2000 });
    expect(game.removeStop(id, 1).ok).toBe(true);
    expect(xs(game)).toEqual([stop(0).x, stop(8).x]);
    expect(game.state.money).toBe(money + BALANCE.modes.bus.costStop * BALANCE.refundShare);
  });

  it('retirer un terminus raccourcit la ligne et rend aussi une part du tracé', () => {
    const { game, id } = setup();
    const preview = game.removePreview(id, 2)!;
    expect(preview.lengthM).toBe(1000);
    expect(preview.refund).toBe(Math.round(extendCost('bus', 1000, 1) * BALANCE.refundShare));
    game.removeStop(id, 2);
    expect(xs(game)).toEqual([stop(0).x, stop(4).x]);
  });

  it('garde toujours au moins deux arrêts', () => {
    const { game, id } = setup();
    game.removeStop(id, 1);
    expect(game.removePreview(id, 0)).toBeNull();
    expect(game.removeStop(id, 0)).toEqual({ ok: false, reason: 'invalid' });
    expect(game.removeStop(id, 5)).toEqual({ ok: false, reason: 'invalid' });
    expect(xs(game)).toHaveLength(2);
  });
});
