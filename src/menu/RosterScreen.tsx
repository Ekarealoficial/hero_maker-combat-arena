import { useEffect, type ReactNode } from 'react'
import { ArrowLeft, Crosshair, FolderOpen, Plus, ScanLine, Swords, UserRound } from 'lucide-react'
import type { Fighter } from '../model'

const arena = import.meta.env.BASE_URL + 'art/arena.webp'
const mannequin = import.meta.env.BASE_URL + 'art/dummy-idle.png'
export const fighterName = (fighter: Fighter) => fighter.name.trim() || 'Sin nombre'

export function FighterPortrait({ fighter }: { fighter: Fighter }) {
  const image = fighter.portrait || fighter.animations.flatMap(animation => animation.frames)
    .find(frame => frame.layers.some(layer => layer.image && layer.visible && layer.opacity > 0))
    ?.layers.find(layer => layer.image && layer.visible && layer.opacity > 0)?.image
  return <span className="fighter-thumb">{image ? <img alt="" src={image} /> : <UserRound size={28} />}</span>
}

export function ArcadeScreen({ title, overline, onBack, blocked, children }: {
  title: string; overline?: string; onBack: () => void; blocked?: boolean; children: ReactNode
}) {
  useEffect(() => {
    if (blocked) return
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      onBack()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [blocked, onBack])

  return <main className="arcade-screen" aria-labelledby="arcade-title">
    <img className="arcade-backdrop" src={arena} alt="" draggable={false} />
    <div className="arcade-content">
      <button className="arcade-back" onClick={onBack}><ArrowLeft size={17} /> Volver</button>
      <header className="arcade-heading">
        {overline && <span>{overline}</span>}
        <h1 id="arcade-title">{title}</h1>
      </header>
      {children}
    </div>
  </main>
}

type SelectionProps = {
  mode: 'play' | 'training'
  blocked: boolean
  fighters: Fighter[]
  hasProjects: boolean
  choice: string
  rival: string
  onSelect: (id: string) => void
  onRival: (id: string) => void
  onStart: (fighter: Fighter, rivalId?: string) => void
  onBack: () => void
  onCreate: () => void
  onImport: () => void
}

export function RosterScreen({ mode, blocked, fighters, hasProjects, choice, rival, onSelect, onRival, onStart, onBack, onCreate, onImport }: SelectionProps) {
  const fighter = fighters.find(item => item.id === choice) ?? fighters[0]
  const opponent = fighters.find(item => item.id === rival && item.id !== fighter?.id)
  const local = mode === 'play'

  return <ArcadeScreen title="Selecciona tu luchador" overline={local ? 'Combate local' : 'Entrenamiento'} onBack={onBack} blocked={blocked}>
    {fighters.length === 0 ? <section className="roster-empty">
      <ScanLine size={32} aria-hidden="true" />
      <h2>{hasProjects ? 'Dibuja un sprite para luchar' : 'Tu biblioteca está vacía'}</h2>
      <p>{hasProjects ? 'Abre un personaje y dibuja o importa su primer fotograma.' : 'Crea un personaje o importa un archivo .fighter.'}</p>
      <div>
        <button className="button primary" onClick={onCreate}><Plus size={18} /> {hasProjects ? 'Editar personaje' : 'Crear personaje'}</button>
        <button className="button" onClick={onImport}><FolderOpen size={18} /> Importar personaje</button>
      </div>
    </section> : <>
      <div className="matchup">
        <div className="match-contender">
          <span className="match-side">JUGADOR 1</span>
          {fighter && <><FighterPortrait fighter={fighter} /><strong>{fighterName(fighter)}</strong></>}
        </div>
        <span className="match-vs" aria-label="Contra">VS</span>
        <div className="match-contender match-opponent">
          <span className="match-side">{local && opponent ? 'JUGADOR 2' : 'ENTRENAMIENTO'}</span>
          {local && opponent ? <><FighterPortrait fighter={opponent} /><strong>{fighterName(opponent)}</strong></>
            : <><span className="fighter-thumb"><img src={mannequin} alt="" /></span><strong>Maniquí</strong></>}
        </div>
      </div>
      <fieldset className="roster-grid">
        <legend>Tu luchador</legend>
        {fighters.map(item => <button key={item.id} type="button" className="roster-slot" aria-pressed={item.id === fighter?.id} onClick={() => onSelect(item.id)}>
          <FighterPortrait fighter={item} /><span>{fighterName(item)}</span>
        </button>)}
      </fieldset>
      <form className="roster-actions" onSubmit={event => {
        event.preventDefault()
        if (fighter) onStart(fighter, local ? opponent?.id : '')
      }}>
        {local && <label>Rival<select aria-label="Rival" value={opponent?.id ?? ''} onChange={event => onRival(event.target.value)}>
          <option value="">Maniquí de entrenamiento</option>
          {fighters.filter(item => item.id !== fighter?.id).map(item => <option key={item.id} value={item.id}>{fighterName(item)}</option>)}
        </select></label>}
        <button className="button primary" type="submit" disabled={!fighter}>{local ? <Swords size={19} /> : <Crosshair size={19} />} Entrar a la arena</button>
      </form>
    </>}
  </ArcadeScreen>
}
