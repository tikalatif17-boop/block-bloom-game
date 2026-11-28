// The garden itself: a 96 x 96 x 40 voxel grid holding one large home island, a ring of smaller
// islands drifting around it, buried crystals, natural trees and the Beacon. Generation is seeded,
// so the same seed always rebuilds the same garden.
import { fbm2, makeRng, hashString } from './rng.js';
import {
  AIR, GRASS, DIRT, STONE, WOOD, LEAF, CRYSTAL, BLOOMSOIL, BEDROCK,
} from './blocks.js';
import { WORLD, RULES } from './config.js';

const cellKey = (x, y, z) => `${x},${y},${z}`;

export class World {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.sizeX = WORLD.sizeX;
    this.sizeY = WORLD.sizeY;
    this.sizeZ = WORLD.sizeZ;
    this.chunk = WORLD.chunk;
    this.data = new Uint8Array(this.sizeX * this.sizeY * this.sizeZ);
    this.heights = new Int16Array(this.sizeX * this.sizeZ);
    this.chunksX = Math.ceil(this.sizeX / this.chunk);
    this.chunksZ = Math.ceil(this.sizeZ / this.chunk);
    this.dirty = new Set();
    this.crystalSpots = new Map(); // only crystals the world buried are worth points
    this.beacon = { x: 0, y: 0, z: 0 };
    this.beaconBase = 0;
    this.spawn = { x: 0, y: 0, z: 0 };
    this.generate();
  }

  index(x, y, z) {
    return (y * this.sizeZ + z) * this.sizeX + x;
  }

  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sizeX && y < this.sizeY && z < this.sizeZ;
  }

  // Outside the grid reads as air: that is exactly what lets the islands float over nothing.
  get(x, y, z) {
    if (!this.inside(x, y, z)) return AIR;
    return this.data[this.index(x, y, z)];
  }

  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return false;
    const i = this.index(x, y, z);
    if (this.data[i] === id) return false;
    this.data[i] = id;
    this.markDirty(x, z);

    // Keep the column height true as the player edits: placing above the old top raises it, and
    // digging out the top rescans the column so cave and overhang shading still looks right.
    const column = z * this.sizeX + x;
    if (id === AIR) {
      this.crystalSpots.delete(cellKey(x, y, z));
      if (this.heights[column] === y) this.recomputeHeight(x, z);
    } else if (y > this.heights[column]) {
      this.heights[column] = y;
    }
    return true;
  }

  markDirty(x, z) {
    const cx = Math.floor(x / this.chunk);
    const cz = Math.floor(z / this.chunk);
    this.dirty.add(cx + cz * this.chunksX);
    // A block sitting on a chunk seam also changes its neighbour's visible faces.
    if (x % this.chunk === 0 && cx > 0) this.dirty.add(cx - 1 + cz * this.chunksX);
    if (x % this.chunk === this.chunk - 1 && cx < this.chunksX - 1) this.dirty.add(cx + 1 + cz * this.chunksX);
    if (z % this.chunk === 0 && cz > 0) this.dirty.add(cx + (cz - 1) * this.chunksX);
    if (z % this.chunk === this.chunk - 1 && cz < this.chunksZ - 1) this.dirty.add(cx + (cz + 1) * this.chunksX);
  }

  heightAt(x, z) {
    if (x < 0 || z < 0 || x >= this.sizeX || z >= this.sizeZ) return -1;
    return this.heights[z * this.sizeX + x];
  }

  recomputeHeight(x, z) {
    for (let y = this.sizeY - 1; y >= 0; y -= 1) {
      if (this.get(x, y, z) !== AIR) {
        this.heights[z * this.sizeX + x] = y;
        return y;
      }
    }
    this.heights[z * this.sizeX + x] = -1;
    return -1;
  }

  recomputeHeights() {
    for (let z = 0; z < this.sizeZ; z += 1) {
      for (let x = 0; x < this.sizeX; x += 1) this.recomputeHeight(x, z);
    }
  }

  // ---------- generation ----------

  fillColumn(x, z, top, base) {
    for (let y = base; y <= top; y += 1) {
      const depth = top - y;
      let id = STONE;
      if (depth === 0) id = GRASS;
      else if (depth <= 3) id = DIRT;
      if (y === 0) id = BEDROCK;
      this.data[this.index(x, y, z)] = id;
    }
  }

  // An island is a lens: broad and deep in the middle, tapering to a thin outer rim.
  island(x, z, cx, cz, radius, topY, shapeSeed) {
    const dx = (x - cx) / radius;
    const dz = (z - cz) / radius;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > 1) return;
    const wobble = (fbm2(x * 0.14, z * 0.14, shapeSeed, 3) - 0.5) * 0.34;
    const edge = dist + wobble;
    if (edge > 1) return;
    const dome = Math.cos(Math.min(1, edge) * Math.PI * 0.5);
    const bumpy = (fbm2(x * 0.09, z * 0.09, shapeSeed + 77, 3) - 0.5) * 4.2;
    const top = Math.min(this.sizeY - 2, Math.round(topY + dome * 2.6 + bumpy * (1 - edge * 0.6)));
    const base = Math.round(edge * edge * 11 - 1);
    if (top < base) return;
    this.fillColumn(x, z, top, Math.max(1, base));
  }

  generate() {
    const seed = this.seed;
    const rand = makeRng(seed ^ 0xa5f00d);
    const cx = Math.floor(this.sizeX / 2);
    const cz = Math.floor(this.sizeZ / 2);

    // The home island: safe footing, and the Beacon standing in its middle.
    for (let z = 0; z < this.sizeZ; z += 1) {
      for (let x = 0; x < this.sizeX; x += 1) this.island(x, z, cx, cz, 27, 20, seed);
    }

    // Smaller islands in a loose outer ring: this is where the crystals are buried.
    const islands = [];
    const ring = 14;
    for (let i = 0; i < ring; i += 1) {
      const angle = (i / ring) * Math.PI * 2 + rand() * 0.3;
      const distance = 33 + rand() * 10;
      const ix = Math.round(cx + Math.cos(angle) * distance);
      const iz = Math.round(cz + Math.sin(angle) * distance);
      const radius = 4.5 + rand() * 3.6;
      const topY = 13 + Math.floor(rand() * 10);
      const fromX = Math.max(0, ix - 10);
      const toX = Math.min(this.sizeX, ix + 10);
      const fromZ = Math.max(0, iz - 10);
      const toZ = Math.min(this.sizeZ, iz + 10);
      for (let z = fromZ; z < toZ; z += 1) {
        for (let x = fromX; x < toX; x += 1) this.island(x, z, ix, iz, radius, topY, seed + i * 977);
      }
      islands.push({ x: ix, z: iz, radius, topY });
    }

    this.recomputeHeights();

    // Natural trees: the world's own greenery, never scored, there to show what seeds can become.
    for (let i = 0; i < 26; i += 1) {
      const spot = this.findFlatSpot(rand, cx, cz, i < 14 ? 24 : 0);
      if (spot) this.plantTree(spot.x, spot.y, spot.z, 3 + Math.floor(rand() * 3));
    }

    this.plantBeacon(cx, cz);
    this.buryCrystals(islands, rand);

    this.spawn = this.findSpawn(cx, cz);
    this.recomputeHeights();
  }

  findFlatSpot(rand, cx, cz, nearRadius) {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const angle = rand() * Math.PI * 2;
      const dist = nearRadius ? rand() * nearRadius : 34 + rand() * 12;
      const x = Math.round(cx + Math.cos(angle) * dist);
      const z = Math.round(cz + Math.sin(angle) * dist);
      const h = this.heightAt(x, z);
      if (h < 6) continue;
      if (this.get(x, h, z) !== GRASS) continue;
      if (this.get(x, h + 1, z) !== AIR || this.get(x, h + 2, z) !== AIR) continue;
      if (Math.abs(x - cx) < 3 && Math.abs(z - cz) < 3) continue;
      return { x, y: h + 1, z };
    }
    return null;
  }

  plantTree(x, y, z, trunkHeight) {
    for (let i = 0; i < trunkHeight; i += 1) {
      if (this.inside(x, y + i, z)) this.data[this.index(x, y + i, z)] = WOOD;
    }
    const crownY = y + trunkHeight;
    for (let dy = -1; dy <= 1; dy += 1) {
      const radius = dy === 1 ? 1 : 2;
      for (let dz = -radius; dz <= radius; dz += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (Math.abs(dx) === radius && Math.abs(dz) === radius) continue;
          const px = x + dx;
          const py = crownY + dy;
          const pz = z + dz;
          if (this.get(px, py, pz) === AIR) this.data[this.index(px, py, pz)] = LEAF;
        }
      }
    }
    if (this.get(x, crownY + 2, z) === AIR && this.inside(x, crownY + 2, z)) {
      this.data[this.index(x, crownY + 2, z)] = LEAF;
    }
  }

  plantBeacon(cx, cz) {
    const top = this.heightAt(cx, cz);
    const baseY = top + 1;
    // A stone dais ringed with bloomsoil, crowned by a crystal spire: the win marker.
    for (let dz = -2; dz <= 2; dz += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const x = cx + dx;
        const z = cz + dz;
        const ring = Math.max(Math.abs(dx), Math.abs(dz));
        const id = ring === 2 ? BLOOMSOIL : STONE;
        for (let y = baseY; y <= baseY + 1; y += 1) {
          if (this.inside(x, y, z)) this.data[this.index(x, y, z)] = id;
        }
      }
    }
    for (let i = 0; i < 4; i += 1) {
      if (this.inside(cx, baseY + 2 + i, cz)) this.data[this.index(cx, baseY + 2 + i, cz)] = CRYSTAL;
    }
    this.beacon = { x: cx + 0.5, y: baseY + 4, z: cz + 0.5 };
    this.beaconBase = baseY;
  }

  buryCrystals(islands, rand) {
    const usable = islands.filter((island) => this.heightAt(island.x, island.z) > 4);
    let placed = 0;
    let guard = 0;
    while (placed < RULES.crystalCount && guard < 600 && usable.length > 0) {
      guard += 1;
      const island = usable[Math.floor(rand() * usable.length)];
      const angle = rand() * Math.PI * 2;
      const dist = rand() * island.radius * 0.7;
      const x = Math.round(island.x + Math.cos(angle) * dist);
      const z = Math.round(island.z + Math.sin(angle) * dist);
      const top = this.heightAt(x, z);
      if (top < 5) continue;
      // Some sit a block under the grassline, the rest deeper down: dig to find them all.
      const y = rand() < 0.45 ? top - 1 : 2 + Math.floor(rand() * Math.max(1, top - 4));
      const here = this.get(x, y, z);
      if (here !== STONE && here !== DIRT) continue;
      this.data[this.index(x, y, z)] = CRYSTAL;
      this.crystalSpots.set(cellKey(x, y, z), true);
      placed += 1;
    }

    // A small world can run out of good island ground; the home island hides the rest so the
    // Beacon can always be lit.
    const cx = Math.floor(this.sizeX / 2);
    const cz = Math.floor(this.sizeZ / 2);
    for (let attempt = 0; placed < RULES.crystalCount && attempt < 800; attempt += 1) {
      const x = cx + Math.round((rand() * 2 - 1) * 18);
      const z = cz + Math.round((rand() * 2 - 1) * 18);
      const top = this.heightAt(x, z);
      if (top < 8) continue;
      if (Math.abs(x - cx) <= 3 && Math.abs(z - cz) <= 3) continue;
      const y = 3 + Math.floor(rand() * (top - 5));
      const here = this.get(x, y, z);
      if (here !== STONE && here !== DIRT) continue;
      this.data[this.index(x, y, z)] = CRYSTAL;
      this.crystalSpots.set(cellKey(x, y, z), true);
      placed += 1;
    }
  }

  findSpawn(cx, cz) {
    for (let radius = 4; radius < 16; radius += 1) {
      for (let dz = -radius; dz <= radius; dz += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          const x = cx + dx;
          const z = cz + dz;
          const h = this.heightAt(x, z);
          if (h < 6) continue;
          if (this.get(x, h, z) !== GRASS) continue;
          if (this.get(x, h + 1, z) !== AIR || this.get(x, h + 2, z) !== AIR) continue;
          if (Math.abs(x - cx) < 4 && Math.abs(z - cz) < 4) continue;
          return { x: x + 0.5, y: h + 1.02, z: z + 0.5 };
        }
      }
    }
    // A cramped world may have no clear grass near the middle: fall back to the highest column.
    let best = { x: cx, z: cz, h: this.heightAt(cx, cz) };
    for (let dz = -20; dz <= 20; dz += 1) {
      for (let dx = -20; dx <= 20; dx += 1) {
        const h = this.heightAt(cx + dx, cz + dz);
        if (h > best.h) best = { x: cx + dx, z: cz + dz, h };
      }
    }
    return { x: best.x + 0.5, y: Math.max(2, best.h + 1.02), z: best.z + 0.5 };
  }

  // How exposed a column is above y: 1 in open sky, smaller under an overhang or a tree.
  skyOpen(x, y, z) {
    const top = this.heightAt(x, z);
    if (top < y) return 1;
    return Math.max(0.34, 1 - (top - y + 1) * 0.11);
  }
}

export function seedFromLocation() {
  const params = new URLSearchParams(location.search);
  const raw = params.get('seed');
  if (raw && /^\d+$/.test(raw)) return Number(raw) >>> 0;
  if (raw) return hashString(raw);
  return hashString('block-bloom-2026');
}
