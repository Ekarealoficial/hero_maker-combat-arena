import { useState } from 'react'
import { ArrowDownToLine, CircuitBoard, Copy, Crosshair, FolderOpen, Heart, Layers, Pencil, Plus, Swords, Trash2, Zap } from 'lucide-react'
import type { Fighter } from '../model'
import { ArcadeScreen } from './ArcadeScreen'
import { FighterArtwork, fighterName } from './FighterArtwork'

type Props = {
  fighters: Fighter[]
  initialId: string
  canCreate: boolean
  blocked: boolean
  onBack: () => void
  onCreate: () => void
  onImport: () => void
  onEdit: (value: Fighter) => void
  onTrain: (value: Fighter) => void
  onDuplicate: (value: Fighter) => void
  onExport: (value: Fighter) => void
  onDelete: (value: Fighter) => void
}

export function ForgeLibrary({ fighters, initialId, canCreate, blocked, onBack, onCreate, onImport, onEdit, onTrain, onDuplicate, onExport, onDelete }: Props) {
  const [selection, setSelection] = useState(initialId)
  const fighter = fighters.find(item => item.id === selection) ?? fighters[0]
  const painted = fighter?.animations.some(animation => animation.frames.some(frame => frame.layers.some(layer => layer.image && layer.visible && layer.opacity > 0)))

  return <ArcadeScreen title="Taller de luchadores" mode="forge" blocked={blocked} onBack={onBack}>
    {!fighter ? <div className="forge-empty">
      <div>
        <CircuitBoard size={35} aria-hidden="true" />
        <h2>{canCreate ? 'Crea tu primer luchador' : 'Abriendo el taller…'}</h2>
        <p>Dibuja su sprite, arma sus ataques y ponlo a prueba.</p>
        <div className="forge-start-actions">
          <button className="button primary" disabled={!canCreate} onClick={onCreate}><Plus size={19} /> Crear personaje</button>
          <button className="button" onClick={onImport}><FolderOpen size={18} /> Importar personaje</button>
        </div>
      </div>
    </div> : <>
      <section className="forge-preview" aria-label="Luchador seleccionado">
        <div className="forge-character-art"><FighterArtwork fighter={fighter} /></div>
        <div className="forge-preview-copy">
          <h2>{fighterName(fighter)}</h2>
          {fighter.description.trim() && <p>{fighter.description}</p>}
          <dl className="forge-stats">
            <div><dt><Heart size={14} /> Vida</dt><dd>{fighter.stats.health}</dd></div>
            <div><dt><Zap size={14} /> Energía</dt><dd>{fighter.stats.energy}</dd></div>
            <div><dt><Swords size={14} /> Habilidades</dt><dd>{fighter.skills.length}</dd></div>
            <div><dt><Layers size={14} /> Sprite</dt><dd>{fighter.width} × {fighter.height}</dd></div>
          </dl>
          <div className="forge-commands">
            <button className="button primary" onClick={() => onEdit(fighter)}><Pencil size={16} /> Editar luchador</button>
            <button className="button" disabled={!painted} title={painted ? undefined : 'Dibuja un sprite para probarlo'} onClick={() => onTrain(fighter)}><Crosshair size={16} /> Probar</button>
          </div>
          <div className="forge-file-actions">
            <button className="text-button" onClick={() => onDuplicate(fighter)}><Copy size={15} /> Duplicar</button>
            <button className="text-button" onClick={() => onExport(fighter)}><ArrowDownToLine size={15} /> Exportar</button>
            <button className="text-button" onClick={() => onDelete(fighter)}><Trash2 size={15} /> Eliminar</button>
          </div>
        </div>
      </section>
      <div className="forge-rail" role="group" aria-label="Biblioteca de luchadores">
        {fighters.map(item => <button className="duel-tile" type="button" key={item.id} aria-pressed={item.id === fighter.id}
          onClick={() => setSelection(item.id)} onDoubleClick={() => onEdit(item)}>
          <FighterArtwork fighter={item} portrait /><span>{fighterName(item)}</span>
        </button>)}
        <button className="duel-tile forge-file-tile" disabled={!canCreate} onClick={onCreate}><Plus size={25} /><span>Crear personaje</span></button>
        <button className="duel-tile forge-file-tile" onClick={onImport}><FolderOpen size={24} /><span>Importar</span></button>
      </div>
    </>}
  </ArcadeScreen>
}
