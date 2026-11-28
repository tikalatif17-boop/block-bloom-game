// The block catalogue and the texture atlas painted from code. Eight placeable blocks plus two
// growth-only ones and the unbreakable Deep Rock; each atlas tile is 16x16 pixel art scaled 4x, so
// the game ships no images and fetches nothing over the network.
import { makeRng } from './rng.js';

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const WOOD = 4;
export const LEAF = 5;
export const SEED = 6;
export const FLOWER = 7;
export const CRYSTAL = 8;
export const BLOOMSOIL = 9;
export const BEDROCK = 10;

// Slots inside the atlas. The shader derives the cell from these, so they must stay below
// ATLAS_COLS * ATLAS_ROWS.
const TILE = {
  grassTop: 1,
  grassSide: 2,
  dirt: 3,
  stone: 4,
  woodSide: 5,
  woodTop: 6,
  leaf: 7,
  seed: 8,
  flower: 9,
  crystal: 10,
  bloomsoil: 11,
  bedrock: 12,
};

// Order matters: the array is indexed by block id. tiles = [top, side, bottom]; a face is only
// meshed when its neighbour is air, so the empty world stays cheap to draw.
export const BLOCKS = [
  null,
  { id: GRASS, name: 'Grass', tiles: [TILE.grassTop, TILE.grassSide, TILE.dirt], solid: true, breakable: true },
  { id: DIRT, name: 'Dirt', tiles: [TILE.dirt, TILE.dirt, TILE.dirt], solid: true, breakable: true },
  { id: STONE, name: 'Stone', tiles: [TILE.stone, TILE.stone, TILE.stone], solid: true, breakable: true },
  { id: WOOD, name: 'Wood', tiles: [TILE.woodTop, TILE.woodSide, TILE.woodTop], solid: true, breakable: true },
  { id: LEAF, name: 'Leaf', tiles: [TILE.leaf, TILE.leaf, TILE.leaf], solid: true, breakable: true },
  { id: SEED, name: 'Seed', tiles: [TILE.seed, TILE.bloomsoil, TILE.dirt], solid: true, breakable: true, plantable: true },
  { id: FLOWER, name: 'Flower', tiles: [TILE.flower, TILE.flower, TILE.bloomsoil], solid: true, breakable: true, bloom: true },
  { id: CRYSTAL, name: 'Crystal', tiles: [TILE.crystal, TILE.crystal, TILE.crystal], solid: true, breakable: true, crystal: true, glow: true },
  { id: BLOOMSOIL, name: 'Bloomsoil', tiles: [TILE.bloomsoil, TILE.dirt, TILE.dirt], solid: true, breakable: true },
  { id: BEDROCK, name: 'Deep Rock', tiles: [TILE.bedrock, TILE.bedrock, TILE.bedrock], solid: true, breakable: false },
];

export const blockDef = (id) => BLOCKS[id] ?? null;

// Unknown ids read as air instead of throwing, which matters at a chunk seam or a stale save.
export const isSolid = (id) => {
  const def = BLOCKS[id];
  return Boolean(def && def.solid);
};

// ---------- atlas layout ----------
const TEXELS = 16;
const SCALE = 4;
const TILE_PX = TEXELS * SCALE;
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 4;
export const ATLAS_PX = { width: ATLAS_COLS * TILE_PX, height: ATLAS_ROWS * TILE_PX };

// A tiny drawing surface for one tile: everything takes texel coordinates and scales them up.
function painter(ctx, originX, originY, rand) {
  const px = (cx, cy, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(originX + cx * SCALE, originY + cy * SCALE, w * SCALE, h * SCALE);
  };
  return {
    px,
    fill: (color) => px(0, 0, TEXELS, TEXELS, color),
    // Scatter single texels: the cheapest way pixel art gets texture.
    speckle: (color, chance, count = TEXELS * TEXELS) => {
      for (let i = 0; i < count; i += 1) {
        if (rand() < chance) px(Math.floor(rand() * TEXELS), Math.floor(rand() * TEXELS), 1, 1, color);
      }
    },
    // A lighter top row and darker bottom row read as a lit face.
    rim: (light, dark) => {
      px(0, 0, TEXELS, 1, light);
      px(0, TEXELS - 1, TEXELS, 1, dark);
    },
  };
}

function paintAtlas(ctx) {
  // A single seeded stream paints the whole sheet, so a reload looks identical.
  const rand = makeRng(0xb10c0b100);
  const tile = (index, paint) => {
    const col = index % ATLAS_COLS;
    const row = Math.floor(index / ATLAS_COLS);
    ctx.save();
    paint(painter(ctx, col * TILE_PX, row * TILE_PX, rand));
    ctx.restore();
  };

  const dirtBase = (p) => {
    p.fill('#8a6244');
    p.speckle('#7a5439', 0.22);
    p.speckle('#9b7150', 0.16);
    p.speckle('#6b4831', 0.08);
    p.rim('#9a7151', '#6f4c33');
  };

  tile(TILE.grassTop, (p) => {
    p.fill('#6cc35a');
    p.speckle('#79d165', 0.24);
    p.speckle('#5aa94b', 0.2);
    p.speckle('#8ce07a', 0.07);
    p.rim('#8ce07a', '#4f9a41');
  });

  tile(TILE.grassSide, (p) => {
    dirtBase(p);
    // Grass spills over the top edge in a ragged drip line.
    for (let x = 0; x < TEXELS; x += 1) {
      const depth = 3 + Math.floor(rand() * 3);
      p.px(x, 0, 1, depth, '#6cc35a');
      p.px(x, depth - 1, 1, 1, '#4f9a41');
    }
    p.px(0, 0, TEXELS, 1, '#8ce07a');
  });

  tile(TILE.dirt, dirtBase);

  tile(TILE.stone, (p) => {
    p.fill('#8d8d97');
    p.speckle('#7b7b85', 0.24);
    p.speckle('#9a9aa4', 0.18);
    p.speckle('#6e6e79', 0.08);
    // Hairline cracks keep a stone wall from reading as flat grey.
    for (let i = 0; i < 3; i += 1) {
      let x = Math.floor(rand() * TEXELS);
      let y = 2 + Math.floor(rand() * (TEXELS - 6));
      for (let s = 0; s < 5; s += 1) {
        p.px(x, y, 1, 1, '#6b6b76');
        x = Math.min(TEXELS - 1, x + (rand() < 0.5 ? 1 : 0));
        y += 1;
      }
    }
    p.rim('#a3a3ad', '#71717c');
  });

  tile(TILE.woodSide, (p) => {
    p.fill('#a97a4b');
    for (let x = 1; x < TEXELS; x += 3) p.px(x, 0, 1, TEXELS, '#8a5f37');
    p.speckle('#b78a5a', 0.14);
    p.speckle('#7c5330', 0.1);
    // Two bark knots, each with a sunlit upper texel.
    for (let i = 0; i < 2; i += 1) {
      const x = 2 + Math.floor(rand() * (TEXELS - 4));
      const y = 2 + Math.floor(rand() * (TEXELS - 4));
      p.px(x, y, 2, 2, '#6f4a2b');
      p.px(x, y, 1, 1, '#c1935f');
    }
    p.rim('#bd8f5e', '#7c5330');
  });

  tile(TILE.woodTop, (p) => {
    p.fill('#b98a58');
    const rings = ['#a97a4b', '#8f6338', '#b98a58'];
    rings.forEach((color, r) => {
      const inset = 1 + r * 2;
      const span = TEXELS - inset * 2;
      p.px(inset, inset, span, 1, color);
      p.px(inset, TEXELS - inset - 1, span, 1, color);
      p.px(inset, inset, 1, span, color);
      p.px(TEXELS - inset - 1, inset, 1, span, color);
    });
    p.px(7, 7, 2, 2, '#7c5330');
    p.speckle('#c79a67', 0.08);
  });

  tile(TILE.leaf, (p) => {
    p.fill('#3f8f4e');
    p.speckle('#347a41', 0.3);
    p.speckle('#4da35c', 0.26);
    p.speckle('#5cbb6b', 0.1);
    p.speckle('#2b6636', 0.09);
    p.rim('#54ab62', '#2c6a38');
  });

  tile(TILE.seed, (p) => {
    dirtBase(p);
    // Golden seeds pressed into the soil, a few already showing green tips.
    for (let i = 0; i < 7; i += 1) {
      const x = 1 + Math.floor(rand() * (TEXELS - 3));
      const y = 2 + Math.floor(rand() * (TEXELS - 4));
      p.px(x, y, 2, 1, '#e8d37a');
      p.px(x, y + 1, 1, 1, '#c9b45c');
      if (rand() < 0.4) p.px(x + 1, y - 1, 1, 1, '#7fd06a');
    }
  });

  tile(TILE.bloomsoil, (p) => {
    dirtBase(p);
    // Sprouts breaking the surface: the just-planted look.
    for (let i = 0; i < 6; i += 1) {
      const x = 1 + Math.floor(rand() * (TEXELS - 2));
      const y = 2 + Math.floor(rand() * (TEXELS - 5));
      p.px(x, y + 2, 1, 1, '#4f9a41');
      p.px(x, y + 1, 1, 1, '#6cc35a');
      p.px(x, y, 1, 1, '#8ce07a');
    }
  });

  tile(TILE.flower, (p) => {
    p.fill('#356f3d');
    // Leaves at the base, a many-petalled head above: the bloom the game is named for.
    p.px(0, 11, TEXELS, 5, '#2c5c34');
    for (let i = 0; i < 5; i += 1) p.px(Math.floor(rand() * TEXELS), 10, 2, 2, '#4da35c');
    const petals = ['#e777b0', '#f28ac2', '#d95f9c', '#f7a8d2'];
    const cx = 6;
    const cy = 4;
    const shape = [
      [0, -3], [1, -3], [2, -3],
      [-1, -2], [0, -2], [1, -2], [2, -2], [3, -2],
      [-2, -1], [-1, -1], [3, -1], [4, -1],
      [-2, 0], [-1, 0], [3, 0], [4, 0],
      [-1, 1], [0, 1], [1, 1], [2, 1], [3, 1],
      [0, 2], [1, 2], [2, 2],
    ];
    for (const [dx, dy] of shape) {
      p.px(cx + dx, cy + dy, 1, 1, petals[Math.floor(rand() * petals.length)]);
    }
    p.px(cx + 1, cy + 1, 2, 2, '#ffd76a');
    p.px(cx + 1, cy + 1, 1, 1, '#fff0b8');
    p.px(7, 7, 1, 5, '#4da35c');
  });

  tile(TILE.crystal, (p) => {
    p.fill('#3aa8c4');
    // Bright cut facets, visible across a whole island.
    const facets = [
      [0, 0, 6, 6, '#6ff0ff'],
      [6, 0, 5, 5, '#8ef7ff'],
      [11, 0, 5, 7, '#4fd8ef'],
      [0, 6, 5, 5, '#59e3f5'],
      [5, 5, 7, 7, '#c9fbff'],
      [0, 11, 6, 5, '#3fc6e0'],
      [11, 7, 5, 5, '#75f2ff'],
      [6, 12, 5, 4, '#a5f9ff'],
    ];
    for (const [x, y, w, h, color] of facets) p.px(x, y, w, h, color);
    p.speckle('#ffffff', 0.09);
    p.rim('#e6ffff', '#2c8aa6');
  });

  tile(TILE.bedrock, (p) => {
    p.fill('#4b4b55');
    p.speckle('#3d3d46', 0.3);
    p.speckle('#5c5c68', 0.22);
    p.speckle('#2e2e36', 0.12);
    p.rim('#60606c', '#33333b');
  });
}

// Paint once onto an offscreen canvas; WebGL uploads the result as one texture.
export function buildAtlasCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_PX.width;
  canvas.height = ATLAS_PX.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available to paint the atlas');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  paintAtlas(ctx);
  return canvas;
}
