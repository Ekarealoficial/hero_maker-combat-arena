import { describe, expect, it } from 'vitest'
import { defaultStats, type Fighter, type Skill } from '../src/model'
import { createMatch, stepMatch, type Match } from '../src/combat/match'
import { createVersusInputs, keyboardBinding } from '../src/combat/versusInputs'
import { skillSlotKey, type KeyEdge } from '../src/combat/input'

const attack: Skill = {
  id: 'impact', name: 'Pulso', description: '', animation: 'idle', keys: 'J', trigger: 'press',
  energy: 2, cooldown: 0, damage: 100, startup: 0, active: 1, recovery: 0,
  knockback: 0, lift: 0, hitstun: 0, blockstun: 0, hitstop: 0, priority: 0,
  maxHits: 1, hitInterval: 1, guardBreak: false, condition: 'any', actions: [],
}
const fighter: Fighter = {
  id: 'p1', name: 'Ara', description: '', portrait: '', updatedAt: 0, width: 32, height: 32,
  stats: { ...defaultStats, regen: 0 }, movement: { idle: 'idle' }, sounds: [], skills: [attack],
  animations: [{ id: 'idle', name: 'Reposo', loop: true, frames: [{ id: 'a', ticks: 1, layers: [], boxes: [
    { id: 'strike', kind: 'hit', shape: 'rect', x: 16, y: 0, w: 38, h: 32 },
  ] }] }],
}
const rules = { readyTicks: 2, roundTicks: 8, resultTicks: 2 }
const pressed = (key: string): KeyEdge => ({ key, down: true })
const empty = [[], []] as const
const next = (state: Match, count: number): Match => {
  let result = state
  for (let index = 0; index < count; index += 1) result = stepMatch(result, empty)
  return result
}

describe('local versus rounds', () => {
  it('supports rematching the same authored fighter in both slots and resets both between rounds', () => {
    const intro = createMatch(fighter, fighter, rules)
    const ready = stepMatch(intro, [[pressed('j')], []])
    expect(ready.phase).toBe('ready')
    expect(ready.combat.actors[1].health).toBe(100)
    const live = next(ready, 1)
    expect(live.phase).toBe('fight')
    const knockout = stepMatch(live, [[pressed('j')], []])
    expect(knockout.result).toEqual({ kind: 'knockout', winner: 0 })
    expect(knockout.score).toEqual([1, 0])
    const roundTwo = next(knockout, 2)
    expect(roundTwo.round).toBe(2)
    expect(roundTwo.combat.actors.map(actor => actor.health)).toEqual([100, 100])
    expect(roundTwo.combat.actors.map(actor => actor.fighter.id)).toEqual(['p1', 'p1'])
    const win = stepMatch(next(roundTwo, 2), [[pressed('j')], []])
    expect(next(win, 2).phase).toBe('match-over')
    expect(win.score).toEqual([2, 0])
  })

  it('lets player two trigger an authored slot independently of player one’s key', () => {
    const live = next(createMatch(fighter, fighter, rules), 2)
    const noRivalBinding = stepMatch(live, [[], [pressed('j')]])
    expect(noRivalBinding.combat.actors[0].health).toBe(100)
    const slot = stepMatch(noRivalBinding, [[], [pressed(skillSlotKey(0))]])
    expect(slot.result).toEqual({ kind: 'knockout', winner: 1 })
    expect(slot.combat.actors[1].energy).toBe(98)
  })

  it('ends timed rounds on remaining health percentage and recognizes drawn sets', () => {
    const highHealth = { ...fighter, stats: { ...fighter.stats, health: 200 } }
    const live = next(createMatch(fighter, highHealth, rules), 2)
    const timeout = next(stepMatch(live, [[pressed('j')], []]), rules.roundTicks - 1)
    expect(timeout.result).toEqual({ kind: 'timeout', winner: 0 })
    expect(timeout.combat.actors[1].health).toBe(100)
    const drawn = next(createMatch(fighter, fighter, rules), 3 * (rules.readyTicks + rules.roundTicks + rules.resultTicks))
    expect(drawn.phase).toBe('match-over')
    expect(drawn.score).toEqual([0, 0])
  })
})

describe('versus input routing', () => {
  const available = new Set(['j', 'a', '1'])
  it('separates fighter bindings, numeric slots and laptop fallbacks', () => {
    expect(keyboardBinding('KeyJ', 'j', available)).toEqual([0, 'j'])
    expect(keyboardBinding('Numpad1', '1', available)).toEqual([1, skillSlotKey(0)])
    expect(keyboardBinding('Digit1', '1', available)).toEqual([0, '1'])
    expect(keyboardBinding('Digit2', '2', available)).toEqual([1, skillSlotKey(1)])
    expect(keyboardBinding('ArrowRight', 'ArrowRight', available)).toEqual([1, 'arrowright'])
  })

  it('keeps keyboard motion held when a pad contributing the same command disconnects', () => {
    const inputs = createVersusInputs()
    inputs.update(0, 'keyboard', ['a'])
    inputs.update(0, 'gamepad', ['a', 'f'])
    expect(inputs.drain()).toEqual([[pressed('a'), pressed('f')], []])
    inputs.update(0, 'gamepad', [])
    expect(inputs.drain()).toEqual([[{ key: 'f', down: false }], []])
    inputs.update(0, 'keyboard', [])
    expect(inputs.drain()).toEqual([[{ key: 'a', down: false }], []])
  })
})
