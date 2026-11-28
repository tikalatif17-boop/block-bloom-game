// Turns the voxel grid into chunk meshes: one quad per face that meets air, with the atlas tile,
// a baked light value and the four corners in view-ready order. Chunks are 16 x 16 columns of the
// full world height, so editing a block only rebuilds the one or two chunks that touch it.
import { AIR, BLOCKS, isSolid } from './blocks.js';
import { RENDER } from './config.js';

const FACE_LIGHT = { top: 1.0, bottom: 0.48, sideX: 0.78, sideZ: 0.87 };

// Each face: the neighbour offset that must be air, the tile slot to use, and its four corners
// (counter-clockwise seen from outside) paired with UVs whose v = 0 sits at the top of the tile.
const FACES = [
  {
    dir: [1, 0, 0],
    tileSlot: 1,
    light: FACE_LIGHT.sideX,
    corners: [
      [1, 0, 0, 0, 1],
      [1, 0, 1, 1, 1],
      [1, 1, 1, 1, 0],
      [1, 1, 0, 0, 0],
    ],
  },
  {
    dir: [-1, 0, 0],
    tileSlot: 1,
    light: FACE_LIGHT.sideX,
    corners: [
      [0, 0, 1, 0, 1],
      [0, 0, 0, 1, 1],
      [0, 1, 0, 1, 0],
      [0, 1, 1, 0, 0],
    ],
  },
  {
    dir: [0, 1, 0],
    tileSlot: 0,
    light: FACE_LIGHT.top,
    corners: [
      [0, 1, 1, 0, 1],
      [1, 1, 1, 1, 1],
      [1, 1, 0, 1, 0],
      [0, 1, 0, 0, 0],
    ],
  },
  {
    dir: [0, -1, 0],
    tileSlot: 2,
    light: FACE_LIGHT.bottom,
    corners: [
      [0, 0, 0, 0, 1],
      [1, 0, 0, 1, 1],
      [1, 0, 1, 1, 0],
      [0, 0, 1, 0, 0],
    ],
  },
  {
    dir: [0, 0, 1],
    tileSlot: 1,
    light: FACE_LIGHT.sideZ,
    corners: [
      [0, 0, 1, 0, 1],
      [1, 0, 1, 1, 1],
      [1, 1, 1, 1, 0],
      [0, 1, 1, 0, 0],
    ],
  },
  {
    dir: [0, 0, -1],
    tileSlot: 1,
    light: FACE_LIGHT.sideZ,
    corners: [
      [1, 0, 0, 0, 1],
      [0, 0, 0, 1, 1],
      [0, 1, 0, 1, 0],
      [1, 1, 0, 0, 0],
    ],
  },
];

export class ChunkRenderer {
  constructor(gl, world) {
    this.gl = gl;
    this.world = world;
    this.meshes = new Map();
  }

  // A restart swaps in a new world, so hand the old chunk buffers back to the driver.
  dispose() {
    const { gl } = this;
    for (const mesh of this.meshes.values()) {
      gl.deleteVertexArray(mesh.vao);
      gl.deleteBuffer(mesh.buffer);
    }
    this.meshes.clear();
  }

  // The VAO/attribute layout never changes, so it is set up once per chunk.
  createMesh() {
    const { gl } = this;
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = 7 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 20);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 24);
    return { vao, buffer, count: 0 };
  }

  build(chunkIndex) {
    const { world, gl } = this;
    const size = world.chunk;
    const baseX = (chunkIndex % world.chunksX) * size;
    const baseZ = Math.floor(chunkIndex / world.chunksX) * size;
    const verts = [];
    const push = (x, y, z, u, v, tile, light) => {
      verts.push(x, y, z, u, v, tile, light);
    };

    for (let z = baseZ; z < Math.min(baseZ + size, world.sizeZ); z += 1) {
      for (let x = baseX; x < Math.min(baseX + size, world.sizeX); x += 1) {
        for (let y = 0; y < world.sizeY; y += 1) {
          const id = world.get(x, y, z);
          if (id === AIR) continue;
          const def = BLOCKS[id];
          if (!def) continue;
          for (const face of FACES) {
            const nx = x + face.dir[0];
            const ny = y + face.dir[1];
            const nz = z + face.dir[2];
            if (isSolid(world.get(nx, ny, nz))) continue;
            const tile = def.tiles[face.tileSlot];
            let light = face.light * world.skyOpen(nx, ny, nz);
            if (def.glow) light = Math.min(1.55, light * 1.55 + 0.18);
            const [a, b, c, d] = face.corners;
            push(x + a[0], y + a[1], z + a[2], a[3], a[4], tile, light);
            push(x + b[0], y + b[1], z + b[2], b[3], b[4], tile, light);
            push(x + c[0], y + c[1], z + c[2], c[3], c[4], tile, light);
            push(x + a[0], y + a[1], z + a[2], a[3], a[4], tile, light);
            push(x + c[0], y + c[1], z + c[2], c[3], c[4], tile, light);
            push(x + d[0], y + d[1], z + d[2], d[3], d[4], tile, light);
          }
        }
      }
    }

    const data = new Float32Array(verts);
    let mesh = this.meshes.get(chunkIndex);
    if (!mesh) {
      mesh = this.createMesh();
      this.meshes.set(chunkIndex, mesh);
    }
    // An empty chunk only needs its count cleared; uploading zero bytes would be wasted work.
    if (data.length === 0) {
      mesh.count = 0;
      return mesh;
    }
    gl.bindVertexArray(mesh.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    mesh.count = data.length / 7;
    return mesh;
  }

  buildAll() {
    for (let i = 0; i < this.world.chunksX * this.world.chunksZ; i += 1) this.build(i);
    this.world.dirty.clear();
  }

  // Only rebuild what the world says changed since the last frame.
  flushDirty() {
    if (this.world.dirty.size === 0) return;
    for (const index of this.world.dirty) this.build(index);
    this.world.dirty.clear();
  }

  eachVisible(eye) {
    const meshes = [];
    const reach = RENDER.viewReach;
    for (const [index, mesh] of this.meshes) {
      const baseX = (index % this.world.chunksX) * this.world.chunk + this.world.chunk / 2;
      const baseZ = Math.floor(index / this.world.chunksX) * this.world.chunk + this.world.chunk / 2;
      const dx = baseX - eye.x;
      const dz = baseZ - eye.z;
      if (dx * dx + dz * dz <= reach * reach) meshes.push(mesh);
    }
    return meshes;
  }
}
