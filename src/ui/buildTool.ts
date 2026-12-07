import type { Pt } from '../city/types';
import type { LinesView } from '../render/linesView';
import { groundPoint } from '../render/picking';
import type { View } from '../render/scene';
import type { ActionResult, Game } from '../sim/game';
import type { Mode, Stop } from '../sim/types';
import { euros, int } from './dom';

export interface BuildToolUi {
  /** Message d'aide affiché au-dessus de la barre d'outils ; null pour le masquer. */
  hint(message: string | null, warn?: boolean): void;
  onLineCreated(lineId: number): void;
  onStateChange(): void;
}

export interface ToolControls {
  /** un emplacement désigné au doigt attend d'être validé */
  confirm: boolean;
  undo: boolean;
  finish: boolean;
  /** vrai quand on retouche une ligne existante (on « termine »), faux quand on en trace une (on « annule ») */
  edit: boolean;
}

type At = { clientX: number; clientY: number };

export interface BuildTool {
  start(mode: Mode): void;
  startExtend(lineId: number): void;
  /** Déplacer un arrêt d'une ligne : on clique l'arrêt, puis son nouvel emplacement. */
  startMove(lineId: number): void;
  /** Ajouter un arrêt sur le parcours d'une ligne : un clic à l'endroit voulu. */
  startInsert(lineId: number): void;
  /** Retirer un arrêt d'une ligne : un clic sur l'arrêt. */
  startRemove(lineId: number): void;
  cancel(): void;
  /** Ce que les boutons de l'outil peuvent faire à cet instant ; null quand aucun outil n'est en main. */
  controls(): ToolControls | null;
  /** Valide l'emplacement désigné au doigt. */
  confirm(): void;
  /** Retire le dernier arrêt du tracé en cours. */
  undo(): void;
  /** Crée la ligne tracée. */
  finish(): void;
  active(): Mode | null;
  draftStops(): number;
}

const MODE_LABEL: Record<Mode, string> = { bus: 'Bus', boat: 'Navette', tram: 'Tram', metro: 'Métro', rer: 'RER' };
const SNAP_HELP: Record<Mode, string> = {
  bus: "Posez l'arrêt plus près d'une rue.",
  boat: 'La navette accoste au bord de l’eau : posez l’embarcadère plus près du rivage.',
  tram: "Le tram ne passe que par les rues principales : posez l'arrêt plus près de l'une d'elles.",
  metro: 'Posez la station dans la ville : elle s’aimante sur les lieux importants.',
  rer: 'Le RER suit les voies ferrées existantes : posez la gare plus près des voies.',
};
/** « +1 240 habitants desservis », ou rien quand l'arrêt ne change pas la desserte. */
function servedNote(change: number): string {
  if (change === 0) return ' · aucun habitant desservi en plus';
  return ` · ${change > 0 ? '+' : '−'}${int(Math.abs(change))} habitants desservis`;
}

const REASONS: Record<Exclude<ActionResult, { ok: true }>['reason'], string> = {
  funds: 'Budget insuffisant pour le moment.',
  locked: "Ce mode n'est pas encore débloqué.",
  invalid: 'Il faut au moins deux arrêts distincts.',
  'no-route': 'Pas de chemin entre ces deux arrêts.',
  full: 'Cette ligne ne peut pas accueillir plus de véhicules.',
};

export function createBuildTool(view: View, game: Game, lines: LinesView, ui: BuildToolUi): BuildTool {
  let mode: Mode | null = null;
  let extending: number | null = null;
  /** ligne dont on déplace un arrêt, et l'arrêt choisi (null tant qu'on ne l'a pas cliqué) */
  let moving: { lineId: number; index: number | null } | null = null;
  /** ajout ou retrait d'un arrêt sur une ligne existante */
  let editing: { lineId: number; kind: 'insert' | 'remove' } | null = null;
  let stops: Stop[] = [];
  let path: Pt[] = [];
  let hover: Stop | null = null;
  let hoverPath: Pt[] | null = null;
  /** au doigt, pas de survol : un premier appui montre le prix, le bouton « Valider » construit */
  let pending: At | null = null;

  const instructions = () => {
    if (!mode) return ui.hint(null);
    if (editing) {
      return ui.hint(
        editing.kind === 'insert'
          ? 'Cliquez à l’endroit du nouvel arrêt, le long de la ligne · Échap pour terminer'
          : 'Cliquez sur l’arrêt à retirer · Échap pour terminer',
      );
    }
    if (moving) {
      return ui.hint(
        moving.index === null
          ? 'Cliquez sur l’arrêt à déplacer · Échap pour terminer'
          : 'Cliquez sur son nouvel emplacement · Échap pour annuler',
      );
    }
    if (extending !== null) {
      return ui.hint('Cliquez pour prolonger la ligne depuis son extrémité la plus proche · Échap pour terminer');
    }
    const preview = game.preview(mode, stops);
    if (!preview) {
      return ui.hint(`${MODE_LABEL[mode]} — cliquez sur la carte pour poser ${stops.length ? 'le deuxième arrêt' : 'le premier arrêt'} · Échap pour annuler`);
    }
    const tooDear = preview.cost > game.state.money;
    ui.hint(
      `${stops.length} arrêts · ${(preview.lengthM / 1000).toFixed(1).replace('.', ',')} km · ` +
        `${int(preview.popCaptured)} habitants desservis · coût ${euros(preview.cost)}` +
        (tooDear ? ` — il manque ${euros(preview.cost - game.state.money)}` : ' · Entrée pour terminer'),
      tooDear,
    );
  };

  const redraw = () => {
    if (!mode) return lines.setDraft(null, [], null);
    const full = hoverPath && path.length ? [...path, ...hoverPath.slice(1)] : path;
    lines.setDraft(mode, stops, full.length > 1 ? full : null, hover);
  };

  const reset = () => {
    mode = null;
    extending = null;
    moving = null;
    editing = null;
    stops = [];
    path = [];
    hover = null;
    hoverPath = null;
    pending = null;
    view.canvas.style.cursor = '';
    view.highlightPlace(null);
    redraw();
    ui.hint(null);
    ui.onStateChange();
  };

  const finish = () => {
    if (!mode || extending !== null || moving || editing) return;
    const res = game.createLine(mode, stops);
    if (!res.ok) {
      // faute de budget, on rappelle le prix de la ligne et ce qui manque
      const preview = res.reason === 'funds' ? game.preview(mode, stops) : null;
      if (!preview) return ui.hint(REASONS[res.reason], true);
      const short = preview.cost - game.state.money;
      return ui.hint(
        `Cette ligne coûte ${euros(preview.cost)}` +
          (short > 0 ? ` : il manque ${euros(short)}. Retirez un arrêt ou attendez la prochaine recette.` : ' : le budget est dans le rouge, attendez de repasser en positif.'),
        true,
      );
    }
    const id = res.lineId!;
    reset();
    ui.onLineCreated(id);
  };

  /** Arrêt de la ligne en cours de modification le plus proche du pointeur, s'il est à portée. */
  const stopAt = (e: At): number | null => {
    const id = moving?.lineId ?? editing?.lineId;
    const line = game.state.lines.find((l) => l.id === id);
    const p = groundPoint(view, e.clientX, e.clientY);
    if (!line || !p) return null;
    let best: number | null = null;
    let bestD = Math.max(60, view.rig.distance() * 0.03);
    line.stops.forEach((s, i) => {
      const d = Math.hypot(s.x - p[0], s.y - p[1]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };

  const snapAt = (e: At): Stop | null => {
    const p = groundPoint(view, e.clientX, e.clientY);
    const stop = p && mode ? game.router.snap(mode, p) : null;
    // la station de métro aimantée sur un lieu : son repère ressort
    const at = mode === 'metro' && stop ? (view.city.places ?? []).findIndex((k) => k.x === stop.x && k.y === stop.y) : -1;
    view.highlightPlace(at >= 0 ? at : null);
    return stop;
  };

  view.canvas.addEventListener('pointermove', (e) => {
    if (e.buttons === 0 && e.pointerType !== 'touch') hoverAt(e);
  });
  const hoverAt = (e: At) => {
    if (!mode) return;
    if (editing) {
      const line = game.state.lines.find((l) => l.id === editing!.lineId);
      if (!line) return reset();
      if (editing.kind === 'remove') {
        const i = stopAt(e);
        const preview = i === null ? null : game.removePreview(line.id, i);
        lines.setDraft(mode, [], preview?.path ?? null, i === null ? null : line.stops[i]);
        if (preview) {
          const lost = game.servedChange(line.id, preview.stops);
          ui.hint(`Retirer cet arrêt : ${euros(preview.refund)} récupérés${lost === 0 ? ' · aucun habitant perdu' : servedNote(lost)} · cliquez pour valider · Échap pour terminer`);
        }
        else if (i !== null) ui.hint('Une ligne garde au moins deux arrêts.', true);
        else instructions();
        return;
      }
      hover = snapAt(e);
      const preview = hover ? game.insertPreview(line.id, hover) : null;
      lines.setDraft(mode, [], preview?.path ?? null, hover);
      if (preview) {
        const tooDear = preview.cost > game.state.money;
        ui.hint(`Ajouter un arrêt ici : ${euros(preview.cost)}${servedNote(game.servedChange(line.id, preview.stops))}${tooDear ? ' — budget insuffisant' : ' · cliquez pour valider'} · Échap pour terminer`, tooDear);
      } else instructions();
      return;
    }
    if (moving) {
      const line = game.state.lines.find((l) => l.id === moving!.lineId);
      if (!line) return reset();
      if (moving.index === null) {
        // on désigne l'arrêt survolé
        const i = stopAt(e);
        lines.setDraft(mode, [], null, i === null ? null : line.stops[i]);
        return;
      }
      hover = snapAt(e);
      const preview = hover ? game.movePreview(moving.lineId, moving.index, hover) : null;
      lines.setDraft(mode, [], preview?.path ?? null, hover);
      if (preview) {
        const tooDear = preview.cost > game.state.money;
        ui.hint(
          (preview.cost > 0 ? `Déplacer ici : ${euros(preview.cost)} d'allongement` : 'Déplacer ici : sans frais') +
            servedNote(game.servedChange(moving.lineId, preview.stops)) +
            (tooDear ? ' — budget insuffisant' : ' · cliquez pour valider') + ' · Échap pour annuler',
          tooDear,
        );
      } else instructions();
      return;
    }
    hover = snapAt(e);
    hoverPath = null;
    if (extending !== null) {
      // prolongement : on montre le tronçon et son prix avant tout clic
      const preview = hover ? game.extendPreview(extending, hover) : null;
      lines.setDraft(mode, [], preview?.path ?? null, hover);
      if (preview) {
        const tooDear = preview.cost > game.state.money;
        ui.hint(`Prolonger jusqu'ici : ${euros(preview.cost)}${servedNote(game.servedChange(extending, preview.stops))}${tooDear ? ' — budget insuffisant' : ' · cliquez pour construire'} · Échap pour terminer`, tooDear);
      } else instructions();
      return;
    }
    if (hover && stops.length) hoverPath = game.router.segment(mode, stops[stops.length - 1], hover);
    redraw();
  };

  view.canvas.addEventListener('pointerup', (e) => {
    if (!mode || e.button !== 0 || view.rig.dragged()) return;
    const at = { clientX: e.clientX, clientY: e.clientY };
    if (e.pointerType === 'touch' && (editing || extending !== null || (moving && moving.index !== null))) {
      pending = null;
      hoverAt(at);
      pending = at;
      return ui.onStateChange();
    }
    clickAt(at);
  });
  const clickAt = (e: At) => {
    if (!mode) return;
    if (editing) {
      const line = game.state.lines.find((l) => l.id === editing!.lineId);
      if (!line) return reset();
      let res: ActionResult;
      if (editing.kind === 'remove') {
        const i = stopAt(e);
        if (i === null) return ui.hint('Cliquez plus près d’un arrêt de la ligne.', true);
        res = game.removeStop(line.id, i);
        if (!res.ok) return ui.hint('Une ligne garde au moins deux arrêts.', true);
      } else {
        const target = snapAt(e);
        if (!target) return ui.hint(SNAP_HELP[mode], true);
        res = game.insertStop(line.id, target);
        if (!res.ok) return ui.hint(res.reason === 'invalid' ? 'Trop près d’un arrêt existant, ou pas de chemin jusqu’ici.' : REASONS[res.reason], true);
      }
      lines.setDraft(mode, [], null, null);
      return instructions();
    }
    if (moving) {
      if (!game.state.lines.some((l) => l.id === moving!.lineId)) return reset();
      if (moving.index === null) {
        const i = stopAt(e);
        if (i === null) return ui.hint('Cliquez plus près d’un arrêt de la ligne.', true);
        moving.index = i;
        return instructions();
      }
      const target = snapAt(e);
      if (!target) return ui.hint(SNAP_HELP[mode], true);
      const res = game.moveStop(moving.lineId, moving.index, target);
      lines.setDraft(mode, [], null, null);
      if (!res.ok) return ui.hint(res.reason === 'invalid' ? 'Trop près d’un arrêt voisin.' : REASONS[res.reason], true);
      // on peut enchaîner sur un autre arrêt
      moving.index = null;
      return instructions();
    }
    const stop = snapAt(e);
    if (!stop) return ui.hint(SNAP_HELP[mode], true);

    if (extending !== null) {
      if (!game.state.lines.some((l) => l.id === extending)) return reset();
      const preview = game.extendPreview(extending, stop);
      if (!preview) return ui.hint(REASONS['no-route'], true);
      const res = game.extendLine(extending, preview.end, stop);
      lines.setDraft(mode, [], null, null);
      if (!res.ok) ui.hint(res.reason === 'funds' ? `Ce prolongement coûte ${euros(preview.cost)} : budget insuffisant pour le moment.` : REASONS[res.reason], true);
      else instructions();
      return;
    }

    const last = stops[stops.length - 1];
    if (last && Math.hypot(stop.x - last.x, stop.y - last.y) < 30) return; // second clic d'un double-clic
    if (last) {
      const seg = game.router.segment(mode, last, stop);
      if (!seg) return ui.hint(REASONS['no-route'], true);
      path = path.length ? [...path, ...seg.slice(1)] : seg;
    }
    stops = [...stops, stop];
    hoverPath = null;
    redraw();
    instructions();
  };

  view.canvas.addEventListener('dblclick', () => {
    if (mode && extending === null && !moving && !editing && stops.length >= 2) finish();
  });

  window.addEventListener('keydown', (e) => {
    if (!mode) return;
    if (e.key === 'Escape') reset();
    else if (e.key === 'Enter') {
      if (extending !== null || moving || editing) reset();
      else finish();
    } else if (e.key === 'Backspace') undo();
  });
  const undo = () => {
    if (!mode || extending !== null || moving || editing || !stops.length) return;
    stops = stops.slice(0, -1);
    path = stops.length > 1 ? (game.router.route(mode, stops)?.path ?? []) : [];
    redraw();
    instructions();
  };

  const begin = (m: Mode) => {
    reset();
    mode = m;
    view.canvas.style.cursor = 'crosshair';
    ui.onStateChange();
  };

  const startEdit = (lineId: number, kind: 'insert' | 'remove') => {
    const line = game.state.lines.find((l) => l.id === lineId);
    if (!line) return;
    begin(line.mode);
    editing = { lineId, kind };
    instructions();
  };

  return {
    start(m) {
      if (!game.state.unlocked.includes(m)) return;
      if (mode === m && extending === null && !moving && !editing) return reset(); // second appui : on range l'outil
      begin(m);
      if (!game.canBuild()) ui.hint('Le budget est dans le rouge : attendez de repasser en positif pour construire.', true);
      else instructions();
    },
    startExtend(lineId) {
      const line = game.state.lines.find((l) => l.id === lineId);
      if (!line) return;
      begin(line.mode);
      extending = lineId;
      instructions();
    },
    startMove(lineId) {
      const line = game.state.lines.find((l) => l.id === lineId);
      if (!line) return;
      begin(line.mode);
      moving = { lineId, index: null };
      instructions();
    },
    startInsert: (lineId) => startEdit(lineId, 'insert'),
    startRemove: (lineId) => startEdit(lineId, 'remove'),
    cancel: reset,
    controls() {
      if (!mode) return null;
      const edit = extending !== null || !!moving || !!editing;
      return { confirm: pending !== null, undo: !edit && stops.length > 0, finish: !edit && stops.length >= 2, edit };
    },
    confirm() {
      const at = pending;
      pending = null;
      if (at) clickAt(at);
      ui.onStateChange();
    },
    undo,
    finish,
    active: () => mode,
    draftStops: () => stops.length,
  };
}
