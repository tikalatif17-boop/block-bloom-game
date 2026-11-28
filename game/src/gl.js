// The renderer: WebGL2 with three small programs (sky, terrain, block outline), the code-painted
// atlas, and just enough matrix maths. No library, no network request. Camera and fog settings are
// read from RENDER and PALETTE in config.js.
import { buildAtlasCanvas, ATLAS_COLS, ATLAS_ROWS } from './blocks.js';
import { PALETTE, RENDER } from './config.js';

// ---------- 4x4 matrices, column-major like WebGL wants ----------
export function perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

export function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c += 1) {
    const b0 = b[c * 4 + 0];
    const b1 = b[c * 4 + 1];
    const b2 = b[c * 4 + 2];
    const b3 = b[c * 4 + 3];
    for (let r = 0; r < 4; r += 1) {
      out[c * 4 + r] = a[r] * b0 + a[4 + r] * b1 + a[8 + r] * b2 + a[12 + r] * b3;
    }
  }
  return out;
}

// First-person view from eye position plus yaw and pitch (radians).
export function viewMatrix(eye, yaw, pitch) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const fx = sy * cp;
  const fy = sp;
  const fz = -cy * cp;
  // Camera basis: forward f, right r = f x up, up u = r x f.
  const rx = cy;
  const ry = 0;
  const rz = sy;
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;
  const m = new Float32Array(16);
  m[0] = rx; m[1] = ux; m[2] = -fx; m[3] = 0;
  m[4] = ry; m[5] = uy; m[6] = -fy; m[7] = 0;
  m[8] = rz; m[9] = uz; m[10] = -fz; m[11] = 0;
  m[12] = -(rx * eye.x + ry * eye.y + rz * eye.z);
  m[13] = -(ux * eye.x + uy * eye.y + uz * eye.z);
  m[14] = fx * eye.x + fy * eye.y + fz * eye.z;
  m[15] = 1;
  return m;
}

export function forwardVector(yaw, pitch) {
  const cp = Math.cos(pitch);
  return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: -Math.cos(yaw) * cp };
}

// ---------- shader sources ----------
const TERRAIN_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;
layout(location = 2) in float aTile;
layout(location = 3) in float aLight;
uniform mat4 uViewProj;
uniform vec3 uCam;
out vec2 vUv;
out float vTile;
out float vLight;
out float vDist;
void main() {
  vUv = aUv;
  vTile = aTile;
  vLight = aLight;
  vDist = length(aPos - uCam);
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const TERRAIN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in float vTile;
in float vLight;
in float vDist;
uniform sampler2D uAtlas;
uniform vec3 uFog;
uniform float uFogNear;
uniform float uFogFar;
uniform vec3 uSun;
out vec4 outColor;
void main() {
  float cols = ${ATLAS_COLS}.0;
  float rows = ${ATLAS_ROWS}.0;
  float tile = floor(vTile + 0.5);
  vec2 cell = vec2(mod(tile, cols), floor(tile / cols));
  vec2 uv = (cell + clamp(vUv, 0.001, 0.999)) / vec2(cols, rows);
  vec3 base = texture(uAtlas, uv).rgb;
  vec3 lit = base * vLight * uSun;
  float fog = smoothstep(uFogNear, uFogFar, vDist);
  outColor = vec4(mix(lit, uFog, fog), 1.0);
}`;

const SKY_VS = `#version 300 es
out vec2 vNdc;
void main() {
  vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vNdc = p;
  gl_Position = vec4(p, 0.9999, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform vec3 uTop;
uniform vec3 uBottom;
uniform vec3 uVoid;
uniform float uHorizon;
uniform vec2 uSunPos;
uniform float uTime;
out vec4 outColor;
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
void main() {
  float t = clamp((vNdc.y + 1.0) * 0.5, 0.0, 1.0);
  vec3 color = mix(uVoid, uBottom, smoothstep(0.0, uHorizon, t));
  color = mix(color, uTop, smoothstep(uHorizon, 1.0, t));
  // A soft sun and a sprinkle of stars, all from the fragment's own coordinates.
  float d = length((vNdc - uSunPos) * vec2(1.0, 1.7));
  color += vec3(1.0, 0.93, 0.75) * smoothstep(0.16, 0.0, d) * 0.35;
  color += vec3(1.0, 0.95, 0.82) * smoothstep(0.045, 0.0, d) * 0.55;
  vec2 grid = floor((vNdc * 0.5 + 0.5) * 220.0);
  float star = step(0.9975, hash(grid));
  float twinkle = 0.55 + 0.45 * sin(uTime * 2.0 + hash(grid + 3.0) * 6.28);
  color += vec3(0.85, 0.9, 1.0) * star * twinkle * smoothstep(0.42, 0.95, t) * 0.85;
  outColor = vec4(color, 1.0);
}`;

const LINE_VS = `#version 300 es
layout(location = 0) in vec3 aPos;
uniform mat4 uViewProj;
void main() {
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const LINE_FS = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 outColor;
void main() {
  outColor = uColor;
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('could not create a shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`shader failed: ${log}`);
  }
  return shader;
}

function program(gl, vsSource, fsSource) {
  const p = gl.createProgram();
  const vs = compile(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSource);
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  // The program keeps its own copy of the compiled code, so the shader objects can go now.
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error(`program failed: ${log}`);
  }
  return p;
}

// The 12 edges of a unit cube as 24 vertices: the outline around the targeted block.
const CUBE_EDGES = (() => {
  const corners = [
    [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1],
    [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1],
  ];
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const verts = [];
  for (const [a, b] of edges) verts.push(...corners[a], ...corners[b]);
  return new Float32Array(verts);
})();

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available in this browser');
    this.canvas = canvas;
    this.gl = gl;
    this.terrain = program(gl, TERRAIN_VS, TERRAIN_FS);
    this.sky = program(gl, SKY_VS, SKY_FS);
    this.lines = program(gl, LINE_VS, LINE_FS);
    this.terrainUniforms = {
      viewProj: gl.getUniformLocation(this.terrain, 'uViewProj'),
      cam: gl.getUniformLocation(this.terrain, 'uCam'),
      fog: gl.getUniformLocation(this.terrain, 'uFog'),
      fogNear: gl.getUniformLocation(this.terrain, 'uFogNear'),
      fogFar: gl.getUniformLocation(this.terrain, 'uFogFar'),
      sun: gl.getUniformLocation(this.terrain, 'uSun'),
      atlas: gl.getUniformLocation(this.terrain, 'uAtlas'),
    };
    this.skyUniforms = {
      top: gl.getUniformLocation(this.sky, 'uTop'),
      bottom: gl.getUniformLocation(this.sky, 'uBottom'),
      voidColor: gl.getUniformLocation(this.sky, 'uVoid'),
      horizon: gl.getUniformLocation(this.sky, 'uHorizon'),
      sunPos: gl.getUniformLocation(this.sky, 'uSunPos'),
      time: gl.getUniformLocation(this.sky, 'uTime'),
    };
    this.lineUniforms = {
      viewProj: gl.getUniformLocation(this.lines, 'uViewProj'),
      color: gl.getUniformLocation(this.lines, 'uColor'),
    };

    this.time = 0;
    this.atlas = this.uploadAtlas();
    this.lineBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, CUBE_EDGES, gl.STATIC_DRAW);
    this.emptyVao = gl.createVertexArray();

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    // Faces only appear where a block meets air, so nothing needs back-face culling.
    gl.disable(gl.CULL_FACE);
  }

  uploadAtlas() {
    const { gl } = this;
    const canvas = buildAtlasCanvas();
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    // Blocky pixels are the point: never smooth between texels.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  resize() {
    const { canvas, gl } = this;
    const dpr = Math.min(window.devicePixelRatio || 1, RENDER.maxPixelRatio);
    const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    return canvas.width / canvas.height;
  }

  beginFrame(viewProj, eye) {
    const { gl } = this;
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Sky first, with depth writes off so it never hides the terrain behind it.
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.sky);
    const sky = this.skyUniforms;
    gl.uniform3fv(sky.top, PALETTE.skyTop);
    gl.uniform3fv(sky.bottom, PALETTE.skyBottom);
    gl.uniform3fv(sky.voidColor, PALETTE.void);
    gl.uniform1f(sky.horizon, 0.52);
    gl.uniform2f(sky.sunPos, 0.46, 0.34);
    gl.uniform1f(sky.time, this.time);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);

    gl.useProgram(this.terrain);
    const t = this.terrainUniforms;
    gl.uniformMatrix4fv(t.viewProj, false, viewProj);
    gl.uniform3f(t.cam, eye.x, eye.y, eye.z);
    gl.uniform3fv(t.fog, PALETTE.fog);
    gl.uniform1f(t.fogNear, RENDER.fogNear);
    gl.uniform1f(t.fogFar, RENDER.fogFar);
    gl.uniform3fv(t.sun, PALETTE.sun);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.uniform1i(t.atlas, 0);
  }

  drawChunk(mesh) {
    if (!mesh || mesh.count === 0) return;
    this.gl.bindVertexArray(mesh.vao);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, mesh.count);
  }

  drawHighlight(block, viewProj) {
    if (!block) return;
    const { gl } = this;
    gl.useProgram(this.lines);
    gl.uniform4f(this.lineUniforms.color, 0.93, 1.0, 0.86, 0.75);
    gl.bindVertexArray(this.emptyVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    // A hair of padding stops the wireframe z-fighting the block's own faces.
    const pad = 0.004;
    const model = new Float32Array(16);
    model[0] = 1 + pad * 2;
    model[5] = 1 + pad * 2;
    model[10] = 1 + pad * 2;
    model[12] = block.x - pad;
    model[13] = block.y - pad;
    model[14] = block.z - pad;
    model[15] = 1;
    gl.uniformMatrix4fv(this.lineUniforms.viewProj, false, multiply(viewProj, model));
    gl.drawArrays(gl.LINES, 0, 24);
    gl.enable(gl.DEPTH_TEST);
  }
}
