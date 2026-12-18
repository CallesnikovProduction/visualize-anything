import type { MapPoint, MapProjection } from './contracts'

/** Compass bearing in degrees clockwise from world north (negative Z). */
export function mapHeading(yaw: number): number {
  return ((-yaw * 180 / Math.PI % 360) + 360) % 360
}

/** Project world X/Z onto the canvas. A positive Three yaw rotates the map clockwise. */
export function projectWorld([x, z]: MapPoint, view: MapProjection): MapPoint {
  const dx = (x - view.center[0]) * view.pixelsPerMeter
  const dz = (z - view.center[1]) * view.pixelsPerMeter
  const c = Math.cos(view.angle), s = Math.sin(view.angle)
  return [view.origin[0] + dx * c - dz * s, view.origin[1] + dx * s + dz * c]
}

/** Inverse of projectWorld, including when the map follows a turn of the player. */
export function unprojectMap([px, py]: MapPoint, view: MapProjection): MapPoint {
  const dx = (px - view.origin[0]) / view.pixelsPerMeter
  const dy = (py - view.origin[1]) / view.pixelsPerMeter
  const c = Math.cos(view.angle), s = Math.sin(view.angle)
  return [view.center[0] + dx * c + dy * s, view.center[1] - dx * s + dy * c]
}

/** Clamp an off-screen world point to the round map edge, retaining its direction. */
export function projectWithin(position: MapPoint, view: MapProjection, radius: number): { point: MapPoint; outside: boolean } {
  const point = projectWorld(position, view)
  const dx = point[0] - view.origin[0], dy = point[1] - view.origin[1]
  const distance = Math.hypot(dx, dy)
  const edge = Math.max(0, radius)
  if (distance <= edge) return { point, outside: false }
  const ratio = edge / distance
  return { point: [view.origin[0] + dx * ratio, view.origin[1] + dy * ratio], outside: true }
}
