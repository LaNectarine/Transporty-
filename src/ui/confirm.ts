/**
 * Confirmation en deux clics pour les actions qui détruisent quelque chose.
 * Le second clic n'est accepté qu'après un délai, pour qu'un double-clic ne confirme pas par accident.
 */
export function createConfirm(delayMs = 600, now: () => number = () => performance.now()) {
  let armedAt: number | null = null;
  return {
    armed: () => armedAt !== null,
    reset: () => void (armedAt = null),
    press(): 'armed' | 'ignored' | 'confirmed' {
      if (armedAt === null) {
        armedAt = now();
        return 'armed';
      }
      if (now() - armedAt < delayMs) return 'ignored';
      armedAt = null;
      return 'confirmed';
    },
  };
}
