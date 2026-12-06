import './ui/styles.css';
import { loadCity } from './city/load';
import { createView } from './render/scene';

declare global {
  interface Window {
    __ready?: boolean;
  }
}

async function start(): Promise<void> {
  const app = document.getElementById('app')!;
  const city = await loadCity('montpellier');
  const view = createView(app, city);
  let frames = 0;
  view.onFrame(() => {
    if (++frames === 2) window.__ready = true;
  });
}

void start();
