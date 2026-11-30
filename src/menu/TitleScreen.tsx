import { useEffect, useRef, useState } from 'react'
import { Crosshair, FolderOpen, Gamepad2, Settings2, Swords, UserRound } from 'lucide-react'
import './arcade.css'

const art = import.meta.env.BASE_URL + 'art/title.webp'

type Props = {
  blocked: boolean
  onPlay: () => void
  onTraining: () => void
  onCharacters: () => void
  onImport: () => void
  onSettings: () => void
}
type MenuInput = 'up' | 'down' | 'confirm' | ''
const padCommands = (pad: Gamepad): MenuInput => {
  if (pad.buttons[0]?.pressed || pad.buttons[9]?.pressed) return 'confirm'
  if (pad.buttons[12]?.pressed || pad.axes[1] < -0.55) return 'up'
  if (pad.buttons[13]?.pressed || pad.axes[1] > 0.55) return 'down'
  return ''
}

function getPad() {
  try {
    return [...(navigator.getGamepads?.() ?? [])].find(pad => pad?.connected)
  } catch {
    return undefined
  }
}

export function TitleScreen({ blocked, onPlay, onTraining, onCharacters, onImport, onSettings }: Props) {
  const items = [
    { name: 'Jugar', Icon: Swords, action: onPlay },
    { name: 'Entrenamiento', Icon: Crosshair, action: onTraining },
    { name: 'Personajes', Icon: UserRound, action: onCharacters },
    { name: 'Importar personaje', Icon: FolderOpen, action: onImport },
    { name: 'Configuración', Icon: Settings2, action: onSettings },
  ]
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const choice = useRef(0)
  const [active, setActive] = useState(0)
  const [padConnected, setPadConnected] = useState(false)
  const padCommand = useRef<MenuInput>('')
  const menuLength = items.length

  function highlight(index: number) {
    choice.current = index
    setActive(index)
  }

  useEffect(() => {
    if (blocked) return

    function focus(index: number) {
      const next = (index + menuLength) % menuLength
      highlight(next)
      refs.current[next]?.focus()
    }

    function onKey(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        focus(choice.current + (event.key === 'ArrowDown' ? 1 : -1))
      } else if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault()
        focus(event.key === 'Home' ? 0 : menuLength - 1)
      } else if (event.key === 'Enter' && event.target === document.body && !event.repeat) {
        event.preventDefault()
        refs.current[choice.current]?.click()
      }
    }

    let raf = 0
    function readPad() {
      const pad = getPad()
      if (!pad) {
        setPadConnected(false)
        return
      }
      const command = padCommands(pad)
      if (command !== padCommand.current) {
        if (command === 'up' || command === 'down') focus(choice.current + (command === 'up' ? -1 : 1))
        if (command === 'confirm') refs.current[choice.current]?.click()
      }
      padCommand.current = command
      raf = requestAnimationFrame(readPad)
    }

    function watchPad() {
      cancelAnimationFrame(raf)
      const pad = getPad()
      setPadConnected(Boolean(pad))
      if (pad) {
        padCommand.current = padCommands(pad)
        raf = requestAnimationFrame(readPad)
      }
    }

    watchPad()
    window.addEventListener('keydown', onKey)
    window.addEventListener('gamepadconnected', watchPad)
    window.addEventListener('gamepaddisconnected', watchPad)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('gamepadconnected', watchPad)
      window.removeEventListener('gamepaddisconnected', watchPad)
    }
  }, [blocked, menuLength])

  return <main className="title-screen" aria-labelledby="game-title">
    <img className="title-backdrop" src={art} fetchPriority="high" alt="" draggable={false} />
    <div className="title-frame">
      <div className="title-main">
        <h1 id="game-title" className="title-logo" aria-label="Hero Maker Combat Arena">
          <span>HERO</span> <span>MAKER</span>
          <small>COMBAT ARENA</small>
        </h1>
        <nav className="title-menu" aria-label="Menú principal">
          {items.map(({ name, Icon, action }, index) => <button type="button" key={name}
            ref={element => { refs.current[index] = element }} className="title-option" data-selected={index === active}
            onFocus={() => highlight(index)} onPointerEnter={event => { if (event.pointerType === 'mouse') highlight(index) }}
            onClick={action}>
            <Icon size={20} aria-hidden="true" /><span>{name}</span><i aria-hidden="true">›</i>
          </button>)}
        </nav>
      </div>
      <div className="title-hints" data-pad={padConnected} aria-hidden="true">
        {padConnected ? <><Gamepad2 size={16} /><kbd>↑</kbd><kbd>↓</kbd><span>Mover</span><kbd>A</kbd><span>Elegir</span></>
          : <><kbd>↑</kbd><kbd>↓</kbd><span>Mover</span><kbd>Enter</kbd><span>Elegir</span></>}
      </div>
    </div>
  </main>
}
