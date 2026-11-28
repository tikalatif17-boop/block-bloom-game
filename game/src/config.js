// Every tunable number for Block Bloom lives here: world size, player feel, growth timing,
// scoring, health, camera and fog, and the float-over-the-void rules. Nothing else in the game
// hard-codes a magic number that belongs to the feel of the world.
export const WORLD = {
  sizeX: 96,
  sizeZ: 96,
  sizeY: 40,
  chunk: 16,
  seaOfVoid: -18, // below this the player has fallen out of the world
};

export const PLAYER = {
  eyeHeight: 1.62,
  height: 1.8,
  radius: 0.3,
  walkSpeed: 5.4,
  sprintSpeed: 7.4,
  jumpSpeed: 8.6,
  gravity: 26,
  reach: 7,
};

export const GROWTH = {
  seedToSprout: 4.5, // a planted Seed becomes Bloomsoil (a sprout)
  sproutToBloom: 5.5, // the sprout decides: flower, tree or a failed sprout
  flowerChance: 0.58,
  treeChance: 0.3,
  // A tree grows in two beats: a trunk first, then its crown of leaves.
  trunkToCrown: 4.0,
  maxGrowths: 260, // safety cap on simultaneous growing plants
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
  fallDamageAfter: 3.2, // blocks of free fall before a landing hurts
  fallDamagePerBlock: 9,
  crystalsToWin: 10,
  crystalCount: 10,
  beaconRadius: 3, // how close to the Beacon a lit player must stand to win
  seedsPerFlower: 1,
  startingSeeds: 8,
};

export const LOOK = {
  sensitivity: 0.0022,
  pitchLimit: Math.PI / 2 - 0.02,
};

// Camera and fog, kept out of the renderer so the look can be retuned in one place.
export const RENDER = {
  fovDeg: 72,
  near: 0.08,
  far: 220,
  fogNear: 34,
  fogFar: 104,
  viewReach: 132, // chunks beyond this radius from the eye are skipped
  maxPixelRatio: 2,
};

// Sky, fog and light keep the palette: a dusky lavender sky above floating green islands.
export const PALETTE = {
  skyTop: [0.13, 0.1, 0.24],
  skyBottom: [0.42, 0.3, 0.52],
  fog: [0.36, 0.27, 0.45],
  sun: [1.0, 0.97, 0.86],
  ambient: [0.42, 0.44, 0.62],
  void: [0.06, 0.04, 0.1],
};

export const BLOCK_NAMES = ['Grass', 'Dirt', 'Stone', 'Wood', 'Leaf', 'Seed', 'Flower', 'Crystal'];

// Each hotbar entry is the block it places and the colour its slot swatch shows.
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
