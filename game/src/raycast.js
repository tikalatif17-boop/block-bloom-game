// The look-at ray: a DDA walk through the voxel grid that returns the first solid block it enters,
// plus the face it entered through, so a place action knows which cell is in front of the block.
import { isSolid } from './blocks.js';

export function raycastVoxel(world, origin, direction, maxDistance) {
  // A zero-length look vector can never hit anything; without this every tDelta is Infinity and
  // the walk would loop on the starting cell.
  if (direction.x === 0 && direction.y === 0 && direction.z === 0) return null;

  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = Math.sign(direction.x);
  const stepY = Math.sign(direction.y);
  const stepZ = Math.sign(direction.z);

  const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / direction.x);
  const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / direction.y);
  const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / direction.z);

  const boundary = (cell, dir) => (dir > 0 ? cell + 1 : cell);
  let tMaxX = stepX === 0 ? Infinity : (boundary(x, stepX) - origin.x) / direction.x;
  let tMaxY = stepY === 0 ? Infinity : (boundary(y, stepY) - origin.y) / direction.y;
  let tMaxZ = stepZ === 0 ? Infinity : (boundary(z, stepZ) - origin.z) / direction.z;

  let normal = { x: 0, y: 0, z: 0 };
  let travelled = 0;

  // The starting cell can already be solid (a block placed at your feet): report it as a hit.
  while (travelled <= maxDistance) {
    if (isSolid(world.get(x, y, z))) {
      return { x, y, z, nx: normal.x, ny: normal.y, nz: normal.z, distance: travelled };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      travelled = tMaxX;
      x += stepX;
      tMaxX += tDeltaX;
      normal = { x: -stepX, y: 0, z: 0 };
    } else if (tMaxY < tMaxZ) {
      travelled = tMaxY;
      y += stepY;
      tMaxY += tDeltaY;
      normal = { x: 0, y: -stepY, z: 0 };
    } else {
      travelled = tMaxZ;
      z += stepZ;
      tMaxZ += tDeltaZ;
      normal = { x: 0, y: 0, z: -stepZ };
    }
  }
  return null;
}
