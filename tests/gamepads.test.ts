import { expect, it } from 'vitest'
import { assignLocalPads, padMotion, setLocalPad } from '../src/gamepads'

it('dedica el único mando a J2 y asigna mandos distintos cuando hay dos', () => {
  expect(assignLocalPads([3], null)).toEqual([null, 3])
  expect(assignLocalPads([1, 3], null)).toEqual([1, 3])
})

it('respeta una elección explícita y libera un mando desconectado', () => {
  expect(assignLocalPads([1, 4], [9, 4])).toEqual([null, 4])
  expect(assignLocalPads([1], [null, null])).toEqual([null, null])
})

it('retira del otro lado un mando reasignado', () => {
  expect(setLocalPad([2, 5], 0, 5)).toEqual([5, null])
})

it('combina cruceta y stick con zona muerta', () => {
  const buttons = Array.from({ length: 16 }, (_, index) => ({ pressed: index === 12, touched: false, value: index === 12 ? 1 : 0 }))
  expect(padMotion({ axes: [-0.1, 0.2], buttons } as unknown as Gamepad)).toEqual({
    left: false, right: false, up: true, down: false,
  })
  expect(padMotion({ axes: [-0.7, 0.9], buttons: [] } as unknown as Gamepad)).toEqual({
    left: true, right: false, up: false, down: true,
  })
})
