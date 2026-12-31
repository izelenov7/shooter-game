import { Game } from './game/game.js';

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
if (!canvas) throw new Error('canvas #scene is missing from index.html');

const game = new Game();

if (import.meta.env.DEV) {
  (window as unknown as { game: Game }).game = game;
}

game.init(canvas).catch((error: unknown) => {
  console.error('[boot] startup failed', error);
  const text = document.getElementById('overlay-text');
  const button = document.getElementById('overlay-button') as HTMLButtonElement | null;
  const message = error instanceof Error ? error.message : String(error);
  if (text) text.textContent = `Не удалось запустить игру: ${message}`;
  if (button) button.disabled = true;
});
