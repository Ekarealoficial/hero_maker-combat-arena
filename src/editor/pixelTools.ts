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
