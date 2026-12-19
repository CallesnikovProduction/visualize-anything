import type { BoxSpec, PlayerInput, PlayerSnapshot, Vec3, WorldLayout } from "../core/contracts";

type Body = { x: number; y: number; z: number };
type Bounds = { loX: number; hiX: number; loY: number; hiY: number; loZ: number; hiZ: number };

const radius = 0.24;
const standingHeight = 1.72;
const crouchHeight = 1.06;
const standingEye = 1.65;
const crouchEye = 0.98;
const stepHeight = 0.23;
const stepTime = 1 / 120;
const gravity = 14;
const takeoff = 4.25;
// Fast traversal without a sprint mode. Rates are exponential (s⁻¹) so the
// short coast and directional response stay consistent across frame rates.
const pace = 4.45;
const groundDrive = 26;
const groundBrake = 24;
const airDrive = 11;
const stairCameraSettle = 17;
const crouchPace = 1.45;
const eps = 1e-6;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** Static geometry query. Only the gameplay layout, not render meshes, is authoritative. */
class CollisionField {
  private readonly boxes: readonly Bounds[];

  constructor(specs: readonly BoxSpec[]) {
    this.boxes = specs.map(({ center: [x, y, z], size: [w, h, d] }) => ({
      loX: x - w / 2, hiX: x + w / 2, loY: y - h / 2, hiY: y + h / 2,
      loZ: z - d / 2, hiZ: z + d / 2,
    }));
  }

  private covers(box: Bounds, x: number, z: number, r = radius): boolean {
    const dx = x - clamp(x, box.loX, box.hiX);
    const dz = z - clamp(z, box.loZ, box.hiZ);
    return dx * dx + dz * dz < r * r - eps;
  }

  fits(x: number, y: number, z: number, height: number): boolean {
    return !this.boxes.some(box => box.hiY > y + eps && box.loY < y + height - eps && this.covers(box, x, z));
  }

  floor(x: number, z: number, from: number, to: number): number | undefined {
    let hit: number | undefined;
    for (const box of this.boxes) {
      if (box.hiY > from + eps || box.hiY < to - eps || !this.covers(box, x, z)) continue;
      if (hit === undefined || box.hiY > hit) hit = box.hiY;
    }
    return hit;
  }

  // Finds a head contact along an upward sweep rather than correcting after penetration.
  ceiling(x: number, z: number, from: number, to: number): number | undefined {
    let hit: number | undefined;
    for (const box of this.boxes) {
      if (box.loY < from - eps || box.loY > to + eps || !this.covers(box, x, z)) continue;
      if (hit === undefined || box.loY < hit) hit = box.loY;
    }
    return hit;
  }

  step(x: number, y: number, z: number, height: number): number | undefined {
    let top: number | undefined;
    for (const box of this.boxes) {
      if (box.hiY <= y + eps || box.loY >= y + height - eps || !this.covers(box, x, z)) continue;
      if (box.hiY - y > stepHeight + eps) return;
      top = Math.max(top ?? y, box.hiY);
    }
    if (top !== undefined && this.fits(x, top, z, height)) return top;
  }
}

/** First-person kinematics; reusable without the DOM or Three.js. */
export class PlayerController {
  private readonly field: CollisionField;
  private readonly spawn: WorldLayout["spawn"];
  private feet: Body = { x: 0, y: 0, z: 0 };
  private yaw = 0;
  private pitch = 0;
  private speedX = 0;
  private speedZ = 0;
  private verticalVelocity = 0;
  private eyeOffset = standingEye;
  private stairCameraOffset = 0;
  private grounded = false;
  private crouched = false;
  private pressedJump = false;
  private pendingJump = false;
  private accumulator = 0;

  constructor(layout: WorldLayout) {
    const [x, y, z] = layout.spawn.position;
    this.spawn = { position: [x, y, z], yaw: layout.spawn.yaw, pitch: layout.spawn.pitch };
    this.field = new CollisionField([...layout.walkables, ...layout.obstacles]);
    this.reset();
  }

  look(dx: number, dy: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const sensitivity = 0.00215;
    this.yaw = Math.atan2(Math.sin(this.yaw - dx * sensitivity), Math.cos(this.yaw - dx * sensitivity));
    this.pitch = clamp(this.pitch - dy * sensitivity, -Math.PI / 2 + .025, Math.PI / 2 - .025);
  }

  reset(): void {
    const [x, y, z] = this.spawn.position;
    this.feet = { x, y, z };
    this.yaw = this.spawn.yaw;
    this.pitch = this.spawn.pitch;
    this.speedX = this.speedZ = this.verticalVelocity = this.accumulator = 0;
    this.eyeOffset = standingEye;
    this.stairCameraOffset = 0;
    this.grounded = this.field.floor(x, z, y + eps, y - .004) !== undefined;
    this.crouched = this.pressedJump = this.pendingJump = false;
  }

  snapshot(): PlayerSnapshot {
    const feet: Vec3 = [this.feet.x, this.feet.y, this.feet.z];
    const eye: Vec3 = [this.feet.x, this.feet.y + this.eyeOffset + this.stairCameraOffset, this.feet.z];
    return { feet, eye, yaw: this.yaw, pitch: this.pitch, grounded: this.grounded,
      crouched: this.crouched, verticalVelocity: this.verticalVelocity };
  }

  update(dt: number, input: PlayerInput): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    // Holding Space is intentionally not automatic bunny-hopping.
    this.pendingJump ||= input.jump && !this.pressedJump;
    this.pressedJump = input.jump;
    // Inactively suspended tabs must not wake by teleporting the player.
    this.accumulator += Math.min(dt, .25);
    while (this.accumulator + eps >= stepTime) {
      this.tick(input);
      this.accumulator -= stepTime;
    }
  }

  private moveAxis(key: "x" | "z", delta: number, height: number): void {
    if (Math.abs(delta) < eps) return;
    const feet = this.feet;
    const x = feet.x + (key === "x" ? delta : 0);
    const z = feet.z + (key === "z" ? delta : 0);
    if (this.field.fits(x, feet.y, z, height)) {
      feet[key] += delta;
      return;
    }
    const step = this.grounded ? this.field.step(x, feet.y, z, height) : undefined;
    if (step !== undefined) {
      feet[key] += delta;
      this.stairCameraOffset -= step - feet.y;
      feet.y = step;
      return;
    }
    // Move up to the contact within the substep, keeping the other axis free to slide.
    let a = 0, b = 1;
    for (let i = 0; i < 8; i++) {
      const m = (a + b) / 2;
      if (this.field.fits(feet.x + (key === "x" ? delta * m : 0), feet.y,
        feet.z + (key === "z" ? delta * m : 0), height)) a = m;
      else b = m;
    }
    feet[key] += delta * a;
    if (key === "x") this.speedX = 0;
    else this.speedZ = 0;
  }

  private tick(input: PlayerInput): void {
    const feet = this.feet;
    this.crouched = input.crouch || (this.crouched && !this.field.fits(feet.x, feet.y, feet.z, standingHeight));
    const height = this.crouched ? crouchHeight : standingHeight;

    const ahead = Number(input.forward) - Number(input.backward);
    const beside = Number(input.right) - Number(input.left);
    const norm = Math.max(1, Math.hypot(ahead, beside));
    const speed = (this.crouched ? crouchPace : pace) / norm;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const targetX = (c * beside - s * ahead) * speed;
    const targetZ = (-s * beside - c * ahead) * speed;
    const driving = ahead !== 0 || beside !== 0;
    const steeringRate = this.grounded ? driving ? groundDrive : groundBrake : airDrive;
    const response = 1 - Math.exp(-stepTime * steeringRate);
    this.speedX += (targetX - this.speedX) * response;
    this.speedZ += (targetZ - this.speedZ) * response;

    if (this.pendingJump && this.grounded && !this.crouched) {
      this.grounded = false;
      this.verticalVelocity = takeoff;
    }
    this.pendingJump = false;

    this.moveAxis("x", this.speedX * stepTime, height);
    this.moveAxis("z", this.speedZ * stepTime, height);

    const oldY = feet.y;
    this.verticalVelocity -= gravity * stepTime;
    const nextY = oldY + this.verticalVelocity * stepTime;
    this.grounded = false;
    if (nextY > oldY) {
      const ceiling = this.field.ceiling(feet.x, feet.z, oldY + height, nextY + height);
      feet.y = ceiling === undefined ? nextY : ceiling - height;
      if (ceiling !== undefined) this.verticalVelocity = 0;
    } else {
      const ground = this.field.floor(feet.x, feet.z, oldY, nextY);
      feet.y = ground ?? nextY;
      this.grounded = ground !== undefined;
      if (this.grounded) this.verticalVelocity = 0;
    }

    const eyeTarget = this.crouched ? crouchEye : standingEye;
    this.eyeOffset += (eyeTarget - this.eyeOffset) * (1 - Math.exp(-stepTime * 15));
    // Feet clear a stair immediately for collision, while the camera reaches
    // that new height without a hard cut. Gravity alone controls drops/jumps.
    this.stairCameraOffset *= Math.exp(-stepTime * stairCameraSettle);
    // Progressive crouch outside a passage; clamp to avoid sending eye through its lintel.
    const ceiling = this.field.ceiling(feet.x, feet.z, feet.y + height - .01, feet.y + this.eyeOffset + .035);
    if (ceiling !== undefined) this.eyeOffset = Math.min(this.eyeOffset, ceiling - feet.y - .035);
  }
}

