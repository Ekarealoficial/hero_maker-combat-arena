import { describe, expect, it } from 'vitest'
import { defaultStats, type Box, type Fighter, type Skill } from '../src/model'
import { overlaps, placeBox } from '../src/combat/geometry'
import { advanceInput, createInput, inputSignal, type KeyEdge } from '../src/combat/input'
import { createCombat, stepCombat, type Combat } from '../src/combat/simulation'

const box = (kind: Box['kind'], x: number, y: number, w: number, h: number, shape: Box['shape'] = 'rect'): Box => ({ id: kind, kind, x, y, w, h, shape })
const edge = (key: string, down = true): KeyEdge => ({ key, down })
const skill: Skill = {
  id: 'a', name: 'Golpe', description: '', animation: 'attack', keys: 'J', trigger: 'press',
  energy: 10, cooldown: 30, damage: 12, startup: 2, active: 12, recovery: 6,
  knockback: 0, lift: 0, hitstun: 8, blockstun: 4, hitstop: 2, priority: 0,
  maxHits: 1, hitInterval: 3, guardBreak: false, condition: 'any', actions: [],
}
const frame = (id: string, boxes: Box[]) => ({ id, ticks: 30, layers: [], boxes })
const fighter: Fighter = {
  id: 'p1', name: 'Prueba', description: '', portrait: '', updatedAt: 0, width: 32, height: 32,
  stats: { ...defaultStats, regen: 0 }, movement: { idle: 'idle' }, sounds: [], skills: [skill],
  animations: [
    { id: 'idle', name: 'Reposo', loop: true, frames: [frame('idle', [box('hurt', 10, 4, 12, 28)])] },
    { id: 'attack', name: 'Golpe', loop: false, frames: [frame('attack', [box('hit', 18, 8, 30, 20), box('hurt', 10, 4, 12, 28)])] },
  ],
}
const tick = (state: Combat, edges: KeyEdge[] = [], frames = 1) => {
  let current = stepCombat(state, [edges, []])
  for (let index = 1; index < frames; index += 1) current = stepCombat(current, [[], []])
  return current
}
const setup = (attack = skill) => createCombat({ ...fighter, skills: [attack] }, { ...fighter, id: 'p2', skills: [] })

describe('combat geometry', () => {
  it('flips authored coordinates with the character without changing a box width', () => {
    const right = placeBox(box('hit', 20, 10, 8, 6), { x: 100, y: 150, width: 32, height: 32, scale: 2, facing: 1 })
    const left = placeBox(box('hit', 20, 10, 8, 6), { x: 100, y: 150, width: 32, height: 32, scale: 2, facing: -1 })
    expect([right.x, left.x, right.y, left.y, left.w]).toEqual([108, 76, 106, 106, 16])
  })

  it('accounts for the curved boundary of ellipses', () => {
    const circle = box('hit', 0, 0, 10, 10, 'ellipse')
    expect(overlaps(circle, box('hurt', 8, 8, 2, 2))).toBe(true)
    expect(overlaps(circle, box('hurt', 9, 9, 2, 2))).toBe(false)
    expect(overlaps(circle, box('hurt', 8, 8, 10, 10, 'ellipse'))).toBe(false)
    expect(overlaps(circle, box('hurt', 6, 6, 10, 10, 'ellipse'))).toBe(true)
  })
})

describe('combat inputs', () => {
  it('matches a chord, expires a buffered event and detects release', () => {
    const chord = advanceInput(createInput(), [edge('s'), edge('j')])
    expect(inputSignal(chord, 'S + J', 'press')).toBeDefined()
    let old = chord
    for (let index = 0; index < 12; index += 1) old = advanceInput(old, [])
    expect(inputSignal(old, 'S + J', 'press')).toBeUndefined()
    expect(inputSignal(advanceInput(old, [edge('j', false)]), 'S + J', 'release')).toBeDefined()
  })

  it('recognizes ordered taps, double taps and a held key', () => {
    let input = advanceInput(createInput(), [edge('ArrowDown'), edge('ArrowDown', false), edge('j'), edge('j', false), edge('j')])
    expect(inputSignal(input, 'ArrowDown, J', 'sequence')).toBeDefined()
    expect(inputSignal(input, 'J', 'double')).toBeDefined()
    expect(inputSignal(input, 'J', 'hold')).toBeUndefined()
    for (let index = 0; index < 13; index += 1) input = advanceInput(input, [])
    expect(inputSignal(input, 'J', 'hold')).toBeDefined()
  })
})

describe('combat skill execution', () => {
  it('honors startup and only hits once by default', () => {
    const starting = tick(setup(), [edge('j')], 2)
    expect(starting.actors[1].health).toBe(100)
    expect(starting.actors[0].energy).toBe(90)
    const impact = tick(starting)
    expect(impact.actors[1].health).toBe(88)
    expect(impact.hitstop).toBe(2)
    expect(tick(impact, [], 18).actors[1].health).toBe(88)
  })

  it('allows explicitly timed repeat impacts', () => {
    const attack = { ...skill, maxHits: 3, hitstop: 0 }
    const state = tick(setup(attack), [edge('j')], 16)
    expect(state.actors[1].health).toBe(64)
    expect(state.report?.hits).toBe(3)
  })

  it('applies a block without reducing health', () => {
    let state = stepCombat(setup(), [[edge('j')], [edge('slash')]])
    state = tick(state, [], 2)
    expect(state.actors[1].health).toBe(100)
    expect(state.actors[1].blockstun).toBe(4)
    expect(state.report?.blocked).toBe(true)
  })

  it('evaluates a hitbox toggle once on the requested tick', () => {
    const attack: Skill = { ...skill, startup: 0, actions: [{ id: 'off', tick: 0, type: 'hitbox', value: 0, ref: '' }, { id: 'on', tick: 5, type: 'hitbox', value: 1, ref: '' }] }
    const early = tick(setup(attack), [edge('j')], 5)
    expect(early.actors[1].health).toBe(100)
    const impact = tick(early)
    expect(impact.actors[1].health).toBe(88)
    expect(impact.actors[0].lastAction?.id).toBe('on')
  })
})

it('advances the winner’s assigned animation after the final blow', () => {
  const knockout = { ...skill, damage: 100, startup: 0, hitstop: 0 }
  const winner: Fighter = { ...fighter, skills: [knockout], movement: { ...fighter.movement, victory: 'win' }, animations: [
    ...fighter.animations, { id: 'win', name: 'Victoria', loop: false, frames: [{ ...frame('win1', []), ticks: 1 }, frame('win2', [])] },
  ] }
  const combat = createCombat(winner, { ...fighter, id: 'p2', skills: [] })
  const ended = tick(combat, [edge('j')], 6)
  expect(ended.actors[1].health).toBe(0)
  expect(ended.actors[0].motion).toBe('victory')
  expect(ended.actors[0].motionTick).toBeGreaterThan(0)
})

it('emits its sound event once even when its action also freezes the combat clock', () => {
  const audioAttack: Skill = { ...skill, actions: [
    { id: 's', tick: 0, type: 'sound', value: 0, ref: 'sample' },
    { id: 'h', tick: 0, type: 'hitstop', value: 3, ref: '' },
  ] }
  const player = { ...fighter, skills: [audioAttack], sounds: [{ id: 'sample', data: '', name: 'Prueba', loop: false, volume: 1, pan: 0, pitch: 1 }] }
  const frozen = tick(createCombat(player), [edge('j')])
  expect(frozen.sounds).toEqual([{ actor: 0, sound: 'sample' }])
  expect(frozen.hitstop).toBe(3)
  let next = frozen
  for (let index = 0; index < 5; index += 1) {
    next = tick(next)
    expect(next.sounds).toHaveLength(0)
  }
})
