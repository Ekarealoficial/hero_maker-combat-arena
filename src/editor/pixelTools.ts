export type Point = { x: number; y: number }
export type PixelRect = Point & { w: number; h: number }
export type Rgba = readonly [number, number, number, number]

export function rasterLine(start: Point, end: Point, plot: (x: number, y: number) => void) {
  let { x, y } = start
  const dx = Math.abs(end.x - x)
  const dy = -Math.abs(end.y - y)
  const stepX = x < end.x ? 1 : -1
  const stepY = y < end.y ? 1 : -1
  let error = dx + dy
  while (true) {
    plot(x, y)
    if (x === end.x && y === end.y) return
    const doubled = 2 * error
    if (doubled >= dy) {
      error += dy
      x += stepX
    }
    if (doubled <= dx) {
      error += dx
      y += stepY
    }
  }
}

export function floodFill(pixels: Uint8ClampedArray, width: number, height: number, start: Point, color: Rgba) {
  const startIndex = start.y * width + start.x
  const target = pixels.slice(startIndex * 4, startIndex * 4 + 4)
  const matches = (index: number) => target.every((channel, offset) => channel === pixels[index * 4 + offset])
  if (target.every((channel, offset) => channel === color[offset])) return false

  const pending: number[] = []
  const visit = (index: number) => {
    if (matches(index)) {
      pixels.set(color, index * 4)
      pending.push(index)
    }
  }
  visit(startIndex)
  while (pending.length) {
    const current = pending.pop()!
    const column = current % width
    if (column > 0) visit(current - 1)
    if (column < width - 1) visit(current + 1)
    if (current >= width) visit(current - width)
    if (current < (height - 1) * width) visit(current + width)
  }
  return true
}

export function rectFromPoints(first: Point, last: Point): PixelRect {
  return {
    x: Math.min(first.x, last.x), y: Math.min(first.y, last.y),
    w: Math.abs(first.x - last.x) + 1, h: Math.abs(first.y - last.y) + 1,
  }
}

export function sheetCells(imageWidth: number, imageHeight: number, width: number, height: number, limit: number) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error('Las celdas deben tener un ancho y alto válidos.')
  }
  const columns = Math.floor(imageWidth / width)
  const rows = Math.floor(imageHeight / height)
  if (columns < 1 || rows < 1) throw new Error('La imagen es más pequeña que una celda.')
  if (columns * rows > limit) throw new Error(`La hoja tiene más de ${limit} fotogramas.`)
  return Array.from({ length: columns * rows }, (_, index) => ({
    x: (index % columns) * width, y: Math.floor(index / columns) * height,
  }))
}

export type BrushTip = 'square' | 'round'
export type Symmetry = 'none' | 'x' | 'y' | 'xy'

export function rasterBrush(point: Point, size: number, tip: BrushTip, plot: (x: number, y: number) => void) {
  const edge = Math.floor((size - 1) / 2)
  const radius = size / 2
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (tip === 'round' && (x + .5 - radius) ** 2 + (y + .5 - radius) ** 2 > radius ** 2) continue
      plot(point.x + x - edge, point.y + y - edge)
    }
  }
}

export function mirrorPoints(x: number, y: number, width: number, height: number, symmetry: Symmetry): [number, number][] {
  const mx = width - 1 - x
  const my = height - 1 - y
  const horizontal = (symmetry === 'x' || symmetry === 'xy') && x !== mx
  const vertical = (symmetry === 'y' || symmetry === 'xy') && y !== my
  const points: [number, number][] = [[x, y]]
  if (horizontal) points.push([mx, y])
  if (vertical) points.push([x, my])
  if (horizontal && vertical) points.push([mx, my])
  return points
}

export function rasterShape(area: PixelRect, type: 'rect' | 'ellipse', filled: boolean, plot: (x: number, y: number) => void) {
  const { x, y, w, h } = area
  if (type === 'rect' && !filled) {
    for (let column = x; column < x + w; column++) {
      plot(column, y)
      if (h > 1) plot(column, y + h - 1)
    }
    for (let row = y + 1; row < y + h - 1; row++) {
      plot(x, row)
      if (w > 1) plot(x + w - 1, row)
    }
    return
  }

  const insideEllipse = (column: number, row: number) => (2 * (column + .5) / w - 1) ** 2 + (2 * (row + .5) / h - 1) ** 2 <= 1
  for (let row = 0; row < h; row++) {
    for (let column = 0; column < w; column++) {
      if (type === 'ellipse') {
        if (!insideEllipse(column, row)) continue
        if (!filled && insideEllipse(column - 1, row) && insideEllipse(column + 1, row) && insideEllipse(column, row - 1) && insideEllipse(column, row + 1)) continue
      }
      plot(x + column, y + row)
    }
  }
}

export function replaceColor(pixels: Uint8ClampedArray, pixelIndex: number, color: Rgba) {
  const target = pixels.slice(pixelIndex * 4, pixelIndex * 4 + 4)
  if (target.every((channel, index) => channel === color[index])) return false
  for (let offset = 0; offset < pixels.length; offset += 4) {
    if (target.every((channel, index) => channel === pixels[offset + index])) pixels.set(color, offset)
  }
  return true
}

const ditherMatrix = [0, 2, 3, 1]
export function ditherAt(x: number, y: number, density: number) {
  return ditherMatrix[(y & 1) * 2 + (x & 1)] * 25 < density
}
