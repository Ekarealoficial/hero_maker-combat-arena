import { useEffect, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'

const base = import.meta.env.BASE_URL + 'art/'

export function ArcadeScreen({ title, mode, onBack, blocked, children }: {
  title: string; mode: 'versus' | 'training' | 'forge'; onBack: () => void; blocked?: boolean; children: ReactNode
}) {
  const filename = mode === 'versus' ? 'versus.webp' : mode === 'forge' ? 'forge.webp' : 'arena.webp'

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

  return <main className={'arcade-screen screen-' + mode} aria-labelledby="arcade-title">
    <img className="arcade-backdrop" src={base + filename} alt="" draggable={false} />
    <div className="arcade-content">
      <header className="arcade-heading">
        <button className="arcade-back" onClick={onBack}><ArrowLeft size={17} /> Volver</button>
        <h1 id="arcade-title">{title}</h1>
      </header>
      {children}
    </div>
  </main>
}
