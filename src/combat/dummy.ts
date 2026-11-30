import { defaultStats, type Animation, type Fighter, type Skill } from '../model'

const dummySkill: Skill = {
  id: 'dummy-attack', name: 'Golpe de prueba', description: '', animation: 'attack', keys: 'test', trigger: 'press',
  energy: 0, cooldown: 60, damage: 8, startup: 13, active: 8, recovery: 22,
  knockback: 3, lift: 0, hitstun: 12, blockstun: 8, hitstop: 3, priority: 0,
  maxHits: 1, hitInterval: 8, guardBreak: false, condition: 'ground', actions: [],
}

function pose(name: string): Animation {
  const image = `${import.meta.env.BASE_URL}art/dummy-${name}.png`
  return {
    id: name, name, loop: false, frames: [{
      id: name, ticks: 30,
      layers: [{ id: name, name, image, opacity: 1, visible: true }],
      boxes: [
        { id: 'body', kind: 'hurt', shape: 'rect', x: 24, y: 7, w: 33, h: 64 },
        { id: 'feet', kind: 'push', shape: 'rect', x: 31, y: 28, w: 18, h: 45 },
        ...(name === 'attack' ? [{ id: 'strike', kind: 'hit' as const, shape: 'rect' as const, x: 55, y: 19, w: 23, h: 22 }] : []),
      ],
    }],
  }
}

export const trainingDummy: Fighter = {
  id: 'training-dummy', name: 'Maniquí', description: '', portrait: '', updatedAt: 0, width: 80, height: 75,
  stats: { ...defaultStats, speed: 2.8, jump: 9, size: 1.05 },
  animations: ['idle', 'block', 'hurt', 'attack'].map(pose),
  movement: { idle: 'idle', block: 'block', hurt: 'hurt', stun: 'hurt', defeat: 'hurt', down: 'hurt' },
  skills: [dummySkill], sounds: [],
}
