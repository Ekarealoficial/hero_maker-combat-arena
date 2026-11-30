import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, KeyboardEvent, PointerEvent } from 'react'
import {
  ArrowDown, ArrowUp, Blend, Circle, Copy, Download, Eraser, Eye, EyeOff, FlipHorizontal2,
  FlipVertical2, Grid2X2, Hand, Image, ImageDown, Layers, Minus, PaintBucket, Pencil,
  Pipette, Plus, Redo2, RotateCw, Scan, Square, SquareDashed, Trash2, Undo2, Upload,
  Images, ClipboardPaste, Replace, X,
} from 'lucide-react'
import { ScreenPager } from '../ui/ScreenPager'
import { download, loadImage, paintFrame, readData, readPortrait } from '../files'
import { id, makeLayer } from '../model'
import type { Box, BoxKind, Fighter, Frame, Layer } from '../model'
import { ditherAt, floodFill, mirrorPoints, rasterBrush, rasterLine, rasterShape, rectFromPoints, replaceColor, sheetCells } from './pixelTools'
import type { BrushTip, PixelRect, Point, Rgba, Symmetry } from './pixelTools'
import './pixel.css'

type Props = {
  fighter: Fighter
  frame: Frame
  previous?: Frame
  next?: Frame
  onFrame: (frame: Frame) => void
  onResize: (width: number, height: number) => void
  onPortrait: (image: string) => void
  onImportFrames: (images: string[], width: number, height: number) => void
  onExportSheet: () => void
  focus?: { tool: 'box' | 'pencil'; sequence: number; kind?: BoxKind }
}

const tools = {
  pencil: { name: 'Lápiz', label: 'Lápiz', key: 'B', Icon: Pencil },
  eraser: { name: 'Goma de borrar', label: 'Goma', key: 'E', Icon: Eraser },
  fill: { name: 'Bote de pintura', label: 'Relleno', key: 'G', Icon: PaintBucket },
  picker: { name: 'Cuentagotas', label: 'Muestra', key: 'I', Icon: Pipette },
  dither: { name: 'Trama de píxeles', label: 'Trama', key: 'T', Icon: Blend },
  replace: { name: 'Reemplazar color', label: 'Cambiar', key: 'C', Icon: Replace },
  line: { name: 'Línea', label: 'Línea', key: 'L', Icon: Minus },
  rect: { name: 'Rectángulo', label: 'Rect.', key: 'R', Icon: Square },
  ellipse: { name: 'Elipse', label: 'Elipse', key: 'O', Icon: Circle },
  select: { name: 'Selección', label: 'Selección', key: 'S', Icon: SquareDashed },
  pan: { name: 'Desplazar lienzo', label: 'Mover', key: 'H', Icon: Hand },
  box: { name: 'Editar cajas', label: 'Cajas', key: 'K', Icon: Scan },
} as const

type Tool = keyof typeof tools
type PaintTool = Exclude<Tool, 'picker' | 'select' | 'pan' | 'box'>
const toolGroups: { label: string; items: Tool[] }[] = [
  { label: 'Dibujo', items: ['pencil', 'eraser', 'fill', 'picker', 'dither', 'replace'] },
  { label: 'Figuras', items: ['line', 'rect', 'ellipse'] },
  { label: 'Edición', items: ['select', 'pan', 'box'] },
]
const strokeTools = new Set<Tool>(['pencil', 'eraser', 'dither', 'line', 'rect', 'ellipse'])
const shapeTools = new Set<Tool>(['line', 'rect', 'ellipse'])
type PixelGesture = { type: 'paint'; tool: PaintTool; start: Point; last: Point; context: CanvasRenderingContext2D; source?: HTMLCanvasElement; layerId: string; changed: boolean }
type Gesture = PixelGesture
  | { type: 'select'; start: Point }
  | { type: 'move-selection'; start: Point; area: PixelRect; source: HTMLCanvasElement; context: CanvasRenderingContext2D; layerId: string }
  | { type: 'pan'; start: Point; left: number; top: number }
  | { type: 'box'; start: Point; mode: 'add' | 'move' | 'resize'; original: Box }

type History = { undo: Frame[]; redo: Frame[] }
type Clipboard = { surface: HTMLCanvasElement; left: number; top: number }
const paletteDefaults = ['#16171c', '#535463', '#9699a8', '#f8f7fa', '#e2fb57', '#47e69f', '#49c5f3', '#826ffe', '#e761e2', '#f16a75', '#ffa85d', '#ba704c']
const boxKinds = {
  hit: { label: 'Impacto', english: 'Hitbox', color: '#ff676b' },
  hurt: { label: 'Vulnerable', english: 'Hurtbox', color: '#a8f87d' },
  push: { label: 'Empuje', english: 'Pushbox', color: '#77d6ff' },
  grab: { label: 'Agarre', english: 'Grabbox', color: '#d79eff' },
  anchor: { label: 'Anclaje', english: 'Anchor', color: '#e7d170' },
} as const
const boxKindNames = Object.keys(boxKinds) as BoxKind[]
const zoomLevels = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32]
const frameLimit = 120
const canvasLimit = 256
const layerLimit = 128
const boxLimit = 256
const minSidebar = { left: 160, right: 164 }
const minCanvasWidth = 270
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingEnabled = false
  return context
}

function colorChannels(color: string, opacity: number): Rgba {
  const value = Number.parseInt(color.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255, Math.round(opacity * 255)]
}

function paletteFor(fighterId: string) {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(`hero-maker-palette:${fighterId}`) ?? 'null')
    if (Array.isArray(values)) return values.filter((value): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)).slice(0, 32)
  } catch {
    // Palette editing remains available during this visit.
  }
  return paletteDefaults
}

function numeric(input: HTMLInputElement, fallback: number, min: number, max: number) {
  return Number.isFinite(input.valueAsNumber) ? clamp(input.valueAsNumber, min, max) : fallback
}

function NumberField({ label, value, min, max, onCommit }: { label: string; value: number; min: number; max: number; onCommit: (value: number) => void }) {
  return (
    <label className="px-number">
      <span>{label}</span>
      <input key={value} defaultValue={value} type="number" min={min} max={max} step="any"
        onBlur={event => {
          const parsed = numeric(event.currentTarget, value, min, max)
          event.currentTarget.value = String(parsed)
          if (parsed !== value) onCommit(parsed)
        }}
        onKeyDown={event => {
          if (event.key === 'Escape') event.currentTarget.value = String(value)
          if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
        }}
      />
    </label>
  )
}

export function PixelEditor({ fighter, frame, previous, next, onFrame, onResize, onPortrait, onImportFrames, onExportSheet, focus }: Props) {
  const { width, height } = fighter
  const frameKey = `${fighter.id}:${frame.id}`
  const sidebarId = useId()
  const editorRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const pngInput = useRef<HTMLInputElement>(null)
  const sheetInput = useRef<HTMLInputElement>(null)
  const portraitInput = useRef<HTMLInputElement>(null)
  const sizeForm = useRef<HTMLDialogElement>(null)
  const sheetForm = useRef<HTMLDialogElement>(null)
  const images = useRef(new Map<string, CanvasImageSource>())
  const history = useMemo(() => new Map<string, History>(), [fighter.id, width, height])
  const gesture = useRef<Gesture | null>(null)
  const splitterOrigin = useRef<{ x: number; width: number } | null>(null)
  const clipboard = useRef<Clipboard | null>(null)
  const latest = useRef({ frameKey, width, height, frame, onFrame, onImportFrames, onPortrait, fighterId: fighter.id })
  useLayoutEffect(() => {
    latest.current = { frameKey, width, height, frame, onFrame, onImportFrames, onPortrait, fighterId: fighter.id }
  }, [fighter.id, frame, frameKey, height, onFrame, onImportFrames, onPortrait, width])

  const [tool, setTool] = useState<Tool>('pencil')
  const [layerId, setLayerId] = useState('')
  const [color, setColor] = useState('#e2fb57')
  const [opacity, setOpacity] = useState(100)
  const [brushSize, setBrushSize] = useState(1)
  const [brushTip, setBrushTip] = useState<BrushTip>('square')
  const [filled, setFilled] = useState(false)
  const [symmetry, setSymmetry] = useState<Symmetry>('none')
  const [density, setDensity] = useState(50)
  const [background, setBackground] = useState('checker')
  const [inspector, setInspector] = useState<'layers' | 'boxes'>('layers')
  const [palette, setPalette] = useState(() => paletteFor(fighter.id))
  const [chosenZoom, setChosenZoom] = useState<number>()
  const [viewSize, setViewSize] = useState({ width: 400, height: 340 })
  const [gridWidth, setGridWidth] = useState(900)
  const [sidebarSize, setSidebarSize] = useState<Partial<Record<'left' | 'right', number>>>({})
  const [grid, setGrid] = useState(true)
  const [showBoxes, setShowBoxes] = useState(true)
  const [onionBefore, setOnionBefore] = useState(false)
  const [onionAfter, setOnionAfter] = useState(false)
  const [selection, setSelection] = useState<PixelRect>()
  const [hasClipboard, setHasClipboard] = useState(false)
  const [boxId, setBoxId] = useState('')
  const [boxKind, setBoxKind] = useState<BoxKind>('hurt')
  const [boxShape, setBoxShape] = useState<Box['shape']>('rect')
  const [compactPane, setCompactPane] = useState<'canvas' | 'tools' | 'inspector'>('canvas')
  const [boxPreview, setBoxPreview] = useState<Box>()
  const [cursor, setCursor] = useState<Point>()
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [imageVersion, setImageVersion] = useState(0)
  const activeLayer = frame.layers.find(layer => layer.id === layerId) ?? frame.layers.at(-1)
  const selectedBox = frame.boxes.find(box => box.id === boxId)
  const tracks = history.get(frameKey)
  const fitScale = Math.max(1, Math.floor(Math.min(12, (viewSize.width - 34) / width, (viewSize.height - 34) / height)))
  const zoomIndex = chosenZoom ?? zoomLevels.findLastIndex(level => level <= fitScale)
  const scale = zoomLevels[zoomIndex]
  const sideWidths = {
    left: clamp(sidebarSize.left ?? (gridWidth > 980 ? 204 : 168), minSidebar.left, Math.min(340, gridWidth - minSidebar.right - minCanvasWidth)),
    right: minSidebar.right,
  }
  sideWidths.right = clamp(sidebarSize.right ?? (gridWidth > 980 ? 214 : 174), minSidebar.right, Math.min(340, gridWidth - sideWidths.left - minCanvasWidth))

  useEffect(() => { setPalette(paletteFor(fighter.id)) }, [fighter.id])
  useEffect(() => {
    if (!focus) return
    setTool(focus.tool)
    setCompactPane(focus.tool === 'box' ? 'inspector' : 'canvas')
    if (focus.tool === 'box') {
      setShowBoxes(true)
      setInspector('boxes')
      if (focus.kind) setBoxKind(focus.kind)
    }
    editorRef.current?.focus({ preventScroll: true })
  }, [focus?.tool, focus?.sequence, focus?.kind])

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    const layout = gridRef.current
    if (!viewport || !layout) return
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        if (entry.target === viewport) setViewSize({ width: entry.contentRect.width, height: entry.contentRect.height })
        if (entry.target === layout) setGridWidth(entry.contentRect.width)
      }
    })
    setViewSize({ width: viewport.clientWidth, height: viewport.clientHeight })
    setGridWidth(layout.clientWidth)
    observer.observe(viewport)
    observer.observe(layout)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    gesture.current = null
    setSelection(undefined)
    setBoxPreview(undefined)
    setCursor(undefined)
    setError('')
    setStatus('')
  }, [frameKey, width, height])
  useLayoutEffect(() => { setChosenZoom(undefined) }, [fighter.id, width, height])

  useEffect(() => {
    const sources = [frame, previous, next].flatMap(item => item?.layers.map(layer => layer.image).filter(Boolean) ?? [])
    const wanted = new Set(sources)
    if (images.current.size > 96) {
      for (const source of images.current.keys()) if (!wanted.has(source)) images.current.delete(source)
    }
    let active = true
    for (const source of wanted) {
      if (images.current.has(source)) continue
      void loadImage(source).then(image => {
        if (!active) return
        images.current.set(source, image)
        setImageVersion(value => value + 1)
      }).catch(() => {
        if (active) setError('Una de las capas no se pudo abrir.')
      })
    }
    return () => { active = false }
  }, [frame, previous, next])

  const renderLayer = useCallback((context: CanvasRenderingContext2D, layer: Layer, paintOverride?: HTMLCanvasElement) => {
    if (!layer.visible || layer.opacity <= 0) return
    const image = paintOverride ?? images.current.get(layer.image)
    if (!image) return
    context.globalAlpha = layer.opacity
    context.drawImage(image, 0, 0, width, height)
  }, [height, width])

  const paint = useCallback(() => {
    const context = canvasRef.current?.getContext('2d', { willReadFrequently: true })
    if (!context) return
    context.globalAlpha = 1
    context.imageSmoothingEnabled = false
    context.clearRect(0, 0, width, height)
    const drawOnion = (neighbor: Frame | undefined, tint: string) => {
      if (!neighbor) return
      const overlay = surface(width, height)
      neighbor.layers.forEach(layer => renderLayer(overlay, layer))
      overlay.globalCompositeOperation = 'source-atop'
      overlay.globalAlpha = 0.75
      overlay.fillStyle = tint
      overlay.fillRect(0, 0, width, height)
      context.globalAlpha = 0.3
      context.drawImage(overlay.canvas, 0, 0)
    }
    if (onionBefore) drawOnion(previous, '#35c9ef')
    if (onionAfter) drawOnion(next, '#f375b9')
    const current = gesture.current
    const draft = current?.type === 'paint' || current?.type === 'move-selection' ? current : undefined
    frame.layers.forEach(layer => renderLayer(context, layer, draft?.layerId === layer.id ? draft.context.canvas : undefined))
    context.globalAlpha = 1
  }, [frame, height, next, onionAfter, onionBefore, previous, renderLayer, width])

  useLayoutEffect(() => { paint() }, [paint, imageVersion])

  function update(future: Frame) {
    const current = history.get(frameKey) ?? { undo: [], redo: [] }
    current.undo.push(latest.current.frame)
    if (current.undo.length > 32) current.undo.shift()
    current.redo.length = 0
    history.set(frameKey, current)
    if (history.size > 12) {
      const oldest = [...history.keys()].find(key => key !== frameKey)
      if (oldest) history.delete(oldest)
    }
    latest.current.onFrame(future)
  }

  function traverseHistory(direction: 'undo' | 'redo') {
    const current = history.get(frameKey)
    const prior = current?.[direction].pop()
    if (!current || !prior) return
    current[direction === 'undo' ? 'redo' : 'undo'].push(frame)
    setSelection(undefined)
    onFrame({ ...prior, ticks: frame.ticks })
  }

  function updateLayer(layer: Layer, changes: Partial<Layer>) {
    const current = latest.current.frame
    update({ ...current, layers: current.layers.map(item => item.id === layer.id ? { ...item, ...changes } : item) })
  }

  function addLayer() {
    if (frame.layers.length >= layerLimit) return
    const layer = { ...makeLayer(), name: `Capa ${frame.layers.length + 1}` }
    setLayerId(layer.id)
    setSelection(undefined)
    update({ ...frame, layers: [...frame.layers, layer] })
  }

  function reorderLayer(layer: Layer, direction: -1 | 1) {
    const layers = [...frame.layers]
    const index = layers.indexOf(layer)
    const other = index + direction
    if (index < 0 || other < 0 || other >= layers.length) return
    layers[index] = layers[other]
    layers[other] = layer
    update({ ...frame, layers })
  }

  function removeLayer(layer: Layer) {
    if (frame.layers.length < 2) return
    setSelection(undefined)
    update({ ...frame, layers: frame.layers.filter(item => item.id !== layer.id) })
  }

  function layerSurface(layer: Layer | undefined) {
    if (!layer?.visible) {
      setStatus('Selecciona una capa visible.')
      return undefined
    }
    const context = surface(width, height)
    if (!layer.image) return context
    const image = images.current.get(layer.image)
    if (!image) {
      setStatus('La capa se está cargando.')
      return undefined
    }
    context.drawImage(image, 0, 0, width, height)
    return context
  }

  function commitArt(layer: Layer, context: CanvasRenderingContext2D) {
    const pixels = context.getImageData(0, 0, context.canvas.width, context.canvas.height).data
    const hasPixels = pixels.some((channel, index) => index % 4 === 3 && channel > 0)
    const image = hasPixels ? context.canvas.toDataURL('image/png') : ''
    if (layer.image === image) return
    if (image) images.current.set(image, context.canvas)
    updateLayer(layer, { image })
  }

  function changePalette(values: string[]) {
    setPalette(values)
    try {
      localStorage.setItem(`hero-maker-palette:${fighter.id}`, JSON.stringify(values))
    } catch {
      // The currently displayed palette is still usable.
    }
  }

  function localPoint(event: PointerEvent<HTMLCanvasElement>): Point {
    const bounds = event.currentTarget.getBoundingClientRect()
    return {
      x: clamp(Math.floor((event.clientX - bounds.left) * width / bounds.width), 0, width - 1),
      y: clamp(Math.floor((event.clientY - bounds.top) * height / bounds.height), 0, height - 1),
    }
  }

  function plotStroke(current: PixelGesture, point: Point) {
    const { context, start, last, tool: paintTool } = current
    const rgba = colorChannels(color, opacity / 100)
    const area = selection ?? { x: 0, y: 0, w: width, h: height }

    if (paintTool === 'fill' || paintTool === 'replace') {
      if (!rectContains(area, point)) return
      const data = context.getImageData(area.x, area.y, area.w, area.h)
      const target = { x: point.x - area.x, y: point.y - area.y }
      current.changed = paintTool === 'fill'
        ? floodFill(data.data, area.w, area.h, target, rgba)
        : replaceColor(data.data, target.y * area.w + target.x, rgba)
      if (current.changed) context.putImageData(data, area.x, area.y)
      return
    }

    if (current.source) {
      context.clearRect(0, 0, width, height)
      context.drawImage(current.source, 0, 0)
      current.changed = false
    }
    const bitmap = current.source && context.getImageData(0, 0, width, height)
    const [red, green, blue, alpha] = rgba
    context.fillStyle = `rgba(${red}, ${green}, ${blue}, ${alpha / 255})`
    const write = (x: number, y: number) => {
      if (!rectContains(area, { x, y })) return
      if (bitmap) {
        const offset = (y * width + x) * 4
        bitmap.data.set(rgba, offset)
      } else {
        context.clearRect(x, y, 1, 1)
        if (paintTool !== 'eraser') context.fillRect(x, y, 1, 1)
      }
      current.changed = true
    }
    const plot = (x: number, y: number) => {
      if (paintTool === 'dither' && !ditherAt(x, y, density)) return
      if (symmetry === 'none') write(x, y)
      else for (const [column, row] of mirrorPoints(x, y, width, height, symmetry)) write(column, row)
    }
    const dab = (x: number, y: number) => rasterBrush({ x, y }, brushSize, brushTip, plot)
    if (paintTool === 'rect' || paintTool === 'ellipse') {
      rasterShape(rectFromPoints(start, point), paintTool, filled, filled ? plot : dab)
    } else {
      rasterLine(paintTool === 'line' ? start : last, point, dab)
    }
    if (bitmap && current.changed) context.putImageData(bitmap, 0, 0)
    current.last = point
  }

  function rectContains(area: PixelRect, point: Point) {
    return point.x >= area.x && point.y >= area.y && point.x < area.x + area.w && point.y < area.y + area.h
  }

  function clonePixels(context: CanvasRenderingContext2D, area: PixelRect) {
    const copy = surface(area.w, area.h)
    copy.drawImage(context.canvas, area.x, area.y, area.w, area.h, 0, 0, area.w, area.h)
    return copy.canvas
  }

  function moveArea(area: PixelRect, start: Point, end: Point) {
    return { ...area, x: clamp(area.x + end.x - start.x, 0, width - area.w), y: clamp(area.y + end.y - start.y, 0, height - area.h) }
  }

  function copySelection() {
    const context = layerSurface(activeLayer)
    if (!context) return
    const area = selection ?? { x: 0, y: 0, w: width, h: height }
    clipboard.current = { surface: clonePixels(context, area), left: area.x, top: area.y }
    setHasClipboard(true)
    setStatus('Píxeles copiados.')
  }

  function pasteSelection() {
    const clip = clipboard.current
    if (!clip || !activeLayer) return
    const context = layerSurface(activeLayer)
    if (!context) return
    const x = clamp(selection?.x ?? clip.left, 0, Math.max(0, width - clip.surface.width))
    const y = clamp(selection?.y ?? clip.top, 0, Math.max(0, height - clip.surface.height))
    context.drawImage(clip.surface, x, y)
    setSelection({ x, y, w: Math.min(width, clip.surface.width), h: Math.min(height, clip.surface.height) })
    setTool('select')
    commitArt(activeLayer, context)
  }

  function transformSelection(transform: 'horizontal' | 'vertical' | 'rotate' | 'clear') {
    if (!selection || !activeLayer) return
    const context = layerSurface(activeLayer)
    if (!context) return
    const { x, y, w, h } = selection
    const source = clonePixels(context, selection)
    context.clearRect(x, y, w, h)
    context.save()
    if (transform === 'horizontal') {
      context.translate(x + w, y)
      context.scale(-1, 1)
    } else if (transform === 'vertical') {
      context.translate(x, y + h)
      context.scale(1, -1)
    } else if (transform === 'rotate') {
      if (h > width || w > height) {
        setStatus('La selección rotada supera las dimensiones del lienzo.')
        return
      }
      const left = clamp(x, 0, Math.max(0, width - h))
      const top = clamp(y, 0, Math.max(0, height - w))
      context.translate(left + h, top)
      context.rotate(Math.PI / 2)
      setSelection({ x: left, y: top, w: h, h: w })
    }
    if (transform !== 'clear') context.drawImage(source, 0, 0)
    context.restore()
    commitArt(activeLayer, context)
  }

  function updateBox(future: Box) {
    const exists = frame.boxes.some(box => box.id === future.id)
    if (exists && frame.boxes.every(box => box.id !== future.id || (box.x === future.x && box.y === future.y && box.w === future.w && box.h === future.h && box.shape === future.shape && box.kind === future.kind))) return
    update({ ...frame, boxes: exists ? frame.boxes.map(box => box.id === future.id ? future : box) : [...frame.boxes, future] })
    setBoxId(future.id)
  }

  function makeBox(point: Point): Box {
    return { id: id(), kind: boxKind, shape: boxShape, ...point, w: 1, h: 1 }
  }

  function draggedBox(current: Extract<Gesture, { type: 'box' }>, point: Point): Box {
    const { original, start, mode } = current
    if (mode === 'add' && original.kind === 'anchor') return { ...original, ...point }
    if (mode === 'add') return { ...original, ...rectFromPoints(start, point) }
    if (mode === 'move') {
      return { ...original, x: original.x + point.x - start.x, y: original.y + point.y - start.y }
    }
    return { ...original, w: Math.max(1, original.w + point.x - start.x), h: Math.max(1, original.h + point.y - start.y) }
  }

  function panStart(point: Point, viewport: HTMLDivElement) {
    gesture.current = { type: 'pan', start: point, left: viewport.scrollLeft, top: viewport.scrollTop }
  }

  function panTo(current: Extract<Gesture, { type: 'pan' }>, point: Point) {
    const viewport = viewportRef.current
    if (!viewport) return
    viewport.scrollLeft = current.left - point.x + current.start.x
    viewport.scrollTop = current.top - point.y + current.start.y
  }

  function pointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (gesture.current || (event.button !== 0 && event.button !== 1)) return
    const point = localPoint(event)
    const viewport = viewportRef.current
    const activeTool = event.button === 1 ? 'pan' : tool
    editorRef.current?.focus({ preventScroll: true })
    setStatus('')
    setError('')
    if (activeTool === 'pan' && viewport) {
      panStart({ x: event.clientX, y: event.clientY }, viewport)
    } else if (activeTool === 'picker') {
      const context = surface(width, height)
      frame.layers.forEach(layer => renderLayer(context, layer))
      const [red, green, blue, alpha] = context.getImageData(point.x, point.y, 1, 1).data
      setColor(`#${[red, green, blue].map(channel => channel.toString(16).padStart(2, '0')).join('')}`)
      setOpacity(Math.round(alpha * 100 / 255))
      return
    } else if (activeTool === 'box') {
      const handle = selectedBox && selectedBox.kind !== 'anchor' && Math.abs(point.x - (selectedBox.x + selectedBox.w - 1)) <= 1 && Math.abs(point.y - (selectedBox.y + selectedBox.h - 1)) <= 1
      const existing = handle ? selectedBox : [...frame.boxes].reverse().find(box => rectContains(box, point))
      if (!existing && frame.boxes.length >= boxLimit) return
      const original = existing ?? makeBox(point)
      gesture.current = { type: 'box', start: point, original, mode: handle ? 'resize' : existing ? 'move' : 'add' }
      setBoxId(original.id)
      setBoxPreview(original)
    } else if (activeTool === 'select') {
      if (selection && rectContains(selection, point) && !event.shiftKey && activeLayer) {
        const context = layerSurface(activeLayer)
        if (!context) return
        const source = surface(width, height)
        source.drawImage(context.canvas, 0, 0)
        gesture.current = { type: 'move-selection', start: point, source: source.canvas, context, area: selection, layerId: activeLayer.id }
      } else {
        gesture.current = { type: 'select', start: point }
        setSelection(rectFromPoints(point, point))
      }
    } else if (activeLayer && activeTool !== 'pan') {
      const context = layerSurface(activeLayer)
      if (!context) return
      const source = shapeTools.has(activeTool) ? surface(width, height) : undefined
      source?.drawImage(context.canvas, 0, 0)
      const current: PixelGesture = { type: 'paint', tool: activeTool, start: point, last: point, context, source: source?.canvas, layerId: activeLayer.id, changed: false }
      gesture.current = current
      plotStroke(current, point)
      paint()
    }
    if (!gesture.current) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function previewAt(event: PointerEvent<HTMLCanvasElement>) {
    const point = localPoint(event)
    setCursor(point)
    const current = gesture.current
    if (!current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    if (current.type === 'pan') panTo(current, { x: event.clientX, y: event.clientY })
    if (current.type === 'select') setSelection(rectFromPoints(current.start, point))
    if (current.type === 'box') setBoxPreview(draggedBox(current, point))
    if (current.type === 'paint' && current.tool !== 'fill' && current.tool !== 'replace' && (current.last.x !== point.x || current.last.y !== point.y)) {
      plotStroke(current, point)
      paint()
    }
    if (current.type === 'move-selection') {
      const { context, source, area } = current
      const destination = moveArea(area, current.start, point)
      context.clearRect(0, 0, width, height)
      context.drawImage(source, 0, 0)
      context.clearRect(area.x, area.y, area.w, area.h)
      context.drawImage(source, area.x, area.y, area.w, area.h, destination.x, destination.y, area.w, area.h)
      setSelection(destination)
      paint()
    }
  }

  function pointerUp(event: PointerEvent<HTMLCanvasElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    const current = gesture.current
    if (!current) return
    previewAt(event)
    gesture.current = null
    event.currentTarget.releasePointerCapture(event.pointerId)
    if (current.type === 'box') {
      setBoxPreview(undefined)
      updateBox(draggedBox(current, localPoint(event)))
    }
    if (current.type === 'paint' || current.type === 'move-selection') {
      const layer = frame.layers.find(item => item.id === current.layerId)
      const point = localPoint(event)
      const changed = current.type === 'paint' ? current.changed : (point.x !== current.start.x || point.y !== current.start.y)
      if (layer && changed) commitArt(layer, current.context)
      paint()
    }
  }

  function pointerCancel() {
    const current = gesture.current
    if (!current) return
    if (current?.type === 'move-selection') setSelection(current.area)
    if (current?.type === 'select') setSelection(undefined)
    gesture.current = null
    setBoxPreview(undefined)
    paint()
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement
    if (target.matches('input,textarea,select,[contenteditable="true"]') || target.closest('dialog')) return
    const key = event.key.toUpperCase()
    if (event.ctrlKey || event.metaKey) {
      if (key === 'Z' || key === 'Y') traverseHistory(key === 'Y' || event.shiftKey ? 'redo' : 'undo')
      else if (key === 'C') copySelection()
      else if (key === 'V') pasteSelection()
      else if (key === 'A') { setSelection({ x: 0, y: 0, w: width, h: height }); setTool('select') }
      else return
      event.preventDefault()
      return
    }
    if (event.altKey || event.shiftKey) return
    if (key === 'ESCAPE') setSelection(undefined)
    else if (key === 'DELETE' && selection) transformSelection('clear')
    else if (key === '+' || key === '=') changeZoom(1)
    else if (key === '-') changeZoom(-1)
    else {
      const match = (Object.entries(tools) as [Tool, typeof tools[Tool]][]).find(([, config]) => config.key === key)
      if (!match) return
      chooseTool(match[0])
    }
    event.preventDefault()
  }

  function chooseTool(nextTool: Tool) {
    setTool(nextTool)
    if (nextTool === 'box') {
      setShowBoxes(true)
      setInspector('boxes')
    }
  }

  function changeZoom(direction: -1 | 1) {
    setChosenZoom(index => clamp((index ?? zoomIndex) + direction, 0, zoomLevels.length - 1))
  }

  async function runFileAction(action: () => Promise<void>) {
    setError('')
    setStatus('')
    try {
      await action()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo completar la operación.')
    }
  }

  async function openPng(file: File) {
    if (file.type !== 'image/png' || file.size > 16_000_000) throw new Error('Elige un PNG de hasta 16 MB.')
    return loadImage(await readData(file))
  }

  function importPng(file: File) {
    void runFileAction(async () => {
      const targetLayerId = activeLayer?.id
      const image = await openPng(file)
      if (latest.current.frameKey !== frameKey || latest.current.width !== width || latest.current.height !== height) return
      const current = latest.current.frame
      const layer = current.layers.find(item => item.id === targetLayerId)
      if (targetLayerId && !layer) throw new Error('La capa elegida ya no está disponible.')
      const context = surface(width, height)
      const ratio = Math.min(1, width / image.width, height / image.height)
      const w = Math.max(1, Math.round(image.width * ratio))
      const h = Math.max(1, Math.round(image.height * ratio))
      context.drawImage(image, Math.floor((width - w) / 2), Math.floor((height - h) / 2), w, h)
      if (layer) commitArt(layer, context)
      else {
        const created = { ...makeLayer(), image: context.canvas.toDataURL('image/png') }
        setLayerId(created.id)
        update({ ...current, layers: [...current.layers, created] })
      }
      setStatus('PNG importado en la capa activa.')
    })
  }

  function importSheet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const file = sheetInput.current?.files?.[0]
    if (!file) return
    const w = clamp(Number(values.get('width')) || width, 1, canvasLimit)
    const h = clamp(Number(values.get('height')) || height, 1, canvasLimit)
    sheetForm.current?.close()
    void runFileAction(async () => {
      const image = await openPng(file)
      const cells = sheetCells(image.width, image.height, w, h, frameLimit)
      const context = surface(w, h)
      const frames = cells.map(({ x, y }) => {
        context.clearRect(0, 0, w, h)
        context.drawImage(image, x, y, w, h, 0, 0, w, h)
        return context.canvas.toDataURL('image/png')
      })
      if (latest.current.frameKey !== frameKey) return
      latest.current.onImportFrames(frames, w, h)
      setStatus(`${frames.length} fotogramas importados.`)
    })
  }

  function resizeCanvas(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const w = clamp(Math.round(Number(values.get('width')) || width), 1, canvasLimit)
    const h = clamp(Math.round(Number(values.get('height')) || height), 1, canvasLimit)
    sizeForm.current?.close()
    if (w !== width || h !== height) onResize(w, h)
  }

  function exportPng(asPortrait = false) {
    void runFileAction(async () => {
      const context = surface(width, height)
      await paintFrame(context, frame, width, height)
      if (asPortrait) {
        if (latest.current.fighterId !== fighter.id) return
        latest.current.onPortrait(context.canvas.toDataURL('image/png'))
        setStatus('Retrato actualizado.')
        return
      }
      const blob = await new Promise<Blob | null>(resolve => context.canvas.toBlob(resolve, 'image/png'))
      if (blob) download(blob, `${fighter.name}-${frame.id.slice(0, 6)}.png`)
    })
  }

  const { Icon: ActiveToolIcon, name: activeToolName, key: toolKey } = tools[tool]
  const isFigure = tool === 'rect' || tool === 'ellipse'
  const isBrush = strokeTools.has(tool) && (!isFigure || !filled)
  const brushCursor = cursor && isBrush && scale >= 3 ? {
    x: cursor.x - Math.floor((brushSize - 1) / 2), y: cursor.y - Math.floor((brushSize - 1) / 2), w: brushSize, h: brushSize,
  } : undefined
  const boxList = boxPreview ? [...frame.boxes.filter(box => box.id !== boxPreview.id), boxPreview] : frame.boxes
  const activeBoxIndex = frame.boxes.findIndex(box => box.id === boxId)
  const activeLayerIndex = activeLayer ? frame.layers.indexOf(activeLayer) : -1
  const boardStyle = { width: width * scale, height: height * scale, '--px-cell': `${scale}px` } as CSSProperties
  const areaStyle = (area: PixelRect) => ({ left: `${area.x * scale}px`, top: `${area.y * scale}px`, width: `${area.w * scale}px`, height: `${area.h * scale}px` })
  const layoutStyle = { '--px-left-width': `${sideWidths.left}px`, '--px-right-width': `${sideWidths.right}px` } as CSSProperties

  function splitter(side: 'left' | 'right') {
    const other = side === 'left' ? 'right' : 'left'
    const direction = side === 'left' ? 1 : -1
    const max = Math.max(minSidebar[side], Math.min(340, Math.floor(gridWidth - sideWidths[other] - minCanvasWidth)))
    const resize = (value: number) => setSidebarSize(sizes => ({ ...sizes, [side]: clamp(Math.round(value), minSidebar[side], max) }))
    return <div className={`px-sidebar-splitter px-splitter-${side}`} role="separator" aria-orientation="vertical" tabIndex={0}
      aria-label={side === 'left' ? 'Cambiar ancho de herramientas y capas' : 'Cambiar ancho de paleta y cajas'}
      aria-controls={`${sidebarId}-${side}`} aria-valuemin={minSidebar[side]} aria-valuemax={max} aria-valuenow={sideWidths[side]}
      onPointerDown={event => {
        if (event.button !== 0) return
        splitterOrigin.current = { x: event.clientX, width: sideWidths[side] }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        const origin = splitterOrigin.current
        if (origin && event.currentTarget.hasPointerCapture(event.pointerId)) resize(origin.width + (event.clientX - origin.x) * direction)
      }}
      onLostPointerCapture={() => { splitterOrigin.current = null }}
      onKeyDown={event => {
        const step = event.shiftKey ? 25 : 8
        switch (event.key) {
          case 'ArrowLeft': resize(sideWidths[side] - step * direction); break
          case 'ArrowRight': resize(sideWidths[side] + step * direction); break
          case 'Home': resize(minSidebar[side]); break
          case 'End': resize(max); break
          default: return
        }
        event.preventDefault()
        event.stopPropagation()
      }}
    />
  }

  return (
    <div className="px-editor" data-compact-pane={compactPane} tabIndex={-1} ref={editorRef} onKeyDown={keyboard}>
      <ScreenPager label="Acciones de sprites" axis="x"><div className="px-toolbar">
        <div className="px-toolbar-group px-history" aria-label="Historial y portapapeles">
          <button type="button" className="px-icon" title="Deshacer (Ctrl+Z)" aria-label="Deshacer" onClick={() => traverseHistory('undo')} disabled={!tracks?.undo.length}><Undo2 size={16} /></button>
          <button type="button" className="px-icon" title="Rehacer (Ctrl+Y)" aria-label="Rehacer" onClick={() => traverseHistory('redo')} disabled={!tracks?.redo.length}><Redo2 size={16} /></button>
          <button type="button" className="px-icon" title="Copiar píxeles (Ctrl+C)" aria-label="Copiar píxeles" onClick={copySelection} disabled={!activeLayer?.image}><Copy size={15} /></button>
          <button type="button" className="px-icon" title="Pegar píxeles (Ctrl+V)" aria-label="Pegar píxeles" onClick={pasteSelection} disabled={!hasClipboard}><ClipboardPaste size={15} /></button>
        </div>
        <div className="px-toolbar-group" aria-label="Archivos de sprite">
          <button type="button" className="px-action" onClick={() => pngInput.current?.click()}><Upload size={14} /> Importar PNG</button>
          <button type="button" className="px-action" onClick={() => sheetForm.current?.showModal()}><Images size={14} /> Importar hoja</button>
          <button type="button" className="px-action" onClick={() => exportPng()}><Download size={14} /> Exportar PNG</button>
          <button type="button" className="px-action" onClick={onExportSheet}><Download size={14} /> Exportar hoja</button>
          <input ref={pngInput} type="file" accept="image/png,.png" hidden aria-label="Importar PNG en capa" onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) importPng(file)
          }} />
        </div>
        <div className="px-toolbar-group">
          <button type="button" className="px-action" title="Usar imagen del fotograma como retrato" disabled={!frame.layers.some(layer => layer.image && layer.visible && layer.opacity > 0)} onClick={() => exportPng(true)}><Image size={14} /> Usar como retrato</button>
          <button type="button" className="px-icon" title="Importar retrato" aria-label="Importar retrato" onClick={() => portraitInput.current?.click()}><ImageDown size={15} /></button>
          <input ref={portraitInput} type="file" accept="image/png,image/jpeg,image/webp" hidden aria-label="Archivo de retrato" onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void runFileAction(async () => {
              const portrait = await readPortrait(file)
              if (latest.current.fighterId !== fighter.id) return
              latest.current.onPortrait(portrait)
              setStatus('Retrato importado.')
            })
          }} />
        </div>
      </div></ScreenPager>

      <div className="px-compact-tabs" role="group" aria-label="Panel del taller de sprites">
        <button type="button" aria-pressed={compactPane === 'canvas'} onClick={() => setCompactPane('canvas')}>Lienzo</button>
        <button type="button" aria-pressed={compactPane === 'tools'} onClick={() => setCompactPane('tools')}>Herramientas</button>
        <button type="button" aria-pressed={compactPane === 'inspector'} onClick={() => setCompactPane('inspector')}>Inspector</button>
      </div>
      <div className="px-editor-grid" ref={gridRef} style={layoutStyle}>
        <aside className="px-sidebar px-toolbox" id={`${sidebarId}-left`} aria-label="Herramientas de sprites">
          <ScreenPager label="Herramientas de dibujo"><section className="px-section px-tool-groups">
            {toolGroups.map(group => <div className="px-tool-group" key={group.label}>
              <h3>{group.label}</h3>
              <div className="px-tools" role="group" aria-label={group.label}>
                {group.items.map(name => {
                  const { Icon, label, name: fullName, key } = tools[name]
                  return <button type="button" className="px-tool" key={name} title={`${fullName} (${key})`} aria-label={fullName}
                    aria-pressed={tool === name} onClick={() => { chooseTool(name); setCompactPane('canvas') }}><Icon size={15} /><span>{label}</span></button>
                })}
              </div>
            </div>)}
          </section></ScreenPager>
          {splitter('left')}
        </aside>

        <div className="px-center">
          <div className="px-canvas-toolbar">
            <div className="px-tool-current"><ActiveToolIcon size={15} /><span>{activeToolName}</span><kbd>{toolKey}</kbd></div>
            <ScreenPager label="Opciones de la herramienta" axis="x" resetKey={tool}><div className="px-context-controls">
              {isBrush && <>
                <label className="px-context-field px-range"><span>Tamaño</span><input aria-label="Tamaño del pincel" type="range" min="1" max="12" value={brushSize} onChange={event => setBrushSize(Number(event.currentTarget.value))} /><output>{brushSize} px</output></label>
                <label className="px-context-field"><span>Punta</span><select aria-label="Punta del pincel" value={brushTip} onChange={event => setBrushTip(event.currentTarget.value as BrushTip)}><option value="square">Cuadrada</option><option value="round">Redonda</option></select></label>
              </>}
              {isFigure && <label className="px-context-field"><span>Estilo</span><select aria-label="Estilo de la figura" value={filled ? 'fill' : 'outline'} onChange={event => setFilled(event.currentTarget.value === 'fill')}><option value="outline">Contorno</option><option value="fill">Relleno</option></select></label>}
              {strokeTools.has(tool) && <label className="px-context-field"><span>Simetría</span><select aria-label="Simetría" value={symmetry} onChange={event => setSymmetry(event.currentTarget.value as Symmetry)}><option value="none">Sin espejo</option><option value="x">Izquierda/derecha</option><option value="y">Arriba/abajo</option><option value="xy">Ambos ejes</option></select></label>}
              {(tool === 'pencil' || tool === 'dither' || shapeTools.has(tool) || tool === 'fill' || tool === 'replace') && <label className="px-context-field px-range"><span>Opacidad</span><input aria-label="Opacidad del pincel (%)" type="range" min="0" max="100" value={opacity} onChange={event => setOpacity(Number(event.currentTarget.value))} /><output>{opacity}%</output></label>}
              {tool === 'dither' && <label className="px-context-field"><span>Densidad</span><select aria-label="Densidad de la trama" value={density} onChange={event => setDensity(Number(event.currentTarget.value))}><option value="25">25%</option><option value="50">50%</option><option value="75">75%</option></select></label>}
              {tool === 'replace' && <span className="px-tool-hint">Pulsa un color del lienzo para sustituirlo en la capa activa.</span>}
              {tool === 'picker' && <span className="px-tool-hint">Pulsa un píxel para tomar su color y opacidad.</span>}
              {tool === 'box' && <span className="px-tool-hint">Arrastra para crear o mover una caja. Ajusta su tamaño desde la esquina.</span>}
              {tool === 'pan' && <span className="px-tool-hint">Arrastra para desplazar el lienzo ampliado.</span>}
              {tool === 'select' && <div className="px-toolbar-group" aria-label="Transformar selección">
              <button type="button" className="px-icon" title="Voltear horizontalmente" aria-label="Voltear horizontalmente" onClick={() => transformSelection('horizontal')} disabled={!selection}><FlipHorizontal2 size={15} /></button>
              <button type="button" className="px-icon" title="Voltear verticalmente" aria-label="Voltear verticalmente" onClick={() => transformSelection('vertical')} disabled={!selection}><FlipVertical2 size={15} /></button>
              <button type="button" className="px-icon" title="Rotar 90°" aria-label="Rotar 90°" onClick={() => transformSelection('rotate')} disabled={!selection}><RotateCw size={15} /></button>
              <button type="button" className="px-icon" title="Deseleccionar (Esc)" aria-label="Deseleccionar" onClick={() => setSelection(undefined)} disabled={!selection}><X size={15} /></button>
                <button type="button" className="px-icon" title="Borrar selección (Supr)" aria-label="Borrar selección" onClick={() => transformSelection('clear')} disabled={!selection}><Trash2 size={15} /></button>
              </div>}
            </div></ScreenPager>
            <button type="button" className="px-action px-dimensions" title="Cambiar dimensiones" onClick={() => sizeForm.current?.showModal()}>{width} × {height} px</button>
          </div>

          <div ref={viewportRef} className={`px-viewport${tool === 'pan' ? ' px-panning' : ''}`}
            onPointerDown={event => {
              if (gesture.current || (event.button !== 1 && (event.button !== 0 || tool !== 'pan'))) return
              editorRef.current?.focus({ preventScroll: true })
              event.preventDefault()
              panStart({ x: event.clientX, y: event.clientY }, event.currentTarget)
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={event => {
              const current = gesture.current
              if (current?.type === 'pan' && event.currentTarget.hasPointerCapture(event.pointerId)) panTo(current, { x: event.clientX, y: event.clientY })
            }}
            onLostPointerCapture={event => {
              if (event.target === event.currentTarget && gesture.current?.type === 'pan') gesture.current = null
            }}>
            <div className="px-board-space">
              <div className="px-board" data-background={background} style={boardStyle}>
                <canvas ref={canvasRef} width={width} height={height} className={`px-canvas px-canvas-${tool}`} aria-label="Lienzo de dibujo de sprites"
                  onPointerDown={pointerDown} onPointerMove={previewAt} onPointerUp={pointerUp} onPointerCancel={pointerCancel} onLostPointerCapture={pointerCancel} onPointerLeave={() => setCursor(undefined)} />
                <div className="px-overlays" aria-hidden="true">
                  {grid && scale >= 4 && <div className="px-grid-overlay" />}
                  {strokeTools.has(tool) && (symmetry === 'x' || symmetry === 'xy') && <div className="px-axis px-axis-x" />}
                  {strokeTools.has(tool) && (symmetry === 'y' || symmetry === 'xy') && <div className="px-axis px-axis-y" />}
                  {brushCursor && <div className="px-brush-cursor" style={{ ...areaStyle(brushCursor), borderRadius: brushTip === 'round' ? '50%' : 0 }} />}
                  {showBoxes && boxList.map(box => {
                    const picked = box.id === boxId
                    return <div className={`px-box-overlay px-box-${box.kind === 'anchor' ? 'anchor' : box.shape}${picked ? ' px-box-selected' : ''}`} key={box.id}
                      style={{ ...areaStyle(box), '--px-box': boxKinds[box.kind].color } as CSSProperties}>
                      {picked && box.kind !== 'anchor' && <span />}
                    </div>
                  })}
                  {selection && <div className="px-selection" style={areaStyle(selection)} />}
                </div>
              </div>
            </div>
          </div>
          <ScreenPager label="Vista del lienzo" axis="x"><div className="px-canvas-footer">
            <div className="px-toolbar-group">
              <button type="button" className="px-icon" title="Alejar" aria-label="Alejar" disabled={zoomIndex === 0} onClick={() => changeZoom(-1)}><Minus size={15} /></button>
              <button type="button" className="px-zoom" title="Ajustar zoom al lienzo" onClick={() => setChosenZoom(undefined)}>{scale * 100}%</button>
              <button type="button" className="px-icon" title="Acercar" aria-label="Acercar" disabled={zoomIndex === zoomLevels.length - 1} onClick={() => changeZoom(1)}><Plus size={15} /></button>
              <button type="button" className="px-icon" title="Cuadrícula" aria-label="Cuadrícula" aria-pressed={grid} onClick={() => setGrid(value => !value)}><Grid2X2 size={14} /></button>
              <button type="button" className="px-action px-onion-before" title="Papel cebolla: fotograma anterior" aria-pressed={onionBefore} onClick={() => setOnionBefore(value => !value)}>Anterior</button>
              <button type="button" className="px-action px-onion-after" title="Papel cebolla: fotograma posterior" aria-pressed={onionAfter} onClick={() => setOnionAfter(value => !value)}>Posterior</button>
            </div>
            <div className="px-toolbar-group">
              <label className="px-context-field px-background"><span>Fondo</span><select aria-label="Fondo de vista del lienzo" value={background} onChange={event => setBackground(event.currentTarget.value)}><option value="checker">Cuadros</option><option value="light">Claro</option><option value="dark">Oscuro</option></select></label>
              <output className="px-position">{cursor && <>X {cursor.x} · Y {cursor.y}</>}</output>
            </div>
          </div></ScreenPager>
          {(status || error) && <p className={`px-message${error ? ' px-error' : ''}`} role={error ? 'alert' : 'status'}>{error || status}</p>}
        </div>

        <aside className="px-sidebar px-inspector" id={`${sidebarId}-right`} aria-label="Paleta, capas y cajas">
          <ScreenPager label="Inspector de sprites" resetKey={inspector}><section className="px-section">
            <div className="px-heading-row">
              <h3>Paleta</h3>
              <button type="button" className="px-icon" title="Guardar color en la paleta" aria-label="Guardar color en la paleta" disabled={palette.includes(color) || palette.length >= 32} onClick={() => changePalette([...palette, color])}><Plus size={15} /></button>
              <button type="button" className="px-icon" title="Quitar color de la paleta" aria-label="Quitar color de la paleta" disabled={!palette.includes(color)} onClick={() => changePalette(palette.filter(item => item !== color))}><Minus size={15} /></button>
            </div>
            <label className="px-color-field"><input type="color" value={color} aria-label="Color del pincel" onChange={event => setColor(event.currentTarget.value)} /><span>{color.toUpperCase()}</span></label>
            <div className="px-palette">
              {palette.map(swatch => <button key={swatch} type="button" className="px-swatch" title={swatch} aria-label={`Color ${swatch}`} aria-pressed={color === swatch} style={{ backgroundColor: swatch }} onClick={() => setColor(swatch)} />)}
            </div>
          </section>
          <div className="px-inspector-tabs" aria-label="Vista del inspector">
            <button type="button" aria-pressed={inspector === 'layers'} onClick={() => setInspector('layers')}><Layers size={14} /> Capas</button>
            <button type="button" aria-pressed={inspector === 'boxes'} onClick={() => setInspector('boxes')}><Scan size={14} /> Cajas{frame.boxes.length > 0 && <span>{frame.boxes.length}</span>}</button>
          </div>
          <div className="px-inspector-pane">
          {inspector === 'layers' ? <section className="px-section px-layer-section" aria-label="Capas">
            <div className="px-heading-row">
              <span className="px-panel-count">{frame.layers.length} {frame.layers.length === 1 ? 'capa' : 'capas'}</span>
              <button type="button" className="px-icon" title="Añadir capa" aria-label="Añadir capa" onClick={addLayer} disabled={frame.layers.length >= layerLimit}><Plus size={15} /></button>
            </div>
            <div className="px-layer-list">
              {[...frame.layers].reverse().map(layer => (
                <div key={layer.id} className="px-layer" data-selected={activeLayer?.id === layer.id}>
                  <button type="button" className="px-layer-name" aria-pressed={activeLayer?.id === layer.id} onClick={() => { setLayerId(layer.id); setSelection(undefined) }}>
                    <span className="px-layer-thumb">{layer.image && <img src={layer.image} alt="" />}</span>
                    <span>{layer.name}</span>
                  </button>
                  <button type="button" className="px-icon" title={layer.visible ? 'Ocultar capa' : 'Mostrar capa'} aria-label={`${layer.visible ? 'Ocultar' : 'Mostrar'} ${layer.name}`} onClick={() => updateLayer(layer, { visible: !layer.visible })}>
                    {layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                  </button>
                </div>
              ))}
            </div>
            {activeLayer && <>
              <label className="px-field">Nombre de capa<input key={`${activeLayer.id}:${activeLayer.name}`} defaultValue={activeLayer.name} maxLength={60} onBlur={event => {
                const name = event.currentTarget.value.trim() || activeLayer.name
                event.currentTarget.value = name
                if (name !== activeLayer.name) updateLayer(activeLayer, { name })
              }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} /></label>
              <NumberField label="Opacidad de capa (%)" value={Math.round(activeLayer.opacity * 100)} min={0} max={100} onCommit={value => updateLayer(activeLayer, { opacity: value / 100 })} />
              <div className="px-toolbar-group px-layer-actions">
                <button type="button" className="px-icon" aria-label="Subir capa" title="Subir capa" onClick={() => reorderLayer(activeLayer, 1)} disabled={activeLayerIndex >= frame.layers.length - 1}><ArrowUp size={15} /></button>
                <button type="button" className="px-icon" aria-label="Bajar capa" title="Bajar capa" onClick={() => reorderLayer(activeLayer, -1)} disabled={activeLayerIndex < 1}><ArrowDown size={15} /></button>
                <button type="button" className="px-icon" aria-label="Eliminar capa" title="Eliminar capa" onClick={() => removeLayer(activeLayer)} disabled={frame.layers.length < 2}><Trash2 size={15} /></button>
              </div>
            </>}
          </section> : <section className="px-section px-box-section" aria-label="Cajas del fotograma">
            <div className="px-heading-row">
              <h3><Scan size={14} /> Cajas</h3>
              <button type="button" className="px-icon" title="Mostrar cajas" aria-label="Mostrar cajas" aria-pressed={showBoxes} onClick={() => setShowBoxes(value => !value)}>{showBoxes ? <Eye size={14} /> : <EyeOff size={14} />}</button>
            </div>
            <label className="px-field">Tipo de caja<select value={boxKind} onChange={event => setBoxKind(event.currentTarget.value as BoxKind)}>
              {boxKindNames.map(kind => <option key={kind} value={kind}>{boxKinds[kind].label} · {boxKinds[kind].english}</option>)}
            </select></label>
            <label className="px-field">Forma<select value={boxShape} onChange={event => setBoxShape(event.currentTarget.value as Box['shape'])}>
              <option value="rect">Rectángulo</option><option value="ellipse">Elipse</option>
            </select></label>
            <button type="button" className="px-action px-add-box" onClick={() => {
              const x = Math.floor(width / 4)
              const y = Math.floor(height / 4)
              const box = makeBox({ x, y })
              chooseTool('box')
              updateBox(box.kind === 'anchor' ? box : { ...box, w: Math.max(1, Math.floor(width / 2)), h: Math.max(1, Math.floor(height / 2)) })
            }} disabled={frame.boxes.length >= boxLimit}><Plus size={14} /> Añadir caja</button>
            <div className="px-box-list">
              {frame.boxes.map((box, index) => <button key={box.id} type="button" className="px-box-item" aria-pressed={boxId === box.id} onClick={() => {
                setBoxId(box.id)
                setShowBoxes(true)
                setTool('box')
              }}><i style={{ backgroundColor: boxKinds[box.kind].color }} />{boxKinds[box.kind].label} {index + 1}</button>)}
            </div>
            {selectedBox && <div className="px-box-fields" key={selectedBox.id}>
              <div className="px-box-field-head"><span>{boxKinds[selectedBox.kind].english} {activeBoxIndex + 1}</span>
                <button type="button" className="px-icon" title="Eliminar caja" aria-label="Eliminar caja" onClick={() => {
                  setBoxId('')
                  update({ ...frame, boxes: frame.boxes.filter(box => box.id !== selectedBox.id) })
                }}><Trash2 size={14} /></button>
              </div>
              <label className="px-field px-box-current-shape">Forma de la caja activa<select value={selectedBox.shape} onChange={event => updateBox({ ...selectedBox, shape: event.currentTarget.value as Box['shape'] })}>
                <option value="rect">Rectángulo</option><option value="ellipse">Elipse</option>
              </select></label>
              <NumberField label="X" value={selectedBox.x} min={-4096} max={4096} onCommit={value => updateBox({ ...selectedBox, x: value })} />
              <NumberField label="Y" value={selectedBox.y} min={-4096} max={4096} onCommit={value => updateBox({ ...selectedBox, y: value })} />
              {selectedBox.kind !== 'anchor' && <>
                <NumberField label="Ancho" value={selectedBox.w} min={0} max={4096} onCommit={value => updateBox({ ...selectedBox, w: value })} />
                <NumberField label="Alto" value={selectedBox.h} min={0} max={4096} onCommit={value => updateBox({ ...selectedBox, h: value })} />
              </>}
            </div>}
          </section>}
          </div>
          </ScreenPager>
          {splitter('right')}
        </aside>
      </div>

      <dialog ref={sizeForm} className="px-dialog">
        <form onSubmit={resizeCanvas} key={`${width}:${height}`}>
          <h3>Dimensiones del lienzo</h3>
          <div className="px-form-grid">
            <label className="px-field">Ancho (px)<input name="width" type="number" min="1" max={canvasLimit} defaultValue={width} required /></label>
            <label className="px-field">Alto (px)<input name="height" type="number" min="1" max={canvasLimit} defaultValue={height} required /></label>
          </div>
          <div className="px-dialog-actions"><button type="button" className="px-action" onClick={() => sizeForm.current?.close()}>Cancelar</button><button type="submit" className="px-action px-primary">Aplicar</button></div>
        </form>
      </dialog>
      <dialog ref={sheetForm} className="px-dialog">
        <form onSubmit={importSheet} key={`${width}:${height}`}>
          <h3>Importar hoja de sprites</h3>
          <label className="px-field">Archivo PNG<input ref={sheetInput} type="file" accept="image/png,.png" required /></label>
          <div className="px-form-grid">
            <label className="px-field">Ancho de celda<input name="width" type="number" min="1" max={canvasLimit} defaultValue={width} required /></label>
            <label className="px-field">Alto de celda<input name="height" type="number" min="1" max={canvasLimit} defaultValue={height} required /></label>
          </div>
          <p>Las celdas completas se recorren de izquierda a derecha y de arriba abajo.</p>
          <div className="px-dialog-actions"><button type="button" className="px-action" onClick={() => sheetForm.current?.close()}>Cancelar</button><button type="submit" className="px-action px-primary">Importar</button></div>
        </form>
      </dialog>
    </div>
  )
}
