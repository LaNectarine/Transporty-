/** Durée d'une journée complète à vitesse normale, en secondes : c'est un décor, pas une règle du jeu. */
export const DAY_SECONDS = 210;

export interface Sky {
  /** 0 en plein jour, 1 en pleine nuit */
  night: number;
  /** 0–1, maximal au lever et au coucher du soleil */
  dusk: number;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Ciel à l'instant `t` de la journée (0–1, 0 = matin). Le jour occupe les deux tiers du cycle :
 * la nuit est une parenthèse, pas la moitié du temps de jeu.
 */
export function skyAt(t: number): Sky {
  const x = ((t % 1) + 1) % 1;
  const night = smooth(0.6, 0.72, x) * (1 - smooth(0.9, 1, x));
  return { night, dusk: 4 * night * (1 - night) };
}
