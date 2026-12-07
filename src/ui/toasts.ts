import { el } from './dom';

export interface Toasts {
  show(title: string, body?: string, seconds?: number): void;
}

export function createToasts(parent: HTMLElement): Toasts {
  const box = el('div', 'toasts');
  parent.appendChild(box);
  return {
    show(title, body = '', seconds = 6) {
      const toast = el('div', 'toast panel');
      toast.appendChild(el('b', '', title));
      if (body) toast.appendChild(el('p', '', body));
      box.appendChild(toast);
      const close = () => {
        toast.classList.add('leaving');
        setTimeout(() => toast.remove(), 400);
      };
      toast.addEventListener('click', close);
      setTimeout(close, seconds * 1000);
    },
  };
}
