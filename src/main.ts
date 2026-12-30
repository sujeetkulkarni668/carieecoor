import './style.css';
import { Game } from './game/Game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

const game = new Game(canvas, uiRoot);
void game.init();

if (
  import.meta.env.PROD &&
  'serviceWorker' in navigator &&
  window.isSecureContext &&
  window.self === window.top
) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {
      // Non-fatal: game works normally in browser without service worker
    });
  });
}
