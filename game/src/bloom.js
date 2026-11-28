// The twist in code: a Seed block is a timer, not an ornament. Left alone it sprouts into Bloomsoil,
// then decides whether to bloom into a Flower or grow a whole Tree. Harvesting what grew is how the
// score climbs, and a flower drops a fresh seed to plant again.
import { FLOWER, WOOD, LEAF, BLOOMSOIL, AIR, SEED } from './blocks.js';
import { GROWTH, SCORE } from './config.js';
import { makeRng } from './rng.js';

const key = (x, y, z) => `${x},${y},${z}`;

const HARVEST = {
  flower: { points: SCORE.flower, label: 'Flower' },
  wood: { points: SCORE.bloomWood, label: 'Bloom wood' },
  leaf: { points: SCORE.bloomLeaf, label: 'Bloom leaf' },
};

export class BloomSystem {
  constructor(world, events = {}) {
    this.world = world;
    this.events = events;
    this.rand = makeRng((world.seed ?? 1) ^ 0x51ed270b);
    this.growths = new Map(); // seed cell -> { x, y, z, stage, t }
    this.grown = new Map(); // block cell -> 'flower' | 'wood' | 'leaf'
    this.blooms = 0;
    this.trees = 0;
    this.ticks = 0;
  }

  // A placed Seed starts its timer. Returns false when the cell is not a Seed or is already growing.
  plant(x, y, z) {
    if (this.growths.size >= GROWTH.maxGrowths) return false;
    if (this.world.get(x, y, z) !== SEED) return false;
    const k = key(x, y, z);
    if (this.growths.has(k)) return false;
    this.growths.set(k, { x, y, z, stage: 'seed', t: 0 });
    return true;
  }

  hasGrowth(x, y, z) {
    return this.growths.has(key(x, y, z));
  }

  cancel(x, y, z) {
    return this.growths.delete(key(x, y, z));
  }

  isGrown(x, y, z) {
    return this.grown.get(key(x, y, z)) ?? null;
  }

  // Breaking something that bloomed pays out; ordinary blocks simply vanish.
  harvest(x, y, z) {
    const k = key(x, y, z);
    const kind = this.grown.get(k);
    if (!kind) return null;
    this.grown.delete(k);
    const reward = HARVEST[kind];
    return { kind, points: reward.points, label: reward.label };
  }

  // A broken block must not leave a ghost growth (or a ghost harvest) behind.
  onBlockBroken(x, y, z) {
    this.cancel(x, y, z);
    return this.harvest(x, y, z);
  }

  // Forget every plant but keep the score counters: used by restarts and the shot scenes.
  clear() {
    this.growths.clear();
    this.grown.clear();
  }

  update(dt) {
    if (this.growths.size === 0) return;
    this.ticks += dt;
    const finished = [];
    for (const record of this.growths.values()) {
      record.t += dt;
      this.advance(record, finished);
    }
    for (const k of finished) this.growths.delete(k);
  }

  advance(record, finished) {
    const { world } = this;
    const { x, y, z } = record;
    const k = key(x, y, z);

    if (record.stage === 'seed') {
      if (record.t < GROWTH.seedToSprout) return;
      // The seed may have been dug up or built over while it waited.
      if (world.get(x, y, z) !== SEED) {
        finished.push(k);
        return;
      }
      record.t = 0;
      record.stage = 'sprout';
      world.set(x, y, z, BLOOMSOIL);
      this.events.onSprout?.(x, y, z);
      return;
    }

    if (record.stage === 'sprout') {
      if (record.t < GROWTH.sproutToBloom) return;
      record.t = 0;
      if (world.get(x, y, z) !== BLOOMSOIL) {
        finished.push(k);
        return;
      }
      // One draw from the garden's own stream: a replay of the same garden blooms the same way.
      const roll = this.rand();
      if (roll < GROWTH.flowerChance) {
        world.set(x, y, z, FLOWER);
        this.grown.set(k, 'flower');
        this.blooms += 1;
        finished.push(k);
        this.events.onBloom?.({ x, y, z, kind: 'flower' });
      } else if (roll < GROWTH.flowerChance + GROWTH.treeChance) {
        world.set(x, y, z, WOOD);
        this.grown.set(k, 'wood');
        record.stage = 'trunk';
        this.trees += 1;
        this.events.onBloom?.({ x, y, z, kind: 'trunk' });
      } else {
        // A failed sprout: the bloomsoil stays, but nothing grows from it.
        finished.push(k);
        this.events.onWither?.(x, y, z);
      }
      return;
    }

    if (record.stage === 'trunk') {
      if (record.t < GROWTH.trunkToCrown) return;
      record.t = 0;
      if (world.get(x, y, z) !== WOOD) {
        finished.push(k);
        return;
      }
      // A second trunk block, then the crown of leaves above it.
      const midY = y + 1;
      if (world.get(x, midY, z) === AIR) {
        world.set(x, midY, z, WOOD);
        this.grown.set(key(x, midY, z), 'wood');
      }
      const crownY = midY + 1;
      for (let dy = 0; dy <= 1; dy += 1) {
        const radius = dy === 0 ? 2 : 1;
        for (let dz = -radius; dz <= radius; dz += 1) {
          for (let dx = -radius; dx <= radius; dx += 1) {
            if (Math.abs(dx) === radius && Math.abs(dz) === radius) continue;
            const px = x + dx;
            const py = crownY + dy;
            const pz = z + dz;
            if (world.get(px, py, pz) === AIR) {
              world.set(px, py, pz, LEAF);
              this.grown.set(key(px, py, pz), 'leaf');
            }
          }
        }
      }
      finished.push(k);
      this.blooms += 1;
      this.events.onBloom?.({ x, y, z: crownY, kind: 'tree' });
    }
  }

  // Used by the HUD hint and the shot scenes.
  countGrowing() {
    return this.growths.size;
  }
}
