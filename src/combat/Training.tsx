import { useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  ArrowLeft, ArrowRight, ArrowUp, ArrowDown, FastForward, Gauge, KeyRound, MoveHorizontal,
  Pause, Play, RotateCcw, ScanLine, Shield, SkipForward, SlidersHorizontal, SquarePen, Target, X,
} from 'lucide-react'
import { ScreenPager } from '../ui/ScreenPager'
import { unlockAudio } from '../audio'
import { createCombatAudio } from './combatAudio'
import { movementStates, type Fighter, type Skill } from '../model'
import { STAGE_HEIGHT, STAGE_WIDTH } from './geometry'
import { normalizeKey, parseBinding, type KeyEdge } from './input'
import { createImageCache, paintCombat } from './paint'
import {
  TICK_MS, createCombat, defaultDummySettings, resetCombatPositions, stepCombat, visualFrame,
  type Actor, type Combat, type DummySettings,
} from './simulation'
import './combat.css'

type Props = { fighter: Fighter; opponent?: Fighter; onExit: () => void; onEdit: () => void; volume: number; reducedMotion: boolean }
type Side = 0 | 1

const printNumber = (value: number) => Number(value.toFixed(1)).toLocaleString('es')
const playerKeys = ['a', 'd', 'w', 's', 'f', 'shift']
const rivalKeys = ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'slash', 'shift']
const posed = (fighter: Fighter) => fighter.animations.some(animation => animation.frames.some(frame => frame.layers.some(layer => layer.visible && layer.opacity > 0 && layer.image)))

function keysFor(fighter: Fighter, movement: readonly string[]) {
  return new Set([...movement, ...fighter.skills.flatMap(skill => parseBinding(skill.keys, skill.trigger))])
}

function Meter({ title, value, max, style }: { title: string; value: number; max: number; style: string }) {
  const ratio = Math.max(0, Math.min(1, value / (max || 1)))
  return <div className={`combat-meter ${style}`} role="meter" aria-label={title} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
    <span style={{ width: `${ratio * 100}%` }} />
  </div>
}

function HudPlayer({ actor, side, infinite }: { actor: Actor; side: Side; infinite: boolean }) {
  const title = actor.fighter.name.trim() || 'Sin nombre'
  return <div className={`combat-hud-player combat-hud-player-${side}`}>
    <div className="combat-hud-name"><strong>{title}</strong><span>{infinite ? '∞' : `${Math.ceil(actor.health)} / ${actor.fighter.stats.health}`}</span></div>
    <Meter title={`Vida de ${title}`} value={actor.health} max={actor.fighter.stats.health} style="combat-health" />
    <Meter title={`Energía de ${title}`} value={actor.energy} max={actor.fighter.stats.energy} style="combat-energy" />
  </div>
}

function DebugReadout({ state }: { state: Combat }) {
  const report = state.report
  const [player, rival] = state.actors
  const playerFrame = visualFrame(player)
  const rivalFrame = visualFrame(rival)
  const input = Object.keys(player.input.held)
  const label = (actor: Actor) => actor.attack?.skill.name || movementStates[actor.motion]
  return <section className="combat-panel combat-debug-readout" aria-label="Diagnóstico de combate">
    <h2><Gauge size={17} /> Diagnóstico</h2>
    <dl className="combat-metrics">
      <div><dt>Último daño</dt><dd>{report ? printNumber(report.damage) : '—'}</dd></div>
      <div><dt>Daño del combo</dt><dd>{report ? printNumber(report.total) : '—'}</dd></div>
      <div><dt>Impactos</dt><dd>{report?.hits ?? '—'}</dd></div>
      <div><dt>Ventaja</dt><dd>{report ? `${report.advantage > 0 ? '+' : ''}${report.advantage} t` : '—'}</dd></div>
    </dl>
    <dl className="combat-debug-details">
      <div><dt>Tu estado</dt><dd title={label(player)}>{label(player)} · F{playerFrame.index || '—'}</dd></div>
      <div><dt>Rival</dt><dd title={label(rival)}>{label(rival)} · F{rivalFrame.index || '—'}</dd></div>
      <div><dt>Retroceso</dt><dd>{report ? `${printNumber(report.knockback)} / ${printNumber(report.lift)}` : '—'}</dd></div>
      <div><dt>Hitstun / Blockstun</dt><dd>{rival.hitstun} / {rival.blockstun} t</dd></div>
      <div><dt>Último bloque</dt><dd>{player.lastAction ? `T${player.lastAction.tick} · ${actionLabels[player.lastAction.type]}` : '—'}</dd></div>
      <div><dt>Entrada</dt><dd>{input.length ? input.join(' + ').toUpperCase() : '—'}</dd></div>
    </dl>
  </section>
}

const actionLabels = { animation: 'Animación', hitbox: 'Hitbox', move: 'Desplazar', invulnerable: 'Invulnerable', restore: 'Restaurar', sound: 'Sonido', hitstop: 'Hitstop' }

export function Training({ fighter, opponent, onExit, onEdit, volume, reducedMotion }: Props) {
  const [view, setView] = useState(() => createCombat(fighter, opponent))
  const state = useRef(view)
  const canvas = useRef<HTMLCanvasElement>(null)
  const keyQueue = useRef<[KeyEdge[], KeyEdge[]]>([[], []])
  const keyOwners = useRef(new Map<string, { side: Side; key: string }[]>())
  const [paused, setPaused] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [debug, setDebug] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [dummy, setDummy] = useState<DummySettings>(defaultDummySettings)
  const options = useRef({ paused, speed, debug, dummy, volume, reducedMotion })
  options.current = { paused, speed, debug, dummy, volume, reducedMotion }
  const [audio] = useState(() => createCombatAudio(() => state.current, () => options.current.volume))

  function press(owner: string, side: Side, keys: readonly string[]) {
    if (!keys.length || keyOwners.current.has(owner)) return
    const set = [...new Set(keys)].map(key => ({ side, key }))
    const existing = [...keyOwners.current.values()].flat()
    keyOwners.current.set(owner, set)
    for (const { key } of set) {
      if (!existing.some(binding => binding.side === side && binding.key === key)) keyQueue.current[side].push({ key, down: true })
    }
  }

  function release(owner: string) {
    const keys = keyOwners.current.get(owner)
    if (!keys) return
    keyOwners.current.delete(owner)
    const remaining = [...keyOwners.current.values()].flat()
    for (const { side, key } of keys) {
      if (!remaining.some(binding => binding.side === side && binding.key === key)) keyQueue.current[side].push({ key, down: false })
    }
  }

  function releaseAll() {
    for (const owner of keyOwners.current.keys()) release(owner)
  }

  function advance() {
    const current = stepCombat(state.current, keyQueue.current, options.current.dummy)
    state.current = current
    keyQueue.current = [[], []]
    audio.update(current)
  }

  function reset(positionsOnly: boolean) {
    keyOwners.current.clear()
    keyQueue.current = [[], []]
    audio.stop()
    state.current = positionsOnly ? resetCombatPositions(state.current) : createCombat(fighter, opponent)
    setView(state.current)
  }

  useEffect(() => {
    const first = keysFor(fighter, opponent ? playerKeys : [...playerKeys, ...rivalKeys])
    const second = opponent ? keysFor(opponent, rivalKeys) : new Set<string>()
    function down(event: KeyboardEvent) {
      const target = event.target instanceof Element ? event.target : null
      if (event.repeat || event.metaKey || target?.closest('input, select, textarea, [contenteditable]') || document.querySelector('dialog[open]')) return
      if (event.key === 'Escape') {
        event.preventDefault()
        togglePause()
        return
      }
      const named = normalizeKey(event.key)
      if (target?.closest('button') && (named === 'space' || named === 'enter')) return
      const code = normalizeKey(event.code)
      const key = first.has(code) || second.has(code) ? code : named
      const heldByRival = second.has(key) && (!first.has(key) || event.altKey || event.code === 'ShiftRight')
      const side = heldByRival ? 1 : 0
      if (!(side ? second : first).has(key)) return
      event.preventDefault()
      press(`key-${event.code || key}`, side, [key])
      if ((fighter.sounds.length || opponent?.sounds.length) && options.current.volume) void unlockAudio().catch(() => undefined)
    }
    const up = (event: KeyboardEvent) => release(`key-${event.code || normalizeKey(event.key)}`)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', releaseAll)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', releaseAll)
    }
  }, [fighter, opponent])

  useEffect(() => {
    const target = canvas.current
    const context = target?.getContext('2d')
    if (!target || !context) return
    function fitCanvas() {
      if (!target) return
      const density = Math.min(2, window.devicePixelRatio || 1)
      target.width = Math.max(1, Math.round(target.clientWidth * density))
      target.height = Math.max(1, Math.round(target.clientHeight * density))
    }
    fitCanvas()
    const observer = new ResizeObserver(fitCanvas)
    observer.observe(target)
    const images = createImageCache()
    let checkpoint = 0
    let delay = 0
    let hudAt = 0
    let request = 0
    function present(time: number) {
      const current = options.current
      if (!current.paused) {
        delay += (checkpoint ? Math.min(96, time - checkpoint) : 0) * current.speed
        while (delay >= TICK_MS) {
          advance()
          delay -= TICK_MS
        }
      } else delay = 0
      checkpoint = time
      if (context) paintCombat(context, state.current, images, current.debug, current.reducedMotion)
      if (!current.paused && time - hudAt >= 33) {
        hudAt = time
        setView(state.current)
      }
      request = requestAnimationFrame(present)
    }
    request = requestAnimationFrame(present)
    return () => {
      cancelAnimationFrame(request)
      observer.disconnect()
      audio.stop()
    }
  }, [])

  function step() {
    advance()
    setView(state.current)
  }

  function togglePause() {
    const next = !options.current.paused
    options.current.paused = next
    setPaused(next)
    setView(state.current)
  }

  function movementButton(event: PointerEvent<HTMLButtonElement>, key: string) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    press(`pointer-${event.pointerId}`, 0, [key])
  }

  function commandSkill(owner: string, side: Side, skill: Skill) {
    if (view.actors[side].fighter.sounds.length && options.current.volume) void unlockAudio().catch(() => undefined)
    const keys = parseBinding(skill.keys, skill.trigger)
    if (skill.trigger === 'sequence') {
      for (const key of keys) {
        press(owner, side, [key])
        release(owner)
      }
      return
    }
    if (skill.trigger === 'double') {
      press(owner, side, keys)
      release(owner)
    }
    press(owner, side, keys)
  }

  function skillButton(event: PointerEvent<HTMLButtonElement>, side: Side, skill: Skill) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    commandSkill(`pointer-${event.pointerId}`, side, skill)
  }

  const releasePointer = (event: PointerEvent<HTMLButtonElement>) => release(`pointer-${event.pointerId}`)
  const renderSkills = (actor: Actor, side: Side) => actor.fighter.skills.length ? actor.fighter.skills.map(skill => {
    const cooldown = actor.cooldowns[skill.id] || 0
    return <button key={skill.id} className="combat-skill" onPointerDown={event => skillButton(event, side, skill)}
      onPointerUp={releasePointer} onPointerCancel={releasePointer} onLostPointerCapture={releasePointer}
      onKeyDown={event => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        if (!event.repeat) commandSkill(`skill-${side}-${skill.id}`, side, skill)
      }} onKeyUp={event => { if (event.key === 'Enter' || event.key === ' ') release(`skill-${side}-${skill.id}`) }}
      onBlur={() => release(`skill-${side}-${skill.id}`)}>
      <kbd>{skill.keys || '—'}</kbd><strong>{skill.name}</strong>{cooldown > 0 && <span>{cooldown} t</span>}
    </button>
  }) : <p>Crea una habilidad para probarla aquí.</p>

  const [player, rival] = view.actors
  const winner = !view.training && (player.health <= 0 || rival.health <= 0)
  const noDrawing = !posed(fighter)

  return <main className={'wrap combat-page' + (view.training ? ' combat-practice' : ' combat-local')} data-tools-open={toolsOpen}>
    <header className="combat-titlebar">
      <button className="arcade-back" onClick={onExit}><ArrowLeft size={17} /> Volver</button>
      <div className="combat-mode-title"><h1>{opponent ? 'Combate local' : 'Entrenamiento'}</h1><span>Azotea</span></div>
      <button className="button" onClick={onEdit}><SquarePen size={16} /> <span>Editar personaje</span></button>
    </header>
    <div className="combat-workspace">
      <div className="combat-main">
        <section className="combat-stage" aria-label="Arena">
          <div className="combat-canvas-shell">
            <canvas ref={canvas} width={STAGE_WIDTH} height={STAGE_HEIGHT} tabIndex={0} aria-label="Vista del combate" />
            <div className="combat-hud">
              <HudPlayer actor={player} side={0} infinite={false} />
              {view.training ? <Target className="combat-target" size={32} aria-hidden="true" /> : <span className="combat-versus" aria-hidden="true">VS</span>}
              <HudPlayer actor={rival} side={1} infinite={view.training && dummy.infinite} />
            </div>
            {paused && !winner && <div className="combat-pause-overlay"><strong>En pausa</strong>
              <button className="button primary" onClick={togglePause}><Play size={16} /> Volver al combate</button>
            </div>}
            {winner && <div className="combat-round-end"><strong>{player.health <= 0 && rival.health <= 0 ? 'Empate' : `Victoria de ${(player.health > 0 ? player : rival).fighter.name}`}</strong><button className="button primary" onClick={() => { reset(false); setPaused(false) }}>Volver a jugar</button></div>}
            {noDrawing && !winner && <span className="combat-empty-note">Dibuja un sprite para verlo en la arena.</span>}
            {debug && <div className="combat-legend" aria-label="Leyenda de cajas">
              <span style={{ color: '#ff7887' }}>Impacto</span><span style={{ color: '#91f7a2' }}>Daño recibido</span><span style={{ color: '#8bceff' }}>Empuje</span><span style={{ color: '#dfaaff' }}>Agarre</span><span style={{ color: '#ffe188' }}>Anclaje</span>
            </div>}
          </div>
          <div className="combat-transport">
            <button className="button combat-transport-play" onClick={togglePause}>
              {paused ? <Play size={16} /> : <Pause size={16} />}{paused ? 'Reanudar' : 'Pausar'}
            </button>
            {view.training && <><button className="button" title="Avanzar un tick" aria-label="Avanzar un tick" onClick={step} disabled={!paused}><SkipForward size={16} /><span>Un tick</span></button>
            <label className="combat-speed" title="Velocidad de simulación"><FastForward size={16} />
              <select aria-label="Velocidad de simulación" value={speed} onChange={event => setSpeed(Number(event.target.value))}>
                <option value={1}>1×</option><option value={0.5}>0,5×</option><option value={0.25}>0,25×</option>
              </select>
            </label>
            <button className={`button ${debug ? 'combat-selected' : ''}`} aria-pressed={debug} aria-label="Cajas" title="Mostrar cajas de colisión" onClick={() => setDebug(value => !value)}><ScanLine size={16} /><span>Cajas</span></button>
            <button type="button" className="button combat-lab-toggle" aria-label="Herramientas de entrenamiento"
              aria-expanded={toolsOpen} aria-controls="training-lab" onClick={() => setToolsOpen(open => !open)}>
              <SlidersHorizontal size={16} /> <span>Laboratorio</span>
            </button>
            <span className="combat-tick" aria-label={`Tick ${view.tick}`}>TICK {String(view.tick).padStart(4, '0')}</span></>}
            {!view.training && <span className="combat-tick"><kbd>Esc</kbd> Pausa</span>}
          </div>
        </section>
        <section className="combat-panel combat-commands" aria-label="Controles de combate">
          <h2><KeyRound size={16} /> Controles</h2>
          <div className="combat-movement">
            {([
              ['a', 'Izquierda', ArrowLeft], ['d', 'Derecha', ArrowRight], ['w', 'Saltar', ArrowUp], ['s', 'Agacharse', ArrowDown], ['f', 'Bloquear', Shield],
            ] as const).map(([key, label, Icon]) => <button key={key} className="combat-key" aria-label={label} title={label}
              onPointerDown={event => movementButton(event, key)} onPointerUp={releasePointer} onPointerCancel={releasePointer} onLostPointerCapture={releasePointer}
              onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); press(`move-${key}`, 0, [key]) } }}
              onBlur={() => release(`move-${key}`)} onKeyUp={event => { if (event.key === 'Enter' || event.key === ' ') release(`move-${key}`) }}>
              <Icon size={14} /><kbd>{key.toUpperCase()}</kbd>
            </button>)}
            <span className="combat-key-note"><kbd>Shift</kbd> Correr <span>·</span> Doble toque <kbd>A</kbd> <kbd>D</kbd> Dash</span>
          </div>
          {opponent && <p className="combat-opponent-help">Rival con flechas, <kbd>/</kbd> para bloquear y <kbd>Alt</kbd> para las teclas de habilidades compartidas.</p>}
          <ScreenPager label="Habilidades de entrenamiento" axis="x"><div className="combat-skills">{renderSkills(player, 0)}</div></ScreenPager>
          {opponent && <div className="combat-skills combat-rival-skills">{renderSkills(rival, 1)}</div>}
        </section>
      </div>
      {view.training && toolsOpen && <aside id="training-lab" className="combat-sidebar" aria-label="Laboratorio">
        <header className="combat-lab-header">
          <strong>Laboratorio</strong>
          <button className="icon-button" type="button" aria-label="Cerrar laboratorio" onClick={() => {
            setToolsOpen(false)
            document.querySelector<HTMLButtonElement>('.combat-lab-toggle')?.focus()
          }}><X size={18} /></button>
        </header>
        <ScreenPager label="Opciones del laboratorio">
        <section className="combat-panel">
          <h2><Target size={17} /> Maniquí</h2>
          <label className="combat-dummy-mode">Comportamiento
            <select value={dummy.mode} onChange={event => setDummy(value => ({ ...value, mode: event.target.value as DummySettings['mode'] }))}>
              <option value="idle">Inmóvil</option><option value="block">Bloquear</option><option value="jump">Saltar</option><option value="move">Moverse</option><option value="attack">Atacar</option>
            </select>
          </label>
          <div className="combat-dummy-checks">
            <label><input type="checkbox" checked={dummy.infinite} onChange={event => setDummy(value => ({ ...value, infinite: event.target.checked }))} /> Vida infinita</label>
            <label><input type="checkbox" checked={dummy.recover} onChange={event => setDummy(value => ({ ...value, recover: event.target.checked }))} /> Recuperación automática</label>
          </div>
        </section>
        <DebugReadout state={view} />
        <div className="combat-reset">
          <button className="button" onClick={() => reset(true)}><MoveHorizontal size={16} /> Reiniciar posiciones</button>
          <button className="button" onClick={() => reset(false)}><RotateCcw size={16} /> Restablecer combate</button>
        </div>
        </ScreenPager>
      </aside>}
    </div>
  </main>
}
