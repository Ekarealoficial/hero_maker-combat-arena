import type { ReactNode } from 'react'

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
