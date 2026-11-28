// The gardener: an axis-aligned box that walks, jumps and falls through the voxel grid. Movement is
// swept one axis at a time and any overlap pushes the box back out; landings after a long drop cost
// health, and the eye position is what the camera looks through.
import { PLAYER, WORLD, RULES, LOOK } from './config.js';
import { isSolid } from './blocks.js';

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = { x: 0, y: 0, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = -0.12;
    this.onGround = false;
    this.health = RULES.maxHealth;
    this.highestY = 0;
    this.wasAirborne = false;
    this.reset();
  }

  reset() {
    const spawn = this.world.spawn;
    this.pos = { x: spawn.x, y: spawn.y, z: spawn.z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = Math.PI * 0.25;
    this.pitch = -0.1;
    this.health = RULES.maxHealth;
    this.onGround = false;
    this.highestY = this.pos.y;
    this.wasAirborne = false;
  }

  eye() {
    return { x: this.pos.x, y: this.pos.y + PLAYER.eyeHeight, z: this.pos.z };
  }

  // Every solid cell the player's box currently overlaps. The box is small, so this stays cheap.
  blocksOverlapping() {
    const r = PLAYER.radius;
    const minX = Math.floor(this.pos.x - r);
    const maxX = Math.floor(this.pos.x + r);
    const minY = Math.floor(this.pos.y);
    const maxY = Math.floor(this.pos.y + PLAYER.height);
    const minZ = Math.floor(this.pos.z - r);
    const maxZ = Math.floor(this.pos.z + r);
    const cells = [];
    for (let y = minY; y <= maxY; y += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          if (isSolid(this.world.get(x, y, z))) cells.push({ x, y, z });
        }
      }
    }
    return cells;
  }

  // Move on one axis, then resolve each block the box has entered.
  moveAxis(axis, amount) {
    if (amount === 0) return;
    this.pos[axis] += amount;
    const cells = this.blocksOverlapping();
    if (cells.length === 0) return;
    const r = PLAYER.radius;
    for (const cell of cells) {
      if (axis === 'y') {
        if (amount > 0) {
          this.pos.y = Math.min(this.pos.y, cell.y - PLAYER.height - 0.001);
        } else {
          this.pos.y = Math.max(this.pos.y, cell.y + 1);
          this.onGround = true;
        }
        this.vel.y = 0;
      } else if (axis === 'x') {
        this.pos.x = amount > 0
          ? Math.min(this.pos.x, cell.x - r - 0.001)
          : Math.max(this.pos.x, cell.x + 1 + r + 0.001);
        this.vel.x = 0;
      } else {
        this.pos.z = amount > 0
          ? Math.min(this.pos.z, cell.z - r - 0.001)
          : Math.max(this.pos.z, cell.z + 1 + r + 0.001);
        this.vel.z = 0;
      }
    }
  }

  // input: { forward, strafe, jump, sprint }, with the axes in -1..1.
  update(dt, input = {}) {
    const speed = input.sprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    // Forward is the camera's look direction flattened onto the ground plane.
    let wishX = sin * input.forward + cos * input.strafe;
    let wishZ = -cos * input.forward + sin * input.strafe;
    const len = Math.hypot(wishX, wishZ);
    if (len > 1) {
      wishX /= len;
      wishZ /= len;
    }
    const grip = Math.min(1, (this.onGround ? 42 : 14) * dt);
    this.vel.x += (wishX * speed - this.vel.x) * grip;
    this.vel.z += (wishZ * speed - this.vel.z) * grip;
    this.vel.y -= PLAYER.gravity * dt;
    if (input.jump && this.onGround) {
      this.vel.y = PLAYER.jumpSpeed;
      this.onGround = false;
    }

    this.onGround = false;
    this.moveAxis('x', this.vel.x * dt);
    this.moveAxis('z', this.vel.z * dt);
    this.moveAxis('y', this.vel.y * dt);

    // Fall tracking: remember the highest point so a landing can be priced.
    if (!this.onGround) {
      this.highestY = Math.max(this.highestY, this.pos.y);
      this.wasAirborne = true;
    } else if (this.wasAirborne) {
      const fall = this.highestY - this.pos.y;
      this.wasAirborne = false;
      this.highestY = this.pos.y;
      if (fall > RULES.fallDamageAfter) {
        const damage = Math.round((fall - RULES.fallDamageAfter) * RULES.fallDamagePerBlock);
        if (damage > 0) {
          this.hurt(damage);
          return 'fall';
        }
      }
    }
    return null;
  }

  hurt(amount) {
    this.health = Math.max(0, this.health - Math.max(0, amount));
    return this.health;
  }

  isInVoid() {
    return this.pos.y < WORLD.seaOfVoid;
  }

  look(dx, dy, sensitivity = LOOK.sensitivity) {
    this.yaw -= dx * sensitivity;
    this.pitch = Math.max(-LOOK.pitchLimit, Math.min(LOOK.pitchLimit, this.pitch - dy * sensitivity));
  }
}
