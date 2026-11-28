// The game itself: state machine (title, play, over), input, block interactions, crystals, the
// Beacon win condition, scoring and the render loop's per-frame work.
import { Renderer, perspective, multiply, viewMatrix, forwardVector } from './gl.js';
import { ChunkRenderer } from './mesh.js';
import { World, seedFromLocation } from './world.js';
import { Player } from './player.js';
import { BloomSystem } from './bloom.js';
import { Hud } from './hud.js';
import { SoundBoard } from './audio.js';
import { raycastVoxel } from './raycast.js';
import { AIR, SEED, GRASS, DIRT, BLOOMSOIL, blockDef } from './blocks.js';
import { HOTBAR, PLAYER, RULES, SCORE, RENDER } from './config.js';

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.world = new World(seedFromLocation());
    this.chunks = new ChunkRenderer(this.renderer.gl, this.world);
    this.player = new Player(this.world);
    this.hud = new Hud();
    this.audio = new SoundBoard();
    this.bloom = new BloomSystem(this.world, {
      onSprout: () => this.audio.sprout(),
      onBloom: (event) => this.onBloom(event),
      onWither: () => this.hud.say('That sprout came up empty...'),
    });
    this.state = 'title';
    this.score = 0;
    this.mined = 0;
    this.crystals = 0;
    this.elapsed = 0;
    this.selected = 0;
    this.target = null;
    this.beaconTouched = false;
    this.keys = new Set();
    this.mouse = { dx: 0, dy: 0, locked: false };
    this.lastTime = 0;
    this.frame = 0;
    this.bindInput();
    this.chunks.buildAll();
    this.canvas.addEventListener('click', () => this.requestLock());
    this.hud.update(this.snapshot());
  }

  // ---------- setup / state ----------
  snapshot() {
    return {
      health: this.player.health,
      maxHealth: RULES.maxHealth,
      score: this.score,
      blooms: this.bloom.blooms,
      mined: this.mined,
      time: this.elapsed,
      crystals: this.crystals,
      crystalGoal: RULES.crystalsToWin,
      lit: this.crystals >= RULES.crystalsToWin,
    };
  }

  start() {
    this.audio.unlock();
    this.state = 'play';
    this.hud.showPlay();
    this.hud.setCrosshair(true);
    this.requestLock();
    this.hud.say('Plant a Seed on soil, then watch it bloom');
  }

  restart() {
    this.score = 0;
    this.mined = 0;
    this.crystals = 0;
    this.elapsed = 0;
    this.beaconTouched = false;
    this.target = null;
    this.player.reset();
    this.bloom.clear();
    this.bloom.blooms = 0;
    this.bloom.trees = 0;
    this.world = new World(seedFromLocation());
    this.player.world = this.world;
    this.bloom.world = this.world;
    // The old chunk buffers belong to the old world; free them before building the new ones.
    this.chunks.dispose();
    this.chunks = new ChunkRenderer(this.renderer.gl, this.world);
    this.chunks.buildAll();
    this.state = 'play';
    this.hud.showPlay();
    this.hud.setCrosshair(true);
    this.hud.update(this.snapshot());
    this.requestLock();
    this.hud.say('A fresh garden. Go bloom something.');
  }

  endGame(win) {
    if (this.state !== 'play') return;
    this.state = 'over';
    this.keys.clear();
    if (win) {
      this.score += SCORE.winBonus;
      this.audio.win();
      this.hud.say('The Beacon takes your light');
    } else {
      this.audio.lose();
    }
    document.exitPointerLock?.();
    this.hud.setCrosshair(false);
    this.hud.showOver(win, this.snapshot());
  }

  onBloom(event) {
    if (event.kind === 'flower') {
      this.audio.bloomFlower();
      this.hud.say('A Flower bloomed - break it for score');
    } else if (event.kind === 'tree') {
      this.audio.bloomTree();
      this.hud.say('A Tree grew from your seed');
    } else {
      this.audio.sprout();
    }
  }

  // ---------- input ----------
  bindInput() {
    this.onKeyDown = (event) => {
      const key = event.key.toLowerCase();
      if (['w', 'a', 's', 'd', ' ', 'shift'].includes(key)) event.preventDefault();
      this.keys.add(key);
      if (key === 'r' && this.state !== 'title') this.restart();
      if (key >= '1' && key <= '8') {
        this.selected = Number(key) - 1;
        this.hud.select(this.selected);
      }
      if (key === 'escape') this.hud.say('Click the world to look around again');
    };
    this.onKeyUp = (event) => this.keys.delete(event.key.toLowerCase());
    this.onBlur = () => this.keys.clear();
    this.onMouseMove = (event) => {
      if (this.mouse.locked) {
        this.mouse.dx += event.movementX || 0;
        this.mouse.dy += event.movementY || 0;
      }
    };
    this.onMouseDown = (event) => {
      if (this.state !== 'play') return;
      if (!this.mouse.locked) {
        this.requestLock();
        return;
      }
      this.audio.unlock();
      if (event.button === 0) this.breakTarget();
      else if (event.button === 2) this.placeTarget();
    };
    this.onPointerLockChange = () => {
      this.mouse.locked = document.pointerLockElement === this.canvas;
      this.hud.setCrosshair(this.mouse.locked && this.state === 'play');
    };
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('mousemove', this.onMouseMove);
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  requestLock() {
    if (this.state !== 'play') return;
    if (document.pointerLockElement === this.canvas) return;
    // Chrome returns a promise that rejects when the request is refused (a quick repeat click,
    // a sandboxed frame): the game stays playable without the lock, so ignore the refusal.
    try {
      const request = this.canvas.requestPointerLock?.();
      if (request && typeof request.catch === 'function') request.catch(() => {});
    } catch {
      // Older browsers throw synchronously instead.
    }
  }

  inputVector() {
    const forward = (this.keys.has('w') ? 1 : 0) - (this.keys.has('s') ? 1 : 0);
    const strafe = (this.keys.has('d') ? 1 : 0) - (this.keys.has('a') ? 1 : 0);
    return {
      forward,
      strafe,
      jump: this.keys.has(' '),
      sprint: this.keys.has('shift'),
    };
  }

  // ---------- interactions ----------
  lookTarget() {
    const eye = this.player.eye();
    const dir = forwardVector(this.player.yaw, this.player.pitch);
    return raycastVoxel(this.world, eye, dir, PLAYER.reach);
  }

  playerBoxOverlaps(x, y, z) {
    const r = PLAYER.radius;
    const p = this.player.pos;
    return (
      p.x + r > x && p.x - r < x + 1 &&
      p.z + r > z && p.z - r < z + 1 &&
      p.y + PLAYER.height > y && p.y < y + 1
    );
  }

  breakTarget() {
    const hit = this.lookTarget();
    if (!hit) return;
    const id = this.world.get(hit.x, hit.y, hit.z);
    const def = blockDef(id);
    if (!def || !def.breakable) {
      this.audio.hurt();
      this.hud.say('Deep Rock holds the island together');
      return;
    }
    const spot = `${hit.x},${hit.y},${hit.z}`;
    // Read this before the world forgets the block: a world-made crystal is the one that scores.
    const isWorldCrystal = def.crystal && this.world.crystalSpots.has(spot);
    const bloomed = this.bloom.onBlockBroken(hit.x, hit.y, hit.z);
    this.world.set(hit.x, hit.y, hit.z, AIR);
    this.mined += 1;

    if (bloomed) {
      this.score += bloomed.points;
      this.audio.harvest(bloomed.points);
      this.hud.say(bloomed.kind === 'flower' ? `Flower harvested +${bloomed.points}` : `Bloom block +${bloomed.points}`);
    } else if (isWorldCrystal) {
      this.world.crystalSpots.delete(spot);
      this.crystals += 1;
      this.score += SCORE.crystal;
      this.audio.crystal();
      const left = RULES.crystalsToWin - this.crystals;
      this.hud.say(left > 0 ? `Crystal +${SCORE.crystal} - ${left} to go` : 'Ten crystals! Reach the Beacon now');
    } else {
      this.audio.breakBlock(id);
    }

    // Cleaning up the world can open a plant's footing: nothing to do but rebuild the chunk.
    this.chunks.flushDirty();
  }

  placeTarget() {
    const hit = this.lookTarget();
    if (!hit) return;
    const x = hit.x + hit.nx;
    const y = hit.y + hit.ny;
    const z = hit.z + hit.nz;
    if (this.world.get(x, y, z) !== AIR) return;
    if (!this.world.inside(x, y, z)) return;
    if (this.playerBoxOverlaps(x, y, z)) return;

    const entry = HOTBAR[this.selected];
    const id = entry.block;
    const below = this.world.get(x, y - 1, z);
    const soil = below === GRASS || below === DIRT || below === BLOOMSOIL;
    if (id === SEED && (!soil || hit.ny !== 1)) {
      this.hud.say('Seeds only grow on grass, dirt or bloomsoil');
      return;
    }
    this.world.set(x, y, z, id);
    if (id === SEED) this.bloom.plant(x, y, z);
    this.audio.placeBlock();
    this.chunks.flushDirty();
  }

  checkGoals() {
    const lit = this.crystals >= RULES.crystalsToWin;
    const b = this.world.beacon;
    const dx = this.player.pos.x - b.x;
    const dz = this.player.pos.z - b.z;
    const dy = this.player.pos.y - (b.y - 4);
    const reach = RULES.beaconRadius;
    if (lit && !this.beaconTouched && dx * dx + dz * dz < reach * reach && dy > -3 && dy < 5) {
      this.beaconTouched = true;
      this.endGame(true);
    }
  }

  // ---------- frame ----------
  update(dt) {
    if (this.state !== 'play') return;
    this.elapsed += dt;
    this.player.look(this.mouse.dx, this.mouse.dy);
    this.mouse.dx = 0;
    this.mouse.dy = 0;

    const wasAirborne = !this.player.onGround;
    const result = this.player.update(dt, this.inputVector());
    if (!wasAirborne && !this.player.onGround && this.player.vel.y > 1) this.audio.jump();
    if (result === 'fall') {
      this.audio.hurt();
      this.hud.say('That landing hurt');
    }
    if (this.player.isInVoid()) {
      this.player.health = 0;
      this.endGame(false);
      return;
    }
    if (this.player.health <= 0) {
      this.endGame(false);
      return;
    }
    this.bloom.update(dt);
    // Growth writes blocks on its own clock, so rebuild the chunks it touched this frame.
    this.chunks.flushDirty();
    this.checkGoals();
    this.target = this.lookTarget();
    this.hud.update(this.snapshot());
  }

  render() {
    const aspect = this.renderer.resize();
    const eye = this.player.eye();
    const view = viewMatrix(eye, this.player.yaw, this.player.pitch);
    const proj = perspective((RENDER.fovDeg * Math.PI) / 180, aspect, RENDER.near, RENDER.far);
    const viewProj = multiply(proj, view);
    this.renderer.time = this.elapsed;
    this.renderer.beginFrame(viewProj, eye);
    for (const mesh of this.chunks.eachVisible(eye)) this.renderer.drawChunk(mesh);
    if (this.state === 'play' && this.target && this.mouse.locked) {
      this.renderer.drawHighlight(this.target, viewProj);
    }
  }
}
