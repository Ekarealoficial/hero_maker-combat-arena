import { describe, expect, it } from 'vitest'
import { frameAt, makeAnimation, makeFighter, makeFrame, resizeFighterCanvas } from '../src/model'

describe('imágenes por tick', () => {
  it('cambia de fotograma en el límite y vuelve al inicio cuando está en bucle', () => {
    const animation = makeAnimation()
    const first = { ...makeFrame(), ticks: 3 }
    const second = { ...makeFrame(), ticks: 2 }
    animation.frames = [first, second]
    expect(frameAt(animation, 2)).toBe(first)
    expect(frameAt(animation, 3)).toBe(second)
    expect(frameAt(animation, 5)).toBe(first)
  })

  it('mantiene el último fotograma cuando se acaba una animación de una vez', () => {
    const animation = makeAnimation()
    animation.loop = false
    animation.frames.push(makeFrame())
    expect(frameAt(animation, 10_000)).toBe(animation.frames[1])
  })

  it('mantiene el registro inicial sin arte o habilidades predeterminadas', () => {
    const fighter = makeFighter()
    expect(fighter.skills).toEqual([])
    expect(fighter.animations[0].frames[0].layers[0].image).toBe('')
    expect(fighter.portrait).toBe('')
  })
})

it('mantiene la posición relativa de las cajas al redimensionar el lienzo', () => {
  const fighter = makeFighter()
  fighter.animations[0].frames[0].boxes.push({ id: 'hit-test', kind: 'hit', shape: 'rect', x: 20, y: 8, w: 16, h: 12 })
  const resized = resizeFighterCanvas(fighter, 64, 16)
  expect(resized.animations[0].frames[0].boxes[0]).toMatchObject({ x: 40, y: 4, w: 32, h: 6 })
  expect(fighter.animations[0].frames[0].boxes[0].x).toBe(20)
})
