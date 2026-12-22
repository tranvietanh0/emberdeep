import '@fontsource/grenze-gotisch/latin-500.css';
import '@fontsource/grenze-gotisch/latin-700.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import './ui/style.css';
import { App } from './app';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const ui = document.querySelector<HTMLElement>('#ui')!;

try {
  const app = new App(canvas, ui);
  // Debug handle for the automated playthrough. Only present when it is asked for.
  if (new URLSearchParams(location.search).has('autoplay') || import.meta.env.DEV) (window as unknown as { app: App }).app = app;
  await app.boot();
} catch (e) {
  console.error(e);
  ui.innerHTML = '';
  const p = document.createElement('p');
  p.className = 'fatal';
  p.textContent = 'Emberdeep could not start. It needs a browser with WebGL 2. Try updating your browser or turning on hardware acceleration.';
  ui.append(p);
}
