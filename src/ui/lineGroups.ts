import { MODES, type Line, type Mode } from '../sim/types';

export const MODE_LABEL: Record<Mode, string> = { bus: 'Bus', boat: 'Navettes', tram: 'Tram', metro: 'Métro', rer: 'RER' };

/**
 * « Ligne 12 » → « 12 », « Métro M1 » → « M1 » : le mode est déjà donné par le groupe.
 * Un nom choisi par le joueur est gardé, raccourci s'il est long.
 */
export function shortName(name: string): string {
  const clean = name.trim();
  const parts = clean.split(/\s+/);
  if (parts.length === 2 && /^(ligne|bus|navette|tram|métro|rer)$/i.test(parts[0])) return parts[1];
  return clean.length > 12 ? `${clean.slice(0, 11)}…` : clean;
}

/** Les lignes rangées par mode, dans l'ordre du jeu ; les modes sans ligne sont omis. */
export function groupLines(lines: Line[]): { mode: Mode; lines: Line[] }[] {
  return MODES.map((mode) => ({ mode, lines: lines.filter((l) => l.mode === mode) })).filter((g) => g.lines.length > 0);
}

/**
 * Finesse des tracés quand le réseau grossit : pleine largeur jusqu'à 10 lignes,
 * puis de plus en plus fin, sans descendre sous 55 %.
 */
export function densityFactor(lineCount: number): number {
  return Math.max(0.55, 1 / (1 + Math.max(0, lineCount - 10) / 36));
}
