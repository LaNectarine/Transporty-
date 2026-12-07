import type { View } from '../render/scene';
import { el } from './dom';

const MOODS: [string, number][] = [['Jour', 0.3], ['Crépuscule', 0.66], ['Nuit', 0.8]];

/**
 * Mode photo : l'interface s'efface, le temps s'arrête, on choisit l'ambiance et on garde l'image.
 * `time()` vaut l'heure posée (0–1) tant que le mode est ouvert, sinon null.
 */
export function createPhotoMode(
  ui: HTMLElement,
  buttons: HTMLElement,
  view: View,
  opts: { caption(): string; pause(): () => void; onShot?(): void },
): { time(): number | null; active(): boolean } {
  let time: number | null = null;
  let resume: (() => void) | null = null;
  let bar: HTMLElement | null = null;

  const leave = () => {
    if (!bar) return;
    bar.remove();
    bar = null;
    ui.querySelector('.photo-result')?.remove();
    ui.classList.remove('photo');
    time = null;
    resume?.();
    resume = null;
  };

  const shoot = () => {
    const source = view.capture();
    const out = document.createElement('canvas');
    out.width = source.width;
    out.height = source.height;
    const ctx = out.getContext('2d')!;
    ctx.drawImage(source, 0, 0);
    // légende discrète en bas à gauche
    const scale = out.width / 1440;
    const size = Math.max(14, Math.round(20 * scale));
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    ctx.textBaseline = 'bottom';
    ctx.shadowColor = 'rgba(40, 30, 25, 0.55)';
    ctx.shadowBlur = size * 0.5;
    ctx.fillStyle = '#fffdf8';
    ctx.fillText(opts.caption(), size * 1.2, out.height - size);
    const url = out.toDataURL('image/png');

    ui.querySelector('.photo-result')?.remove();
    const veil = el('div', 'veil photo-result');
    const card = el('div', 'photo-card panel');
    const img = el('img', '', '', { src: url, alt: 'Photo de votre réseau' });
    const save = el('a', 'button primary', 'Enregistrer l’image', { href: url, download: 'transporty.png', 'data-action': 'photo-save' });
    const back = el('button', '', 'Reprendre une photo');
    back.addEventListener('click', () => veil.remove());
    const row = el('div', 'photo-actions');
    row.append(save, back);
    card.append(img, row, el('small', '', 'Si le bouton ne répond pas : clic droit (ou appui long) sur l’image, puis « Enregistrer l’image ».'));
    veil.appendChild(card);
    veil.addEventListener('click', (e) => e.target === veil && veil.remove());
    ui.appendChild(veil);
    opts.onShot?.();
  };

  const enter = () => {
    if (bar) return;
    resume = opts.pause();
    time = MOODS[0][1];
    ui.classList.add('photo');
    bar = el('div', 'photo-bar panel');
    const moods = el('div', 'moods');
    const sync = () => moods.querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.mood) === time));
    for (const [label, t] of MOODS) {
      const b = el('button', '', label, { 'data-mood': String(t) });
      b.addEventListener('click', () => {
        time = t;
        sync();
      });
      moods.appendChild(b);
    }
    const snap = el('button', 'primary', '📷 Prendre la photo', { 'data-action': 'photo-shoot' });
    snap.addEventListener('click', shoot);
    const quit = el('button', '', 'Quitter', { 'data-action': 'photo-quit', title: 'Quitter le mode photo (Échap)' });
    quit.addEventListener('click', leave);
    bar.append(moods, snap, quit);
    ui.appendChild(bar);
    sync();
  };

  const button = el('button', '', '📷', { 'data-action': 'photo', title: 'Mode photo : cadrez votre réseau sans l’interface' });
  button.addEventListener('click', enter);
  buttons.appendChild(button);
  window.addEventListener('keydown', (e) => e.key === 'Escape' && leave());

  return { time: () => time, active: () => bar !== null };
}
