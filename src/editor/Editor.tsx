import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Copy,
  Crosshair, Film, Footprints, Gamepad2, Info, Layers3, Pause, Play, Plus, Save, SlidersHorizontal,
  Swords, Trash2, Upload, Volume2, Zap,
} from 'lucide-react'
import { playSound } from '../audio'
import { download, paintFrame, readData, readPortrait } from '../files'
import { frameAt, id, makeAnimation, makeFrame, makeLayer, movementStates, resizeFighterCanvas, type Animation, type Fighter, type Frame, type Movement, type Sound, type Stats } from '../model'
import { PixelEditor } from './PixelEditor'
import { Field, NumberField } from './fields'
import { Skills } from './Skills'
import './editor.css'

type Props = {
  fighter: Fighter; onChange: (value: Fighter) => void; onBack: () => void; onTest: () => void;
  onExport: () => void; onError: (message: string) => void; saveState: string; volume: number;
}
const tabs = [
  ['info', 'Información', Info], ['stats', 'Estadísticas', SlidersHorizontal], ['sprites', 'Sprites', Layers3],
  ['animation', 'Animaciones', Film], ['movement', 'Movimiento', Footprints], ['skills', 'Habilidades', Swords],
  ['effects', 'Efectos', Zap], ['sounds', 'Sonidos', Volume2], ['controls', 'Controles', Gamepad2], ['test', 'Pruebas', Crosshair],
] as const
type Tab = typeof tabs[number][0]

const statFields: { key: Exclude<keyof Stats, 'facing'>; label: string; min: number; max: number; step?: number }[] = [
  { key: 'health', label: 'Vida máxima', min: 1, max: 10_000 },
  { key: 'energy', label: 'Energía máxima', min: 0, max: 10_000 },
  { key: 'regen', label: 'Regeneración por segundo', min: 0, max: 1000, step: 0.1 },
  { key: 'speed', label: 'Velocidad', min: 0, max: 30, step: 0.1 },
  { key: 'jump', label: 'Fuerza de salto', min: 0, max: 35, step: 0.1 },
  { key: 'gravity', label: 'Gravedad', min: 0, max: 5, step: 0.05 },
  { key: 'weight', label: 'Peso', min: 0.1, max: 20, step: 0.1 },
  { key: 'acceleration', label: 'Aceleración', min: 0, max: 10, step: 0.05 },
  { key: 'friction', label: 'Fricción', min: 0, max: 1, step: 0.05 },
  { key: 'size', label: 'Escala del personaje', min: 0.1, max: 4, step: 0.1 },
  { key: 'resistance', label: 'Resistencia al retroceso', min: 0, max: 1, step: 0.05 },
]

export function Editor({ fighter, onChange, onBack, onTest, onExport, onError, saveState, volume }: Props) {
  const latestFighter = useRef(fighter)
  latestFighter.current = fighter
  const [tab, setTab] = useState<Tab>('sprites')
  const [animationId, setAnimationId] = useState(fighter.animations[0]?.id ?? '')
  const [frameId, setFrameId] = useState(fighter.animations[0]?.frames[0]?.id ?? '')
  const [playing, setPlaying] = useState(false)
  const [tick, setTick] = useState(0)
  const [speed, setSpeed] = useState(1)
  const playFrom = useRef(0)
  const [copy, setCopy] = useState<Frame>()
  const [drag, setDrag] = useState('')
  const [animationMenu, setAnimationMenu] = useState(false)
  const animation = fighter.animations.find(item => item.id === animationId) ?? fighter.animations[0]
  const frame = animation.frames.find(item => item.id === frameId) ?? animation.frames[0]
  const index = animation.frames.indexOf(frame)
  const totalTicks = animation.frames.reduce((total, item) => total + item.ticks, 0)
  const playFrame = tab === 'animation' ? frameAt(animation, tick) ?? frame : frame
  const hasArtwork = fighter.animations.some(item => item.frames.some(item => item.layers.some(layer => layer.image)))

  useEffect(() => {
    if (!playing) return
    const start = performance.now()
    let raf = 0
    function update(now: number) {
      const current = playFrom.current + Math.floor((now - start) * 0.06 * speed)
      setTick(animation.loop ? current % totalTicks : Math.min(current, totalTicks - 1))
      if (!animation.loop && current >= totalTicks) {
        setFrameId(animation.frames.at(-1)!.id)
        setPlaying(false)
      } else {
        raf = requestAnimationFrame(update)
      }
    }
    raf = requestAnimationFrame(update)
    return () => cancelAnimationFrame(raf)
  }, [playing, totalTicks, animation, speed])

  function patch(update: Partial<Fighter>) {
    onChange({ ...latestFighter.current, ...update })
  }

  function editAnimation(value: Animation) {
    patch({ animations: fighter.animations.map(item => item.id === value.id ? value : item) })
  }

  function editFrame(value: Frame) {
    editAnimation({ ...animation, frames: animation.frames.map(item => item.id === value.id ? value : item) })
  }

  function selectFrame(value: Frame) {
    setPlaying(false)
    setFrameId(value.id)
    const slot = animation.frames.indexOf(value)
    setTick(slot < 0 ? 0 : animation.frames.slice(0, slot).reduce((sum, item) => sum + item.ticks, 0))
  }

  function selectAnimation(value: Animation) {
    setAnimationId(value.id)
    selectFrame(value.frames[0])
    setTick(0)
    setAnimationMenu(false)
  }

  function addAnimation() {
    if (fighter.animations.length >= 64) return
    const value = makeAnimation('Animación ' + (fighter.animations.length + 1))
    patch({ animations: [...fighter.animations, value] })
    selectAnimation(value)
  }

  function removeAnimation() {
    if (fighter.animations.length === 1) return
    const remaining = fighter.animations.filter(item => item.id !== animation.id)
    const movement = Object.fromEntries(Object.entries(fighter.movement).filter(([, anim]) => anim !== animation.id))
    patch({
      animations: remaining, movement,
      skills: fighter.skills.map(skill => ({
        ...skill, animation: skill.animation === animation.id ? '' : skill.animation,
        actions: skill.actions.map(action => action.type === 'animation' && action.ref === animation.id ? { ...action, ref: '' } : action),
      })),
    })
    selectAnimation(remaining[0])
  }

  function insertFrame(value: Frame) {
    if (animation.frames.length >= 120) return
    const frames = [...animation.frames]
    frames.splice(index + 1, 0, value)
    editAnimation({ ...animation, frames })
    selectFrame(value)
    setTick(frames.slice(0, index + 1).reduce((sum, item) => sum + item.ticks, 0))
  }

  function cloneFrame(value: Frame): Frame {
    return { ...structuredClone(value), id: id(), layers: value.layers.map(layer => ({ ...layer, id: id() })), boxes: value.boxes.map(box => ({ ...box, id: id() })) }
  }

  function shiftFrame(from: number, to: number) {
    if (from < 0 || to < 0 || from === to || to >= animation.frames.length) return
    const frames = [...animation.frames]
    const [value] = frames.splice(from, 1)
    frames.splice(to, 0, value)
    editAnimation({ ...animation, frames })
    const position = frames.findIndex(item => item.id === frame.id)
    setTick(frames.slice(0, position).reduce((sum, item) => sum + item.ticks, 0))
  }

  function deleteFrame() {
    if (animation.frames.length === 1) return
    const frames = animation.frames.filter(item => item.id !== frame.id)
    editAnimation({ ...animation, frames })
    const next = Math.min(index, frames.length - 1)
    selectFrame(frames[next])
    setTick(frames.slice(0, next).reduce((sum, item) => sum + item.ticks, 0))
  }

  function importFrames(images: string[], width: number, height: number) {
    const frames = images.slice(0, 120).map(image => ({ ...makeFrame(), layers: [{ ...makeLayer(), image }] }))
    if (!frames.length) return
    const imported = { id: id(), name: 'Sprites importados', loop: true, frames }
    if (fighter.animations.length >= 64) {
      onError('Hay 64 animaciones. Elimina una antes de importar una lámina.')
      return
    }
    const resized = resizeFighterCanvas(fighter, width, height)
    onChange({ ...resized, animations: [...resized.animations, imported] })
    selectAnimation(imported)
  }

  async function exportSheet() {
    try {
      const canvas = document.createElement('canvas')
      canvas.width = fighter.width * animation.frames.length
      canvas.height = fighter.height
      const context = canvas.getContext('2d')!
      await Promise.all(animation.frames.map((item, slot) => paintFrame(context, item, fighter.width, fighter.height, slot * fighter.width)))
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('No se pudo exportar la lámina.')
      download(blob, animation.name + '.png')
    } catch (error) { onError(error instanceof Error ? error.message : 'Error al exportar la lámina.') }
  }

  function switchTab(value: Tab) {
    setPlaying(false)
    setTab(value)
  }

  return <main className="editor">
    <div className="editor-header">
      <div className="editor-heading">
        <button className="icon-button" aria-label="Volver a personajes" title="Volver a personajes" onClick={onBack}><ArrowLeft size={20} /></button>
        <div><span className="editor-overline">EDITOR DE PERSONAJES</span><h1>{fighter.name.trim() || 'Sin nombre'}</h1></div>
      </div>
      <div className="editor-header-actions">
        <span className="save-state" role="status"><Save size={14} /> {saveState}</span>
        <button className="button" onClick={onExport}><ArrowDownToLine size={17} /> Exportar</button>
        <button className="button primary" onClick={onTest}><Play size={16} /> Probar</button>
      </div>
    </div>
    <nav className="editor-nav" aria-label="Herramientas del personaje">
      {tabs.map(([key, label, Icon]) => <button key={key} aria-current={tab === key ? 'page' : undefined} onClick={() => switchTab(key)}><Icon size={16} /> {label}</button>)}
    </nav>

    {(tab === 'sprites' || tab === 'animation') && <>
      {tab === 'sprites' ? <PixelEditor fighter={fighter} frame={frame} previous={animation.frames[index - 1]} next={animation.frames[index + 1]}
        onFrame={editFrame} onResize={(width, height) => onChange(resizeFighterCanvas(fighter, width, height))} onPortrait={image => patch({ portrait: image })}
        onImportFrames={importFrames} onExportSheet={() => void exportSheet()} />
        : <div className="editor-panel animation-panel">
          <div className="animation-preview"><FramePreview fighter={fighter} frame={playFrame} boxed /></div>
          <div className="animation-controls">
            <h2>Editar animación</h2>
            <Field label="Nombre"><input maxLength={64} value={animation.name} onChange={event => editAnimation({ ...animation, name: event.target.value })} /></Field>
            <Field label="Velocidad de vista previa"><select value={speed} onChange={event => { playFrom.current = tick; setSpeed(Number(event.target.value)) }}>
              <option value={0.25}>0,25×</option><option value={0.5}>0,5×</option><option value={1}>1×</option><option value={2}>2×</option>
            </select></Field>
            <label className="editor-check"><input type="checkbox" checked={animation.loop} onChange={event => editAnimation({ ...animation, loop: event.target.checked })} /> Reproducir en bucle</label>
            <div className="editor-row">
              <button className="button" onClick={() => switchTab('sprites')}><Layers3 size={16} /> Editar sprite y cajas</button>
              <button className="button danger" disabled={fighter.animations.length < 2} onClick={removeAnimation}><Trash2 size={16} /> Quitar animación</button>
            </div>
          </div>
        </div>}
      <section className="timeline" aria-label="Línea de tiempo">
        <div className="timeline-bar">
          <div className="timeline-group">
            <div className="animation-switch">
              <button className="button" aria-expanded={animationMenu} onClick={() => setAnimationMenu(!animationMenu)}><Film size={16} /><span>{animation.name || 'Sin nombre'}</span><ChevronDown size={15} /></button>
              {animationMenu && <div className="animation-menu">{fighter.animations.map(item => <button key={item.id} className="button" onClick={() => selectAnimation(item)}>{item.name || 'Sin nombre'}</button>)}</div>}
            </div>
            <button className="icon-button" onClick={addAnimation} disabled={fighter.animations.length >= 64} title="Añadir animación" aria-label="Añadir animación"><Plus size={18} /></button>
          </div>
          <div className="timeline-group">
            <button className="icon-button" title={playing ? 'Pausar animación' : 'Reproducir animación'} aria-label={playing ? 'Pausar animación' : 'Reproducir animación'}
              onClick={() => {
                if (playing) {
                  setFrameId(playFrame.id)
                  setPlaying(false)
                } else {
                  playFrom.current = tick >= totalTicks - 1 ? 0 : tick
                  setTick(playFrom.current)
                  setPlaying(true)
                  setTab('animation')
                }
              }}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
            <span className="tick-counter">{totalTicks} ticks</span>
          </div>
          <div className="timeline-group timeline-edit">
            <button className="icon-button" onClick={() => shiftFrame(index, index - 1)} disabled={index === 0} title="Mover antes" aria-label="Mover antes"><ChevronLeft size={17} /></button>
            <button className="icon-button" onClick={() => shiftFrame(index, index + 1)} disabled={index === animation.frames.length - 1} title="Mover después" aria-label="Mover después"><ChevronRight size={17} /></button>
            <button className="icon-button" onClick={() => insertFrame(cloneFrame(frame))} disabled={animation.frames.length >= 120} title="Duplicar fotograma" aria-label="Duplicar fotograma"><Copy size={16} /></button>
            <button className="icon-button" onClick={deleteFrame} disabled={animation.frames.length === 1} title="Eliminar fotograma" aria-label="Eliminar fotograma"><Trash2 size={16} /></button>
            <button className="button" onClick={() => setCopy(cloneFrame(frame))}>Copiar</button>
            <button className="button" disabled={!copy || animation.frames.length >= 120} onClick={() => { if (copy) insertFrame(cloneFrame(copy)) }}>Pegar</button>
          </div>
        </div>
        <div className="timeline-strip">
          {animation.frames.map((item, slot) => <button key={item.id} className={'frame-card' + (item.id === playFrame.id ? ' frame-active' : '')}
            aria-label={'Fotograma ' + (slot + 1)} aria-pressed={item.id === playFrame.id} draggable
            onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', item.id); setDrag(item.id) }}
            onDragOver={event => event.preventDefault()}
            onDrop={event => { event.preventDefault(); shiftFrame(animation.frames.findIndex(value => value.id === drag), slot); setDrag('') }}
            onClick={() => selectFrame(item)}>
            <FramePreview fighter={fighter} frame={item} />
            <span>{String(slot + 1).padStart(2, '0')} <small>{item.ticks} t</small></span>
          </button>)}
          <button className="frame-card frame-add" aria-label="Añadir fotograma" title="Añadir fotograma" onClick={() => insertFrame(makeFrame())}
            disabled={animation.frames.length >= 120}><Plus size={19} /></button>
        </div>
        <div className="timeline-duration">
          {tab === 'animation' && <Field label={'Recorrer animación · tick ' + tick}>
            <input type="range" min={0} max={totalTicks - 1} value={Math.min(tick, totalTicks - 1)}
              onChange={event => {
                setPlaying(false)
                const target = Number(event.target.value)
                setTick(target)
                const current = frameAt(animation, target)
                if (current) setFrameId(current.id)
              }} />
          </Field>}
          <NumberField label="Duración del fotograma (ticks)" value={frame.ticks} min={1} max={600} onChange={ticks => editFrame({ ...frame, ticks })} />
          <button className="text-button" onClick={() => void exportSheet()}><ArrowDownToLine size={15} /> Exportar spritesheet</button>
        </div>
      </section>
    </>}

    {tab === 'info' && <section className="editor-panel profile-grid">
      <div className="portrait-panel">
        {fighter.portrait ? <img src={fighter.portrait} alt="Retrato del personaje" /> : <FramePreview fighter={fighter} frame={frame} />}
        <label className="button"><Upload size={16} /> Importar retrato<input type="file" className="sr-only" aria-label="Importar retrato" accept="image/png,image/jpeg,image/webp" onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void readPortrait(file).then(portrait => patch({ portrait })).catch(error => onError(error.message))
        }} /></label>
        {fighter.portrait && <button className="text-button" onClick={() => patch({ portrait: '' })}>Quitar retrato</button>}
      </div>
      <div className="editor-fields"><h2>Perfil del personaje</h2>
        <Field label="Nombre"><input maxLength={64} value={fighter.name} onChange={event => patch({ name: event.target.value })} /></Field>
        <Field label="Descripción"><textarea maxLength={1000} value={fighter.description} onChange={event => patch({ description: event.target.value })} /></Field>
      </div>
    </section>}
    {tab === 'stats' && <section className="editor-panel editor-fields"><h2>Estadísticas</h2>
      <div className="editor-field-grid">
        {statFields.map(({ key, label, min, max, step }) => <NumberField key={key} label={label} value={fighter.stats[key]} min={min} max={max} step={step}
          onChange={value => patch({ stats: { ...fighter.stats, [key]: value } })} />)}
        <Field label="Orientación inicial"><select value={fighter.stats.facing} onChange={event => patch({ stats: { ...fighter.stats, facing: Number(event.target.value) } })}>
          <option value={1}>Derecha</option><option value={-1}>Izquierda</option>
        </select></Field>
      </div>
    </section>}
    {tab === 'movement' && <section className="editor-panel editor-fields"><h2>Animaciones de movimiento</h2>
      <div className="editor-field-grid">
        {(Object.entries(movementStates) as [Movement, string][]).map(([key, label]) => <Field key={key} label={label}>
          <select value={fighter.movement[key] ?? ''} onChange={event => patch({ movement: { ...fighter.movement, [key]: event.target.value } })}>
            <option value="">Sin asignar</option>
            {fighter.animations.map(item => <option key={item.id} value={item.id}>{item.name || 'Sin nombre'}</option>)}
          </select>
        </Field>)}
      </div>
    </section>}
    {(tab === 'skills' || tab === 'controls' || tab === 'effects') && <Skills fighter={fighter} onChange={skills => patch({ skills })} mode={tab} />}
    {tab === 'sounds' && <SoundEditor fighter={fighter} volume={volume} onChange={sounds => patch({ sounds })} onError={onError} />}
    {tab === 'test' && <section className="editor-panel editor-fields">
      <h2>Entrenamiento</h2>
      <p>{hasArtwork ? 'Prueba los movimientos de tu personaje y revisa las colisiones contra un maniquí.' : 'Dibuja o importa un sprite para ver a tu personaje en la arena.'}</p>
      <div className="editor-row">
        <button className="button primary" onClick={onTest}><Crosshair size={18} /> Entrar al entrenamiento</button>
        <button className="button" onClick={() => switchTab('skills')}>Editar habilidades <ArrowRight size={17} /></button>
      </div>
    </section>}
  </main>
}

function FramePreview({ fighter, frame, boxed = false }: { fighter: Fighter; frame: Frame; boxed?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const target = canvas.current
    if (!target) return
    const buffer = document.createElement('canvas')
    buffer.width = fighter.width
    buffer.height = fighter.height
    const ctx = buffer.getContext('2d')!
    let current = true
    void paintFrame(ctx, frame, fighter.width, fighter.height).catch(() => undefined).then(() => {
      if (!current) return
      if (boxed) {
        const colors = { hit: '#fa5758', hurt: '#5de19a', push: '#5da9f7', grab: '#c586f3', anchor: '#ffe46a' }
        for (const box of frame.boxes) {
          ctx.strokeStyle = colors[box.kind]
          ctx.lineWidth = 0.4
          if (box.shape === 'ellipse') {
            ctx.beginPath()
            ctx.ellipse(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2, 0, 0, Math.PI * 2)
            ctx.stroke()
          } else {
            ctx.strokeRect(box.x, box.y, box.w, box.h)
          }
        }
      }
      const screen = target.getContext('2d')!
      screen.clearRect(0, 0, target.width, target.height)
      screen.drawImage(buffer, 0, 0)
    })
    return () => { current = false }
  }, [fighter.width, fighter.height, boxed, frame])
  return <canvas className="frame-preview" ref={canvas} width={fighter.width} height={fighter.height} aria-label="Vista previa del fotograma" />
}

const audioTypes: Record<string, string> = {
  wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', flac: 'audio/flac', webm: 'audio/webm', m4a: 'audio/mp4',
}

function SoundEditor({ fighter, onChange, onError, volume }: {
  fighter: Fighter; onChange: (sounds: Sound[]) => void; onError: (message: string) => void; volume: number;
}) {
  const stop = useRef<(() => void) | undefined>(undefined)
  const generation = useRef(0)
  const [playing, setPlaying] = useState(false)
  useEffect(() => () => { generation.current++; stop.current?.() }, [])
  async function preview(sound: Sound) {
    const run = ++generation.current
    stop.current?.()
    setPlaying(true)
    try {
      const cancel = await playSound(sound, volume)
      if (generation.current === run) stop.current = cancel
      else cancel()
    } catch {
      if (generation.current === run) {
        setPlaying(false)
        onError('El navegador no pudo reproducir el archivo de audio.')
      }
    }
  }
  async function importSound(file: File) {
    const mime = audioTypes[file.name.split('.').pop()?.toLowerCase() ?? '']
    if (!mime || file.size > 8_000_000) {
      onError('Elige un archivo de audio compatible de hasta 8 MB.')
      return
    }
    try {
      const data = await readData(new File([file], file.name, { type: mime }))
      if (fighter.sounds.some(sound => sound.data === data)) return
      const sound = { id: id(), name: file.name.slice(0, 120), data, volume: 1, pitch: 1, pan: 0, loop: false }
      onChange([...fighter.sounds, sound])
    } catch { onError('No se pudo importar el sonido.') }
  }
  function edit(value: Sound) {
    onChange(fighter.sounds.map(sound => sound.id === value.id ? value : sound))
  }
  return <section className="editor-panel editor-fields">
    <div className="section-head"><h2>Biblioteca de sonidos</h2><label className="button"><Upload size={16} /> Importar audio
      <input type="file" aria-label="Importar audio" className="sr-only" accept=".wav,.mp3,.ogg,.flac,.webm,.m4a" onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void importSound(file)
      }} /></label></div>
    {playing && <button className="button" onClick={() => { generation.current++; stop.current?.(); setPlaying(false) }}><Pause size={16} /> Detener vista previa</button>}
    {!fighter.sounds.length && <p>Importa audio para usarlo en los bloques de una habilidad.</p>}
    {fighter.sounds.map(sound => <article className="sound-card" key={sound.id}>
      <div className="editor-row"><strong>{sound.name}</strong><button className="button" onClick={() => void preview(sound)}><Play size={15} /> Escuchar</button>
        <button className="icon-button" title="Eliminar audio" aria-label={'Eliminar ' + sound.name} onClick={() => onChange(fighter.sounds.filter(item => item.id !== sound.id))}><Trash2 size={17} /></button></div>
      <div className="editor-field-grid">
        <NumberField label="Volumen" value={sound.volume} min={0} max={1} step={0.05} onChange={value => edit({ ...sound, volume: value })} />
        <NumberField label="Pitch" value={sound.pitch} min={0.25} max={4} step={0.05} onChange={value => edit({ ...sound, pitch: value })} />
        <NumberField label="Posición estéreo" value={sound.pan} min={-1} max={1} step={0.05} onChange={value => edit({ ...sound, pan: value })} />
      </div>
      <label className="editor-check"><input type="checkbox" checked={sound.loop} onChange={event => edit({ ...sound, loop: event.target.checked })} /> Bucle</label>
    </article>)}
  </section>
}
