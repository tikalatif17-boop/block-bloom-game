// Chunk meshing: one quad for every block face that touches air, carrying its atlas tile, a baked
// light level and four corners. A chunk is a 16 x 16 footprint of the full world height, so a block
// edit only rebuilds the one or two chunks that actually see it.
import { AIR, BLOCKS, isSolid } from './blocks.js';
import { RENDER } from './config.js';

// Per-direction light, so a block's top reads brighter than its sides.
const FACE_LIGHT = { top: 1.0, bottom: 0.48, sideX: 0.78, sideZ: 0.87 };

// Every face names the neighbouring cell that must be air, which tile slot it uses, and its four
// corners (counter-clockwise from outside) with UVs whose v = 0 is the tile's top edge.
const FACES = [
  {
    dir: [1, 0, 0],
    tileSlot: 1,
    light: FACE_LIGHT.sideX,
    corners: [[1, 0, 0, 0, 1], [1, 0, 1, 1, 1], [1, 1, 1, 1, 0], [1, 1, 0, 0, 0]],
  },
  {
    dir: [-1, 0, 0],
    tileSlot: 1,
    light: FACE_LIGHT.sideX,
    corners: [[0, 0, 1, 0, 1], [0, 0, 0, 1, 1], [0, 1, 0, 1, 0], [0, 1, 1, 0, 0]],
  },
  {
    dir: [0, 1, 0],
    tileSlot: 0,
    light: FACE_LIGHT.top,
    corners: [[0, 1, 1, 0, 1], [1, 1, 1, 1, 1], [1, 1, 0, 1, 0], [0, 1, 0, 0, 0]],
  },
  {
    dir: [0, -1, 0],
    tileSlot: 2,
    light: FACE_LIGHT.bottom,
    corners: [[0, 0, 0, 0, 1], [1, 0, 0, 1, 1], [1, 0, 1, 1, 0], [0, 0, 1, 0, 0]],
  },
  {
    dir: [0, 0, 1],
    tileSlot: 1,
    light: FACE_LIGHT.sideZ,
    corners: [[0, 0, 1, 0, 1], [1, 0, 1, 1, 1], [1, 1, 1, 1, 0], [0, 1, 1, 0, 0]],
  },
  {
    dir: [0, 0, -1],
    tileSlot: 1,
    light: FACE_LIGHT.sideZ,
    corners: [[1, 0, 0, 0, 1], [0, 0, 0, 1, 1], [0, 1, 0, 1, 0], [1, 1, 0, 0, 0]],
  },
];

// Vertices hold 7 floats: position (3), UV (2), atlas tile (1), light (1).
const FLOATS_PER_VERTEX = 7;
const TRIANGLE_ORDER = [0, 1, 2, 0, 2, 3];

export class ChunkRenderer {
  constructor(gl, world) {
    this.gl = gl;
    this.world = world;
    this.meshes = new Map();
  }

  // A restart swaps in a new world: give the old chunk buffers back to the driver first.
  dispose() {
    const { gl } = this;
    for (const mesh of this.meshes.values()) {
      gl.deleteVertexArray(mesh.vao);
      gl.deleteBuffer(mesh.buffer);
    }
    this.meshes.clear();
  }

  // The attribute layout never changes, so it is set up once per chunk and reused on rebuilds.
  createMesh() {
    const { gl } = this;
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = FLOATS_PER_VERTEX * 4;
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
    const maxX = Math.min(baseX + size, world.sizeX);
    const maxZ = Math.min(baseZ + size, world.sizeZ);
    const verts = [];
    const push = (v, x, y, z, tile, light) => {
      verts.push(x + v[0], y + v[1], z + v[2], v[3], v[4], tile, light);
    };

    for (let z = baseZ; z < maxZ; z += 1) {
      for (let x = baseX; x < maxX; x += 1) {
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
            // Crystals carry their own glow so they can be spotted from across an island.
            if (def.glow) light = Math.min(1.55, light * 1.55 + 0.18);
            for (const corner of TRIANGLE_ORDER) push(face.corners[corner], x, y, z, tile, light);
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
    mesh.count = data.length / FLOATS_PER_VERTEX;
    return mesh;
  }

  buildAll() {
    const total = this.world.chunksX * this.world.chunksZ;
    for (let i = 0; i < total; i += 1) this.build(i);
    this.world.dirty.clear();
  }

  // Rebuild only the chunks the world marked since the last frame.
  flushDirty() {
    if (this.world.dirty.size === 0) return;
    for (const index of this.world.dirty) this.build(index);
    this.world.dirty.clear();
  }

  eachVisible(eye) {
    const meshes = [];
    const reachSq = RENDER.viewReach * RENDER.viewReach;
    const half = this.world.chunk / 2;
    for (const [index, mesh] of this.meshes) {
      const baseX = (index % this.world.chunksX) * this.world.chunk + half;
      const baseZ = Math.floor(index / this.world.chunksX) * this.world.chunk + half;
      const dx = baseX - eye.x;
      const dz = baseZ - eye.z;
      if (dx * dx + dz * dz <= reachSq) meshes.push(mesh);
    }
    return meshes;
  }
}
