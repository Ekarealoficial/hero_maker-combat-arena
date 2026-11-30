export const movementStates = {
  idle: 'Reposo', walk: 'Avanzar', back: 'Retroceder', run: 'Correr', crouch: 'Agacharse',
  jump: 'Saltar', fall: 'Caer', land: 'Aterrizar', dash: 'Dash adelante', backdash: 'Dash atrás',
  block: 'Bloquear', hurt: 'Impacto', stun: 'Aturdimiento', down: 'Caída', rise: 'Levantarse',
  defeat: 'Derrota', victory: 'Victoria',
} as const

export type Movement = keyof typeof movementStates
export type BoxKind = 'hit' | 'hurt' | 'push' | 'grab' | 'anchor'
export type Box = { id: string; kind: BoxKind; shape: 'rect' | 'ellipse'; x: number; y: number; w: number; h: number }
export type Layer = { id: string; name: string; image: string; opacity: number; visible: boolean }
export type Frame = { id: string; ticks: number; layers: Layer[]; boxes: Box[] }
export type Animation = { id: string; name: string; loop: boolean; frames: Frame[] }
export type ActionType = 'animation' | 'hitbox' | 'move' | 'invulnerable' | 'restore' | 'sound' | 'hitstop'
export type Action = { id: string; tick: number; type: ActionType; value: number; ref: string }
export type Trigger = 'press' | 'release' | 'double' | 'hold' | 'sequence'
export type Skill = {
  id: string; name: string; description: string; animation: string; keys: string; trigger: Trigger;
  energy: number; cooldown: number; damage: number; startup: number; active: number; recovery: number;
  knockback: number; lift: number; hitstun: number; blockstun: number; hitstop: number;
  priority: number; maxHits: number; hitInterval: number; guardBreak: boolean; condition: 'any' | 'ground' | 'air';
  actions: Action[];
}
export type Stats = {
  health: number; energy: number; regen: number; speed: number; jump: number; gravity: number;
  weight: number; acceleration: number; friction: number; size: number; resistance: number; facing: number;
}
export type Sound = { id: string; name: string; data: string; volume: number; pitch: number; pan: number; loop: boolean }
export type Fighter = {
  id: string; name: string; description: string; portrait: string; updatedAt: number;
  width: number; height: number; stats: Stats; animations: Animation[];
  movement: Partial<Record<Movement, string>>; skills: Skill[]; sounds: Sound[];
}
export type Settings = { volume: number; reducedMotion: boolean }
export const defaultSettings: Settings = { volume: 70, reducedMotion: false }
export const defaultStats: Stats = {
  health: 100, energy: 100, regen: 12, speed: 4, jump: 10, gravity: 0.55,
  weight: 1, acceleration: 0.65, friction: 0.8, size: 1, resistance: 0, facing: 1,
}

export const id = () => crypto.randomUUID()
export const makeLayer = (): Layer => ({ id: id(), name: 'Capa 1', image: '', opacity: 1, visible: true })
export const makeFrame = (): Frame => ({ id: id(), ticks: 8, layers: [makeLayer()], boxes: [] })
export const makeAnimation = (name = 'Reposo'): Animation => ({ id: id(), name, loop: true, frames: [makeFrame()] })
export function makeFighter(name = 'Nuevo personaje'): Fighter {
  const idle = makeAnimation()
  return {
    id: id(), name, description: '', portrait: '', updatedAt: Date.now(), width: 32, height: 32,
    stats: { ...defaultStats }, animations: [idle], movement: { idle: idle.id }, skills: [], sounds: [],
  }
}
export function makeSkill(animation = ''): Skill {
  return {
    id: id(), name: 'Nueva habilidad', description: '', animation, keys: 'J', trigger: 'press',
    energy: 0, cooldown: 25, damage: 12, startup: 0, active: 12, recovery: 12,
    knockback: 4, lift: 0, hitstun: 18, blockstun: 10, hitstop: 4,
    priority: 0, maxHits: 1, hitInterval: 8, guardBreak: false, condition: 'any', actions: [],
  }
}
export function frameAt(animation: Animation | undefined, tick: number): Frame | undefined {
  if (!animation?.frames.length) return undefined
  const length = animation.frames.reduce((total, frame) => total + frame.ticks, 0)
  let cursor = animation.loop ? Math.max(0, tick) % length : Math.min(Math.max(0, tick), length - 1)
  for (const frame of animation.frames) {
    if (cursor < frame.ticks) return frame
    cursor -= frame.ticks
  }
  return animation.frames.at(-1)
}

export function resizeFighterCanvas(fighter: Fighter, width: number, height: number): Fighter {
  if (fighter.width === width && fighter.height === height) return fighter
  const xScale = width / fighter.width
  const yScale = height / fighter.height
  const fit = (value: number, scale: number) => Math.max(-4096, Math.min(4096, Math.round(value * scale)))
  return {
    ...fighter, width, height,
    animations: fighter.animations.map(animation => ({
      ...animation,
      frames: animation.frames.map(frame => ({
        ...frame,
        boxes: frame.boxes.map(box => ({
          ...box, x: fit(box.x, xScale), y: fit(box.y, yScale),
          w: Math.max(box.w > 0 ? 1 : 0, fit(box.w, xScale)),
          h: Math.max(box.h > 0 ? 1 : 0, fit(box.h, yScale)),
        })),
      })),
    })),
  }
}
