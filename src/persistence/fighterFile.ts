import { movementStates } from '../model'
import type { Action, Animation, Box, Fighter, Frame, Layer, Movement, Skill, Sound, Stats } from '../model'

const format = 'hero-maker-fighter'
const version = 1
export const MAX_FIGHTER_FILE_SIZE = 64 * 1024 * 1024
const maxMediaLength = 16 * 1024 * 1024

function invalid(part: string): never {
  throw new Error(`El archivo contiene datos inválidos en ${part}.`)
}

function object(value: unknown, part: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid(part)
  return value as Record<string, unknown>
}

function text(value: unknown, part: string, max = 256): string {
  if (typeof value !== 'string' || value.length > max) return invalid(part)
  return value
}

function identifier(value: unknown, part: string): string {
  const id = text(value, part)
  if (!id.trim()) return invalid(part)
  return id
}

function number(value: unknown, part: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return invalid(part)
  return value
}

function integer(value: unknown, part: string, min: number, max: number): number {
  const result = number(value, part, min, max)
  if (!Number.isInteger(result)) return invalid(part)
  return result
}

function boolean(value: unknown, part: string): boolean {
  if (typeof value !== 'boolean') return invalid(part)
  return value
}

function option<T extends string>(value: unknown, part: string, values: readonly T[]): T {
  if (typeof value !== 'string' || !values.includes(value as T)) return invalid(part)
  return value as T
}

function list<T>(value: unknown, part: string, max: number, convert: (entry: unknown) => T, min = 0): T[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) return invalid(part)
  return value.map(convert)
}

type HeaderCheck = (header: string) => boolean
const riff = (type: string): HeaderCheck => header => header.startsWith('RIFF') && header.slice(8, 12) === type
const wave = riff('WAVE')
const mp3: HeaderCheck = header =>
  header.startsWith('ID3') || (header.charCodeAt(0) === 0xff && (header.charCodeAt(1) & 0xe0) === 0xe0)
const mp4: HeaderCheck = header => header.slice(4, 8) === 'ftyp'
const ogg: HeaderCheck = header => header.startsWith('OggS')
const flac: HeaderCheck = header => header.startsWith('fLaC')
const imageHeaders = new Map<string, HeaderCheck>([
  ['image/png', header => header.startsWith('\x89PNG\r\n\x1a\n')],
  ['image/jpeg', header => header.startsWith('\xff\xd8\xff')],
  ['image/webp', riff('WEBP')],
  ['image/gif', header => header.startsWith('GIF87a') || header.startsWith('GIF89a')],
])
const audioHeaders = new Map<string, HeaderCheck>([
  ['audio/wav', wave], ['audio/x-wav', wave], ['audio/wave', wave], ['audio/vnd.wave', wave],
  ['audio/mpeg', mp3], ['audio/mp3', mp3],
  ['audio/ogg', ogg], ['audio/x-ogg', ogg],
  ['audio/flac', flac], ['audio/x-flac', flac],
  ['audio/mp4', mp4], ['audio/x-m4a', mp4],
  ['audio/webm', header => header.startsWith('\x1a\x45\xdf\xa3')],
])

function media(value: unknown, part: string, headers: Map<string, HeaderCheck>): string {
  const url = text(value, part, maxMediaLength)
  if (url === '' && headers === imageHeaders) return url
  const prefix = /^data:([a-z0-9.+/-]+);base64,/i.exec(url)
  const check = prefix && headers.get(prefix[1].toLowerCase())
  if (!prefix || !check) return invalid(part)

  const payload = url.slice(prefix[0].length)
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0
  const body = payload.slice(0, payload.length - padding)
  if (!body || payload.length % 4 !== 0 || /[^a-z0-9+/]/i.test(body)) return invalid(part)
  if (!check(atob(payload.slice(0, 32)))) return invalid(part)
  return url
}

function parseBox(input: unknown): Box {
  const part = 'las cajas'
  const data = object(input, part)
  return {
    id: identifier(data.id, part),
    kind: option(data.kind, part, ['hit', 'hurt', 'push', 'grab', 'anchor']),
    shape: option(data.shape, part, ['rect', 'ellipse']),
    x: number(data.x, part, -4096, 4096), y: number(data.y, part, -4096, 4096),
    w: number(data.w, part, 0, 4096), h: number(data.h, part, 0, 4096),
  }
}

function parseLayer(input: unknown): Layer {
  const part = 'las capas'
  const data = object(input, part)
  return {
    id: identifier(data.id, part), name: text(data.name, part),
    image: media(data.image, 'la imagen de la capa', imageHeaders),
    opacity: number(data.opacity, part, 0, 1), visible: boolean(data.visible, part),
  }
}

const duration = (value: unknown, part: string, min = 0) => integer(value, part, min, 3600)

function parseFrame(input: unknown): Frame {
  const part = 'los fotogramas'
  const data = object(input, part)
  return {
    id: identifier(data.id, part), ticks: duration(data.ticks, part, 1),
    layers: list(data.layers, 'las capas', 128, parseLayer),
    boxes: list(data.boxes, 'las cajas', 256, parseBox),
  }
}

function parseAnimation(input: unknown): Animation {
  const part = 'las animaciones'
  const data = object(input, part)
  return {
    id: identifier(data.id, part), name: text(data.name, part), loop: boolean(data.loop, part),
    frames: list(data.frames, 'los fotogramas', 120, parseFrame, 1),
  }
}

function parseAction(input: unknown): Action {
  const part = 'las acciones de habilidad'
  const data = object(input, part)
  return {
    id: identifier(data.id, part), tick: duration(data.tick, part),
    type: option(data.type, part, ['animation', 'hitbox', 'move', 'invulnerable', 'restore', 'sound', 'hitstop']),
    value: number(data.value, part, -10_000, 10_000), ref: text(data.ref, part),
  }
}

function parseSkill(input: unknown): Skill {
  const part = 'las habilidades'
  const data = object(input, part)
  return {
    id: identifier(data.id, part), name: text(data.name, part), description: text(data.description, part, 10_000),
    animation: text(data.animation, part), keys: text(data.keys, part),
    trigger: option(data.trigger, part, ['press', 'release', 'double', 'hold', 'sequence']),
    energy: number(data.energy, part, 0, 10_000), cooldown: duration(data.cooldown, part),
    damage: number(data.damage, part, 0, 10_000),
    startup: duration(data.startup, part), active: duration(data.active, part), recovery: duration(data.recovery, part),
    knockback: number(data.knockback, part, -1000, 1000), lift: number(data.lift, part, -1000, 1000),
    hitstun: duration(data.hitstun, part), blockstun: duration(data.blockstun, part), hitstop: duration(data.hitstop, part),
    priority: integer(data.priority, part, -1000, 1000), maxHits: integer(data.maxHits, part, 1, 1000),
    hitInterval: duration(data.hitInterval, part), guardBreak: boolean(data.guardBreak, part),
    condition: option(data.condition, part, ['any', 'ground', 'air']),
    actions: list(data.actions, 'las acciones de habilidad', 512, parseAction),
  }
}

function parseStats(input: unknown): Stats {
  const part = 'las estadísticas'
  const data = object(input, part)
  return {
    health: number(data.health, part, 1, 10_000), energy: number(data.energy, part, 0, 10_000),
    regen: number(data.regen, part, 0, 1000), speed: number(data.speed, part, 0, 1000),
    jump: number(data.jump, part, 0, 1000), gravity: number(data.gravity, part, 0, 1000),
    weight: number(data.weight, part, 0.01, 1000), acceleration: number(data.acceleration, part, 0, 1000),
    friction: number(data.friction, part, 0, 1), size: number(data.size, part, 0.01, 100),
    resistance: number(data.resistance, part, 0, 1), facing: number(data.facing, part, -1, 1),
  }
}

function parseSound(input: unknown): Sound {
  const part = 'los sonidos'
  const data = object(input, part)
  return {
    id: identifier(data.id, part), name: text(data.name, part), data: media(data.data, part, audioHeaders),
    volume: number(data.volume, part, 0, 1), pitch: number(data.pitch, part, 0.01, 10),
    pan: number(data.pan, part, -1, 1), loop: boolean(data.loop, part),
  }
}

function parseMovement(input: unknown): Fighter['movement'] {
  const part = 'los movimientos'
  const data = object(input, part)
  const movement: Fighter['movement'] = {}
  for (const state of Object.keys(movementStates) as Movement[]) {
    if (Object.hasOwn(data, state)) movement[state] = text(data[state], part)
  }
  return movement
}

function parseFighter(input: unknown): Fighter {
  const part = 'el personaje'
  const data = object(input, part)
  return {
    id: identifier(data.id, part), name: text(data.name, part), description: text(data.description, part, 10_000),
    portrait: media(data.portrait, 'el retrato', imageHeaders),
    updatedAt: integer(data.updatedAt, part, 0, Number.MAX_SAFE_INTEGER),
    width: integer(data.width, part, 1, 256), height: integer(data.height, part, 1, 256),
    stats: parseStats(data.stats),
    animations: list(data.animations, 'las animaciones', 256, parseAnimation, 1),
    movement: parseMovement(data.movement),
    skills: list(data.skills, 'las habilidades', 256, parseSkill),
    sounds: list(data.sounds, 'los sonidos', 128, parseSound),
  }
}

function checkFileSize(contents: string) {
  if (contents.length > MAX_FIGHTER_FILE_SIZE) throw new Error('El archivo de personaje es demasiado grande.')
}

export function encodeFighter(fighter: Fighter): string {
  const contents = JSON.stringify({ format, version, fighter: parseFighter(fighter) })
  checkFileSize(contents)
  return contents
}

export function decodeFighter(contents: string): Fighter {
  checkFileSize(contents)
  let value: unknown
  try {
    value = JSON.parse(contents)
  } catch {
    throw new Error('El archivo de personaje no es un JSON válido.')
  }
  const document = object(value, 'el documento')
  if (document.format !== format) throw new Error('El archivo no tiene el formato de Hero Maker.')
  if (document.version !== version) throw new Error('La versión del archivo de personaje no es compatible.')
  return parseFighter(document.fighter)
}
