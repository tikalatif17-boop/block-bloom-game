// One home for every tunable in Block Bloom: world extents, how the player feels to move, how long
// a seed takes to grow, what things are worth, camera and fog. Nothing outside this file should
// hard-code a number that belongs to the feel of the garden.

export const WORLD = {
  sizeX: 96,
  sizeZ: 96,
  sizeY: 40,
  chunk: 16,
  seaOfVoid: -18, // a player below this line has dropped out of the world
};

export const PLAYER = {
  eyeHeight: 1.62,
  height: 1.8,
  radius: 0.3,
  walkSpeed: 5.4,
  sprintSpeed: 7.4,
  jumpSpeed: 8.6,
  gravity: 26,
  reach: 7, // how far a click can reach into the world
};

export const GROWTH = {
  seedToSprout: 4.5, // planted Seed -> Bloomsoil
  sproutToBloom: 5.5, // Bloomsoil decides: flower, tree, or nothing
  flowerChance: 0.58,
  treeChance: 0.3,
  trunkToCrown: 4.0, // the pause between a tree's first trunk block and its crown
  maxGrowths: 260, // never track more plants than this
};

export const SCORE = {
  flower: 15,
  bloomWood: 8,
  bloomLeaf: 4,
  crystal: 25,
  winBonus: 200,
};

export const RULES = {
  maxHealth: 100,
  fallDamageAfter: 3.2, // blocks of free fall before a landing costs anything
  fallDamagePerBlock: 9,
  crystalsToWin: 10,
  crystalCount: 10, // crystals the world buries
  beaconRadius: 3, // how close to the Beacon a lit gardener must stand
  seedsPerFlower: 1,
  startingSeeds: 8,
};

export const LOOK = {
  sensitivity: 0.0022,
  pitchLimit: Math.PI / 2 - 0.02,
};

// Camera and atmosphere, kept apart from the renderer so the look can be retuned in one place.
export const RENDER = {
  fovDeg: 72,
  near: 0.08,
  far: 220,
  fogNear: 34,
  fogFar: 104,
  viewReach: 132, // chunks whose centre is farther than this are skipped
  maxPixelRatio: 2,
};

// A dusky lavender sky over green islands floating in a dark void.
export const PALETTE = {
  skyTop: [0.13, 0.1, 0.24],
  skyBottom: [0.42, 0.3, 0.52],
  fog: [0.36, 0.27, 0.45],
  sun: [1.0, 0.97, 0.86],
  ambient: [0.42, 0.44, 0.62],
  void: [0.06, 0.04, 0.1],
};

export const BLOCK_NAMES = ['Grass', 'Dirt', 'Stone', 'Wood', 'Leaf', 'Seed', 'Flower', 'Crystal'];

// The hotbar: the block each key places, plus the colour shown on its slot.
export const HOTBAR = [
  { block: 1, name: 'Grass', swatch: '#6cc35a' },
  { block: 2, name: 'Dirt', swatch: '#8a6244' },
  { block: 3, name: 'Stone', swatch: '#8d8d97' },
  { block: 4, name: 'Wood', swatch: '#a97a4b' },
  { block: 5, name: 'Leaf', swatch: '#3f8f4e' },
  { block: 6, name: 'Seed', swatch: '#c9b45c' },
  { block: 7, name: 'Flower', swatch: '#e777b0' },
  { block: 8, name: 'Crystal', swatch: '#6ff0ff' },
];
