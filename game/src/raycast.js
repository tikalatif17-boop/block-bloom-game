// The look-at ray: a DDA march through the voxel grid that returns the first solid cell it enters
// and the face it came through, so placing a block knows which empty cell sits in front.
import { isSolid } from './blocks.js';

export function raycastVoxel(world, origin, direction, maxDistance) {
  // A zero-length direction would leave every tDelta at Infinity and the march stuck on the
  // starting cell, so treat it as a miss.
  if (!direction || (direction.x === 0 && direction.y === 0 && direction.z === 0)) return null;
  if (!(maxDistance > 0)) return null;

  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = Math.sign(direction.x);
  const stepY = Math.sign(direction.y);
  const stepZ = Math.sign(direction.z);

  const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / direction.x);
  const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / direction.y);
  const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / direction.z);

  // The next grid boundary along an axis, in world units; `boundary` is the far side of the cell.
  const boundary = (cell, step) => (step > 0 ? cell + 1 : cell);
  let tMaxX = stepX === 0 ? Infinity : (boundary(x, stepX) - origin.x) / direction.x;
  let tMaxY = stepY === 0 ? Infinity : (boundary(y, stepY) - origin.y) / direction.y;
  let tMaxZ = stepZ === 0 ? Infinity : (boundary(z, stepZ) - origin.z) / direction.z;

  let nx = 0;
  let ny = 0;
  let nz = 0;
  let travelled = 0;

  // A solid starting cell can happen (a block placed at your feet): report it as a hit.
  while (travelled <= maxDistance) {
    if (isSolid(world.get(x, y, z))) {
      return { x, y, z, nx, ny, nz, distance: travelled };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      travelled = tMaxX;
      x += stepX;
      tMaxX += tDeltaX;
      nx = -stepX; ny = 0; nz = 0;
    } else if (tMaxY < tMaxZ) {
      travelled = tMaxY;
      y += stepY;
      tMaxY += tDeltaY;
      nx = 0; ny = -stepY; nz = 0;
    } else {
      travelled = tMaxZ;
      z += stepZ;
      tMaxZ += tDeltaZ;
      nx = 0; ny = 0; nz = -stepZ;
    }
  }
  return null;
}
