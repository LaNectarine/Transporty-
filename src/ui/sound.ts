export type Chime = 'build' | 'reward' | 'unlock' | 'finale';

/** Notes (Hz) d'une gamme pentatonique douce, jouées en arpège. */
const TUNES: Record<Chime, number[]> = {
  build: [523.25, 659.25],
  reward: [587.33, 739.99, 880],
  unlock: [523.25, 659.25, 783.99, 1046.5],
  finale: [392, 523.25, 659.25, 783.99, 1046.5, 1318.5],
};

/** Petits carillons synthétisés ; silencieux tant que le navigateur n'autorise pas le son. */
export function createSound(enabled: () => boolean): { play(chime: Chime): void } {
  let ctx: AudioContext | null = null;
  return {
    play(chime) {
      if (!enabled()) return;
      try {
        ctx ??= new AudioContext();
        if (ctx.state === 'suspended') void ctx.resume();
        const t0 = ctx.currentTime + 0.02;
        TUNES[chime].forEach((freq, i) => {
          const osc = ctx!.createOscillator();
          const gain = ctx!.createGain();
          osc.type = 'sine';
          osc.frequency.value = freq;
          const start = t0 + i * 0.11;
          gain.gain.setValueAtTime(0, start);
          gain.gain.linearRampToValueAtTime(0.07, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
          osc.connect(gain).connect(ctx!.destination);
          osc.start(start);
          osc.stop(start + 1);
        });
      } catch {
        // pas de son disponible : le jeu s'en passe
      }
    },
  };
}
