// Screenshot scenes: `?shot=start|play|build|end` places the game at a chosen moment and raises a
// flag once the frame is drawn. It is the same code the player sees, only positioned: no editing,
// no overlay painted on top. These are the scenes screenshots/ was taken from.
import { AIR, GRASS, STONE, WOOD, LEAF, FLOWER, CRYSTAL, BLOOMSOIL, SEED } from './blocks.js';
import { RULES, PLAYER } from './config.js';

const cellKey = (x, y, z) => `${x},${y},${z}`;

// Flatten a round plot to one grass level and clear the air above it, so a staged garden reads.
function flattenPlot(world, cx, cz, radius) {
  let top = 0;
  for (let z = cz - radius; z <= cz + radius; z += 1) {
    for (let x = cx - radius; x <= cx + radius; x += 1) {
      top = Math.max(top, world.heightAt(x, z));
    }
  }
  if (top < 5) return -1;
  for (let z = cz - radius; z <= cz + radius; z += 1) {
    for (let x = cx - radius; x <= cx + radius; x += 1) {
      world.set(x, top, z, GRASS);
      for (let y = top + 1; y <= top + 9; y += 1) world.set(x, y, z, AIR);
    }
  }
  return top;
}

// Look for a roomy, level spot near the middle so the garden is clear in a screenshot.
function findPlot(world, cx, cz) {
  for (let radius = 0; radius < 22; radius += 2) {
    const step = radius * 2 || 1;
    for (let dz = -radius; dz <= radius; dz += step) {
      for (let dx = -radius; dx <= radius; dx += step) {
        const x = cx + dx;
        const z = cz + dz;
        const top = world.heightAt(x, z);
        if (top < 7) continue;
        let level = true;
        for (let oz = -3; oz <= 3 && level; oz += 1) {
          for (let ox = -3; ox <= 3 && level; ox += 1) {
            const h = world.heightAt(x + ox, z + oz);
            if (h < 5 || Math.abs(h - top) > 2) level = false;
          }
        }
        if (level) return { x, z, top };
      }
    }
  }
  return { x: cx, z: cz, top: Math.max(8, world.heightAt(cx, cz)) };
}

// Stand the player at an eye position and turn them toward a target.
function aim(player, eye, target) {
  player.pos = { x: eye.x, y: eye.y - PLAYER.eyeHeight, z: eye.z };
  player.vel = { x: 0, y: 0, z: 0 };
  const dx = target.x - eye.x;
  const dy = target.y - eye.y;
  const dz = target.z - eye.z;
  player.yaw = Math.atan2(dx, -dz);
  player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  player.highestY = player.pos.y;
  player.onGround = true;
}

// The garden a player leaves behind: flowers in bloom, grown trees, seeds on their way.
function stageGarden(game, plot, variant) {
  const { world, bloom } = game;
  const { x: cx, z: cz, top } = plot;
  bloom.clear();

  // Flowers sit in the lawn, not on a slab, so the bed reads as a garden from eye level.
  const flowerBed = [
    [-2, -1], [0, -1], [2, -1], [-3, 1], [-1, 1], [1, 1], [3, 1], [0, 3],
  ];
  for (const [dx, dz] of flowerBed) {
    world.set(cx + dx, top, cz + dz, FLOWER);
    bloom.grown.set(cellKey(cx + dx, top, cz + dz), 'flower');
  }

  // Two grown trees, marked as blooms so their wood and leaves count as the player's harvest.
  for (const [tx, tz, h] of [[5, -5, 4], [-6, 2, 3]]) {
    const gx = cx + tx;
    const gz = cz + tz;
    world.set(gx, top, gz, GRASS);
    world.plantTree(gx, top + 1, gz, h);
    for (let i = 0; i < h; i += 1) bloom.grown.set(cellKey(gx, top + 1 + i, gz), 'wood');
    const crownY = top + 1 + h;
    for (let dy = 0; dy <= 1; dy += 1) {
      const r = dy === 0 ? 2 : 1;
      for (let dz = -r; dz <= r; dz += 1) {
        for (let dx = -r; dx <= r; dx += 1) {
          if (Math.abs(dx) === r && Math.abs(dz) === r) continue;
          bloom.grown.set(cellKey(gx + dx, crownY + dy, gz + dz), 'leaf');
        }
      }
    }
  }

  // A sprouted seed and two still waiting: the twist caught mid-beat.
  [[3, -2], [4, -1], [5, 0]].forEach(([dx, dz], i) => {
    const x = cx + dx;
    const z = cz + dz;
    world.set(x, top, z, GRASS);
    world.set(x, top + 1, z, i === 0 ? BLOOMSOIL : SEED);
    if (i === 0) return;
    bloom.plant(x, top + 1, z);
    const record = bloom.growths.get(cellKey(x, top + 1, z));
    if (record) {
      record.t = 2.2 + i * 0.6;
      bloom.advance(record, []);
    }
  });

  if (variant === 'build') {
    // A two-storey cottage with a crystal-lit roof and a plank walk toward the garden.
    const bx = cx - 6;
    const bz = cz - 5;
    for (let y = top + 1; y <= top + 3; y += 1) {
      for (let dz = -2; dz <= 2; dz += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const wall = Math.abs(dx) === 2 || Math.abs(dz) === 2;
          if (!wall) continue;
          const isDoor = dz === 2 && Math.abs(dx) < 1 && y < top + 3;
          if (isDoor) continue;
          world.set(bx + dx, y, bz + dz, dx === -2 ? STONE : WOOD);
        }
      }
    }
    for (let dz = -3; dz <= 3; dz += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        world.set(bx + dx, top + 4, bz + dz, dz === 0 && Math.abs(dx) < 3 ? CRYSTAL : LEAF);
      }
    }
    for (let dx = 3; dx <= 5; dx += 1) world.set(bx + dx, top, bz + 2, WOOD);
    // A dug-out pit with stone showing, so mined ground is in the frame too.
    for (let dz = 6; dz <= 7; dz += 1) {
      for (let dx = 5; dx <= 7; dx += 1) {
        for (let y = top; y > top - 3; y -= 1) world.set(cx + dx, y, cz + dz, y === top - 2 ? STONE : AIR);
      }
    }
  }

  return top;
}

export function setupShot(game, mode) {
  const spawn = game.world.spawn;
  const plot = findPlot(game.world, Math.floor(spawn.x), Math.floor(spawn.z));
  const flattened = flattenPlot(game.world, plot.x, plot.z, 7);
  const top = flattened > 0 ? flattened : plot.top;
  const center = { x: plot.x, z: plot.z };
  const staged = { ...plot, top };

  if (mode === 'start') {
    game.state = 'title';
    game.hud.showTitle();
    stageGarden(game, staged, 'play');
    aim(game.player, { x: center.x - 2, y: top + 6.4, z: center.z + 13 }, { x: center.x, y: top + 1.5, z: center.z - 3 });
  } else if (mode === 'play') {
    game.state = 'play';
    game.hud.showPlay();
    game.hud.setCrosshair(true);
    stageGarden(game, staged, 'play');
    aim(game.player, { x: center.x - 1.5, y: top + 3.4, z: center.z + 7 }, { x: center.x + 0.5, y: top + 1.0, z: center.z - 2.5 });
    game.score = 245;
    game.mined = 96;
    game.crystals = 4;
    game.elapsed = 152;
    game.bloom.blooms = 9;
    game.player.health = 74;
    game.hud.select(5);
    game.hud.say('A Flower bloomed - break it for score', 999);
  } else if (mode === 'build') {
    game.state = 'play';
    game.hud.showPlay();
    game.hud.setCrosshair(true);
    stageGarden(game, staged, 'build');
    aim(game.player, { x: center.x + 2, y: top + 5.5, z: center.z + 9 }, { x: center.x - 5, y: top + 1.8, z: center.z - 4 });
    game.score = 610;
    game.mined = 214;
    game.crystals = 9;
    game.elapsed = 318;
    game.bloom.blooms = 16;
    game.player.health = 58;
    game.hud.select(6);
    game.hud.say('Nine crystals: one more and the Beacon wakes', 999);
  } else if (mode === 'end') {
    game.state = 'over';
    stageGarden(game, staged, 'build');
    aim(game.player, { x: center.x + 2, y: top + 5.5, z: center.z + 9 }, { x: center.x - 5, y: top + 1.8, z: center.z - 4 });
    game.score = 985;
    game.mined = 327;
    game.crystals = RULES.crystalsToWin;
    game.elapsed = 462;
    game.bloom.blooms = 21;
    game.hud.showOver(true, {
      score: game.score,
      blooms: game.bloom.blooms,
      crystals: game.crystals,
      crystalGoal: RULES.crystalsToWin,
      time: game.elapsed,
    });
  }

  // The staging above wrote blocks straight into the grid, so rebuild every chunk before the
  // first drawn frame rather than trusting the dirty set.
  game.target = null;
  game.world.recomputeHeights();
  game.chunks.buildAll();
}
