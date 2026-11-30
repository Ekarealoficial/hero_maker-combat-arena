import { expect, test } from 'vitest'
import { floodFill, rasterLine, sheetCells } from '../src/editor/pixelTools'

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
