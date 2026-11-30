import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Crosshair, FolderOpen, Gamepad2, Keyboard, Plus, ScanLine, Swords, UserRound } from 'lucide-react'
import type { Fighter } from '../model'
import { assignLocalPads, listGamepads, padMotion, padPressed, setLocalPad, type LocalPads } from '../gamepads'
import { ArcadeScreen } from './ArcadeScreen'
import { FighterArtwork, fighterName } from './FighterArtwork'

const mannequin = import.meta.env.BASE_URL + 'art/dummy-idle.png'
type Side = 0 | 1
type SetReady = [boolean, boolean]
type SelectionProps = {
  mode: 'play' | 'training'
  blocked: boolean
  fighters: Fighter[]
  hasProjects: boolean
  choice: string
  rival: string
  onSelect: (id: string) => void
  onRival: (id: string) => void
  onStart: (fighter: Fighter, rivalId?: string, pads?: LocalPads) => void
  onBack: () => void
  onCreate: () => void
  onImport: () => void
}

export function RosterScreen({ mode, blocked, fighters, hasProjects, choice, rival, onSelect, onRival, onStart, onBack, onCreate, onImport }: SelectionProps) {
  const local = mode === 'play'
  const [devices, setDevices] = useState<number[]>(() => listGamepads().map(item => item.index))
  const [manualPads, setManualPads] = useState<LocalPads | null>(null)
  const [keyboardJoined, setKeyboardJoined] = useState(false)
  const [focusSide, setFocusSide] = useState<Side>(0)
  const [ready, setReady] = useState<SetReady>([false, false])
  const readyRef = useRef<SetReady>(ready)
  function updateReady(values: SetReady) {
    readyRef.current = values
    setReady(values)
  }
  const [fighter, opponent] = [
    fighters.find(item => item.id === choice) ?? fighters[0],
    fighters.find(item => item.id === rival) ?? fighters[1] ?? fighters[0],
  ]
  const pads = assignLocalPads(devices, manualPads)
  const joined = keyboardJoined || pads[1] !== null

  function select(side: Side, value: Fighter) {
    setFocusSide(side)
    if (side === 0) onSelect(value.id)
    else {
      if (!joined) setKeyboardJoined(true)
      onRival(value.id)
    }
    const previous = readyRef.current
    updateReady(side === 0 ? [false, previous[1]] : [previous[0], false])
  }

  function cycle(side: Side, direction: number) {
    const current = side === 0 ? fighter : opponent
    const index = fighters.findIndex(item => item.id === current?.id)
    const next = fighters[(index + direction + fighters.length) % fighters.length]
    if (next) select(side, next)
  }

  function launch() {
    if (!fighter || (local && (!joined || !opponent))) return
    onStart(fighter, local ? opponent?.id : undefined, local ? pads : undefined)
  }

  function confirm(side: Side) {
    if (!local) {
      launch()
      return
    }
    if (side === 1 && !joined) {
      setKeyboardJoined(true)
      setFocusSide(1)
      return
    }
    const previous = readyRef.current
    const next: SetReady = side === 0 ? [true, previous[1]] : [previous[0], true]
    updateReady(next)
    if (next.every(Boolean)) launch()
  }

  function chooseDevice(side: Side) {
    const options: Array<number | null> = [null, ...devices]
    const next = options[(options.indexOf(pads[side]) + 1) % options.length]
    setManualPads(setLocalPad(pads, side, next))
    if (side === 1 && next === null) setKeyboardJoined(true)
    updateReady([false, false])
  }

  function cancel(side: Side) {
    const previous = readyRef.current
    if (previous[side]) {
      updateReady(side === 0 ? [false, previous[1]] : [previous[0], false])
    } else if (side === 0) onBack()
  }

  const commands = useRef({ cycle, confirm, cancel, pads, local })
  commands.current = { cycle, confirm, cancel, pads, local }

  useEffect(() => {
    if (blocked || !fighters.length) return

    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test((event.target as Element)?.tagName)) return
      const input = commands.current
      const direction = event.code === 'KeyA' || event.code === 'ArrowLeft' ? -1 : 1
      if (event.code === 'KeyA' || event.code === 'KeyD' || event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
        event.preventDefault()
        const side = input.local && event.code.startsWith('Arrow') ? 1 : 0
        input.cycle(side, direction)
      } else if (!event.repeat && (event.code === 'KeyJ' || event.code === 'NumpadEnter' || (event.code === 'Enter' && event.target === document.body))) {
        event.preventDefault()
        input.confirm(input.local && event.code !== 'KeyJ' ? 1 : 0)
      }
    }

    let raf = 0
    let previous: Record<number, string> = {}
    function readPads() {
      const current = commands.current
      const active = listGamepads()
      const next: Record<number, string> = {}
      for (const pad of active) {
        const side = current.local ? current.pads.indexOf(pad.index) : active[0] === pad ? 0 : -1
        const { left, right } = padMotion(pad)
        const command = padPressed(pad, 0) ? 'ok' : padPressed(pad, 1) ? 'back' : left ? 'left' : right ? 'right' : ''
        if ((side === 0 || side === 1) && previous[pad.index] !== undefined && previous[pad.index] !== command) {
          if (command === 'ok') current.confirm(side)
          if (command === 'back') current.cancel(side)
          if (command === 'left' || command === 'right') current.cycle(side, command === 'left' ? -1 : 1)
        }
        next[pad.index] = command
      }
      previous = next
      if (active.length) raf = requestAnimationFrame(readPads)
    }

    function refreshPads() {
      cancelAnimationFrame(raf)
      const connected = listGamepads().map(item => item.index)
      setDevices(connected)
      if (connected.length) raf = requestAnimationFrame(readPads)
    }

    refreshPads()
    window.addEventListener('keydown', keydown)
    window.addEventListener('gamepadconnected', refreshPads)
    window.addEventListener('gamepaddisconnected', refreshPads)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('gamepadconnected', refreshPads)
      window.removeEventListener('gamepaddisconnected', refreshPads)
    }
  }, [blocked, fighters.length])

  function contender(side: Side, value: Fighter) {
    const gamepad = pads[side]
    return <section className={'duel-contender side-' + side} data-focused={focusSide === side} aria-label={'Jugador ' + (side + 1)}>
      <div className="duel-side-top"><strong>J{side + 1}</strong>
        {local ? <button type="button" className="device-button" aria-label={'Cambiar entrada del jugador ' + (side + 1)}
          onClick={() => chooseDevice(side)} disabled={devices.length === 0}>
          {gamepad === null ? <><Keyboard size={15} /> Teclado</> : <><Gamepad2 size={16} /> Mando {devices.indexOf(gamepad) + 1}</>}
        </button> : <span className="device-button"><Crosshair size={15} /> Entrenamiento</span>}
      </div>
      <div className="duel-display"><FighterArtwork fighter={value} /></div>
      <div className="duel-name">
        <button type="button" className="duel-arrow" aria-label={'Luchador anterior, jugador ' + (side + 1)} onClick={() => cycle(side, -1)}><ChevronLeft size={22} /></button>
        <h2>{fighterName(value)}</h2>
        <button type="button" className="duel-arrow" aria-label={'Luchador siguiente, jugador ' + (side + 1)} onClick={() => cycle(side, 1)}><ChevronRight size={22} /></button>
      </div>
      {local && <div className="duel-side-actions">
        {side === 1 && !joined
          ? <button className="duel-pick" onClick={() => { setKeyboardJoined(true); setFocusSide(1) }}>Unir jugador 2</button>
          : <button className="duel-pick" aria-pressed={ready[side]} onClick={() => confirm(side)}>
            {ready[side] ? <><Check size={15} /> Listo</> : 'Confirmar luchador'}
          </button>}
        <span>{gamepad !== null ? 'Cruceta · A' : side === 0 ? 'A / D · J' : !joined ? 'Pulsa ← o →' : '← / → · Enter'}</span>
      </div>}
    </section>
  }

  return <ArcadeScreen title={local ? 'Versus local' : 'Entrenamiento'} mode={local ? 'versus' : 'training'} onBack={onBack} blocked={blocked}>
    {!fighter ? <>
      <div className="duel-stage duel-vacant" aria-hidden="true">
        <div className="duel-contender side-0">
          <div className="duel-side-top"><strong>J1</strong></div>
          <div className="duel-display"><UserRound /></div>
        </div>
        {local ? <span className="duel-vs">VS</span> : <span className="lab-crosshair"><Crosshair /></span>}
        <div className="duel-contender side-1">
          <div className="duel-side-top"><strong>{local ? 'J2' : 'MANIQUÍ'}</strong></div>
          <div className="duel-display">{local ? <UserRound /> : <img alt="" src={mannequin} />}</div>
        </div>
      </div>
      <section className="roster-empty">
        <ScanLine size={25} aria-hidden="true" />
        <h2>{hasProjects ? 'Dibuja un sprite para luchar' : 'Faltan luchadores'}</h2>
        <p>{hasProjects ? 'Dibuja o importa el primer fotograma de un personaje.' : 'Crea un luchador o importa un archivo .fighter para entrar a la arena.'}</p>
        <div>
          <button className="button primary" onClick={onCreate}><Plus size={18} /> {hasProjects ? 'Abrir la forja' : 'Crear personaje'}</button>
          <button className="button" onClick={onImport}><FolderOpen size={18} /> Importar personaje</button>
        </div>
      </section>
    </> : <>
      <div className="duel-stage">
        {contender(0, fighter)}
        {local ? <span className="duel-vs" aria-label="Contra">VS</span> : <span className="lab-crosshair" aria-hidden="true"><Crosshair /></span>}
        {local && opponent ? contender(1, opponent) : <section className="duel-contender side-1 training-contender" aria-label="Maniquí de entrenamiento">
          <div className="duel-side-top"><strong>OBJETIVO</strong></div>
          <div className="duel-display"><img alt="" src={mannequin} /></div>
          <div className="duel-name"><h2>Maniquí</h2></div>
        </section>}
      </div>
      <div className="duel-roster" role="group" aria-label="Luchadores">
        {local && <div className="duel-side-tabs" aria-label="Elegir para">
          {([0, 1] as const).map(side => <button type="button" key={side} aria-pressed={focusSide === side} className={'side-' + side}
            onClick={() => setFocusSide(side)}>J{side + 1}</button>)}
        </div>}
        <div className="duel-tiles">
          {fighters.map(item => <button key={item.id} className="duel-tile" type="button"
            aria-pressed={item.id === (focusSide === 1 && local ? opponent?.id : fighter.id)}
            onClick={() => select(local ? focusSide : 0, item)}>
            <FighterArtwork fighter={item} portrait /><span>{fighterName(item)}</span>
            <i aria-hidden="true">{item.id === fighter.id && <b className="slot-j1">J1</b>}{local && item.id === opponent?.id && <b className="slot-j2">J2</b>}</i>
          </button>)}
        </div>
      </div>
      {local && !joined && <p className="duel-join-tip">J2 puede unirse con las flechas o pulsando un botón del mando.</p>}
      <div className="duel-launch">
        <button type="button" className="button primary" disabled={local && !joined} onClick={launch}>
          {local ? <Swords size={22} /> : <Crosshair size={21} />}
          {local ? 'Comenzar duelo' : 'Entrar al laboratorio'}
        </button>
      </div>
    </>}
  </ArcadeScreen>
}
