import type { Fighter, Movement } from '../model'
import { createInput, type KeyEdge } from './input'
import { createCombat, stepCombat, type Actor, type Combat } from './simulation'

type Player = 0 | 1
export type MatchPhase = 'ready' | 'fight' | 'round-over' | 'match-over'
type Result = { kind: 'knockout' | 'timeout'; winner: Player | null }
type Rules = { readyTicks: number; roundTicks: number; resultTicks: number }
export type Match = {
  combat: Combat
  phase: MatchPhase
  phaseTicks: number
  rules: Rules
  round: number
  score: [number, number]
  timeLeft: number
  result?: Result
}

const standardRules = { readyTicks: 108, roundTicks: 99 * 60, resultTicks: 108 }
const neutral = [[], []] as const

export function createMatch(fighter: Fighter, opponent: Fighter, rules = standardRules): Match {
  return {
    combat: createCombat(fighter, opponent, true), phase: 'ready', phaseTicks: 0, rules,
    round: 1, score: [0, 0], timeLeft: rules.roundTicks,
  }
}

function startRound(match: Match): Match {
  const [left, right] = match.combat.actors
  return { ...createMatch(left.fighter, right.fighter, match.rules), round: match.round + 1, score: match.score }
}

function poseActor(actor: Actor, motion: Movement): Actor {
  return { ...actor, motion, motionTick: actor.motion === motion ? actor.motionTick + 1 : 0, attack: undefined }
}

function updateRoundPose(combat: Combat, result?: Result): Combat {
  if (result?.kind === 'knockout') return stepCombat(combat, neutral)
  const pose = (player: Player): Movement => result?.winner == null ? 'idle' : result.winner === player ? 'victory' : 'defeat'
  return { ...combat, actors: [poseActor(combat.actors[0], pose(0)), poseActor(combat.actors[1], pose(1))], sounds: [], hitstop: Math.max(0, combat.hitstop - 1) }
}

function roundResult(combat: Combat, timeLeft: number): Result | undefined {
  const [left, right] = combat.actors
  if (left.health <= 0 || right.health <= 0) return {
    kind: 'knockout', winner: left.health === right.health ? null : left.health > right.health ? 0 : 1,
  }
  if (timeLeft) return undefined
  const first = left.health / left.fighter.stats.health
  const second = right.health / right.fighter.stats.health
  return { kind: 'timeout', winner: first === second ? null : first > second ? 0 : 1 }
}

export function matchWinner(match: Match): Player | null {
  const [left, right] = match.score
  return left === right ? null : left > right ? 0 : 1
}

export function clearMatchInputs(match: Match): Match {
  const clear = (actor: Actor): Actor => ({ ...actor, input: { ...createInput(), serial: actor.input.serial } })
  return { ...match, combat: { ...match.combat, actors: [clear(match.combat.actors[0]), clear(match.combat.actors[1])] } }
}

export function stepMatch(match: Match, edges: readonly [readonly KeyEdge[], readonly KeyEdge[]]): Match {
  const phaseTicks = match.phaseTicks + 1
  if (match.phase === 'ready') {
    const combat = updateRoundPose(match.combat)
    return phaseTicks < match.rules.readyTicks ? { ...match, combat, phaseTicks } : { ...match, combat, phase: 'fight', phaseTicks: 0 }
  }
  if (match.phase === 'match-over') return match
  if (match.phase === 'round-over') {
    const combat = updateRoundPose(match.combat, match.result)
    if (phaseTicks < match.rules.resultTicks) return { ...match, combat, phaseTicks }
    if (match.round >= 3 || match.score.some(wins => wins === 2)) return { ...match, combat, phase: 'match-over', phaseTicks: 0 }
    return startRound(match)
  }
  const timeLeft = Math.max(0, match.timeLeft - 1)
  const combat = stepCombat(match.combat, edges)
  const result = roundResult(combat, timeLeft)
  if (!result) return { ...match, combat, timeLeft, phaseTicks }
  const score: [number, number] = [...match.score]
  if (result.winner !== null) score[result.winner] += 1
  return { ...match, phase: 'round-over', phaseTicks: 0, combat, result, timeLeft, score }
}
