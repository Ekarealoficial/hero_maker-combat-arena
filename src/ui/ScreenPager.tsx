import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react'
import './screenPager.css'

type Axis = 'x' | 'y'
type Bounds = { previous: boolean; next: boolean }

export function ScreenPager({ children, label, axis = 'y', resetKey }: {
  children: ReactNode; label: string; axis?: Axis; resetKey?: string
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [bounds, setBounds] = useState<Bounds>({ previous: false, next: false })

  function updateBounds() {
    const node = viewport.current
    if (!node) return
    const [offset, width, extent] = axis === 'x'
      ? [node.scrollLeft, node.clientWidth, node.scrollWidth]
      : [node.scrollTop, node.clientHeight, node.scrollHeight]
    const previous = offset > 1
    const next = offset + width < extent - 1
    setBounds(current => current.previous === previous && current.next === next ? current : { previous, next })
  }

  useLayoutEffect(() => {
    const node = viewport.current
    const inner = content.current
    if (!node || !inner) return
    node.scrollTo(0, 0)
    updateBounds()
    const observer = new ResizeObserver(updateBounds)
    observer.observe(node)
    observer.observe(inner)
    return () => { observer.disconnect() }
  }, [axis, resetKey])

  function page(direction: -1 | 1) {
    const node = viewport.current
    if (!node) return
    if (axis === 'x') node.scrollBy(Math.max(28, node.clientWidth - 45) * direction, 0)
    else node.scrollBy(0, Math.max(28, node.clientHeight - 26) * direction)
  }

  const Previous = axis === 'x' ? ChevronLeft : ChevronUp
  const Next = axis === 'x' ? ChevronRight : ChevronDown
  const showControls = bounds.previous || bounds.next
  return <div className="screen-pager" data-axis={axis} data-paging={showControls}>
    <div className="screen-pager-view" ref={viewport} onScroll={updateBounds} role="region" aria-label={label}>
      <div className="screen-pager-content" ref={content}>{children}</div>
    </div>
    {showControls && <div className="screen-pager-buttons" aria-label={'Páginas · ' + label}>
      <button type="button" className="icon-button" aria-label={'Anterior · ' + label}
        title="Anterior" disabled={!bounds.previous} onClick={() => page(-1)}><Previous size={18} /></button>
      <button type="button" className="icon-button" aria-label={'Siguiente · ' + label}
        title="Siguiente" disabled={!bounds.next} onClick={() => page(1)}><Next size={18} /></button>
    </div>}
  </div>
}
