import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, Gamepad2, Keyboard, Maximize, Minimize, Pause, Play, RotateCcw } from 'lucide-react'
import { unlockAudio } from '../audio'
import { listGamepads, padMotion, padPressed } from '../gamepads'
import type { Fighter } from '../model'
import { createCombatAudio } from './combatAudio'
import { movementBindings, parseBinding, skillSlotKey } from './input'
import { clearMatchInputs, createMatch, matchWinner, stepMatch, type Match } from './match'
import { createImageCache, paintCombat } from './paint'
import { TICK_MS, type Actor } from './simulation'
import { createPadResolver, createVersusInputs, keyboardBinding, padSkillButtons, players, type PadChoices, type Player } from './versusInputs'
import './versus.css'

type Props = { fighter: Fighter; opponent: Fighter; pads: PadChoices; onExit: () => void; volume: number; reducedMotion: boolean }
const noPadButtons = { up: false, down: false, start: false, confirm: false, cancel: false }
const playerName = (fighter: Fighter) => fighter.name.trim() || 'Sin nombre'

function PlayerHud({ actor, side, wins }: { actor: Actor; side: Player; wins: number }) {
  const { fighter } = actor
  const player = `P${side + 1}`
  const health = actor.health / fighter.stats.health
  const energy = actor.energy / (fighter.stats.energy || 1)
  const lifeStyle = { '--amount': `${health * 100}%` } as CSSProperties
  const energyStyle = { '--amount': `${energy * 100}%` } as CSSProperties
  return <section className={`versus-player versus-player-${side}`} aria-label={`Jugador ${side + 1}`}>
    <div className="versus-player-line">
      <span className="versus-player-id">{player}</span>
      <h2>{playerName(fighter)}</h2>
    </div>
    <div className="versus-health" style={lifeStyle} role="meter" aria-label={`Vida de ${player}`} aria-valuenow={actor.health} aria-valuemin={0} aria-valuemax={fighter.stats.health}><span /></div>
    <div className="versus-player-lower">
      <div className="versus-energy" style={energyStyle} role="meter" aria-label={`Energía de ${player}`} aria-valuenow={actor.energy} aria-valuemin={0} aria-valuemax={fighter.stats.energy}><span /></div>
      <div className="versus-round-pips" aria-label={`${wins} ${wins === 1 ? 'ronda ganada' : 'rondas ganadas'}`}>
        {[0, 1].map(index => <i key={index} data-won={index < wins} />)}
      </div>
    </div>
  </section>
}

const skillHints = (fighter: Fighter) => {
  const binds = [...new Set(fighter.skills.map(skill => skill.keys.trim()).filter(Boolean))]
  return binds.length > 3 ? `${binds.slice(0, 3).join(' · ')} +${binds.length - 3}` : binds.join(' · ')
}

function InputHint({ side, fighter, status }: { side: Player; fighter: Fighter; status: 'pad' | 'keyboard' | 'disconnected' }) {
  const Icon = status === 'keyboard' ? Keyboard : Gamepad2
  const slots = Math.min(8, fighter.skills.length)
  const keyboardKeys = side ? slots > 1 ? `1–${slots}` : slots === 1 ? '1' : '' : skillHints(fighter)
  const separation = keyboardKeys ? ` · ${keyboardKeys}` : ''
  const hint = status === 'pad' ? 'Stick o cruceta · L1 / LT bloquean' : side ? `Flechas · /${separation}` : `WASD · F${separation}`
  return <span className={`versus-input-hint versus-hint-${side}`} data-disconnected={status === 'disconnected'} title={side ? 'Ataques por slot con el teclado numérico o la fila de números disponible' : undefined}>
    <Icon size={16} /><strong>P{side + 1}</strong><span>{status === 'disconnected' ? `Mando desconectado · ${hint}` : hint}</span>
  </span>
}

function announcement(match: Match) {
  if (match.phase === 'ready') return { note: `RONDA ${match.round}`, verb: '¿LISTOS?' }
  if (match.phase === 'fight' && match.phaseTicks < 43) return { note: '', verb: '¡A LUCHAR!' }
  const result = match.result
  if (match.phase === 'round-over' && result) return {
    note: result.winner === null ? 'EMPATE' : `${playerName(match.combat.actors[result.winner].fighter)} GANA LA RONDA`,
    verb: result.kind === 'knockout' ? 'K.O.' : '¡TIEMPO!',
  }
  return undefined
}

export function Versus({ fighter, opponent, pads, onExit, volume, reducedMotion }: Props) {
  const [match, setMatch] = useState(() => createMatch(fighter, opponent))
  const [paused, setPaused] = useState(false)
  const [menuIndex, setMenuIndex] = useState(0)
  const [fullscreen, setFullscreen] = useState(false)
  const [connected, setConnected] = useState<[boolean, boolean]>([false, false])
  const screen = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const current = useRef(match)
  const isPaused = useRef(false)
  const choice = useRef(0)
  const config = useRef({ pads, onExit, volume, reducedMotion })
  config.current = { pads, onExit, volume, reducedMotion }
  const [inputs] = useState(createVersusInputs)
  const [audio] = useState(() => createCombatAudio(() => current.current.combat, () => config.current.volume))
  const hasSounds = fighter.sounds.length > 0 || opponent.sounds.length > 0

  function select(index: number) {
    choice.current = index
    setMenuIndex(index)
  }

  function togglePause() {
    if (current.current.phase === 'match-over') return
    isPaused.current = !isPaused.current
    setPaused(isPaused.current)
    select(0)
    if (isPaused.current) audio.stop()
    current.current = clearMatchInputs(current.current)
    inputs.resyncMovement()
    setMatch(current.current)
  }

  function rematch() {
    audio.stop()
    current.current = createMatch(fighter, opponent)
    inputs.drain()
    select(0)
    isPaused.current = false
    setPaused(false)
    setMatch(current.current)
  }

  function confirmMenu() {
    if (isPaused.current) {
      if (choice.current === 0) togglePause()
      else if (choice.current === 1) rematch()
      else config.current.onExit()
    } else if (current.current.phase === 'match-over') {
      if (choice.current === 0) rematch()
      else config.current.onExit()
    }
  }

  function moveMenu(delta: number) {
    const size = isPaused.current ? 3 : 2
    select((choice.current + delta + size) % size)
  }

  useEffect(() => {
    const authored = new Set(fighter.skills.flatMap(skill => parseBinding(skill.keys, skill.trigger)))
    const keys = new Map<string, Player>()
    const release = () => {
      for (const [code, side] of keys) inputs.update(side, `keyboard-${code}`, [])
      keys.clear()
    }
    const down = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
      const code = event.code || event.key
      if (event.key === 'Escape') { event.preventDefault(); togglePause(); return }
      const inMenu = isPaused.current || current.current.phase === 'match-over'
      if (inMenu) {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          moveMenu(event.key === 'ArrowUp' ? -1 : 1)
        } else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
          event.preventDefault()
          confirmMenu()
        }
        return
      }
      if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof HTMLButtonElement) return
      const binding = keyboardBinding(event.code, event.key, authored)
      if (!binding) return
      event.preventDefault()
      const [side, key] = binding
      keys.set(code, side)
      inputs.update(side, `keyboard-${code}`, [key])
    }
    const up = (event: KeyboardEvent) => {
      const code = event.code || event.key
      const side = keys.get(code)
      if (side === undefined) return
      inputs.update(side, `keyboard-${code}`, [])
      keys.delete(code)
    }
    const visibility = () => {
      if (document.hidden && !isPaused.current && current.current.phase !== 'match-over') togglePause()
    }
    const unlock = () => { if (hasSounds && config.current.volume) void unlockAudio().catch(() => undefined) }
    const fullscreenChanged = () => setFullscreen(document.fullscreenElement === screen.current)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', release)
    window.addEventListener('keydown', unlock)
    window.addEventListener('pointerdown', unlock)
    document.addEventListener('fullscreenchange', fullscreenChanged)
    document.addEventListener('visibilitychange', visibility)
    unlock()
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', release)
      window.removeEventListener('keydown', unlock)
      window.removeEventListener('pointerdown', unlock)
      document.removeEventListener('fullscreenchange', fullscreenChanged)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [fighter, opponent])

  useEffect(() => {
    const target = canvas.current
    const context = target?.getContext('2d')
    if (!target || !context) return
    const images = createImageCache()
    const resolvePads = createPadResolver()
    let presence: [boolean, boolean] = [false, false]
    const previousButtons = [{ ...noPadButtons }, { ...noPadButtons }]
    let last = 0
    let accumulated = 0
    let refresh = 0
    let frame = 0
    const size = () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      target.width = Math.max(1, Math.round(target.clientWidth * ratio))
      target.height = Math.max(1, Math.round(target.clientHeight * ratio))
    }
    const observer = new ResizeObserver(size)
    observer.observe(target)
    size()

    function tickPads() {
      const available = resolvePads(listGamepads(), config.current.pads)
      const found: [boolean, boolean] = [Boolean(available[0]), Boolean(available[1])]
      if (found.some((value, side) => value !== presence[side])) {
        presence = found
        setConnected(found)
      }
      let menuUsed = false
      for (const side of players) {
        const pad = available[side]
        if (!pad) {
          inputs.update(side, 'gamepad', [])
          previousButtons[side] = noPadButtons
          continue
        }
        const directions = padMotion(pad)
        const now = { up: directions.up, down: directions.down, start: padPressed(pad, 9), confirm: padPressed(pad, 0), cancel: padPressed(pad, 1) }
        const old = previousButtons[side]
        previousButtons[side] = now
        const guard = padPressed(pad, 4) || padPressed(pad, 6)
        const layout = movementBindings[side]
        const commands = Object.entries(directions).filter(([, held]) => held).map(([key]) => layout[key as keyof typeof directions]) as string[]
        if (guard) commands.push(layout.guard)
        padSkillButtons.forEach((index, slot) => {
          if (padPressed(pad, index)) commands.push(skillSlotKey(slot))
        })
        inputs.update(side, 'gamepad', commands)
        if (menuUsed) continue
        if (now.start && !old.start && current.current.phase !== 'match-over') {
          togglePause()
          menuUsed = true
        } else if (isPaused.current || current.current.phase === 'match-over') {
          if (now.up && !old.up || now.down && !old.down) moveMenu(now.up ? -1 : 1)
          else if (now.confirm && !old.confirm) { confirmMenu(); menuUsed = true }
          else if (now.cancel && !old.cancel) {
            if (isPaused.current) togglePause()
            else config.current.onExit()
            menuUsed = true
          }
        }
      }
    }

    function render(time: number) {
      tickPads()
      const delta = last ? Math.min(100, time - last) : 0
      last = time
      if (isPaused.current || current.current.phase === 'match-over') {
        accumulated = 0
        inputs.drain()
      } else {
        accumulated += delta
        while (accumulated >= TICK_MS) {
          const before = current.current
          const next = stepMatch(before, inputs.drain())
          current.current = next
          audio.update(next.combat)
          accumulated -= TICK_MS
          if (before.phase !== next.phase) {
            if (next.phase === 'fight') inputs.resyncMovement()
            if (next.phase === 'match-over') select(0)
            setMatch(next)
          }
        }
        if (time - refresh >= 33) {
          refresh = time
          setMatch(current.current)
        }
      }
      if (context) paintCombat(context, current.current.combat, images, false, config.current.reducedMotion)
      frame = requestAnimationFrame(render)
    }
    frame = requestAnimationFrame(render)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      audio.stop()
    }
  }, [fighter, opponent])

  function screenMode() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    else void screen.current?.requestFullscreen?.().catch(() => undefined)
  }

  const [left, right] = match.combat.actors
  const banner = !paused ? announcement(match) : undefined
  const winner = match.phase === 'match-over' ? matchWinner(match) : null
  const menu = paused || match.phase === 'match-over'
  const menuActions = paused ? [
    { label: 'Reanudar', action: togglePause, Icon: Play },
    { label: 'Revancha', action: rematch, Icon: RotateCcw },
    { label: 'Volver a selección', action: onExit, Icon: ArrowLeft },
  ] : [
    { label: 'Revancha', action: rematch, Icon: RotateCcw },
    { label: 'Volver a selección', action: onExit, Icon: ArrowLeft },
  ]
  const seconds = Math.ceil(match.timeLeft / 60)

  return <main ref={screen} className="versus-screen" aria-label="Combate local" data-phase={match.phase}>
    <canvas ref={canvas} className="versus-canvas" aria-label="Vista del combate local" />
    <div className="versus-shade" />
    <header className="versus-hud">
      <PlayerHud actor={left} side={0} wins={match.score[0]} />
      <div className="versus-clock" data-urgent={seconds < 10}>
        <span className="versus-clock-number" aria-label={`Tiempo ${seconds} segundos`}>{String(seconds).padStart(2, '0')}</span>
        <span className="versus-game-round">RONDA {match.round}</span>
      </div>
      <PlayerHud actor={right} side={1} wins={match.score[1]} />
    </header>
    {banner && <div className="versus-announcement" role="status" key={`${match.round}-${banner.verb}`}>
      {banner.note && <span>{banner.note}</span>}
      <strong>{banner.verb}</strong>
    </div>}
    {menu && <div className="versus-overlay">
      <section className="versus-menu" aria-label={paused ? 'Pausa' : 'Resultado'}>
        <p>{paused ? `RONDA ${match.round}` : `${match.score[0]} — ${match.score[1]}`}</p>
        <h1>{paused ? 'EN PAUSA' : winner === null ? 'EMPATE' : `VICTORIA · P${winner + 1}`}</h1>
        {!paused && winner !== null && <strong className="versus-winner-name">{playerName(match.combat.actors[winner].fighter)}</strong>}
        <div className="versus-menu-actions">
          {menuActions.map(({ label, action, Icon }, index) => <button key={label} type="button" data-selected={menuIndex === index} onClick={action} onPointerEnter={() => select(index)} onFocus={() => select(index)}><Icon size={18} /> {label}</button>)}
        </div>
        <span className="versus-menu-key">{connected.some(Boolean) ? 'Cruceta para elegir · A / ✕ para confirmar' : '↑ ↓ para elegir · Intro para confirmar'}</span>
      </section>
    </div>}
    <footer className="versus-footer">
      <div className="versus-controls-info">
        {[left, right].map((actor, side) => <InputHint key={side} fighter={actor.fighter} side={side as Player} status={connected[side] ? 'pad' : pads[side] === null ? 'keyboard' : 'disconnected'} />)}
      </div>
      <div className="versus-footer-actions">
        {document.fullscreenEnabled && <button type="button" title={fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'} aria-label={fullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'} onClick={screenMode}>{fullscreen ? <Minimize size={17} /> : <Maximize size={17} />}</button>}
        {!menu && <button type="button" onClick={togglePause} aria-label="Pausar"><Pause size={17} /><span>PAUSA</span></button>}
      </div>
    </footer>
  </main>
}
