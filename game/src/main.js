// Entry point: construct the game, wire the title and restart buttons, run the frame loop, and
// stage a screenshot scene when the page is opened with ?shot=start|play|build|end.
import { Game } from './game.js';
import { setupShot } from './shots.js';

const canvas = document.getElementById('view');
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

function fail(error) {
  document.body.dataset.status = `error: ${error?.message ?? error}`;
  console.error(error);
  const panel = document.getElementById('title');
  if (panel) {
    const detail = panel.querySelector('.subtitle');
    if (detail) detail.textContent = `Block Bloom could not start: ${error?.message ?? error}`;
  }
}

let game = null;
try {
  game = new Game(canvas);
  window.blockBloom = game;
  document.body.dataset.status = 'running';
} catch (error) {
  fail(error);
  throw error;
}

if (shotMode) {
  // Screenshot scenes never take the pointer or play audio: they are the same frame a player sees.
  try {
    setupShot(game, shotMode);
  } catch (error) {
    fail(error);
  }
}

document.getElementById('start-btn')?.addEventListener('click', () => game.start());
document.getElementById('restart-btn')?.addEventListener('click', () => game.restart());
// The game already re-locks the pointer on a canvas click; asking twice only earns a rejection.

let last = performance.now();
let readyFrames = 0;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  try {
    if (game.state === 'play' || shotMode) game.update(dt);
    game.render();
    game.hud.tick(dt);
    game.frame += 1;
  } catch (error) {
    fail(error);
    return;
  }

  if (shotMode) {
    readyFrames += 1;
    // Give the atlas upload and the first draws a few frames to settle, then announce the scene.
    if (readyFrames === 4) {
      window.__shotReady = true;
      document.body.dataset.status = 'ready';
    }
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// A tab hidden for a while would hand the next frame a huge dt; the clamp above handles it, and
// resetting the clock on return keeps the elapsed time honest.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) last = performance.now();
});

window.addEventListener('resize', () => game.renderer.resize());
