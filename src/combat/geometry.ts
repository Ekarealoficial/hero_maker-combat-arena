import type { Box, Fighter } from '../model'

export const STAGE_WIDTH = 960
export const STAGE_HEIGHT = 460
export const FLOOR = 368
export const STAGE_EDGE = 30

export type Pose = { x: number; y: number; width: number; height: number; scale: number; facing: number }
type Bounds = Pick<Box, 'x' | 'y' | 'w' | 'h' | 'shape'>

export const spriteScale = (fighter: Fighter) => 148 * fighter.stats.size / fighter.height

export function placeBox(box: Box, pose: Pose): Box {
  const localX = pose.facing < 0 ? pose.width / 2 - box.x - box.w : box.x - pose.width / 2
  return {
    ...box,
    x: pose.x + localX * pose.scale,
    y: pose.y + (box.y - pose.height) * pose.scale,
    w: box.w * pose.scale,
    h: box.h * pose.scale,
  }
}

const nearest = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function ellipseRect(ellipse: Bounds, rect: Bounds): boolean {
  const x = ellipse.x + ellipse.w / 2
  const y = ellipse.y + ellipse.h / 2
  const dx = (x - nearest(x, rect.x, rect.x + rect.w)) / (ellipse.w / 2)
  const dy = (y - nearest(y, rect.y, rect.y + rect.h)) / (ellipse.h / 2)
  return dx * dx + dy * dy < 1
}

function ellipseEllipse(first: Bounds, second: Bounds): boolean {
  // Scale the second ellipse to a unit circle, then find the first ellipse's nearest point.
  const radiusX = first.w / second.w
  const radiusY = first.h / second.h
  const x = Math.abs((first.x + first.w / 2 - second.x - second.w / 2) / (second.w / 2))
  const y = Math.abs((first.y + first.h / 2 - second.y - second.h / 2) / (second.h / 2))
  if ((x / radiusX) ** 2 + (y / radiusY) ** 2 <= 1) return true

  const squareX = radiusX ** 2
  const squareY = radiusY ** 2
  let low = 0
  let high = Math.hypot(radiusX * x, radiusY * y)
  for (let index = 0; index < 28; index += 1) {
    const middle = (low + high) / 2
    const distance = (radiusX * x / (squareX + middle)) ** 2 + (radiusY * y / (squareY + middle)) ** 2
    if (distance > 1) low = middle
    else high = middle
  }
  const parameter = (low + high) / 2
  const distance = (parameter * x / (squareX + parameter)) ** 2 + (parameter * y / (squareY + parameter)) ** 2
  return distance < 1 - 1e-8
}

export function overlaps(first: Bounds, second: Bounds): boolean {
  if (first.w <= 0 || first.h <= 0 || second.w <= 0 || second.h <= 0) return false
  if (first.x >= second.x + second.w || second.x >= first.x + first.w || first.y >= second.y + second.h || second.y >= first.y + first.h) return false
  if (first.shape === 'ellipse') return second.shape === 'ellipse' ? ellipseEllipse(first, second) : ellipseRect(first, second)
  return second.shape === 'ellipse' ? ellipseRect(second, first) : true
}
