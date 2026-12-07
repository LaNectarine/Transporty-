const COLORS = ['#e5484d', '#0b84d8', '#1f9d6b', '#8e4ec6', '#ffc81a', '#3358d4'];

/** Une pluie de confettis pastel, brève et sans interaction. */
export function confetti(parent: HTMLElement, count = 60): void {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const layer = document.createElement('div');
  layer.className = 'confetti';
  for (let i = 0; i < count; i++) {
    const bit = document.createElement('i');
    bit.style.left = `${Math.random() * 100}%`;
    bit.style.background = COLORS[i % COLORS.length];
    bit.style.animationDelay = `${Math.random() * 0.7}s`;
    bit.style.animationDuration = `${2.2 + Math.random() * 1.6}s`;
    bit.style.setProperty('--drift', `${(Math.random() - 0.5) * 160}px`);
    bit.style.setProperty('--spin', `${(Math.random() - 0.5) * 900}deg`);
    layer.appendChild(bit);
  }
  parent.appendChild(layer);
  setTimeout(() => layer.remove(), 4800);
}
