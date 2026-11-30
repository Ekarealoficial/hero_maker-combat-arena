export type LocalPads = readonly [number | null, number | null]

export function listGamepads(): Gamepad[] {
  try {
    return Array.from(navigator.getGamepads?.() ?? []).filter((pad): pad is Gamepad => Boolean(pad?.connected))
  } catch {
    return []
  }
}

export function padPressed(pad: Gamepad, index: number) {
  const button = pad.buttons[index]
  return Boolean(button && (button.pressed || button.value > 0.65))
}

export function padMotion(pad: Gamepad) {
  const x = pad.axes[0] ?? 0
  const y = pad.axes[1] ?? 0
  return {
    left: padPressed(pad, 14) || x < -0.52,
    right: padPressed(pad, 15) || x > 0.52,
    up: padPressed(pad, 12) || y < -0.52,
    down: padPressed(pad, 13) || y > 0.52,
  }
}

export function assignLocalPads(available: readonly number[], current: LocalPads | null): LocalPads {
  if (current) return [
    current[0] !== null && available.includes(current[0]) ? current[0] : null,
    current[1] !== null && available.includes(current[1]) ? current[1] : null,
  ]
  if (available.length > 1) return [available[0], available[1]]
  return [null, available[0] ?? null]
}

export function setLocalPad(pads: LocalPads, side: 0 | 1, pad: number | null): LocalPads {
  const other = pads[1 - side] === pad ? null : pads[1 - side]
  return side === 0 ? [pad, other] : [other, pad]
}
