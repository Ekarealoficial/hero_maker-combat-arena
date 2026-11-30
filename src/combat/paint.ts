import type { Box } from '../model'
import { trainingDummy } from './dummy'
import { FLOOR, spriteScale, STAGE_HEIGHT, STAGE_WIDTH } from './geometry'
import { activeHitbox, actorBoxes, visualFrame, type Actor, type Combat } from './simulation'

const palette: Record<Box['kind'], string> = { hit: '#ff596d', hurt: '#75ea8a', push: '#56b7ff', grab: '#d697ff', anchor: '#f9dc68' }
const matchSource = `${import.meta.env.BASE_URL}art/match.webp`
const arenaSource = `${import.meta.env.BASE_URL}art/arena.webp`
const impactSource = `${import.meta.env.BASE_URL}art/impact.png`
const guardSource = `${import.meta.env.BASE_URL}art/guard.png`
export const createImageCache = () => new Map<string, HTMLImageElement>()
type Images = ReturnType<typeof createImageCache>

function readyImage(images: Images, source: string): HTMLImageElement | undefined {
  if (!source) return undefined
  let image = images.get(source)
  if (!image) {
    if (images.size > 256) images.delete(images.keys().next().value!)
    image = new Image()
    image.src = source
    images.set(source, image)
  }
  return image.complete && image.naturalWidth > 0 ? image : undefined
}

function drawActor(context: CanvasRenderingContext2D, actor: Actor, images: Images) {
  const frame = visualFrame(actor).frame
  if (!frame) return
  const width = Math.round(actor.fighter.width * spriteScale(actor.fighter))
  const height = Math.round(actor.fighter.height * spriteScale(actor.fighter))
  const facing = actor.facing * (actor.fighter === trainingDummy ? -1 : 1)
  context.save()
  context.translate(Math.round(actor.x), Math.round(actor.y))
  context.scale(facing, 1)
  for (const layer of frame.layers) {
    if (!layer.visible || !layer.opacity) continue
    const picture = readyImage(images, layer.image)
    if (!picture) continue
    context.globalAlpha = Math.max(0, Math.min(1, layer.opacity))
    context.drawImage(picture, -Math.round(width / 2), -height, width, height)
  }
  context.restore()
}

function drawBoxes(context: CanvasRenderingContext2D, actor: Actor) {
  const hot = activeHitbox(actor)
  for (const box of actorBoxes(actor)) {
    const inactive = !hot && (box.kind === 'hit' || box.kind === 'grab')
    if (box.w <= 0 || box.h <= 0) continue
    context.beginPath()
    if (box.shape === 'ellipse') context.ellipse(box.x + box.w / 2, box.y + box.h / 2, box.w / 2, box.h / 2, 0, 0, 2 * Math.PI)
    else context.rect(box.x, box.y, box.w, box.h)
    context.fillStyle = palette[box.kind] + (inactive ? '10' : '32')
    context.strokeStyle = palette[box.kind] + (inactive ? '99' : 'ff')
    context.lineWidth = 1.5
    context.setLineDash(inactive ? [5, 4] : [])
    context.fill()
    context.stroke()
  }
  context.setLineDash([])
}

export function paintCombat(context: CanvasRenderingContext2D, combat: Combat, images: Images, debug: boolean, reducedMotion: boolean) {
  const { width, height } = context.canvas
  const scale = Math.min(width / STAGE_WIDTH, height / STAGE_HEIGHT)
  const ground = Math.round(height * FLOOR / STAGE_HEIGHT)
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.imageSmoothingEnabled = false
  context.fillStyle = '#181323'
  context.fillRect(0, 0, width, height)
  const image = readyImage(images, combat.training ? arenaSource : matchSource)
  if (image) {
    const ratio = Math.max(width / image.naturalWidth, ground / (image.naturalHeight * 0.81), (height - ground) / (image.naturalHeight * 0.19))
    const imageWidth = Math.ceil(image.naturalWidth * ratio)
    const imageHeight = Math.ceil(image.naturalHeight * ratio)
    context.drawImage(image, Math.round((width - imageWidth) / 2), Math.round(ground - imageHeight * 0.81), imageWidth, imageHeight)
  }
  context.setTransform(scale, 0, 0, scale, (width - STAGE_WIDTH * scale) / 2, ground - FLOOR * scale)
  for (const actor of combat.actors) drawActor(context, actor, images)
  const impact = reducedMotion ? undefined : readyImage(images, impactSource)
  const guard = reducedMotion ? undefined : readyImage(images, guardSource)
  if (!reducedMotion && combat.hitstop > 0 && combat.report) {
    const target = combat.actors[combat.report.target]
    const radius = Math.min(54, target.fighter.height * spriteScale(target.fighter) / 4)
    const effect = combat.report.blocked ? guard : impact
    if (effect) context.drawImage(effect, target.x - radius, target.y - 77 - radius, radius * 2, radius * 2)
  }
  if (debug) for (const actor of combat.actors) drawBoxes(context, actor)
}
