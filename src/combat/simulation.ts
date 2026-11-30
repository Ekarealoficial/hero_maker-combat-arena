import { frameAt, type Action, type Box, type Fighter, type Movement, type Skill } from '../model'
import { trainingDummy } from './dummy'
import { FLOOR, STAGE_EDGE, STAGE_WIDTH, overlaps, placeBox, spriteScale } from './geometry'
import { advanceInput, createInput, inputSignal, movementBindings as controls, parseBinding, skillSlotKey, type Input, type KeyEdge } from './input'

export type DummyMode = 'idle' | 'block' | 'jump' | 'move' | 'attack'
export type DummySettings = { mode: DummyMode; infinite: boolean; recover: boolean }
export const defaultDummySettings: DummySettings = { mode: 'idle', infinite: true, recover: true }
export const TICK_MS = 1000 / 60

type Side = 0 | 1
type RunningSkill = {
  skill: Skill
  tick: number
  duration: number
  animation: string
  animationStart: number
  hitboxEnabled?: boolean
  hits: number
  lastHit: number
}

export type Actor = {
  fighter: Fighter
  x: number
  y: number
  vx: number
  vy: number
  facing: number
  motion: Movement
  motionTick: number
  health: number
  energy: number
  hitstun: number
  blockstun: number
  invulnerable: number
  hurtPose: number
  down: number
  rise: number
  land: number
  dash: number
  dashDirection: number
  dashInput: number
  attack?: RunningSkill
  lastAction?: Action
  usedInput: number
  lastContact: number
  cooldowns: Record<string, number>
  rankedSkills: readonly { skill: Skill; slot: number }[]
  useAuthoredBindings: boolean
  input: Input
  authoredHurt: boolean
  authoredPush: boolean
}

export type CombatReport = {
  attacker: Side
  target: Side
  damage: number
  total: number
  hits: number
  knockback: number
  lift: number
  hitstun: number
  blockstun: number
  advantage: number
  blocked: boolean
  tick: number
}

export type Combat = {
  actors: [Actor, Actor]
  training: boolean
  tick: number
  hitstop: number
  report?: CombatReport
  sounds: { actor: Side; sound: string }[]
}

function makeActor(fighter: Fighter, index: Side, useAuthoredBindings = true): Actor {
  const authored = (kind: Box['kind']) => fighter.animations.some(animation => animation.frames.some(frame => frame.boxes.some(box => box.kind === kind)))
  return {
    fighter, x: STAGE_WIDTH / 2 + (index === 0 ? -75 : 75), y: FLOOR, vx: 0, vy: 0,
    facing: (index === 0 ? 1 : -1) * Math.sign(fighter.stats.facing || 1),
    motion: 'idle', motionTick: 0, health: fighter.stats.health, energy: fighter.stats.energy,
    hitstun: 0, blockstun: 0, invulnerable: 0, hurtPose: 0, down: 0, rise: 0, land: 0,
    dash: 0, dashDirection: 0, dashInput: 0, usedInput: 0, lastContact: -1000,
    input: createInput(), cooldowns: Object.create(null), authoredHurt: authored('hurt'), authoredPush: authored('push'),
    rankedSkills: fighter.skills.map((skill, slot) => ({ skill, slot })).sort((a, b) => b.skill.priority - a.skill.priority || parseBinding(b.skill.keys, b.skill.trigger).length - parseBinding(a.skill.keys, a.skill.trigger).length),
    useAuthoredBindings,
  }
}

export function createCombat(fighter: Fighter, opponent?: Fighter, secondUsesSlots = false): Combat {
  return { actors: [makeActor(fighter, 0), makeActor(opponent ?? trainingDummy, 1, !secondUsesSlots)], training: !opponent, tick: 0, hitstop: 0, sounds: [] }
}

export function resetCombatPositions(combat: Combat): Combat {
  return {
    ...combat,
    actors: combat.actors.map((actor, index) => {
      const fresh = makeActor(actor.fighter, index as Side, actor.useAuthoredBindings)
      return { ...fresh, health: actor.health, energy: actor.energy, cooldowns: actor.cooldowns, lastContact: actor.lastContact }
    }) as [Actor, Actor],
    hitstop: 0,
    report: undefined,
    sounds: [],
  }
}

export function visualFrame(actor: Actor) {
  const attack = actor.attack
  const movement = actor.fighter.movement
  const animations = actor.fighter.animations
  const motionAnimation = animations.find(animation => animation.id === movement[actor.motion])
    ?? animations.find(animation => animation.id === movement.idle)
    ?? animations[0]
  const strikeAnimation = attack && animations.find(animation => animation.id === attack.animation)
  const animation = strikeAnimation || motionAnimation
  const tick = attack ? Math.max(0, attack.tick - attack.animationStart) : actor.motionTick
  const frame = frameAt(animation, tick)
  return { animation, frame, index: frame && animation ? animation.frames.indexOf(frame) + 1 : 0, tick }
}

function fallbackBox(actor: Actor, kind: 'push' | 'hurt'): Box {
  const { width, height } = actor.fighter
  const crouching = actor.motion === 'crouch' || actor.motion === 'down'
  const boxHeight = crouching ? height * 0.49 : height * 0.85
  const boxWidth = width * (kind === 'push' ? 0.29 : 0.47)
  return { id: `default-${kind}`, kind, shape: 'rect', x: (width - boxWidth) / 2, y: height - boxHeight, w: boxWidth, h: boxHeight }
}

export function actorBoxes(actor: Actor): Box[] {
  const { width, height } = actor.fighter
  const boxes = [...(visualFrame(actor).frame?.boxes ?? [])]
  if (!actor.authoredHurt) boxes.push(fallbackBox(actor, 'hurt'))
  if (!actor.authoredPush) boxes.push(fallbackBox(actor, 'push'))
  return boxes.map(box => placeBox(box, { x: actor.x, y: actor.y, width, height, scale: spriteScale(actor.fighter), facing: actor.facing }))
}

const duration = (skill: Skill) => Math.max(1, skill.startup + skill.active + skill.recovery, ...skill.actions.map(action => action.tick + 1))
const grounded = (actor: Actor) => actor.y >= FLOOR && actor.vy >= 0
const timer = (value: number) => Math.max(0, value - 1)
const clampX = (x: number) => Math.max(STAGE_EDGE, Math.min(STAGE_WIDTH - STAGE_EDGE, x))
const clampResource = (value: number, max: number) => Math.max(0, Math.min(max, value))

export function activeHitbox(actor: Actor): boolean {
  const attack = actor.attack
  if (!attack) return false
  return attack.hitboxEnabled ?? (attack.tick >= attack.skill.startup && attack.tick < attack.skill.startup + attack.skill.active)
}

function motion(actor: Actor, state: Movement) {
  if (actor.motion === state) return
  actor.motion = state
  actor.motionTick = 0
}

function startSkill(actor: Actor) {
  const canAct = actor.health > 0 && !actor.hitstun && !actor.blockstun && !actor.down && !actor.rise
  if (!canAct) return
  for (const { skill, slot } of actor.rankedSkills) {
    if (actor.attack && (actor.attack.tick < actor.attack.skill.startup + actor.attack.skill.active || skill.priority <= actor.attack.skill.priority)) continue
    if (actor.cooldowns[skill.id] > 0 || actor.energy < skill.energy) continue
    if (skill.condition !== 'any' && (skill.condition === 'ground') !== grounded(actor)) continue
    const slotted = slot < 8 ? inputSignal(actor.input, skillSlotKey(slot), 'press') : undefined
    const authored = actor.useAuthoredBindings ? inputSignal(actor.input, skill.keys, skill.trigger) : undefined
    const source = slotted && slotted.id > (authored?.id ?? 0) ? slotted : authored
    if (!source || source.id <= actor.usedInput) continue
    actor.usedInput = source.id
    actor.energy -= skill.energy
    if (skill.cooldown > 0) actor.cooldowns[skill.id] = skill.cooldown
    actor.attack = { skill, tick: 0, duration: duration(skill), animation: skill.animation, animationStart: 0, hits: 0, lastHit: -Infinity }
    actor.lastAction = undefined
    actor.dash = 0
    return
  }
}

function executeActions(combat: Combat, actor: Actor, index: Side) {
  const attack = actor.attack
  if (!attack) return
  for (const action of attack.skill.actions) {
    if (action.tick !== attack.tick) continue
    actor.lastAction = action
    switch (action.type) {
      case 'animation':
        if (actor.fighter.animations.some(animation => animation.id === action.ref)) {
          attack.animation = action.ref
          attack.animationStart = attack.tick
        }
        break
      case 'hitbox': attack.hitboxEnabled = Boolean(action.value); break
      case 'move': actor.x = clampX(actor.x + action.value * actor.facing); break
      case 'invulnerable': actor.invulnerable = Math.max(0, action.value); break
      case 'restore':
        if (action.ref === 'energy') actor.energy = clampResource(actor.energy + action.value, actor.fighter.stats.energy)
        else actor.health = clampResource(actor.health + action.value, actor.fighter.stats.health)
        break
      case 'sound':
        if (actor.fighter.sounds.some(sound => sound.id === action.ref)) combat.sounds.push({ actor: index, sound: action.ref })
        break
      case 'hitstop': combat.hitstop = Math.max(combat.hitstop, action.value); break
    }
  }
}

function beginActorTick(actor: Actor) {
  actor.motionTick += 1
  actor.hitstun = timer(actor.hitstun)
  actor.blockstun = timer(actor.blockstun)
  actor.invulnerable = timer(actor.invulnerable)
  actor.hurtPose = timer(actor.hurtPose)
  actor.rise = timer(actor.rise)
  if (actor.down === 1) actor.rise = 11
  actor.down = timer(actor.down)
  actor.land = timer(actor.land)
  actor.dash = timer(actor.dash)
  actor.energy = clampResource(actor.energy + actor.fighter.stats.regen / 60, actor.fighter.stats.energy)
  for (const entry of Object.entries(actor.cooldowns)) {
    const [key, value] = entry
    if (value > 1) actor.cooldowns[key] = value - 1
    else delete actor.cooldowns[key]
  }
  if (actor.attack) {
    actor.attack.tick += 1
    if (actor.attack.tick >= actor.attack.duration) actor.attack = undefined
  }
}

type Command = { axis: number; jump: boolean; duck: boolean; guard: boolean; run: boolean; dash: number; dashInput: number }

function commandFor(actor: Actor, index: Side, trainingAliases: boolean): Command {
  const layout = controls[index]
  const held = (name: 'left' | 'right' | 'up' | 'down' | 'run' | 'guard') => Boolean(actor.input.held[layout[name]] || (trainingAliases && actor.input.held[controls[1][name]]))
  const recentlyPressed = (key: string) => actor.input.held[key]?.tick === actor.input.tick
  const dashOptions = [layout.left, layout.right, ...(trainingAliases ? [controls[1].left, controls[1].right] : [])]
  const match = dashOptions.map((key, position) => ({ press: inputSignal(actor.input, key, 'double'), direction: position % 2 ? 1 : -1 }))
    .find(option => option.press && option.press.id > actor.dashInput)
  return {
    axis: Number(held('right')) - Number(held('left')),
    jump: recentlyPressed(layout.up) || (trainingAliases && recentlyPressed(controls[1].up)),
    duck: held('down'), guard: held('guard'), run: held('run'),
    dash: match?.direction ?? 0, dashInput: match?.press?.id ?? 0,
  }
}

function dummyCommand(combat: Combat, settings: DummySettings, dummy: Actor, player: Actor): Command {
  const period = combat.tick % 130
  const gap = player.x - dummy.x
  const axis = settings.mode === 'move' ? (period < 65 ? -1 : 1)
    : settings.mode === 'attack' && Math.abs(gap) > 108 ? Math.sign(gap) : 0
  return {
    axis, jump: settings.mode === 'jump' && period === 1, guard: settings.mode === 'block',
    duck: false, run: false, dash: 0, dashInput: 0,
  }
}

const impaired = (actor: Actor) => Boolean(actor.hitstun || actor.blockstun || actor.down || actor.rise || actor.health <= 0)

function moveActor(actor: Actor, command: Command, roundEnd: boolean) {
  const stats = actor.fighter.stats
  const onGround = grounded(actor)
  const locked = impaired(actor) || roundEnd
  const free = !locked && !actor.attack
  if (free && command.dash && onGround && !command.guard && !actor.dash) {
    actor.dash = 12
    actor.dashDirection = command.dash
    actor.dashInput = command.dashInput
    actor.vx = command.dash * stats.speed * 2.6
  }
  if (free && !actor.dash && onGround && command.jump && !command.guard) {
    actor.vy = -stats.jump
    actor.land = 0
  }

  if (!actor.dash) {
    const desired = free && (!command.guard || !onGround) && (!command.duck || !onGround)
      ? command.axis * stats.speed * (command.run ? 1.65 : 1) : 0
    if (desired) {
      const acceleration = stats.acceleration * (onGround ? 1 : 0.55)
      const delta = desired - actor.vx
      actor.vx += Math.sign(delta) * Math.min(Math.abs(delta), acceleration)
    } else {
      const friction = Math.max(0, Math.min(1, stats.friction))
      actor.vx *= onGround ? (locked ? Math.max(0.88, friction) : friction) : 0.98
      if (Math.abs(actor.vx) < 0.03) actor.vx = 0
    }
  }

  actor.x = clampX(actor.x + actor.vx)
  if (actor.y < FLOOR || actor.vy < 0) {
    actor.y += actor.vy
    actor.vy += stats.gravity * Math.max(0.1, stats.weight)
    if (actor.y >= FLOOR) {
      actor.y = FLOOR
      actor.vy = 0
      if (actor.hitstun) actor.down = Math.max(actor.hitstun, 14)
      else actor.land = 5
    }
  }

  let next: Movement = 'idle'
  if (actor.health <= 0) next = 'defeat'
  else if (roundEnd) next = 'victory'
  else if (actor.down) next = 'down'
  else if (actor.rise) next = 'rise'
  else if (actor.hitstun) next = actor.hurtPose ? 'hurt' : 'stun'
  else if (actor.blockstun) next = 'block'
  else if (!grounded(actor)) next = actor.vy < 0 ? 'jump' : 'fall'
  else if (actor.dash) next = actor.dashDirection === actor.facing ? 'dash' : 'backdash'
  else if (actor.land) next = 'land'
  else if (free && command.guard) next = 'block'
  else if (free && command.duck) next = 'crouch'
  else if (free && command.axis) next = command.axis !== actor.facing ? 'back' : command.run ? 'run' : 'walk'
  motion(actor, next)
}

function separateActors(actors: [Actor, Actor], firstWasLeft: boolean) {
  const left = actors[firstWasLeft ? 0 : 1]
  const right = actors[firstWasLeft ? 1 : 0]
  const leftBoxes = actorBoxes(left).filter(box => box.kind === 'push')
  const rightBoxes = actorBoxes(right).filter(box => box.kind === 'push')
  let shift = 0
  for (const first of leftBoxes) for (const second of rightBoxes) {
    if (overlaps(first, second)) shift = Math.max(shift, first.x + first.w - second.x)
  }
  if (!shift) return
  const leftRoom = left.x - STAGE_EDGE
  const rightRoom = STAGE_WIDTH - STAGE_EDGE - right.x
  const leftShift = Math.min(leftRoom, Math.max(shift / 2, shift - rightRoom))
  left.x -= leftShift
  right.x += Math.min(rightRoom, shift - leftShift)
}

type Impact = { attacker: Side; target: Side; attack: RunningSkill; blocked: boolean }

function detectImpact(combat: Combat, attacker: Side, hitBoxes: Box[][]): Impact | undefined {
  const target: Side = attacker === 0 ? 1 : 0
  const source = combat.actors[attacker]
  const destination = combat.actors[target]
  const attack = source.attack
  if (!attack || !activeHitbox(source) || source.health <= 0 || destination.health <= 0 || destination.invulnerable) return undefined
  if (attack.hits >= Math.max(1, attack.skill.maxHits) || attack.tick - attack.lastHit < Math.max(1, attack.skill.hitInterval)) return undefined
  const touches = (kind: 'hit' | 'grab') => hitBoxes[attacker].some(hit => hit.kind === kind && hitBoxes[target].some(hurt => hurt.kind === 'hurt' && overlaps(hit, hurt)))
  const grab = touches('grab')
  if (!grab && !touches('hit')) return undefined
  const facingAttack = (source.x - destination.x) * destination.facing >= 0
  const blocked = destination.motion === 'block' && facingAttack && !attack.skill.guardBreak && !grab
  return { attacker, target, attack, blocked }
}

function applyImpact(combat: Combat, impact: Impact, options: DummySettings) {
  const { attacker, target, attack, blocked } = impact
  const source = combat.actors[attacker]
  const destination = combat.actors[target]
  const skill = attack.skill
  const trainingTarget = combat.training && target === 1
  const damage = blocked ? 0 : skill.damage
  const knockback = skill.knockback / Math.max(0.15, destination.fighter.stats.weight) * (1 - Math.max(0, Math.min(1, destination.fighter.stats.resistance))) * (blocked ? 0.35 : 1)
  const lift = blocked ? 0 : skill.lift
  const previous = combat.report
  const combo = !blocked && previous && !previous.blocked && previous.attacker === attacker && destination.hitstun > 0
  attack.hits += 1
  attack.lastHit = attack.tick
  destination.lastContact = combat.tick
  destination.attack = undefined
  destination.dash = 0
  destination.vx = knockback * (Math.sign(destination.x - source.x) || source.facing)
  if (lift) destination.vy = -lift
  if (!trainingTarget || !options.infinite) destination.health = clampResource(destination.health - damage, destination.fighter.stats.health)
  destination.blockstun = blocked ? skill.blockstun : 0
  destination.hitstun = blocked ? 0 : skill.hitstun
  destination.hurtPose = Math.min(6, destination.hitstun)
  motion(destination, destination.health <= 0 ? 'defeat' : blocked ? 'block' : 'hurt')
  combat.hitstop = Math.max(combat.hitstop, skill.hitstop)
  combat.report = {
    attacker, target, damage, total: (combo ? previous.total : 0) + damage,
    hits: (combo ? previous.hits : 0) + 1, knockback, lift,
    hitstun: destination.hitstun, blockstun: destination.blockstun,
    advantage: (blocked ? skill.blockstun : skill.hitstun) - (attack.duration - attack.tick - 1), blocked, tick: combat.tick,
  }
}

export function stepCombat(previous: Combat, edges: readonly [readonly KeyEdge[], readonly KeyEdge[]], options = defaultDummySettings): Combat {
  const left = previous.actors[0]
  const right = previous.actors[1]
  const nextTick = previous.tick + 1
  const testStrike = previous.training && options.mode === 'attack' && nextTick % 75 === 1
    ? [{ key: 'test', down: true }, { key: 'test', down: false }]
    : []
  const actors: [Actor, Actor] = [
    { ...left, input: advanceInput(left.input, edges[0]) },
    { ...right, input: advanceInput(right.input, previous.training ? testStrike : edges[1]) },
  ]
  const combat: Combat = { ...previous, actors, tick: nextTick, sounds: [] }
  if (combat.hitstop > 0) {
    combat.hitstop = timer(combat.hitstop)
    return combat
  }
  const firstWasLeft = left.x <= right.x
  const dummy = actors[1]
  if (combat.training && (options.infinite || (options.recover && combat.tick - dummy.lastContact >= 100))) {
    dummy.health = dummy.fighter.stats.health
  }
  const roundEnd = !combat.training && actors.some(actor => actor.health <= 0)
  for (const index of [0, 1] as const) {
    const actor = actors[index]
    actor.cooldowns = Object.assign(Object.create(null), actor.cooldowns)
    if (actor.attack) actor.attack = { ...actor.attack }
    beginActorTick(actor)
    if (!impaired(actor) && !actor.attack && !actor.dash && grounded(actor)) actor.facing = firstWasLeft === (index === 0) ? 1 : -1
    if (roundEnd) {
      actor.attack = undefined
      actor.dash = 0
    } else startSkill(actor)
    executeActions(combat, actor, index)
    const command = combat.training && index === 1
      ? dummyCommand(combat, options, actor, actors[0])
      : commandFor(actor, index, combat.training)
    moveActor(actor, command, roundEnd)
  }
  separateActors(actors, firstWasLeft)
  if (roundEnd) return combat

  const boxes = actors.map(actorBoxes)
  const first = detectImpact(combat, 0, boxes)
  const second = detectImpact(combat, 1, boxes)
  if (first && (!second || first.attack.skill.priority >= second.attack.skill.priority)) applyImpact(combat, first, options)
  if (second && (!first || second.attack.skill.priority >= first.attack.skill.priority)) applyImpact(combat, second, options)
  return combat
}
