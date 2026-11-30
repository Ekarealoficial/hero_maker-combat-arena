import { expect, test } from 'vitest'
import { ditherAt, floodFill, mirrorPoints, rasterBrush, rasterLine, rasterShape, replaceColor, sheetCells } from '../src/editor/pixelTools'

test('un trazo rápido visita todos los píxeles entre eventos de puntero', () => {
  const visited: number[][] = []
  rasterLine({ x: 5, y: 1 }, { x: 1, y: 3 }, (x, y) => visited.push([x, y]))
  expect(visited).toEqual([[5, 1], [4, 2], [3, 2], [2, 3], [1, 3]])
})

test('el bote rellena solo la región conectada del mismo color y opacidad', () => {
  const transparent = [0, 0, 0, 0]
  const border = [0, 0, 0, 255]
  const red = [255, 0, 0, 255] as const
  const rgba = new Uint8ClampedArray([
    ...transparent, ...border, ...transparent,
    ...transparent, ...border, ...transparent,
  ])
  expect(floodFill(rgba, 3, 2, { x: 0, y: 0 }, red)).toBe(true)
  expect([...rgba]).toEqual([...red, ...border, ...transparent, ...red, ...border, ...transparent])
  expect(floodFill(rgba, 3, 2, { x: 0, y: 0 }, red)).toBe(false)
})

test('una hoja recorta las celdas completas en orden de reproducción', () => {
  expect(sheetCells(65, 33, 32, 16, 100)).toEqual([
    { x: 0, y: 0 }, { x: 32, y: 0 }, { x: 0, y: 16 }, { x: 32, y: 16 },
  ])
  expect(() => sheetCells(64, 32, 32, 16, 3)).toThrow(/3/)
  expect(() => sheetCells(10, 10, 32, 16, 100)).toThrow()
})

test('un pincel redondo grande deja libres las esquinas y el espejo cubre los dos ejes', () => {
  const dab: number[][] = []
  rasterBrush({ x: 3, y: 3 }, 5, 'round', (x, y) => dab.push([x, y]))
  expect(dab).toHaveLength(21)
  expect(dab).not.toContainEqual([1, 1])
  expect(dab).toContainEqual([3, 1])
  expect(mirrorPoints(1, 2, 8, 7, 'xy')).toEqual([[1, 2], [6, 2], [1, 4], [6, 4]])
  expect(mirrorPoints(3, 3, 7, 7, 'xy')).toEqual([[3, 3]])
})

test('las figuras rellenas incluyen su centro y las elipses conservan las esquinas vacías', () => {
  const area = { x: 0, y: 0, w: 5, h: 5 }
  const sample = (shape: 'rect' | 'ellipse', fill: boolean) => {
    const positions: string[] = []
    rasterShape(area, shape, fill, (x, y) => positions.push(`${x},${y}`))
    return positions
  }
  expect(sample('rect', false)).toHaveLength(16)
  expect(sample('rect', true)).toHaveLength(25)
  expect(sample('ellipse', true)).toContain('2,2')
  expect(sample('ellipse', true)).not.toContain('0,0')
  expect(sample('ellipse', false)).not.toContain('2,2')
})

test('el reemplazo de color incluye coincidencias separadas y respeta el canal alfa', () => {
  const red = [210, 0, 0, 255] as const
  const translucent = [210, 0, 0, 128] as const
  const green = [0, 170, 0, 255] as const
  const pixels = new Uint8ClampedArray([...red, ...translucent, ...red])
  expect(replaceColor(pixels, 0, green)).toBe(true)
  expect([...pixels]).toEqual([...green, ...translucent, ...green])
  expect(replaceColor(pixels, 0, green)).toBe(false)
})

test('la trama al 50% pinta dos celdas diagonales en cada bloque de dos por dos', () => {
  expect([[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => ditherAt(x, y, 50))).toEqual([true, false, false, true])
  expect(ditherAt(8, 9, 50)).toBe(false)
})
