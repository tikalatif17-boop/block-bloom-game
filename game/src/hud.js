// The HUD and the two full-screen panels (title and game over). Plain DOM over the canvas keeps
// text crisp in screenshots and costs the renderer nothing.
import { HOTBAR } from './config.js';

const el = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.hud = el('hud');
    this.hpText = el('hp-text');
    this.hpFill = el('hp-fill');
    this.scoreText = el('score-text');
    this.bloomText = el('bloom-text');
    this.blocksText = el('blocks-text');
    this.timeText = el('time-text');
    this.crystalText = el('crystal-text');
    this.beaconLine = el('beacon-line');
    this.hotbar = el('hotbar');
    this.toast = el('toast');
    this.crosshair = el('crosshair');
    this.title = el('title');
    this.over = el('over');
    this.overTitle = el('over-title');
    this.overSub = el('over-sub');
    this.overScore = el('over-score');
    this.overBlooms = el('over-blooms');
    this.overCrystals = el('over-crystals');
    this.overTime = el('over-time');
    this.slots = [];
    this.toastTimer = 0;
    // Last values written to the DOM: the loop runs at 60 fps, the numbers rarely change.
    this.shown = {};
    this.hpRatio = -1;
    // Toasts are the only running commentary, so let a screen reader hear them.
    this.toast?.setAttribute('aria-live', 'polite');
    this.buildHotbar();
  }

  buildHotbar() {
    this.hotbar.innerHTML = '';
    this.slots = HOTBAR.map((entry, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.title = `${i + 1}: ${entry.name}`;
      const num = document.createElement('span');
      num.className = 'num';
      num.textContent = String(i + 1);
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.background = entry.swatch;
      const name = document.createElement('span');
      name.textContent = entry.name;
      slot.append(num, swatch, name);
      this.hotbar.appendChild(slot);
      return slot;
    });
    this.select(0);
  }

  select(index) {
    if (index < 0 || index >= this.slots.length) return;
    this.slots.forEach((slot, i) => slot.classList.toggle('sel', i === index));
  }

  showPlay() {
    this.hud.classList.add('on');
    this.title.classList.remove('on');
    this.over.classList.remove('on');
  }

  showTitle() {
    this.hud.classList.remove('on');
    this.title.classList.add('on');
    this.over.classList.remove('on');
    this.crosshair.classList.remove('on');
  }

  showOver(win, stats) {
    this.hud.classList.remove('on');
    this.title.classList.remove('on');
    this.over.classList.add('on');
    this.crosshair.classList.remove('on');
    this.overTitle.textContent = win ? 'BLOOM COMPLETE' : 'GAME OVER';
    this.overTitle.classList.toggle('lose', !win);
    this.overSub.textContent = win
      ? 'The Beacon woke up: your garden is finished.'
      : 'You fell into the void between the islands.';
    this.overScore.textContent = String(stats.score);
    this.overBlooms.textContent = String(stats.blooms);
    this.overCrystals.textContent = `${stats.crystals}/${stats.crystalGoal}`;
    this.overTime.textContent = formatTime(stats.time);
  }

  setCrosshair(on) {
    this.crosshair.classList.toggle('on', on);
  }

  // Only touch a node when its text actually differs, so idle frames do no layout work.
  set(key, node, text) {
    if (this.shown[key] === text) return;
    this.shown[key] = text;
    node.textContent = text;
  }

  update(state) {
    this.set('hp', this.hpText, String(Math.round(state.health)));
    const ratio = Math.max(0, Math.min(1, state.maxHealth > 0 ? state.health / state.maxHealth : 0));
    if (ratio !== this.hpRatio) {
      this.hpRatio = ratio;
      this.hpFill.style.width = `${ratio * 100}%`;
      this.hpFill.classList.toggle('hurt', ratio < 0.45);
    }
    this.set('score', this.scoreText, String(state.score));
    this.set('blooms', this.bloomText, `${state.blooms} bloom${state.blooms === 1 ? '' : 's'}`);
    this.set('mined', this.blocksText, String(state.mined));
    this.set('time', this.timeText, formatTime(state.time));
    this.set('crystals', this.crystalText, `${state.crystals} / ${state.crystalGoal}`);
    if (state.lit) {
      this.set('beacon', this.beaconLine, 'Beacon lit - go touch it');
    } else {
      const left = Math.max(0, state.crystalGoal - state.crystals);
      this.set('beacon', this.beaconLine, `Dig for ${left} more crystal${left === 1 ? '' : 's'}`);
    }
  }

  say(message, seconds = 2.2) {
    this.toast.textContent = message;
    this.toast.classList.add('on');
    this.toastTimer = seconds;
  }

  tick(dt) {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toast.classList.remove('on');
    }
  }
}

export function formatTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
