import { UserRound } from 'lucide-react'
import type { Fighter } from '../model'

export const fighterName = (fighter: Fighter) => fighter.name.trim() || 'Sin nombre'

function firstFrame(fighter: Fighter) {
  const idle = fighter.animations.find(animation => animation.id === fighter.movement.idle)
  const preferred = idle?.frames.find(frame => frame.layers.some(layer => layer.image && layer.visible && layer.opacity > 0))
  if (preferred) return preferred
  for (const animation of fighter.animations) {
    const frame = animation.frames.find(item => item.layers.some(layer => layer.image && layer.visible && layer.opacity > 0))
    if (frame) return frame
  }
  return undefined
}

export function FighterArtwork({ fighter, portrait = false }: { fighter: Fighter; portrait?: boolean }) {
  const frame = firstFrame(fighter)
  const layers = frame?.layers.filter(layer => layer.image && layer.visible && layer.opacity > 0) ?? []
  return <span className="fighter-thumb game-portrait" aria-hidden="true">
    {portrait && fighter.portrait ? <img alt="" src={fighter.portrait} draggable={false} />
      : layers.length ? layers.map(layer => <img key={layer.id} alt="" src={layer.image} draggable={false} style={{ opacity: layer.opacity }} />)
      : fighter.portrait ? <img alt="" src={fighter.portrait} draggable={false} />
      : <UserRound className="game-portrait-blank" size={34} strokeWidth={1.4} />}
  </span>
}
