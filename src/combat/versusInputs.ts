import { movementBindings, normalizeKey, skillSlotKey, type KeyEdge } from './input'

export type Player = 0 | 1
export type PadChoices = readonly [number | null, number | null]
export const players = [0, 1] as const
const motionKeys = movementBindings.map(binding => new Set<string>(Object.values(binding)))
export const padSkillButtons = [0, 2, 1, 3, 5, 7, 10, 11] as const

export function keyboardBinding(code: string, actual: string, authored: ReadonlySet<string>): [Player, string] | undefined {
  const key = normalizeKey(actual)
  const physical = normalizeKey(code)
  const keypad = /^Numpad([1-8])$/.exec(code)
  if (keypad) return [1, skillSlotKey(Number(keypad[1]) - 1)]
  if (code === 'ShiftRight') return [1, 'shift']
  if (motionKeys[1].has(physical) && physical !== 'shift') return [1, physical]
  if (motionKeys[0].has(physical) || authored.has(physical)) return [0, physical]
  if (motionKeys[0].has(key) || authored.has(key)) return [0, key]
  const rowNumber = /^Digit([1-8])$/.exec(code)
  if (rowNumber) return [1, skillSlotKey(Number(rowNumber[1]) - 1)]
  return undefined
}

export function createVersusInputs() {
  const sources = [new Map<string, Set<string>>(), new Map<string, Set<string>>()]
  let queue: [KeyEdge[], KeyEdge[]] = [[], []]
  const allKeys = (player: Player) => new Set([...sources[player].values()].flatMap(keys => [...keys]))

  return {
    update(player: Player, source: string, keys: readonly string[]) {
      const before = sources[player].get(source)
      if (!before?.size && !keys.length) return
      if (before && before.size === keys.length && keys.every(key => before.has(key))) return
      const previous = allKeys(player)
      if (keys.length) sources[player].set(source, new Set(keys))
      else sources[player].delete(source)
      const current = allKeys(player)
      for (const key of previous) if (!current.has(key)) queue[player].push({ key, down: false })
      for (const key of current) if (!previous.has(key)) queue[player].push({ key, down: true })
    },
    drain() {
      const edges = queue
      queue = [[], []]
      return edges
    },
    resyncMovement() {
      queue = players.map(player => [...allKeys(player)].filter(key => motionKeys[player].has(key)).map(key => ({ key, down: true }))) as [KeyEdge[], KeyEdge[]]
    },
  }
}

export function createPadResolver() {
  const identities: [string | null, string | null] = [null, null]
  const configurations: [number | null, number | null] = [null, null]
  const slots: [number | null, number | null] = [null, null]

  return (available: readonly Gamepad[], wanted: PadChoices): [Gamepad | null, Gamepad | null] => {
    const result: [Gamepad | null, Gamepad | null] = [null, null]
    const claimed = new Set<number>()
    for (const side of players) {
      if (wanted[side] !== configurations[side]) {
        configurations[side] = wanted[side]
        identities[side] = null
        slots[side] = wanted[side]
      }
      if (wanted[side] === null) continue
      const pad = available.find(candidate => candidate.index === slots[side] && (!identities[side] || candidate.id === identities[side]) && !claimed.has(candidate.index))
      if (!pad) continue
      result[side] = pad
      identities[side] = pad.id
      slots[side] = pad.index
      claimed.add(pad.index)
    }
    for (const side of players) {
      if (result[side] || wanted[side] === null || !identities[side]) continue
      const pad = available.find(candidate => candidate.id === identities[side] && !claimed.has(candidate.index))
      if (!pad) continue
      result[side] = pad
      slots[side] = pad.index
      claimed.add(pad.index)
    }
    return result
  }
}
