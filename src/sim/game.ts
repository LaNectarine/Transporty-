import { co2SavedKg } from './co2';
import { lineCells } from './coverage';
import type { CityData, Pt } from '../city/types';
import { BALANCE } from './balance';
import { buildCost, extendCost, monthlyBalance, refund } from './economy';
import { newlyEarned, newTally, type Achievement, type Tally } from './achievements';
import { duel, forgetRival, type Round, type RoundId } from './duel';
import { eventActive, newEventsState, scheduleEvent, servesEvent, type CityEvent, type EventsState } from './events';
import { growCity, grownPop, type Growth } from './growth';
import { contractValue, drawPerks, newGoalsState, perkFactors, proposeContract, tierOf, type Contract, type GoalsState, type GoalsView, type PerkId } from './goals';
import { generateRequest, isSatisfied, newRequestsState, next, type Request, type RequestsState } from './requests';
import { startStory, storyOf, storyRequest, type Story } from './stories';
import { computeStats, type NetworkStats } from './ridership';
import { createRouter, pathLength, type Router } from './routing';
import { cityModes, type Line, type Mode, type Stop } from './types';
import { lineTraits, upgradeCost, type UpgradeId } from './upgrades';

export type Speed = 0 | 1 | 3;

export interface GameState {
  cityId: string;
  /** version des données de la ville sur laquelle la partie est jouée */
  cityVersion: string;
  money: number;
  /** mois écoulés depuis le début ; 0 = janvier de l'an 1 */
  month: number;
  /** avancement dans le mois en cours, 0–1 */
  monthProgress: number;
  speed: Speed;
  lines: Line[];
  nextLineId: number;
  /** nombre de lignes déjà créées par mode, pour les nommer */
  lineCounts: Record<Mode, number>;
  unlocked: Mode[];
  milestonesReached: number[];
  /** Gratuité : proposée, en cours, mois consécutifs sans déficit, objectif atteint. */
  free: { offered: boolean; on: boolean; months: number; done: boolean };
  requests: RequestsState;
  /** manches du duel avec le réseau réel déjà remportées (le badge reste acquis) */
  duel: RoundId[];
  events: EventsState;
  /** habitants gagnés par cellule grâce au réseau */
  growth: Growth;
  /** identifiants des succès obtenus, et petits compteurs qui les nourrissent */
  achievements: string[];
  tally: Tally;
  /** CO₂ évité depuis le début de la partie, en kg */
  co2?: number;
  /** recettes et coûts de chaque ligne sur les douze derniers mois : [recettes, coûts] par mois */
  history?: Record<number, [number, number][]>;
  /** parkings relais posés à l'entrée de la ville */
  parkings?: Stop[];
  /** contrats de la métropole, paliers de réseau et objectif climat */
  goals?: GoalsState;
}

export type GameEvent =
  | { type: 'month'; net: number }
  | { type: 'unlock'; mode: Mode }
  | { type: 'milestone'; share: number }
  | { type: 'advice'; lineId: number }
  | { type: 'free-offered' }
  | { type: 'request-new'; request: Request }
  | { type: 'request-done'; request: Request }
  | { type: 'story-done'; story: Story; bonus: number }
  | { type: 'duel-won'; round: Round; all: boolean }
  | { type: 'event-new'; event: CityEvent }
  | { type: 'event-start'; event: CityEvent; served: boolean }
  | { type: 'event-served'; event: CityEvent }
  | { type: 'event-end'; event: CityEvent }
  | { type: 'growth'; added: number }
  | { type: 'achievement'; achievement: Achievement }
  | { type: 'contract-new'; contract: Contract }
  | { type: 'contract-kept'; contract: Contract }
  | { type: 'contract-missed'; contract: Contract }
  | { type: 'tier'; tier: number; offer: [PerkId, PerkId] }
  | { type: 'climate'; year: number; kept: boolean; tonnes: number; target: number; reward: number }
  | { type: 'completed' }
  | { type: 'changed' };

export type ActionResult =
  | { ok: true; lineId?: number }
  | { ok: false; reason: 'funds' | 'locked' | 'invalid' | 'no-route' | 'full'; lineId?: undefined };

/** Où un parking relais peut se poser, ou pourquoi il ne le peut pas. */
export type ParkingSpot =
  | { ok: true; stop: Stop }
  | { ok: false; reason: 'locked' | 'road' | 'edge' | 'near' | 'full' };

/** Distance minimale entre deux arrêts consécutifs, en mètres. */
const MIN_STOP_GAP = 30;

export const LINE_COLORS = [
  '#e5484d', '#0b84d8', '#1f9d6b', '#8e4ec6', '#f08c00',
  '#3358d4', '#d6409f', '#12a594', '#b8590e', '#6e56cf',
];

const MONTHS = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];

export function dateLabel(month: number): string {
  return `${MONTHS[month % 12]}, an ${Math.floor(month / 12) + 1}`;
}

export function newGameState(cityId: string, cityVersion = ''): GameState {
  return {
    cityId,
    cityVersion,
    money: BALANCE.startMoney,
    month: 0,
    monthProgress: 0,
    speed: 1,
    lines: [],
    nextLineId: 1,
    lineCounts: { bus: 0, boat: 0, tram: 0, metro: 0, rer: 0 },
    unlocked: ['bus'],
    milestonesReached: [],
    free: { offered: false, on: false, months: 0, done: false },
    requests: newRequestsState(),
    duel: [],
    events: newEventsState(),
    growth: {},
    achievements: [],
    tally: newTally(),
  };
}

function lineName(mode: Mode, n: number): string {
  if (mode === 'bus') return `Ligne ${n}`;
  if (mode === 'boat') return `Navette N${n}`;
  if (mode === 'tram') return `Tram ${n <= 26 ? String.fromCharCode(64 + n) : n}`;
  return mode === 'metro' ? `Métro M${n}` : `RER R${n}`;
}

function validStops(stops: Stop[]): boolean {
  if (stops.length < 2) return false;
  for (let i = 1; i < stops.length; i++) {
    if (Math.hypot(stops[i].x - stops[i - 1].x, stops[i].y - stops[i - 1].y) < MIN_STOP_GAP) return false;
  }
  return true;
}

export class Game {
  readonly state: GameState;
  readonly router: Router;
  stats: NetworkStats;
  private listeners = new Set<(e: GameEvent) => void>();

  /** la ville telle qu'elle est devenue : la carte d'origine plus les habitants gagnés */
  readonly city: CityData;

  constructor(readonly baseCity: CityData, state?: GameState) {
    const city = baseCity;
    this.state = state ?? newGameState(city.id, city.version);
    // les parties d'avant la gratuité n'ont pas ce champ
    this.state.free ??= { offered: false, on: false, months: 0, done: false };
    this.state.requests ??= newRequestsState();
    this.state.goals ??= { ...newGoalsState(), nextAt: Math.max(BALANCE.goals.firstMonth, this.state.month + 1) };
    this.state.duel ??= [];
    this.state.events ??= newEventsState();
    this.state.growth ??= {};
    this.state.achievements ??= [];
    this.state.tally = { ...newTally(), ...this.state.tally };
    this.city = { ...city, grid: { ...city.grid, pop: grownPop(city.grid.pop, this.state.growth) } };
    this.router = createRouter(city);
    this.stats = this.compute(this.state.lines);
    // une partie reprise : ce qui est déjà accompli est tamponné sans bruit
    this.checkAchievements();
  }

  on(cb: (e: GameEvent) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(e: GameEvent): void {
    for (const cb of this.listeners) cb(e);
  }

  private compute(lines: Line[]): NetworkStats {
    const ev = this.state.events.current;
    return computeStats(this.city, lines, this.state.free.on, eventActive(ev, this.state.month) ? ev.place : null, this.state.parkings ?? [], perkFactors(this.state.goals?.perks));
  }

  /** Ce que les contrats regardent du réseau. */
  goalsView(co2MonthKg = co2SavedKg(this.state.lines, this.stats.perLine)): GoalsView {
    const s = this.state;
    return { city: this.city, lines: s.lines, month: s.month, riders: this.stats.totalRiders, servedShare: this.stats.servedShare, co2Kg: s.co2 ?? 0, co2MonthKg };
  }

  /** Fin de mois : contrat tenu ou échu, nouveau contrat, palier de réseau, bilan climat de l'année. */
  private stepGoals(co2MonthKg: number): void {
    const s = this.state;
    const g = (s.goals ??= newGoalsState());
    const view = this.goalsView(co2MonthKg);
    const c = g.contract;
    if (c && contractValue(c, view) >= c.target) {
      g.contract = null;
      g.kept += 1;
      g.nextAt = s.month + BALANCE.goals.gapMonths;
      s.money += c.reward;
      this.emit({ type: 'contract-kept', contract: c });
    } else if (c && s.month > c.deadline) {
      g.contract = null;
      g.missed += 1;
      g.nextAt = s.month + BALANCE.goals.gapMonths;
      this.emit({ type: 'contract-missed', contract: c });
    } else if (!c && s.month >= g.nextAt) {
      const contract = proposeContract(g, view);
      if (contract) {
        g.contract = contract;
        g.nextId += 1;
        this.emit({ type: 'contract-new', contract });
      } else g.nextAt = s.month + 1;
    }
    if (!g.offer && tierOf(view.riders) > g.tier) {
      g.tier += 1;
      g.offer = drawPerks(g);
      this.emit({ type: 'tier', tier: g.tier, offer: g.offer });
    }
    // l'année se clôt en décembre : month est déjà passé à janvier
    const year = Math.floor(s.month / 12);
    if (year > g.climate.year) {
      const rules = BALANCE.goals.climate;
      const done = view.co2Kg - g.climate.startKg;
      const kept = done >= g.climate.targetKg;
      const reward = kept ? Math.round((g.climate.targetKg / 1000) * rules.rewardPerTonne) : 0;
      if (s.lines.length > 0) this.emit({ type: 'climate', year: g.climate.year + 1, kept, tonnes: done / 1000, target: g.climate.targetKg / 1000, reward });
      s.money += reward;
      const next = kept ? Math.max(g.climate.targetKg * rules.growth, done * 1.1) : g.climate.targetKg;
      g.climate = { year, targetKg: Math.round(next / 1000) * 1000, startKg: view.co2Kg, kept: g.climate.kept + (kept ? 1 : 0) };
    }
  }

  /** Choisit l'un des deux bonus offerts par un palier de réseau. */
  choosePerk(id: PerkId): boolean {
    const g = this.state.goals;
    if (!g?.offer || !g.offer.includes(id)) return false;
    g.offer = undefined;
    g.perks.push(id);
    if (id === 'subsidy') this.state.money += BALANCE.goals.perks.subsidy;
    this.stats = this.compute(this.state.lines);
    this.emit({ type: 'changed' });
    return true;
  }

  /** Verse la prime de l'événement en cours dès que son lieu est desservi. */
  private payEvent(): void {
    const ev = this.state.events.current;
    if (!eventActive(ev, this.state.month) || ev.paid || !servesEvent(this.state.lines, ev)) return;
    ev.paid = true;
    this.state.tally.eventsServed += 1;
    this.state.money += ev.reward;
    this.emit({ type: 'event-served', event: ev });
  }

  private basePop = 0;

  /** Tamponne dans le carnet les succès que la partie vient de remplir. */
  private checkAchievements(): void {
    const s = this.state;
    this.basePop ||= this.baseCity.grid.pop.reduce((a, b) => a + b, 0);
    const earned = newlyEarned(
      {
        city: this.city, basePop: this.basePop, lines: s.lines, stats: this.stats, money: s.money,
        requestsDone: s.requests.done, storiesDone: s.requests.stories?.length ?? 0, timedDone: s.requests.timed ?? 0, duelBadges: s.duel.length, duelRounds: duel(this.city, []).length, parkings: s.parkings?.length ?? 0, free: s.free, tally: s.tally,
      },
      s.achievements,
    );
    for (const achievement of earned) {
      s.achievements.push(achievement.id);
      this.emit({ type: 'achievement', achievement });
    }
  }

  /** Note une action du joueur qui compte pour le carnet (monter à bord, prendre une photo). */
  note(kind: 'rides' | 'photos'): void {
    this.state.tally[kind] += 1;
    this.checkAchievements();
    this.emit({ type: 'changed' });
  }

  private networkChanged(): void {
    this.stats = this.compute(this.state.lines);
    this.payEvent();
    this.grantRequests();
    const rounds = duel(this.city, this.state.lines);
    for (const round of rounds) {
      if (!round.won || this.state.duel.includes(round.id)) continue;
      this.state.duel.push(round.id);
      this.state.money += BALANCE.duel.bonus;
      this.emit({ type: 'duel-won', round, all: rounds.every((r) => this.state.duel.includes(r.id)) });
    }
    this.checkAchievements();
    this.emit({ type: 'changed' });
  }

  /** Les demandes que le réseau satisfait sont récompensées sur-le-champ. */
  private grantRequests(): void {
    const r = this.state.requests;
    // (l'étape suivante d'une histoire peut être déjà remplie par le réseau : on revérifie)
    for (let pass = 0; pass < 4; pass++) {
      const granted = r.active.filter((req) => isSatisfied(this.state.lines, req, this.city));
      if (granted.length === 0) break;
      r.active = r.active.filter((req) => !granted.includes(req));
      for (const request of granted) {
        r.done += 1;
        if (request.kind === 'time') r.timed = (r.timed ?? 0) + 1;
        this.state.money += request.reward;
        this.emit({ type: 'request-done', request });
        if (request.story) this.advanceStory(request);
      }
    }
  }

  private storyRnd = (): number => {
    const [v, seed] = next(this.state.requests.seed);
    this.state.requests.seed = seed;
    return v;
  };

  /** Pose la demande de l'étape en cours de l'histoire ; faux si aucun lieu ne convient. */
  private askStoryStep(): boolean {
    const s = this.state;
    const r = s.requests;
    if (!r.story) return false;
    const request = storyRequest(this.city, this.router, s.lines, s.unlocked, r.story, r.nextId, this.storyRnd);
    if (!request) return false;
    r.nextId += 1;
    r.active.push(request);
    this.emit({ type: 'request-new', request });
    return true;
  }

  /** Une étape d'histoire vient d'être remplie : la suivante arrive, ou l'histoire se termine. */
  private advanceStory(done: Request): void {
    const r = this.state.requests;
    const story = r.story;
    const def = story && storyOf(story.key);
    if (!story || !def || done.story?.key !== story.key) return;
    story.step += 1;
    story.last = done.b;
    if (story.step < def.steps.length && this.askStoryStep()) return;
    const finished = story.step >= def.steps.length;
    r.story = undefined;
    r.storyAt = this.state.month + BALANCE.requests.storyGapMonths;
    if (!finished) return;
    r.stories = [...(r.stories ?? []), def.key];
    this.state.money += BALANCE.requests.storyBonus;
    this.emit({ type: 'story-done', story: def, bonus: BALANCE.requests.storyBonus });
  }

  private line(id: number): Line | undefined {
    return this.state.lines.find((l) => l.id === id);
  }

  canBuild(): boolean {
    return this.state.money >= 0;
  }

  private canPay(cost: number): boolean {
    return this.canBuild() && cost <= this.state.money;
  }

  /** Passe à la gratuité ou revient aux billets. Possible dès qu'elle a été proposée, et réversible à volonté. */
  setFreeFares(on: boolean): ActionResult {
    const f = this.state.free;
    if (!f.offered) return { ok: false, reason: 'locked' };
    if (f.on !== on) {
      f.on = on;
      f.months = 0;
      this.networkChanged();
    }
    return { ok: true };
  }

  /** Écarte une demande, sans conséquence : une autre viendra plus tard. */
  dismissRequest(id: number): void {
    const r = this.state.requests;
    const dropped = r.active.find((q) => q.id === id);
    if (!dropped) return;
    r.active = r.active.filter((q) => q.id !== id);
    // écarter une étape met fin à l'histoire ; une autre viendra plus tard
    if (dropped.story && r.story?.key === dropped.story.key) {
      r.story = undefined;
      r.storyAt = this.state.month + BALANCE.requests.storyGapMonths;
    }
    this.emit({ type: 'changed' });
  }

  setSpeed(s: Speed): void {
    this.state.speed = s;
    this.emit({ type: 'changed' });
  }

  update(dtSeconds: number): void {
    const dt = Math.min(Math.max(0, dtSeconds), BALANCE.maxFrameDt);
    this.state.monthProgress += (dt * this.state.speed) / BALANCE.monthSeconds;
    while (this.state.monthProgress >= 1) {
      this.state.monthProgress -= 1;
      this.endMonth();
    }
  }

  private endMonth(): void {
    const s = this.state;
    s.month += 1;
    const balance = monthlyBalance(this.stats);
    s.money += balance.net;
    const history = (s.history ??= {});
    for (const [id, st] of this.stats.perLine) {
      const h = (history[id] ??= []);
      h.push([Math.round(st.revenue), Math.round(st.upkeep)]);
      if (h.length > 12) h.shift();
    }
    const co2Month = co2SavedKg(s.lines, this.stats.perLine);
    s.co2 = (s.co2 ?? 0) + co2Month;
    this.emit({ type: 'month', net: balance.net });

    for (const mode of cityModes(this.city)) {
      if (!s.unlocked.includes(mode) && this.stats.totalRiders >= BALANCE.modes[mode].unlockRiders) {
        s.unlocked.push(mode);
        this.emit({ type: 'unlock', mode });
      }
    }
    for (const share of BALANCE.milestones) {
      if (!s.milestonesReached.includes(share) && this.stats.servedShare >= share) {
        s.milestonesReached.push(share);
        this.emit({ type: 'milestone', share });
      }
    }
    this.stepGoals(co2Month);
    const r = s.requests;
    // une histoire d'habitant à la fois, en plus des demandes ordinaires
    if (!r.story && s.month >= (r.storyAt ?? BALANCE.requests.storyFirstMonth)) {
      r.story = startStory(this.city, this.router, r, this.storyRnd) ?? undefined;
      if (r.story && !this.askStoryStep()) r.story = undefined;
      if (!r.story) r.storyAt = s.month + BALANCE.requests.storyGapMonths;
      else this.grantRequests();
    }
    if (s.month >= r.nextAt && r.active.filter((q) => !q.story).length < BALANCE.requests.maxActive) {
      r.nextAt = s.month + BALANCE.requests.everyMonths;
      const request = generateRequest(this.city, this.router, s.lines, s.unlocked, r);
      if (request) {
        r.nextId += 1;
        r.active.push(request);
        this.emit({ type: 'request-new', request });
      }
    }
    if (s.month % BALANCE.growth.everyMonths === 0) {
      const added = growCity(this.city, this.baseCity.grid.pop, s.growth, s.lines);
      if (added > 0) {
        const pop = grownPop(this.baseCity.grid.pop, s.growth);
        for (let i = 0; i < pop.length; i++) this.city.grid.pop[i] = pop[i];
        forgetRival(this.city);
        this.stats = this.compute(s.lines);
        this.emit({ type: 'growth', added });
        this.emit({ type: 'changed' });
      }
    }
    const ev = s.events;
    if (ev.current && s.month >= ev.current.end) {
      const event = ev.current;
      ev.current = null;
      ev.done += 1;
      ev.nextAt = s.month + BALANCE.events.gapMonths;
      this.stats = this.compute(s.lines);
      this.emit({ type: 'event-end', event });
      this.emit({ type: 'changed' });
    } else if (ev.current && s.month === ev.current.start) {
      this.stats = this.compute(s.lines);
      this.emit({ type: 'event-start', event: ev.current, served: servesEvent(s.lines, ev.current) });
      this.payEvent();
      this.emit({ type: 'changed' });
    } else if (!ev.current && s.month >= ev.nextAt) {
      const event = scheduleEvent(this.city, ev, s.month);
      if (event) {
        ev.current = event;
        ev.nextId += 1;
        this.emit({ type: 'event-new', event });
        this.emit({ type: 'changed' });
      } else {
        ev.nextAt = s.month + 12;
      }
    }
    const f = s.free;
    if (!f.offered && cityModes(this.city).every((m) => s.unlocked.includes(m)) && this.stats.servedShare >= BALANCE.free.unlockShare) {
      f.offered = true;
      this.emit({ type: 'free-offered' });
    }
    if (f.on) {
      f.months = balance.net >= 0 ? f.months + 1 : 0;
      if (!f.done && f.months >= BALANCE.free.monthsToWin) {
        f.done = true;
        this.emit({ type: 'completed' });
      }
    }
    this.checkAchievements();
    if (s.money < 0) {
      let worst: { id: number; net: number } | null = null;
      for (const [id, st] of this.stats.perLine) {
        const net = st.revenue - st.upkeep;
        if (net < 0 && (!worst || net < worst.net)) worst = { id, net };
      }
      if (worst) this.emit({ type: 'advice', lineId: worst.id });
    }
  }

  /** Coût et population qu'aurait une nouvelle ligne, sans rien construire. */
  preview(mode: Mode, stops: Stop[]): { cost: number; popCaptured: number; lengthM: number } | null {
    if (stops.length < 2) return null;
    const route = this.router.route(mode, stops);
    if (!route) return null;
    const draft: Line = { id: -1, name: '', mode, color: '', stops, path: route.path, lengthM: route.lengthM, vehicles: 1 };
    const stats = this.compute([...this.state.lines, draft]);
    return {
      cost: buildCost(mode, route.lengthM, stops.length, 1),
      popCaptured: Math.round(stats.perLine.get(-1)!.popCaptured),
      lengthM: route.lengthM,
    };
  }

  createLine(mode: Mode, stops: Stop[]): ActionResult {
    const s = this.state;
    if (!s.unlocked.includes(mode)) return { ok: false, reason: 'locked' };
    if (!validStops(stops)) return { ok: false, reason: 'invalid' };
    const route = this.router.route(mode, stops);
    if (!route) return { ok: false, reason: 'no-route' };
    const cost = buildCost(mode, route.lengthM, stops.length, 1);
    if (!this.canPay(cost)) return { ok: false, reason: 'funds' };
    s.money -= cost;
    s.lineCounts[mode] += 1;
    const id = s.nextLineId++;
    s.lines.push({
      id,
      name: lineName(mode, s.lineCounts[mode]),
      mode,
      color: LINE_COLORS[(id - 1) % LINE_COLORS.length],
      stops: stops.map((p) => ({ x: p.x, y: p.y })),
      path: route.path,
      lengthM: route.lengthM,
      vehicles: 1,
    });
    this.networkChanged();
    return { ok: true, lineId: id };
  }

  /**
   * Ce que coûterait le prolongement de la ligne jusqu'à `stop`, sans rien construire.
   * La ligne est prolongée depuis son extrémité la plus proche, sauf si `end` est imposé.
   */
  extendPreview(
    lineId: number,
    stop: Stop,
    end?: 'start' | 'end',
  ): { end: 'start' | 'end'; cost: number; path: Pt[]; stops: Stop[] } | null {
    const line = this.line(lineId);
    if (!line) return null;
    const first = line.stops[0];
    const last = line.stops[line.stops.length - 1];
    const side =
      end ?? (Math.hypot(stop.x - first.x, stop.y - first.y) < Math.hypot(stop.x - last.x, stop.y - last.y) ? 'start' : 'end');
    const stops = side === 'end' ? [...line.stops, stop] : [stop, ...line.stops];
    if (!validStops(stops)) return null;
    const path = this.router.segment(line.mode, side === 'end' ? last : first, stop);
    if (!path) return null;
    return { end: side, cost: extendCost(line.mode, pathLength(path), 1), path, stops };
  }

  extendLine(lineId: number, end: 'start' | 'end', stop: Stop): ActionResult {
    const line = this.line(lineId);
    if (!line) return { ok: false, reason: 'invalid' };
    const stops = end === 'end' ? [...line.stops, stop] : [stop, ...line.stops];
    if (!validStops(stops)) return { ok: false, reason: 'invalid' };
    const preview = this.extendPreview(lineId, stop, end);
    const route = preview && this.router.route(line.mode, stops);
    if (!preview || !route) return { ok: false, reason: 'no-route' };
    if (!this.canPay(preview.cost)) return { ok: false, reason: 'funds' };
    this.state.money -= preview.cost;
    line.stops = stops.map((p) => ({ x: p.x, y: p.y }));
    line.path = route.path;
    line.lengthM = route.lengthM;
    this.networkChanged();
    return { ok: true, lineId };
  }

  /**
   * Ce que donnerait le déplacement de l'arrêt n° `index` : nouveau tracé et prix.
   * On ne paie que l'allongement de la ligne ; la raccourcir ne coûte rien.
   */
  movePreview(lineId: number, index: number, stop: Stop): { cost: number; path: Pt[]; stops: Stop[]; lengthM: number } | null {
    const line = this.line(lineId);
    if (!line || !Number.isInteger(index) || index < 0 || index >= line.stops.length) return null;
    const stops = line.stops.map((s, i) => (i === index ? { x: stop.x, y: stop.y } : s));
    if (!validStops(stops)) return null;
    const route = this.router.route(line.mode, stops);
    if (!route) return null;
    const added = Math.max(0, route.lengthM - line.lengthM);
    return { cost: extendCost(line.mode, added, 0), path: route.path, stops, lengthM: route.lengthM };
  }

  moveStop(lineId: number, index: number, stop: Stop): ActionResult {
    const line = this.line(lineId);
    if (!line || !Number.isInteger(index) || index < 0 || index >= line.stops.length) return { ok: false, reason: 'invalid' };
    const preview = this.movePreview(lineId, index, stop);
    if (!preview) {
      const stops = line.stops.map((s, i) => (i === index ? stop : s));
      return { ok: false, reason: validStops(stops) ? 'no-route' : 'invalid' };
    }
    if (!this.canPay(preview.cost)) return { ok: false, reason: 'funds' };
    this.state.money -= preview.cost;
    line.stops = preview.stops;
    line.path = preview.path;
    line.lengthM = preview.lengthM;
    this.networkChanged();
    return { ok: true, lineId };
  }

  /**
   * Ce que donnerait un arrêt de plus à cet endroit : il s'insère entre les deux arrêts
   * consécutifs où il allonge le moins le trajet. On paie l'arrêt et l'allongement.
   */
  insertPreview(lineId: number, stop: Stop): { index: number; cost: number; path: Pt[]; stops: Stop[]; lengthM: number } | null {
    const line = this.line(lineId);
    if (!line) return null;
    const d = (a: Stop, b: Stop) => Math.hypot(a.x - b.x, a.y - b.y);
    let index = 1;
    let best = Infinity;
    for (let i = 0; i < line.stops.length - 1; i++) {
      const detour = d(line.stops[i], stop) + d(stop, line.stops[i + 1]) - d(line.stops[i], line.stops[i + 1]);
      if (detour < best) {
        best = detour;
        index = i + 1;
      }
    }
    const stops = [...line.stops.slice(0, index), { x: stop.x, y: stop.y }, ...line.stops.slice(index)];
    if (!validStops(stops)) return null;
    const route = this.router.route(line.mode, stops);
    if (!route) return null;
    const cost = extendCost(line.mode, Math.max(0, route.lengthM - line.lengthM), 1);
    return { index, cost, path: route.path, stops, lengthM: route.lengthM };
  }

  insertStop(lineId: number, stop: Stop): ActionResult {
    const line = this.line(lineId);
    if (!line) return { ok: false, reason: 'invalid' };
    const preview = this.insertPreview(lineId, stop);
    if (!preview) return { ok: false, reason: 'invalid' };
    if (!this.canPay(preview.cost)) return { ok: false, reason: 'funds' };
    this.state.money -= preview.cost;
    line.stops = preview.stops;
    line.path = preview.path;
    line.lengthM = preview.lengthM;
    this.networkChanged();
    return { ok: true, lineId };
  }

  /**
   * Habitants que le réseau gagnerait (ou perdrait) si la ligne prenait ces arrêts :
   * ceux qui entrent à portée d'un arrêt, moins ceux qui en sortent, toutes lignes confondues.
   */
  servedChange(lineId: number, stops: Stop[]): number {
    const line = this.line(lineId);
    if (!line) return 0;
    const pop = this.city.grid.pop;
    const count = (lines: Pick<Line, 'mode' | 'stops'>[]) => {
      const cells = new Set<number>();
      for (const l of lines) for (const c of lineCells(this.city, l)) cells.add(c);
      let total = 0;
      for (const c of cells) total += pop[c];
      return total;
    };
    const others = this.state.lines.filter((l) => l.id !== lineId);
    return Math.round(count([...others, { mode: line.mode, stops }]) - count(this.state.lines));
  }

  /** Ce que rapporterait le retrait de l'arrêt n° `index` ; null si la ligne n'aurait plus deux arrêts valides. */
  removePreview(lineId: number, index: number): { refund: number; path: Pt[]; stops: Stop[]; lengthM: number } | null {
    const line = this.line(lineId);
    if (!line || !Number.isInteger(index) || index < 0 || index >= line.stops.length) return null;
    const stops = line.stops.filter((_, i) => i !== index);
    if (!validStops(stops)) return null;
    const route = this.router.route(line.mode, stops);
    if (!route) return null;
    const saved = extendCost(line.mode, Math.max(0, line.lengthM - route.lengthM), 1);
    return { refund: Math.round(saved * BALANCE.refundShare), path: route.path, stops, lengthM: route.lengthM };
  }

  removeStop(lineId: number, index: number): ActionResult {
    const line = this.line(lineId);
    const preview = line && this.removePreview(lineId, index);
    if (!line || !preview) return { ok: false, reason: 'invalid' };
    this.state.money += preview.refund;
    line.stops = preview.stops;
    line.path = preview.path;
    line.lengthM = preview.lengthM;
    this.networkChanged();
    return { ok: true, lineId };
  }

  setVehicles(lineId: number, n: number): ActionResult {
    const line = this.line(lineId);
    if (!line || !Number.isInteger(n) || n < 1) return { ok: false, reason: 'invalid' };
    const price = lineTraits(line).costVehicle;
    const diff = n - line.vehicles;
    if (diff > 0) {
      if (n > BALANCE.modes[line.mode].maxVehicles) return { ok: false, reason: 'full' };
      if (!this.canPay(diff * price)) return { ok: false, reason: 'funds' };
      this.state.money -= diff * price;
    } else {
      this.state.money += -diff * price * BALANCE.refundShare;
    }
    line.vehicles = n;
    this.networkChanged();
    return { ok: true, lineId };
  }

  /** Les parkings relais arrivent avec le deuxième mode de transport. */
  parkingsUnlocked(): boolean {
    return this.state.unlocked.length >= 2;
  }

  /** L'emplacement de parking relais le plus proche du point : au bord d'une rue, à l'entrée de la ville. */
  parkingSpot(p: Pt): ParkingSpot {
    const rules = BALANCE.parking;
    const parkings = this.state.parkings ?? [];
    if (!this.parkingsUnlocked()) return { ok: false, reason: 'locked' };
    if (parkings.length >= rules.max) return { ok: false, reason: 'full' };
    const stop = this.router.snap('bus', p);
    if (!stop) return { ok: false, reason: 'road' };
    const b = this.city.bounds;
    const edge = Math.min(stop.x - b.minX, b.maxX - stop.x, stop.y - b.minY, b.maxY - stop.y);
    if (edge > rules.edgeM) return { ok: false, reason: 'edge' };
    if (parkings.some((k) => Math.hypot(k.x - stop.x, k.y - stop.y) < rules.gapM)) return { ok: false, reason: 'near' };
    return { ok: true, stop };
  }

  buildParking(p: Pt): ActionResult {
    const spot = this.parkingSpot(p);
    if (!spot.ok) return { ok: false, reason: spot.reason === 'locked' ? 'locked' : spot.reason === 'full' ? 'full' : 'invalid' };
    if (!this.canPay(BALANCE.parking.cost)) return { ok: false, reason: 'funds' };
    this.state.money -= BALANCE.parking.cost;
    this.state.parkings = [...(this.state.parkings ?? []), spot.stop];
    this.networkChanged();
    return { ok: true };
  }

  /** Ferme un parking relais ; une part de son prix est rendue, comme pour une ligne. */
  removeParking(index: number): ActionResult {
    const parkings = this.state.parkings ?? [];
    if (!parkings[index]) return { ok: false, reason: 'invalid' };
    this.state.money += BALANCE.parking.cost * BALANCE.refundShare;
    this.state.parkings = parkings.filter((_, i) => i !== index);
    this.networkChanged();
    return { ok: true };
  }

  /** Achète une amélioration pour une ligne : une fois, pour de bon. */
  buyUpgrade(lineId: number, id: UpgradeId): ActionResult {
    const line = this.line(lineId);
    if (!line || line.upgrades?.includes(id)) return { ok: false, reason: 'invalid' };
    const cost = upgradeCost(line, id);
    if (!this.canPay(cost)) return { ok: false, reason: 'funds' };
    this.state.money -= cost;
    line.upgrades = [...(line.upgrades ?? []), id];
    this.networkChanged();
    return { ok: true, lineId };
  }

  deleteLine(lineId: number): ActionResult {
    const line = this.line(lineId);
    if (!line) return { ok: false, reason: 'invalid' };
    this.state.money += refund(line);
    this.state.lines.splice(this.state.lines.indexOf(line), 1);
    if (this.state.history) delete this.state.history[lineId];
    this.networkChanged();
    return { ok: true };
  }

  /** Nouveau nom d'une ligne : 24 caractères au plus, jamais vide. */
  renameLine(lineId: number, name: string): ActionResult {
    const line = this.state.lines.find((l) => l.id === lineId);
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 24).trim();
    if (!line || !clean) return { ok: false, reason: 'invalid' };
    line.name = clean;
    this.state.tally.renamed += 1;
    this.checkAchievements();
    this.emit({ type: 'changed' });
    return { ok: true, lineId };
  }

  /** Nouvelle couleur d'une ligne, au format #rrggbb. */
  recolorLine(lineId: number, color: string): ActionResult {
    const line = this.state.lines.find((l) => l.id === lineId);
    if (!line || !/^#[0-9a-f]{6}$/i.test(color)) return { ok: false, reason: 'invalid' };
    line.color = color.toLowerCase();
    this.checkAchievements();
    this.emit({ type: 'changed' });
    return { ok: true, lineId };
  }
}
