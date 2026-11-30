import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { paintFrame } from '../files'
import type { Fighter, Frame } from '../model'

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="editor-field"><span>{label}</span>{children}</label>
}

export function NumberField({ label, value, onChange, min = 0, max = 9999, step = 1 }: {
  label: string; value: number; onChange: (value: number) => void; min?: number; max?: number; step?: number;
}) {
  return <Field label={label}><input type="number" min={min} max={max} step={step} value={value} onChange={event => {
    if (event.target.value === '' || !Number.isFinite(event.target.valueAsNumber)) return
    const entered = event.target.valueAsNumber
    onChange(Math.max(min, Math.min(max, step === 1 ? Math.round(entered) : entered)))
  }} /></Field>
}

export function FramePreview({ fighter, frame, boxed = false }: { fighter: Fighter; frame: Frame; boxed?: boolean }) {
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
