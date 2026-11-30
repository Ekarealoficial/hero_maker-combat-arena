import { useState } from 'react'
import { ScreenPager } from '../ui/ScreenPager'
import { ArrowRight, Check, ChevronDown, ChevronUp, GitBranch, List, Plus, Scan, Swords, Trash2 } from 'lucide-react'
import { parseBinding } from '../combat/input'
import { id, makeSkill, type Action, type ActionType, type Animation, type Fighter, type Frame, type Skill, type Trigger } from '../model'
import { Field, FramePreview, NumberField } from './fields'

const actions: Record<ActionType, string> = {
  animation: 'Reproducir animación', hitbox: 'Cambiar hitbox', move: 'Desplazar',
  invulnerable: 'Invulnerabilidad', restore: 'Restaurar', sound: 'Reproducir sonido', hitstop: 'Aplicar hitstop',
}
const inputModes: Record<Trigger, string> = {
  press: 'Pulsación o combinación', release: 'Soltar', double: 'Doble pulsación',
  hold: 'Mantener', sequence: 'Secuencia',
}
const numberFields: { key: 'energy' | 'cooldown' | 'damage' | 'startup' | 'active' | 'recovery' | 'knockback' | 'lift' | 'hitstun' | 'blockstun' | 'hitstop' | 'priority' | 'maxHits' | 'hitInterval'; label: string; min?: number; max: number }[] = [
  { key: 'damage', label: 'Daño', max: 10000 }, { key: 'energy', label: 'Coste de energía', max: 10000 },
  { key: 'cooldown', label: 'Reutilización (ticks)', max: 3600 }, { key: 'startup', label: 'Preparación (ticks)', max: 3600 },
  { key: 'active', label: 'Ventana activa (ticks)', max: 3600 }, { key: 'recovery', label: 'Recuperación (ticks)', max: 3600 },
  { key: 'knockback', label: 'Retroceso horizontal', min: -1000, max: 1000 }, { key: 'lift', label: 'Impulso vertical', min: -1000, max: 1000 },
  { key: 'hitstun', label: 'Aturdimiento (ticks)', max: 3600 }, { key: 'blockstun', label: 'Aturdimiento al bloquear', max: 3600 },
  { key: 'hitstop', label: 'Pausa de impacto (ticks)', max: 3600 }, { key: 'priority', label: 'Prioridad', min: -1000, max: 1000 },
  { key: 'maxHits', label: 'Impactos máximos', min: 1, max: 1000 }, { key: 'hitInterval', label: 'Intervalo entre impactos', max: 3600 },
]

const phaseFields = ['startup', 'active', 'recovery'] as const
const overviewFields = ['damage', 'energy', 'startup', 'active', 'recovery'] as const

export function getSkillSetup(fighter: Fighter, skill: Skill) {
  const clip = fighter.animations.find(item => item.id === skill.animation)
  const impactFrame = clip?.frames.find(frame => frame.boxes.some(box => box.kind === 'hit' && box.w > 0 && box.h > 0))
  return {
    clip, impactFrame, hasImpact: Boolean(impactFrame), hasInput: parseBinding(skill.keys, skill.trigger).length > 0,
    hasActiveWindow: skill.active > 0 || skill.actions.some(action => action.type === 'hitbox' && action.value !== 0),
  }
}

export function Skills({ fighter, onChange, mode, selected, onSelect, defaultAnimation, onEditHitbox }: {
  fighter: Fighter; onChange: (skills: Skill[]) => void; mode: 'skills' | 'effects' | 'controls';
  selected: string; onSelect: (id: string) => void; defaultAnimation: string; onEditHitbox: (clip: Animation, frame?: Frame) => void;
}) {
  const [view, setView] = useState<'timeline' | 'graph'>('timeline')
  const [connectFrom, setConnectFrom] = useState('')
  const skill = fighter.skills.find(item => item.id === selected) ?? fighter.skills[0]
  const setup = skill && getSkillSetup(fighter, skill)
  const clip = setup?.clip
  const currentActions = [...(skill?.actions ?? [])].sort((left, right) => left.tick - right.tick)
  const conflict = setup?.hasInput && fighter.skills.some(item =>
    item.id !== skill.id && item.trigger === skill.trigger && sameKeys(skill, item) &&
    (item.condition === 'any' || skill.condition === 'any' || item.condition === skill.condition))

  function add() {
    const next = makeSkill(defaultAnimation)
    onChange([...fighter.skills, next])
    onSelect(next.id)
  }

  function change(change: Partial<Skill>) {
    if (skill) onChange(fighter.skills.map(item => item.id === skill.id ? { ...item, ...change } : item))
  }

  function changeAction(value: Action) {
    change({ actions: skill.actions.map(item => item.id === value.id ? value : item) })
  }

  function addAction(type: ActionType = 'move') {
    const previousTick = currentActions.at(-1)?.tick ?? -1
    change({ actions: [...skill.actions, { id: id(), type, tick: Math.min(3600, previousTick + 1), value: type === 'hitbox' ? 1 : 4, ref: '' }] })
  }

  function reorder(from: string, to: string) {
    if (!from || from === to) return
    const entries = [...currentActions]
    const source = entries.findIndex(item => item.id === from)
    const destination = entries.findIndex(item => item.id === to)
    if (source < 0 || destination < 0) return
    const ticks = entries.map(item => item.tick)
    const [moved] = entries.splice(source, 1)
    entries.splice(destination, 0, moved)
    change({ actions: entries.map((item, index) => ({ ...item, tick: ticks[index] })) })
  }

  function connectTo(to: string) {
    const from = connectFrom
    setConnectFrom('')
    if (!from || from === to) return
    const source = currentActions.find(item => item.id === from)
    if (!source) return
    const entries = currentActions.filter(item => item.id !== from)
    const target = entries.findIndex(item => item.id === to)
    if (target < 0) return
    entries.splice(target + 1, 0, { ...source, tick: entries[target].tick })
    change({ actions: entries })
  }

  function inputFields() {
    return <div className="editor-field-grid">
      <Field label="Tipo de entrada"><select value={skill.trigger} onChange={event => change({ trigger: event.target.value as Trigger })}>
        {Object.entries(inputModes).map(([mode, label]) => <option key={mode} value={mode}>{label}</option>)}
      </select></Field>
      <Field label="Teclas"><input value={skill.keys} maxLength={80} onChange={event => change({ keys: event.target.value })} placeholder={skill.trigger === 'sequence' ? 'A, D, J' : 'S + J'} /></Field>
      <Field label="Condición de activación"><select value={skill.condition} onChange={event => change({ condition: event.target.value as Skill['condition'] })}>
        <option value="any">Cualquiera</option><option value="ground">En el suelo</option><option value="air">En el aire</option>
      </select></Field>
    </div>
  }

  function actionEditor(action: Action, index: number) {
    return <article className="action-card" key={action.id} draggable onDragStart={event => { event.dataTransfer.setData('text/plain', action.id) }}
      onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); reorder(event.dataTransfer.getData('text/plain'), action.id) }}>
      <div className="editor-row action-title">
        <strong>{actions[action.type]}</strong>
        <span className="action-tick">{action.tick} t</span>
        {view === 'timeline' && mode === 'skills' && <>
          <button className="icon-button" title="Mover bloque antes" aria-label="Mover bloque antes" disabled={index === 0} onClick={() => reorder(action.id, currentActions[index - 1].id)}><ChevronUp size={16} /></button>
          <button className="icon-button" title="Mover bloque después" aria-label="Mover bloque después" disabled={index === currentActions.length - 1} onClick={() => reorder(action.id, currentActions[index + 1].id)}><ChevronDown size={16} /></button>
        </>}
        <button className="icon-button" title="Eliminar bloque" aria-label="Eliminar bloque" onClick={() => change({ actions: skill.actions.filter(item => item.id !== action.id) })}><Trash2 size={15} /></button>
      </div>
      <div className="action-fields">
        <NumberField label="Tick" min={0} max={3600} value={action.tick} onChange={tick => changeAction({ ...action, tick })} />
        <Field label="Acción"><select value={action.type} onChange={event => changeAction({ ...action, type: event.target.value as ActionType, ref: '', value: 1 })}>
          {Object.entries(actions).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
        </select></Field>
        {action.type === 'animation' && <Field label="Animación"><select value={action.ref} onChange={event => changeAction({ ...action, ref: event.target.value })}>
          <option value="">Selecciona una animación</option>{fighter.animations.map(item => <option key={item.id} value={item.id}>{item.name || 'Sin nombre'}</option>)}
        </select></Field>}
        {action.type === 'sound' && <Field label="Audio"><select value={action.ref} onChange={event => changeAction({ ...action, ref: event.target.value })}>
          <option value="">Selecciona un sonido</option>{fighter.sounds.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></Field>}
        {action.type === 'hitbox' && <Field label="Estado"><select value={action.value ? 1 : 0} onChange={event => changeAction({ ...action, value: Number(event.target.value) })}>
          <option value={1}>Activar</option><option value={0}>Desactivar</option>
        </select></Field>}
        {action.type === 'restore' && <Field label="Recurso"><select value={action.ref} onChange={event => changeAction({ ...action, ref: event.target.value })}>
          <option value="">Vida</option><option value="energy">Energía</option>
        </select></Field>}
        {action.type !== 'animation' && action.type !== 'sound' && action.type !== 'hitbox' &&
          <NumberField label={action.type === 'move' ? 'Distancia' : action.type === 'restore' ? 'Cantidad' : 'Duración (ticks)'}
            min={action.type === 'move' ? -1000 : 0} max={3600} value={action.value} onChange={value => changeAction({ ...action, value })} />}
      </div>
      {view === 'graph' && mode === 'skills' && <button className="text-button" onClick={() => {
        if (connectFrom) connectTo(action.id)
        else setConnectFrom(action.id)
      }}><GitBranch size={14} /> {connectFrom === action.id ? 'Cancelar conexión' : connectFrom ? 'Conectar después de este nodo' : 'Mover este nodo después de otro'}</button>}
    </article>
  }

  function combatFields(fields: typeof numberFields) {
    return <div className="editor-field-grid">
      {fields.map(({ key, label, min, max }) => <NumberField key={key} label={label} value={skill[key]} min={min} max={max} onChange={value => change({ [key]: value })} />)}
    </div>
  }

  return <div className="skills-grid">
    <aside className="editor-panel editor-fields skill-list" aria-label="Lista de habilidades">
      <div className="skill-heading"><h2>Habilidades</h2><span className="skill-total">{fighter.skills.length}</span></div>
      <button className="button primary" disabled={fighter.skills.length >= 256} onClick={add}><Plus size={17} /> Crear habilidad</button>
      {fighter.skills.map(item => <button className="skill-list-item" aria-pressed={skill?.id === item.id} key={item.id} onClick={() => { onSelect(item.id); setConnectFrom('') }}>
        <Swords size={17} aria-hidden="true" /><span>{item.name || 'Sin nombre'}</span>{item.keys && <kbd>{item.keys}</kbd>}
      </button>)}
    </aside>
    <section className="editor-panel editor-fields skill-properties">
      {!skill && <div className="skill-empty">
        <span className="skill-empty-emblem"><Swords size={42} aria-hidden="true" /></span>
        <h2>Crea tu primer ataque</h2>
        <p>Vincula una animación con cajas de impacto y elige la tecla que la activa.</p>
      </div>}
      {skill && setup && <>
        <div className="skill-heading skill-page-heading">
          <div><span className="editor-overline">{mode === 'effects' ? 'EFECTOS' : mode === 'controls' ? 'CONTROLES' : 'ATAQUE'}</span>
            <h2>{skill.name || 'Sin nombre'}</h2></div>
          {mode === 'skills' && <button className="icon-button" aria-label="Eliminar habilidad" title="Eliminar habilidad" onClick={() => {
            onChange(fighter.skills.filter(item => item.id !== skill.id))
            setConnectFrom('')
          }}><Trash2 size={18} /></button>}
        </div>
        {mode === 'skills' && <>
          <div className="skill-overview">
            <div className="skill-preview">
              {clip ? <FramePreview fighter={fighter} frame={setup.impactFrame ?? clip.frames[0]} boxed /> : <Swords size={34} aria-hidden="true" />}
              <span>{setup.clip?.name || 'Sin animación'}</span>
              {clip && <button className="text-button" onClick={() => onEditHitbox(clip, setup.impactFrame)}><Scan size={15} /> Editar cajas</button>}
            </div>
            <div className="skill-setup">
              <div className="editor-field-grid">
                <Field label="Nombre de la habilidad"><input maxLength={64} value={skill.name} onChange={event => change({ name: event.target.value })} /></Field>
                <Field label="Animación"><select value={skill.animation} onChange={event => change({ animation: event.target.value })}>
                  <option value="">Sin asignar</option>{fighter.animations.map(item => <option key={item.id} value={item.id}>{item.name || 'Sin nombre'}</option>)}
                </select></Field>
              </div>
              {inputFields()}
              <ul className="skill-checks" aria-label="Preparación del ataque">
                <li data-ready={setup.hasImpact}>{setup.hasImpact ? <Check size={14} aria-hidden="true" /> : <Scan size={14} aria-hidden="true" />}
                  {setup.hasImpact ? 'Caja de impacto presente' : 'Falta una caja de impacto'}</li>
                <li data-ready={setup.hasInput}>{setup.hasInput && <Check size={14} aria-hidden="true" />}{setup.hasInput ? 'Tecla asignada' : 'Falta asignar una tecla'}</li>
                {!setup.hasActiveWindow && <li data-ready={false}>Falta una ventana activa</li>}
              </ul>
              {conflict && <p className="editor-warning" role="status">La misma entrada activa más de una habilidad.</p>}
            </div>
          </div>
          <section className="skill-window" aria-label="Ventana de ataque">
            <div className="skill-heading"><h3>Ventana de ataque</h3><span className="tick-counter">{skill.startup + skill.active + skill.recovery} ticks</span></div>
            <div className="skill-phase-meter" role="img" aria-label={`Preparación ${skill.startup} ticks, Ventana activa ${skill.active} ticks, Recuperación ${skill.recovery} ticks`}>
              {phaseFields.map(key => <span key={key} data-phase={key} style={{ flexGrow: skill[key] }} />)}
            </div>
            <div className="skill-phase-labels" aria-hidden="true"><span>Preparación</span><span>Impacto</span><span>Recuperación</span></div>
            {combatFields(numberFields.filter(({ key }) => overviewFields.some(field => field === key)))}
          </section>
          <details className="attack-fields">
            <summary>Ajustes avanzados</summary>
            <Field label="Descripción"><input maxLength={1000} value={skill.description} onChange={event => change({ description: event.target.value })} /></Field>
            {combatFields(numberFields.filter(({ key }) => !overviewFields.some(field => field === key)))}
            <label className="editor-check"><input type="checkbox" checked={skill.guardBreak} onChange={event => change({ guardBreak: event.target.checked })} /> Romper guardia</label>
          </details>
        </>}
        {mode === 'controls' && <>
          {inputFields()}
          {conflict && <p className="editor-warning">La misma entrada activa más de una habilidad.</p>}
          <p>Usa «+» entre teclas simultáneas y comas para secuencias. En entrenamiento usa <kbd>A</kbd> <kbd>D</kbd> para moverte, <kbd>W</kbd> para saltar y <kbd>F</kbd> para bloquear.</p>
        </>}
        {mode === 'effects' && <>
          <div className="editor-row">
            <button className="button" disabled={skill.actions.length >= 512} onClick={() => addAction('sound')}><Plus size={16} /> Sonido</button>
            <button className="button" disabled={skill.actions.length >= 512} onClick={() => addAction('hitstop')}><Plus size={16} /> Hitstop</button>
            <button className="button" disabled={skill.actions.length >= 512} onClick={() => addAction('invulnerable')}><Plus size={16} /> Invulnerabilidad</button>
          </div>
          {currentActions.filter(item => ['sound', 'hitstop', 'invulnerable'].includes(item.type)).map(actionEditor)}
        </>}
        {mode === 'skills' && <section className="action-section">
          <div className="skill-heading"><h3>Bloques de acción</h3><button className="button" disabled={skill.actions.length >= 512} onClick={() => addAction()}><Plus size={17} /> Añadir bloque</button></div>
          <div className="editor-row action-toggle">
            <button className="button" aria-pressed={view === 'timeline'} onClick={() => { setView('timeline'); setConnectFrom('') }}><List size={16} /> Línea de tiempo</button>
            <button className="button" aria-pressed={view === 'graph'} onClick={() => setView('graph')}><GitBranch size={16} /> Nodos</button>
          </div>
          {currentActions.length === 0 && <p>Añade bloques para cambiar la animación, activar cajas o reproducir sonidos durante el ataque.</p>}
          {view === 'graph' ? <ScreenPager label="Nodos de habilidad" axis="x" resetKey={skill.id}>
            <div className="action-graph">
              {currentActions.map((action, index) => <div className="graph-step" key={action.id}>
                {index > 0 && <ArrowRight className="graph-arrow" size={19} aria-hidden="true" />}{actionEditor(action, index)}
              </div>)}
            </div>
          </ScreenPager> : <div className="action-timeline">{currentActions.map(actionEditor)}</div>}
        </section>}
      </>}
    </section>
  </div>
}

function sameKeys(first: Skill, second: Skill) {
  const normalize = (value: Skill) => {
    const keys = parseBinding(value.keys, value.trigger)
    return (value.trigger === 'sequence' ? keys : keys.sort()).join('+')
  }
  return normalize(first) === normalize(second)
}
