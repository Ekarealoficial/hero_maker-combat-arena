import type { Trigger } from '../model'

export type KeyEdge = { key: string; down: boolean }
export const skillSlotKey = (index: number) => `\uE000skill-${index}`
export const movementBindings = [
  { left: 'a', right: 'd', up: 'w', down: 's', guard: 'f', run: 'shift' },
  { left: 'arrowleft', right: 'arrowright', up: 'arrowup', down: 'arrowdown', guard: 'slash', run: 'shift' },
] as const
type Press = { id: number; tick: number }
type Pulse = Press & KeyEdge & { held: Readonly<Record<string, Press>> }
export type Input = {
  tick: number
  serial: number
  held: Readonly<Record<string, Press>>
  pulses: readonly Pulse[]
}
export type InputTiming = { buffer: number; chord: number; sequence: number; double: number; hold: number }
export const defaultTiming: InputTiming = { buffer: 8, chord: 3, sequence: 18, double: 13, hold: 12 }

const copyHeld = (held: Input['held']): Record<string, Press> => Object.assign(Object.create(null), held)
export const createInput = (): Input => ({ tick: 0, serial: 0, held: copyHeld({}), pulses: [] })

export function normalizeKey(raw: string): string {
  if (raw === ' ' || /^(spacebar|espacio)$/i.test(raw.trim())) return 'space'
  if (raw === '/') return 'slash'
  const key = raw.trim().toLowerCase()
  return key.replace(/^key([a-z])$/, '$1').replace(/^digit([0-9])$/, '$1')
}

export function advanceInput(input: Input, edges: readonly KeyEdge[]): Input {
  const tick = input.tick + 1
  const pulses = input.pulses.filter(pulse => tick - pulse.tick <= 160)
  if (!edges.length) return { ...input, tick, pulses }

  const held = copyHeld(input.held)
  let serial = input.serial
  for (const edge of edges) {
    const key = normalizeKey(edge.key)
    if (!key || Boolean(held[key]) === edge.down) continue
    const event = { key, down: edge.down, id: ++serial, tick }
    if (edge.down) held[key] = event
    pulses.push({ ...event, held: copyHeld(held) })
    if (!edge.down) delete held[key]
  }
  return { tick, serial, held, pulses }
}

export function parseBinding(binding: string, trigger: Trigger): string[] {
  if (binding.trim() === '+') return ['+']
  const separator = trigger === 'sequence' ? /(?:[+,>]|\s)+/ : /\s*\+\s*/
  return binding.trim().split(separator).map(normalizeKey).filter(Boolean).slice(0, 8)
}

function chordAt(input: Input, keys: string[], pulse: Pulse, timing: InputTiming): boolean {
  return keys.every(key => pulse.held[key] || (
    pulse.down && input.pulses.some(previous => previous.down && previous.key === key && previous.id < pulse.id && pulse.tick - previous.tick <= timing.chord)
  ))
}

function orderedMatch(pulses: readonly Pulse[], index: number, keys: string[], tolerance: number): boolean {
  let next = pulses[index]
  for (let keyIndex = keys.length - 2; keyIndex >= 0; keyIndex -= 1) {
    let earlier: Pulse | undefined
    while (index > 0) {
      const pulse = pulses[--index]
      if (next.tick - pulse.tick > tolerance) return false
      if (!pulse.down) continue
      if (pulse.key !== keys[keyIndex]) return false
      earlier = pulse
      break
    }
    if (!earlier) return false
    next = earlier
  }
  return true
}

export function inputSignal(input: Input, binding: string, trigger: Trigger, timing = defaultTiming): Press | undefined {
  const keys = parseBinding(binding, trigger)
  if (keys.length === 0) return undefined

  if (trigger === 'hold') {
    const held = keys.map(key => input.held[key])
    if (!held.every(Boolean)) return undefined
    const latest = held.reduce((previous, current) => current.id > previous.id ? current : previous)
    if (input.tick - latest.tick >= timing.hold) return latest
    return undefined
  }

  for (let index = input.pulses.length - 1; index >= 0; index -= 1) {
    const pulse = input.pulses[index]
    if (input.tick - pulse.tick > timing.buffer) break
    if (pulse.down === (trigger === 'release') || !keys.includes(pulse.key)) continue
    if (trigger === 'sequence') {
      if (pulse.key === keys.at(-1) && orderedMatch(input.pulses, index, keys, timing.sequence)) return pulse
      continue
    }
    if (!chordAt(input, keys, pulse, timing)) continue
    if (trigger === 'double') {
      const previous = input.pulses.slice(0, index).findLast(previous => previous.key === pulse.key && previous.down && chordAt(input, keys, previous, timing))
      if (!previous || pulse.tick - previous.tick > timing.double) continue
    }
    return pulse
  }
  return undefined
}
