import assert from "node:assert/strict";
import test from "node:test";
import { PlayerController } from "../src/player/PlayerController.ts";
import { worldLayout } from "../src/world/layout.ts";

const keys = (active = {}) => ({
  forward: false, backward: false, left: false, right: false, jump: false, crouch: false, ...active,
});
const flat = {
  spawn: { position: [0, 0, 0], yaw: 0, pitch: 0 },
  walkables: [{ id: "floor", center: [0, -.5, 0], size: [30, 1, 30] }],
  obstacles: [], landmarks: [], points: {}, fallY: -6.2,
};
function drive(c, seconds, active, fps = 60) {
  for (let i = 0; i < Math.round(seconds * fps); i++) c.update(1 / fps, keys(active));
  return c.snapshot();
}
const near = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

test("movement matches across FPS and diagonals are normalized", () => {
  const results = [30, 60, 144].map(fps => {
    const c = new PlayerController(flat);
    return drive(c, 2, { forward: true }, fps).feet[2];
  });
  near(results[0], results[1]);
  near(results[1], results[2]);
  const diag = drive(new PlayerController(flat), 2, { forward: true, right: true }).feet;
  near(Math.hypot(diag[0], diag[2]), -results[0]);
});

test("look changes direction and clamps pitch", () => {
  const c = new PlayerController(flat);
  c.look(190, 1000000);
  const start = c.snapshot();
  assert.ok(start.pitch > -Math.PI / 2 && start.pitch < -1.4);
  assert.ok(start.yaw < -.3);
  const last = drive(c, 1, { forward: true });
  assert.ok(last.feet[0] > .9 && last.feet[2] < -2);
});

test("jump has takeoff, gravity, and no repeated jumps while held", () => {
  const c = new PlayerController(flat);
  const rising = drive(c, .18, { jump: true });
  assert.ok(rising.feet[1] > .4 && rising.verticalVelocity > 0);
  const falling = drive(c, .30, { jump: true });
  assert.ok(falling.feet[1] > .1 && falling.verticalVelocity < 0);
  const landed = drive(c, .8, { jump: true });
  near(landed.feet[1], 0);
  assert.equal(landed.grounded, true);
});

test("real route: dry eastern bank, central three risers, table body blocks", () => {
  const c = new PlayerController(worldLayout);
  drive(c, 2.1, { right: true });
  const bank = drive(c, 6.34, { forward: true });
  assert.ok(bank.feet[0] > 5 && bank.feet[2] < -6.5);
  near(bank.feet[1], 0);
  drive(c, 2.06, { left: true });
  const landing = drive(c, 1.33, { forward: true });
  near(landing.feet[1], .48);
  assert.ok(landing.feet[2] < -9 && landing.feet[2] > -14);
  drive(c, 1.17, { left: true });
  const contact = drive(c, 4, { forward: true });
  near(contact.feet[1], .48);
  near(contact.feet[2], -14.125 + .24, .001);
  assert.equal(contact.grounded, true);
  const around = drive(c, 1.1, { right: true });
  assert.ok(around.feet[0] > 2);
  const rear = drive(c, 1.2, { forward: true });
  assert.ok(rear.feet[2] < -16.5);
});

test("poolbed is traversable both ways via its surrounding shelf", () => {
  const c = new PlayerController(worldLayout);
  const wet = drive(c, 3, { forward: true });
  near(wet.feet[1], -.34);
  const bank = drive(c, 3, { backward: true });
  near(bank.feet[1], 0);
  assert.ok(bank.feet[2] > 7);
});

test("wall blocks standing body and permits crouch only when there is room", () => {
  const c = new PlayerController({
    ...flat, obstacles: [{ id: "lintel", center: [0, 1.46, -3.2], size: [4, .66, 2] }],
  });
  const blocked = drive(c, 2, { forward: true });
  near(blocked.feet[2], -2.2 + .24, .001);
  const low = drive(c, 1.0, { forward: true, crouch: true });
  assert.ok(low.crouched && low.eye[1] < 1.11 && low.feet[2] < -3.2);
  const stillLow = drive(c, .16, {});
  assert.equal(stillLow.crouched, true);
  const exit = drive(c, 1.8, { forward: true });
  assert.ok(!exit.crouched && exit.eye[1] > 1.55 && exit.feet[2] < -4.45);
});

test("island cliff has no invisible fence; reset clears motion and restores safe feet", () => {
  const c = new PlayerController(worldLayout);
  const fallen = drive(c, 5, { right: true });
  assert.ok(fallen.feet[1] < worldLayout.fallY && fallen.verticalVelocity < 0);
  c.reset();
  assert.deepEqual(c.snapshot().feet, worldLayout.spawn.position);
  assert.equal(c.snapshot().grounded, true);
  near(c.snapshot().verticalVelocity, 0);
  assert.deepEqual(drive(c, 2, {}).feet, worldLayout.spawn.position);
});


test("solid entrance pillars block while the east through-route stays clear", () => {
  const input = {forward:true,backward:false,left:false,right:false,jump:false,crouch:false};
  function travel(x) {
    const layout = {...worldLayout,spawn:{position:[x,0,10.7],yaw:0,pitch:0}};
    const p = new PlayerController(layout);
    for(let i=0;i<120;i++) p.update(1/60,input);
    return p.snapshot().feet[2];
  }
  assert.ok(travel(-7.2)>7.99 && travel(-7.2)<8.26);
  assert.ok(travel(7.54)>7.99 && travel(7.54)<8.26);
  assert.ok(travel(6.3)<7.35);
});
