import { playSound } from '../audio'
import type { Combat } from './simulation'

type Playback = { stop: () => void; side: 0 | 1; owner: number; loop: boolean }

export function createCombatAudio(getCurrent: () => Combat, getVolume: () => number) {
  let epoch = 0
  const active = new Set<Playback>()

  return {
    stop() {
      epoch += 1
      for (const playing of active) playing.stop()
      active.clear()
    },
    update(combat: Combat) {
      for (const playing of active) {
        const actor = combat.actors[playing.side]
        if (playing.loop && (!actor.attack || actor.usedInput !== playing.owner)) {
          playing.stop()
          active.delete(playing)
        }
      }
      const volume = getVolume()
      if (!volume) return
      for (const event of combat.sounds) {
        const actor = combat.actors[event.actor]
        const sound = actor.fighter.sounds.find(item => item.id === event.sound)
        if (!sound) continue
        const session = epoch
        const owner = actor.usedInput
        void playSound(sound, volume).then(stop => {
          const latest = getCurrent().actors[event.actor]
          if (session !== epoch || (sound.loop && (!latest.attack || latest.usedInput !== owner))) {
            stop()
            return
          }
          if (active.size >= 32) {
            const oldest = active.values().next().value
            oldest?.stop()
            if (oldest) active.delete(oldest)
          }
          active.add({ stop, side: event.actor, owner, loop: sound.loop })
        }).catch(() => undefined)
      }
    },
  }
}
