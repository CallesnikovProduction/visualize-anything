import assert from "node:assert/strict";
import test from "node:test";
import { PlayerController } from "../src/player/PlayerController.ts";
import { plazaSections, sanctuaryToWorld, worldLayout } from "../src/world/layout.ts";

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

// Geometry regressions follow the same in-world coordinates regardless of pace.
// Use small input steps and a firm cap so a blocked route cannot wait forever.
function driveTo(c, key, axis, target, sign, inspect = () => {}) {
  for (let i = 0; i < 120 * 9; i++) {
    c.update(1 / 120, keys({ [key]: true }));
    const pose = c.snapshot();
    inspect(pose);
    if ((pose.feet[axis] - target) * sign >= 0) return pose;
  }
  assert.fail(`Cannot reach ${target} on axis ${axis} using ${key}: ${c.snapshot().feet}`);
}

test("quick ground glide has progressive entry, bounded coast and precision crouch", () => {
  const c = new PlayerController(flat);
  const launch = -drive(c, .1, { forward: true }, 120).feet[2];
  assert.ok(launch > .22 && launch < .39, "accelerates without an instant jump to top speed");
  const travel = -drive(c, .9, { forward: true }, 120).feet[2];
  assert.ok(travel > 4.20 && travel < 4.45, "moves briskly on a one-second flat run");
  const brake = -drive(c, .30, {}, 120).feet[2] - travel;
  assert.ok(brake > .13 && brake < .23, "brief coast settles before overshooting narrow paths");
  const still = -drive(c, .30, {}, 120).feet[2] - travel - brake;
  assert.ok(still >= 0 && still < .002, "stops without residual drifting");
  const crouch = -drive(new PlayerController(flat), 1, { forward: true, crouch: true }).feet[2];
  assert.ok(crouch > 1.3 && crouch < 1.5, "keeps slow precision movement while crouched");
});

test("camera floats over a stair without removing solid footing or downhill gravity", () => {
  const c = new PlayerController({
    ...flat, walkables: [...flat.walkables,{id:"low step",center:[0,.07,-1.7],size:[3,.14,1]}],
  });
  let last = c.snapshot(), stepped=false, fell=false, landed=false;
  for(let i=0;i<150;i++) {
    c.update(1/120,keys({forward:true}));
    const pose=c.snapshot();
    if(pose.feet[1]>last.feet[1]+.1) {
      stepped=true;
      near(pose.feet[1],.14);
      assert.ok(pose.eye[1]-last.eye[1]<.03 && pose.grounded);
    }
    if(stepped&&pose.verticalVelocity<0) fell=true;
    if(fell&&pose.grounded&&pose.feet[1]===0) landed=true;
    last=pose;
  }
  assert.ok(stepped&&fell&&landed);
  assert.ok(Math.abs(last.eye[1]-1.65)<.002);
});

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

test("real route: left from spawn, dry western approach, all three risers, and a blocked table front", () => {
  const c = new PlayerController(worldLayout);
  const turn = driveTo(c, "left", 0, -6.305, -1);
  assert.ok(turn.feet[0] < -6.3 && turn.feet[0] > -6.55);
  const bank = driveTo(c, "forward", 2, 3.39, -1);
  assert.ok(bank.feet[2] > 3.20 && bank.feet[2] < 3.42);
  near(bank.feet[1], 0);

  const stepTops = new Set();
  for (let i = 0; i < 4.2 * 60; i++) {
    c.update(1 / 60, keys({ left: true }));
    const pose = c.snapshot();
    if (pose.grounded) stepTops.add(pose.feet[1].toFixed(2));
    assert.ok(pose.feet[1] > -.03, "the western route should keep the player's feet dry");
  }
  assert.deepEqual([...stepTops], ["0.00", "0.16", "0.32", "0.48"]);
  const contact = c.snapshot();
  near(contact.feet[1], .48);
  near(contact.feet[0], -16.175 + .24, .001);
  assert.equal(contact.grounded, true);

  const around = driveTo(c, "forward", 2, .91, -1);
  assert.ok(around.feet[2] < 1.05);
  const rear = driveTo(c, "left", 0, -20.10, -1);
  assert.ok(rear.feet[0] < -19.5);
  near(rear.feet[1], .48);
});

test("the north cyan ruin remains an accessible overlook, not a duplicate temple", () => {
  const c = new PlayerController(worldLayout);
  driveTo(c, "right", 0, 5.78, 1);
  const bank = driveTo(c, "forward", 2, -6.84, -1);
  assert.ok(bank.feet[0] > 5 && bank.feet[2] < -6.5);
  near(bank.feet[1], 0);
  driveTo(c, "left", 0, 3.35, -1);
  const apron = driveTo(c, "forward", 2, -8.60, -1);
  near(apron.feet[1], 0);
  assert.ok(apron.feet[2] < -8.5);
  assert.equal(worldLayout.landmarks.filter(o => o.kind === "city-table").length, 1);
});

test("city landmarks and camera points rotate with the physical table", () => {
  const expected = [-17.35, 1.54, 3];
  const table = worldLayout.landmarks.find(o => o.id === "city-table");
  assert.deepEqual(table.position, sanctuaryToWorld([0, 1.54, -15.3]));
  expected.forEach((v, i) => near(table.position[i], v));
  assert.deepEqual(table.size, [2.35, 1.06, 3.4]);
  assert.equal(table.yaw, Math.PI / 2);
  const camera = worldLayout.points.city;
  assert.ok(camera.position[0] > table.position[0] && camera.position[2] === table.position[2]);
  const box = worldLayout.obstacles.find(o => o.id === "city-table");
  near(box.center[0], table.position[0]);
  near(box.center[2], table.position[2]);
  near(box.center[1] + box.size[1] / 2, table.position[1]);
});

test("water silhouette is contiguous but not rectangular and joins the dry collision shore", () => {
  const shelves = worldLayout.walkables.filter(o => /^plaza-(west|east)-/.test(o.id));
  assert.ok(new Set(plazaSections.map(s => s.west)).size > 8);
  assert.ok(new Set(plazaSections.map(s => s.east)).size > 8);
  near(plazaSections[0].z0, -6.3);
  near(plazaSections.at(-1).z1, 6.8);
  for (const [i, section] of plazaSections.entries()) {
    if (i) near(section.z0, plazaSections[i - 1].z1);
    assert.ok(section.west >= -5.6 && section.east <= 4.4 && section.east > section.west + 5);
    const z = (section.z0 + section.z1) / 2;
    const west = shelves.find(o => o.id === `plaza-west-${i + 1}`);
    const east = shelves.find(o => o.id === `plaza-east-${i + 1}`);
    if (west) {
      near(west.center[0] + west.size[0] / 2, section.west);
      near(west.center[2], z);
    }
    if (east) {
      near(east.center[0] - east.size[0] / 2, section.east);
      near(east.center[2], z);
    }
  }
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
  const fallen = drive(c, 5.65, { right: true });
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
  assert.ok(travel(-3.18)>7.58 && travel(-3.18)<7.85);
});

test("east outer lookout joins the old bank, is solid and walks back towards the main shore", () => {
  const c = new PlayerController({...worldLayout, spawn:{position:[6.3,0,0],yaw:0,pitch:0}});
  const outer = driveTo(c, "right", 0, 11.30, 1);
  assert.ok(outer.feet[0] > 11.28 && outer.feet[0] < 12.5);
  near(outer.feet[1],0);
  const crescent = driveTo(c, "backward", 2, 3.32, 1);
  assert.ok(crescent.feet[0] > 11 && crescent.feet[2] > 3 && crescent.feet[2] < 4.7);
  near(crescent.feet[1],0);
  const inner = driveTo(c, "left", 0, 7.12, -1);
  assert.ok(inner.feet[0] < 7.21);
  near(inner.feet[1],0);
});

test("rear cyan court has three accessible tiers without moving or duplicating the portal", () => {
  const c = new PlayerController({...worldLayout,spawn:{position:[3.05,0,-8.6],yaw:0,pitch:0}});
  const levels=new Set();
  for(let frame=0;frame<105;frame++){
    c.update(1/60,keys({forward:true}));
    const pose=c.snapshot();
    if(pose.grounded)levels.add(pose.feet[1].toFixed(2));
  }
  assert.deepEqual([...levels], ["0.00","0.16","0.32","0.48"]);
  assert.ok(c.snapshot().feet[2] < -13.2);
  assert.deepEqual(worldLayout.landmarks.filter(o=>o.kind==="portal").map(o=>o.position), [[0,0,-6.68]]);
  assert.equal(worldLayout.landmarks.filter(o=>o.kind==="city-table").length,1);
});

test("expanded dry footprint is measured as a projected union", () => {
  const dry = worldLayout.walkables.filter(b=>b.center[1]+b.size[1]/2 >= -1e-8);
  function area(boxes) {
    const bounds=boxes.map(({center:[x,y,z],size:[w,h,d]})=>[x-w/2,x+w/2,z-d/2,z+d/2]);
    const xs=[...new Set(bounds.flatMap(p=>p.slice(0,2)))].sort((a,b)=>a-b);
    const zs=[...new Set(bounds.flatMap(p=>p.slice(2,4)))].sort((a,b)=>a-b);
    let total=0;
    for(let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++){
      const x=(xs[i+1]+xs[i])/2,z=(zs[j+1]+zs[j])/2;
      if(bounds.some(([a,b,c,d])=>x>=a&&x<=b&&z>=c&&z<=d))total+=(xs[i+1]-xs[i])*(zs[j+1]-zs[j]);
    }
    return total;
  }
  const before=area(dry.filter(b=>!b.id.startsWith("extension-"))),after=area(dry);
  near(before,468.3459,.025);
  near(after-before,105.145,.025);
  assert.ok(after/before>1.21&&after/before<1.24);
});
