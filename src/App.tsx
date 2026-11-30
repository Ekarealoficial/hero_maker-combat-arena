import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { Editor } from './editor/Editor'
import { Training } from './combat/Training'
import { Versus } from './combat/Versus'
import { TitleScreen } from './menu/TitleScreen'
import { RosterScreen } from './menu/RosterScreen'
import { ForgeLibrary } from './menu/ForgeLibrary'
import { fighterName } from './menu/FighterArtwork'
import type { LocalPads } from './gamepads'
import { download } from './files'
import { defaultSettings, id, makeFighter, type Fighter, type Settings } from './model'
import { MAX_FIGHTER_FILE_SIZE, decodeFighter, encodeFighter, listFighters, loadSettings, removeFighter, saveFighter, saveSettings } from './persistence'

type View = 'home' | 'library' | 'select' | 'editor' | 'battle'
type Modal = 'new' | 'settings' | 'delete' | null
const initialSave = 'Guardado local'

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const frame = ref.current
    frame?.showModal()
    return () => frame?.close()
  }, [])
  return <dialog ref={ref} className="dialog" onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <div className="dialog-inner">
      <header><h2>{title}</h2><button className="icon-button" aria-label="Cerrar" onClick={onClose}><X size={20} /></button></header>
      {children}
    </div>
  </dialog>
}

export function App() {
  const [view, setView] = useState<View>('home')
  const [modal, setModal] = useState<Modal>(null)
  const [fighters, setFighters] = useState<Fighter[]>([])
  const [selected, setSelected] = useState('')
  const [opponent, setOpponent] = useState('')
  const [matchPads, setMatchPads] = useState<LocalPads>([null, null])
  const [battleReturn, setBattleReturn] = useState<View>('home')
  const [selectionMode, setSelectionMode] = useState<'play' | 'training'>('play')
  const [choice, setChoice] = useState('')
  const [rivalChoice, setRivalChoice] = useState('')
  const [settings, setSettings] = useState<Settings>(defaultSettings)
  const [ready, setReady] = useState(false)
  const [saveState, setSaveState] = useState(initialSave)
  const [notice, setNotice] = useState('')
  const [failure, setFailure] = useState('')
  const [draft, setDraft] = useState('')
  const [resolution, setResolution] = useState(32)
  const writes = useRef(Promise.resolve())
  const imported = useRef<HTMLInputElement>(null)
  const fighter = fighters.find(item => item.id === selected)
  const rival = fighters.find(item => item.id === opponent)
  const canvasFighters = fighters.filter(item => item.animations.some(anim => anim.frames.some(frame => frame.layers.some(layer => layer.visible && layer.opacity > 0 && layer.image))))

  useEffect(() => {
    let active = true
    Promise.all([listFighters(), loadSettings()]).then(([stored, preferences]) => {
      if (active) {
        setFighters(stored)
        setSettings(preferences)
        setReady(true)
      }
    }).catch(() => {
      if (active) setFailure('No se pudo abrir el almacenamiento local. Puedes trabajar y exportar el personaje.')
    }).finally(() => { if (active) setReady(true) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', settings.reducedMotion)
  }, [settings.reducedMotion])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 3200)
    return () => window.clearTimeout(timeout)
  }, [notice])

  function persist(operation: () => Promise<void>, success = 'Guardado local') {
    setSaveState('Guardando…')
    writes.current = writes.current.then(operation).then(() => setSaveState(success)).catch(() => {
      setSaveState('Error de guardado')
      setFailure('El navegador no pudo guardar los cambios. Exporta el personaje para conservarlos.')
    })
    return writes.current
  }

  function updateFighter(value: Fighter) {
    const next = { ...value, updatedAt: Date.now() }
    setFighters(current => {
      const index = current.findIndex(item => item.id === value.id)
      return index < 0 ? [next, ...current] : current.map(item => item.id === value.id ? next : item)
    })
    void persist(() => saveFighter(next))
  }

  function openEditor(value: Fighter) {
    setSelected(value.id)
    setModal(null)
    setView('editor')
  }

  function showNew() {
    setDraft('')
    setResolution(32)
    setModal('new')
  }

  function create(event: FormEvent) {
    event.preventDefault()
    if (!draft.trim()) return
    const value = { ...makeFighter(draft.trim()), width: resolution, height: resolution }
    updateFighter(value)
    openEditor(value)
  }

  function exportFighter(value: Fighter) {
    try {
      download(new Blob([encodeFighter(value)], { type: 'application/json' }), fighterName(value) + '.fighter')
      setNotice('Personaje exportado')
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'No se pudo exportar el personaje.')
    }
  }

  async function importFighter(file: File) {
    try {
      if (file.size > MAX_FIGHTER_FILE_SIZE) throw new Error('El archivo supera el límite de 64 MB.')
      const value = decodeFighter(await file.text())
      const copy = { ...value, id: id(), updatedAt: Date.now() }
      updateFighter(copy)
      openEditor(copy)
      setNotice('Personaje importado')
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'No se pudo importar el personaje.')
    }
  }

  function startBattle(value: Fighter, other = '', pads: LocalPads = [null, null]) {
    setBattleReturn(view)
    setSelected(value.id)
    setOpponent(other)
    setMatchPads(pads)
    setModal(null)
    setView('battle')
  }

  function pick(mode: 'play' | 'training') {
    setChoice(canvasFighters[0]?.id ?? '')
    setRivalChoice(canvasFighters[1]?.id ?? canvasFighters[0]?.id ?? '')
    setSelectionMode(mode)
    setView('select')
  }

  return <>
    <input ref={imported} type="file" accept=".fighter,application/json" className="sr-only" tabIndex={-1}
      onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void importFighter(file)
      }} />
    {failure && <aside className="failure app-failure" role="alert"><span>{failure}</span><button className="icon-button" aria-label="Cerrar aviso" onClick={() => setFailure('')}><X size={16} /></button></aside>}
    {view === 'home' && <TitleScreen blocked={modal !== null} onPlay={() => pick('play')} onTraining={() => pick('training')}
      onCharacters={() => setView('library')} onImport={() => imported.current?.click()} onSettings={() => setModal('settings')} />}
    {view === 'library' && <ForgeLibrary fighters={fighters} initialId={selected} canCreate={ready} blocked={modal !== null}
      onBack={() => setView('home')} onCreate={showNew} onImport={() => imported.current?.click()}
      onEdit={openEditor} onTrain={value => startBattle(value)}
      onDuplicate={item => {
        updateFighter({ ...structuredClone(item), id: id(), name: fighterName(item).slice(0, 57) + ' copia' })
        setNotice('Personaje duplicado')
      }}
      onExport={exportFighter} onDelete={value => { setSelected(value.id); setModal('delete') }}
    />}
    {view === 'select' && <RosterScreen key={selectionMode} mode={selectionMode} blocked={modal !== null} fighters={canvasFighters} hasProjects={fighters.length > 0}
      choice={choice} rival={rivalChoice} onSelect={setChoice}
      onRival={setRivalChoice} onStart={startBattle} onBack={() => setView('home')}
      onCreate={() => fighters.length ? openEditor(fighters[0]) : showNew()} onImport={() => imported.current?.click()} />}
    {view === 'editor' && fighter && <Editor key={fighter.id} fighter={fighter} onChange={updateFighter}
      onBack={() => setView('library')} onTest={() => startBattle(fighter)} onExport={() => exportFighter(fighter)}
      onError={setFailure} saveState={saveState} volume={settings.volume} />}
    {view === 'battle' && fighter && (rival
      ? <Versus key={fighter.id + ':' + opponent} fighter={fighter} opponent={rival} pads={matchPads}
        onExit={() => setView(battleReturn)} volume={settings.volume} reducedMotion={settings.reducedMotion} />
      : <Training key={fighter.id} fighter={fighter}
        onExit={() => setView(battleReturn)} onEdit={() => setView('editor')} volume={settings.volume} reducedMotion={settings.reducedMotion} />)}
    {notice && <div className="notice" role="status">{notice}</div>}

    {modal === 'new' && <Dialog title="Crear personaje" onClose={() => setModal(null)}>
      <form onSubmit={create} className="dialog-form">
        <label>Nombre<input required autoFocus placeholder="Nombre del luchador" maxLength={64} value={draft} onChange={event => setDraft(event.target.value)} /></label>
        <label>Resolución inicial<select value={resolution} onChange={event => setResolution(Number(event.target.value))}>
          {[16, 32, 64, 128, 256].map(size => <option key={size} value={size}>{size} × {size} px</option>)}
        </select></label>
        <button disabled={!ready || !draft.trim()} className="button primary" type="submit"><Plus size={18} /> Crear personaje</button>
      </form>
    </Dialog>}
    {modal === 'settings' && <Dialog title="Configuración" onClose={() => setModal(null)}>
      <div className="dialog-form">
        <label>Volumen general <output>{settings.volume}%</output><input type="range" min="0" max="100" value={settings.volume} onChange={event => changeSettings({ ...settings, volume: Number(event.target.value) })} /></label>
        <label className="setting-check"><input type="checkbox" checked={settings.reducedMotion} onChange={event => changeSettings({ ...settings, reducedMotion: event.target.checked })} /> Reducir movimiento visual</label>
        <button className="button primary" onClick={() => setModal(null)}>Listo</button>
      </div>
    </Dialog>}
    {modal === 'delete' && fighter && <Dialog title="Eliminar personaje" onClose={() => setModal(null)}>
      <div className="dialog-form"><p>Se eliminará «{fighterName(fighter)}» de esta biblioteca.</p>
        <div className="dialog-actions">
          <button className="button" onClick={() => setModal(null)}>Cancelar</button>
          <button className="button danger" onClick={() => {
            const target = fighter.id
            setFighters(current => current.filter(item => item.id !== target))
            setSelected('')
            setModal(null)
            void persist(() => removeFighter(target))
          }}><Trash2 size={16} /> Eliminar</button>
        </div>
      </div>
    </Dialog>}
  </>

  function changeSettings(next: Settings) {
    setSettings(next)
    void persist(() => saveSettings(next))
  }
}
