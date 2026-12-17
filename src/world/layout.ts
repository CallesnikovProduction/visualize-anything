import type { BoxSpec, LandmarkSpec, Vec3, Viewpoint, WorldLayout } from "../core/contracts";

const box = (id: string, x0: number, x1: number, z0: number, z1: number, top: number, bottom: number): BoxSpec => ({
  id, center: [(x0 + x1) / 2, (top + bottom) / 2, (z0 + z1) / 2],
  size: [x1 - x0, top - bottom, z1 - z0],
});

/** Span of open water for one north–south slice of the plaza. */
export interface PlazaSection {
  readonly z0: number;
  readonly z1: number;
  readonly west: number;
  readonly east: number;
}

/** Coordinate frame shared by the dry shoreline geometry, shallow water, and colliders. */
export const plazaSections: readonly PlazaSection[] = [
  { z0: -6.30, z1: -5.55, west: -2.55, east: 2.83 },
  { z0: -5.55, z1: -4.60, west: -3.14, east: 3.32 },
  { z0: -4.60, z1: -3.53, west: -4.08, east: 3.74 },
  { z0: -3.53, z1: -2.36, west: -4.93, east: 4.17 },
  { z0: -2.36, z1: -1.40, west: -5.53, east: 4.40 },
  { z0: -1.40, z1: -.14, west: -5.60, east: 3.72 },
  { z0: -.14, z1: .85, west: -5.36, east: 3.18 },
  { z0: .85, z1: 1.91, west: -4.91, east: 3.78 },
  { z0: 1.91, z1: 2.97, west: -4.39, east: 4.27 },
  { z0: 2.97, z1: 4.06, west: -4.67, east: 4.40 },
  { z0: 4.06, z1: 4.92, west: -4.20, east: 4.15 },
  { z0: 4.92, z1: 5.76, west: -3.61, east: 3.47 },
  { z0: 5.76, z1: 6.32, west: -2.97, east: 3.91 },
  { z0: 6.32, z1: 6.80, west: -2.60, east: 4.40 },
];

/** Transform the former north-facing-room coordinates into the west wing as one rigid unit. */
export const sanctuaryFrame = { offsetX: -2.05, offsetZ: 3.0, yaw: Math.PI / 2 } as const;
export function sanctuaryToWorld([x, y, z]: Vec3): Vec3 {
  return [z + sanctuaryFrame.offsetX, y, sanctuaryFrame.offsetZ - x];
}
function westWing(shape: BoxSpec): BoxSpec {
  const [w, h, d] = shape.size;
  return { ...shape, center: sanctuaryToWorld(shape.center), size: [d, h, w] };
}
function wingAnchor(anchor: LandmarkSpec): LandmarkSpec {
  const size = anchor.size;
  return { ...anchor, position: sanctuaryToWorld(anchor.position),
    yaw: (anchor.yaw ?? 0) + sanctuaryFrame.yaw,
    ...(size ? { size: [size[2], size[1], size[0]] } : {}) };
}
function wingView(view: Viewpoint): Viewpoint {
  return { ...view, position: sanctuaryToWorld(view.position), yaw: view.yaw + sanctuaryFrame.yaw };
}

const walkables: BoxSpec[] = [
  box("arrival", -8.9, 8.9, 6.8, 12.6, 0, -1.65),
  box("bank-west", -9.4, -5.6, -6.3, 6.8, 0, -1.7),
  box("bank-east", 4.4, 8.8, -6.3, 6.8, 0, -1.7),
  box("north-landing", -9.4, 8.8, -7.2, -6.3, 0, -1.70),
  // Shallow, non-lethal water with a narrow submerged step around all four sides.
  // Water height is decorative; feet collide with the lithic bed/shelves.
  box("pool-bed", -5.6, 4.4, -6.3, 6.8, -.34, -1.38),
  box("pool-shelf-west", -5.6, -5.00, -6.3, 6.8, -.17, -1.38),
  box("pool-shelf-east", 3.8, 4.4, -6.3, 6.8, -.17, -1.38),
  box("pool-shelf-north", -5.0, 3.8, -6.3, -5.70, -.17, -1.38),
  box("pool-shelf-south", -5.0, 3.8, 6.20, 6.8, -.17, -1.38),
  ...[
    box("sanctuary-step-1", -4.2, 4.2, -7.8, -7.2, .16, -.38),
    box("sanctuary-step-2", -4.2, 4.2, -8.4, -7.8, .32, -.38),
    box("sanctuary-step-3", -4.2, 4.2, -9.0, -8.4, .48, -.38),
    box("sanctuary", -7.4, 7.4, -21.5, -9.0, .48, -1.65),
    box("shrine-step-1", -2.4, 2.4, -19.03, -18.6, .64, .48),
    box("shrine-step-2", -2.4, 2.4, -19.46, -19.03, .80, .48),
    box("shrine-step-3", -2.4, 2.4, -20.90, -19.46, .96, .48),
  ].map(westWing),
  box("north-ruin-apron", -4.3, 4.3, -9.4, -7.2, 0, -1.64),
  // Walkable terraces own physical height, not the lighting/camera. Their
  // overlapping boundaries are deliberate: all outer shelves join a dry path.
  box("extension-east-promenade", 8.8, 12.3, -6.3, -2.8, 0, -1.70),
  box("extension-east-overlook", 8.8, 13.1, -2.8, 1.4, 0, -1.70),
  box("extension-east-garden", 8.8, 12.05, 1.4, 4.7, 0, -1.64),
  box("extension-east-return", 8.8, 11.3, 4.7, 6.8, 0, -1.54),
  box("extension-arrival-spur", 8.9, 11.3, 7.6, 11.1, 0, -1.58),
  box("extension-north-first", -5, 5, -11, -9.4, .16, -1.72),
  box("extension-north-second", -5, 4.65, -13.1, -11, .32, -1.69),
  box("extension-north-terrace", -4.55, 3.8, -14.8, -13.1, .48, -1.54),
  ...plazaSections.flatMap(({ z0, z1, west, east }, i) => {
    const shelf: BoxSpec[] = [];
    if (west > -5.599) shelf.push(box(`plaza-west-${i + 1}`, -5.6, west, z0, z1, 0, -.47));
    if (east < 4.399) shelf.push(box(`plaza-east-${i + 1}`, east, 4.4, z0, z1, 0, -.47));
    // Narrow shallow ledges follow the irregular dry edge; the open pool remains escapable.
    shelf.push(box(`plaza-ledge-west-${i + 1}`, west, west + .42, z0, z1, -.17, -.48));
    shelf.push(box(`plaza-ledge-east-${i + 1}`, east - .42, east, z0, z1, -.17, -.48));
    return shelf;
  }),
];

const obstacles: BoxSpec[] = [
  box("ancient-tree", -8.34, -7.06, 1.56, 2.84, 4.3, 0),
  // The two high, solid entry supports must match the visible masonry.
  box("arrival-pillar-west", -7.64, -6.76, 7.11, 7.99, 3.34, 0),
  box("arrival-pillar-east", 7.10, 7.98, 7.11, 7.99, 3.34, 0),
  box("hero-pillar-west", -3.63, -2.73, 6.64, 7.58, 4.80, 0),
  box("hero-ruin-east-front", 7.50, 8.40, -2.85, -1.95, 3.45, 0),
  box("hero-ruin-east-rear", 7.37, 8.27, -6.75, -5.85, 3.45, 0),
  // Keep the east bank route x≈6.3 clear. Portal stands on the northern landing.
  box("portal-foot-west", -3.07, -2.13, -7.12, -6.24, 4.0, 0),
  box("portal-foot-east", 2.13, 3.07, -7.12, -6.24, 4.0, 0),
  // Smaller piers of the rear cyan ruin: keeping its flanks x≈±3 navigable.
  box("extension-rear-pier-west", -1.31, -.67, -11.30, -10.73, 2.31, .16),
  box("extension-rear-pier-east", -.01, .63, -11.30, -10.73, 2.31, .16),
  box("extension-back-pier-west", -.77, -.14, -12.39, -11.82, 1.96, .32),
  box("extension-back-pier-east", 1.08, 1.70, -12.39, -11.82, 1.96, .32),
  ...[
    box("city-table", -1.70, 1.70, -16.475, -14.125, 1.54, .48),
    ...[-10.25, -14, -17.75, -20.5].flatMap((z, i) =>
    [-6, 6].map(x => box(`aisle-column-${x < 0 ? "west" : "east"}-${i + 1}`,
      x - .575, x + .575, z - .575, z + .575, 5.8, .48))),
    box("shrine-core", -.55, .55, -20.48, -19.55, 2.1, .96),
  ].map(westWing),
];

const landmarks: LandmarkSpec[] = [
  { id: "arrival", kind: "arrival", position: [0, 0, 10.7] },
  { id: "pool", kind: "water", position: [-.6, -.22, .25], size: [10, .18, 13.1] },
  { id: "canopy", kind: "tree", position: [-7.7, 0, 2.2], size: [9.9, 8.2, 8.3] },
  { id: "arcane-portal", kind: "portal", position: [0, 0, -6.68], size: [6.14, 5.2, .88] },
  ...([
    { id: "sanctuary", kind: "sanctuary", position: [0, .48, -15.25], size: [14.8, 6.6, 12.5] },
    { id: "city-table", kind: "city-table", position: [0, 1.54, -15.3], size: [3.4, 1.06, 2.35] },
    { id: "shrine-core", kind: "shrine", position: [0, .96, -20], size: [4.8, 2.1, 2.3] },
    { id: "architecture-reserve", kind: "reserved", position: [-4.38, .48, -18.1] },
    { id: "monitoring-reserve", kind: "reserved", position: [4.38, .48, -18.1] },
  ] satisfies LandmarkSpec[]).map(wingAnchor),
];

const points: Record<string, Viewpoint> = {
  arrival: { position: [0, 1.65, 10.7], yaw: 0, pitch: -.08 },
  water: { position: [5.03, 1.65, 4.16], yaw: .72, pitch: -.14 },
  ruins: { position: [6.02, 1.65, -2.75], yaw: .89, pitch: .09 },
  abyss: { position: [8.23, 1.65, 3.75], yaw: -1.31, pitch: -.19 },
  sanctuary: wingView({ position: [2.5, 2.13, -10.15], yaw: .34, pitch: .045 }),
  city: wingView({ position: [0, 2.13, -11.85], yaw: 0, pitch: -.03 }),
  "west-route": { position: [-6.6, 1.65, 5.15], yaw: 1.35, pitch: -.071 },
  "north-terrace": { position: [3.3, 1.97, -12.6], yaw: Math.PI + .24, pitch: -.09 },
  "east-overlook": { position: [11.25, 1.65, -.54], yaw: 1.27, pitch: -.10 },
};

export const worldLayout: WorldLayout = {
  spawn: { position: [0, 0, 10.7], yaw: 0, pitch: -.08 },
  walkables, obstacles, landmarks, points, fallY: -6.2,
};

