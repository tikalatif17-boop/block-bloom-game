// The player: a box that walks, jumps and falls through a world of blocks, with swept axis-by-axis
// collision, fall damage on landing and the camera eye the renderer looks through.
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

  // Move along one axis, then push out of any block the box now overlaps.
  moveAxis(axis, amount) {
    if (amount === 0) return;
    this.pos[axis] += amount;
    const r = PLAYER.radius;
    const cells = this.blocksOverlapping();
    if (cells.length === 0) return;
    for (const cell of cells) {
      if (axis === 'y') {
        if (amount > 0) {
          this.pos.y = Math.min(this.pos.y, cell.y - PLAYER.height - 0.001);
          this.vel.y = 0;
        } else {
          this.pos.y = Math.max(this.pos.y, cell.y + 1);
          this.vel.y = 0;
          this.onGround = true;
        }
      } else if (axis === 'x') {
        if (amount > 0) this.pos.x = Math.min(this.pos.x, cell.x - r - 0.001);
        else this.pos.x = Math.max(this.pos.x, cell.x + 1 + r + 0.001);
        this.vel.x = 0;
      } else {
        if (amount > 0) this.pos.z = Math.min(this.pos.z, cell.z - r - 0.001);
        else this.pos.z = Math.max(this.pos.z, cell.z + 1 + r + 0.001);
        this.vel.z = 0;
      }
    }
  }

  // input: { forward, strafe, jump, sprint } in the range -1..1 for the axes.
  update(dt, input = {}) {
    const speed = input.sprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    // Forward is where the camera looks, flattened onto the ground plane.
    let wishX = sin * input.forward + cos * input.strafe;
    let wishZ = -cos * input.forward + sin * input.strafe;
    const len = Math.hypot(wishX, wishZ);
    if (len > 1) {
      wishX /= len;
      wishZ /= len;
    }
    const accel = this.onGround ? 42 : 14;
    this.vel.x += (wishX * speed - this.vel.x) * Math.min(1, accel * dt);
    this.vel.z += (wishZ * speed - this.vel.z) * Math.min(1, accel * dt);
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
    this.pitch -= dy * sensitivity;
    this.pitch = Math.max(-LOOK.pitchLimit, Math.min(LOOK.pitchLimit, this.pitch));
  }
}
