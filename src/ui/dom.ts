import { setLabel } from './icons';

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
  attrs: Record<string, string> = {},
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) setLabel(node, text);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

export const int = (n: number) => number.format(Math.round(n));
export const euros = (n: number) => `${int(n)} €`;
export const signedEuros = (n: number) => `${n >= 0 ? '+' : '−'}${int(Math.abs(n))} €`;
export const percent = (share: number) => `${Math.round(share * 100)} %`;
