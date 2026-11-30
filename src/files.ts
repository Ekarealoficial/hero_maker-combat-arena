import type { Frame } from './model'

export function readData(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'))
    reader.readAsDataURL(file)
  })
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('La imagen no se pudo abrir.'))
    image.src = src
  })
}

export async function readPortrait(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8_000_000) {
    throw new Error('Elige una imagen PNG, JPEG o WebP de hasta 8 MB.')
  }
  const image = await loadImage(await readData(file))
  const canvas = document.createElement('canvas')
  const ratio = Math.min(1, 256 / Math.max(image.width, image.height))
  canvas.width = Math.max(1, Math.round(image.width * ratio))
  canvas.height = Math.max(1, Math.round(image.height * ratio))
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

export async function paintFrame(context: CanvasRenderingContext2D, frame: Frame, width: number, height: number, offset = 0) {
  const visible = frame.layers.filter(layer => layer.visible && layer.image)
  const images = await Promise.all(visible.map(layer => loadImage(layer.image)))
  context.save()
  context.imageSmoothingEnabled = false
  visible.forEach((layer, index) => {
    context.globalAlpha = layer.opacity
    context.drawImage(images[index], offset, 0, width, height)
  })
  context.restore()
}

export function download(data: Blob, filename: string) {
  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = filename.replace(/[<>:"/\\|?*]/g, '-')
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
