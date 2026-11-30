import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings, makeFighter, makeSkill } from '../src/model'
import type { Fighter } from '../src/model'
import {
  decodeFighter, encodeFighter, listFighters, loadSettings, removeFighter, saveFighter, saveSettings,
} from '../src/persistence'

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ9sAAAAASUVORK5CYII='
const wav = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACA/w=='

function project(fighter: Fighter, version = 1) {
  return JSON.stringify({ format: 'hero-maker-fighter', version, fighter })
}

describe('fighter files', () => {
  it('round-trips the full playable fighter and its embedded media', () => {
    const fighter = makeFighter('Luciérnaga')
    const [animation] = fighter.animations
    const [frame] = animation.frames
    const skill = makeSkill(animation.id)

    fighter.description = 'Su destello ilumina la arena.'
    fighter.portrait = png
    fighter.stats.speed = 4.25
    frame.layers[0].image = png
    frame.boxes = [
      { id: 'hurt-01', kind: 'hurt', shape: 'ellipse', x: 1, y: 2, w: 10, h: 20 },
      { id: 'anchor-01', kind: 'anchor', shape: 'rect', x: 5, y: 1, w: 0, h: 0 },
    ]
    fighter.sounds = [{ id: 'pulse', name: 'Pulso', data: wav, volume: 0.75, pitch: 1, pan: -0.3, loop: false }]
    skill.actions = [{ id: 'play-sound', type: 'sound', tick: 3, value: 1, ref: 'pulse' }]
    fighter.skills = [skill]

    const exported = encodeFighter(fighter)
    expect(JSON.parse(exported)).toMatchObject({ format: 'hero-maker-fighter', version: 1 })
    expect(decodeFighter(exported)).toEqual(fighter)
  })

  it('rejects invalid JSON and versions', () => {
    expect(() => decodeFighter('{')).toThrow(Error)
    expect(() => decodeFighter(project(makeFighter(), 2))).toThrow(/versión/i)
  })

  it.each([
    ['personaje sin animaciones', (fighter: Fighter) => { fighter.animations = [] }],
    ['dimensiones imposibles', (fighter: Fighter) => { fighter.width = 0 }],
    ['duración cero de fotograma', (fighter: Fighter) => { fighter.animations[0].frames[0].ticks = 0 }],
    ['opacidad fuera del intervalo', (fighter: Fighter) => { fighter.animations[0].frames[0].layers[0].opacity = 4 }],
    ['estadísticas sin un número', (fighter: Fighter) => { fighter.stats.speed = Number.NaN }],
    ['enlaces externos', (fighter: Fighter) => { fighter.portrait = 'https://example.com/personaje.png' }],
    ['imágenes vectoriales activas', (fighter: Fighter) => { fighter.portrait = 'data:image/svg+xml;base64,PHN2Zy8+' }],
    ['imágenes con contenido y tipo distintos', (fighter: Fighter) => { fighter.portrait = 'data:image/png;base64,PHN2Zy8+' }],
    ['audio externo', (fighter: Fighter) => {
      fighter.sounds = [{ id: 'pulse', name: 'Pulso', data: 'https://example.com/audio.wav', volume: 0.6, pitch: 1, pan: 0, loop: false }]
    }],
    ['acciones desconocidas', (fighter: Fighter) => {
      const skill = makeSkill()
      skill.actions = [{ id: 'a1', type: 'unknown' as never, tick: 0, value: 0, ref: '' }]
      fighter.skills = [skill]
    }],
  ])('rechaza %s', (_, corrupt) => {
    const fighter = makeFighter()
    corrupt(fighter)
    expect(() => decodeFighter(project(fighter))).toThrow(Error)
  })

  it('rejects an oversized file before attempting to parse it', () => {
    const oversizedFile = ' '.repeat(64 * 1024 * 1024 + 1)
    expect(() => decodeFighter(oversizedFile)).toThrow(/grande/i)
  })

  it('discards unknown properties throughout the document', () => {
    const fighter = makeFighter()
    const document = JSON.parse(project(fighter))
    document.fighter.unused = 'extra'
    document.fighter.animations[0].frames[0].layers[0].unused = 'extra'
    Object.defineProperty(document.fighter.movement, '__proto__', { enumerable: true, value: { unexpected: true } })
    document.fighter.movement.unused = 'extra'
    expect(decodeFighter(JSON.stringify(document))).toEqual(fighter)
  })
})

describe('local fighter library', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory())
  })

  afterEach(() => vi.unstubAllGlobals())

  it('opens empty and returns independent copies of the default settings', async () => {
    expect(await listFighters()).toEqual([])
    const settings = await loadSettings()
    expect(settings).toEqual(defaultSettings)
    settings.volume = 5
    expect(await loadSettings()).toEqual({ volume: 70, reducedMotion: false })
  })

  it('reads committed saves in descending modification order and replaces a fighter by ID', async () => {
    const older = { ...makeFighter('Luciérnaga'), updatedAt: 100 }
    const newer = { ...makeFighter('Ámbar'), updatedAt: 300 }
    await Promise.all([saveFighter(older), saveFighter(newer)])
    expect((await listFighters()).map(({ name }) => name)).toEqual(['Ámbar', 'Luciérnaga'])

    const edited = { ...older, name: 'Luciérnaga dorada', updatedAt: 400 }
    await saveFighter(edited)
    expect(await listFighters()).toEqual([edited, newer])
  })

  it('removes a fighter without affecting other records', async () => {
    const first = makeFighter('Luciérnaga')
    const other = makeFighter('Ámbar')
    await Promise.all([saveFighter(first), saveFighter(other)])
    await removeFighter(first.id)
    await removeFighter(first.id)
    expect(await listFighters()).toEqual([other])
  })

  it('restores committed settings independently of fighter deletion', async () => {
    const fighter = makeFighter()
    await saveFighter(fighter)
    await saveSettings({ volume: 32, reducedMotion: true })
    await removeFighter(fighter.id)
    expect(await loadSettings()).toEqual({ volume: 32, reducedMotion: true })
  })
})
