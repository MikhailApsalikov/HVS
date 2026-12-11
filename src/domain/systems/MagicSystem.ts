import type { GameState } from '../model/GameState.js';
import type { Spider } from '../model/Spider.js';
import type { EmitEvent } from '../events.js';
import type { RandomSource } from '../rules/random.js';
import { FIRE_EXPLOSION, ICE_ARROWS, LIGHTNING_SHIELD, MAGIC_HIT_DAMAGE } from '../rules/stats.js';
import { WORLD } from '../rules/world.js';
import { randomInt } from '../rules/random.js';
import { ICE_VULNERABLE_SPIDERS } from '../../content/spiders.js';

function isOnField(spider: Spider): boolean {
  return !spider.dying && !spider.reachedCastle;
}

function lightningTarget(
  state: GameState,
  lane: number,
  sourceId: string | null,
  random: RandomSource,
  allLanes = false,
): Spider | undefined {
  const live = [...state.spiders.values()].filter(
    (spider) => isOnField(spider) && spider.id !== sourceId,
  );
  let targets = allLanes ? live : live.filter((spider) => Math.abs(spider.lane - lane) === 1);
  if (targets.length === 0 && state.stats['lightningArrows.sameLane'] > 0)
    targets = live.filter((spider) => spider.lane === lane);
  return targets.length > 0 ? targets[randomInt(random, 0, targets.length - 1)] : undefined;
}

/** Absorption runs only on damage left after avoidance, armor and block. */
export function absorbLightningShield(state: GameState, damage: number): number {
  if (damage <= 0 || state.lightningShieldTimer === 0 || state.lightningShieldAbsorption === 0)
    return 0;
  const absorbed = Math.min(damage, state.lightningShieldAbsorption);
  state.lightningShieldAbsorption -= absorbed;
  if (state.lightningShieldAbsorption === 0) state.clearLightningShield();
  return absorbed;
}

export function retaliateWithLightningShield(
  state: GameState,
  lane: number,
  random: RandomSource,
  emit: EmitEvent,
): void {
  if (
    !state.talentAbilities.has('lightningArrows') ||
    state.lightningShieldProcCooldown > 0 ||
    state.energy <= LIGHTNING_SHIELD.energyThreshold
  )
    return;
  const target = lightningTarget(state, lane, null, random);
  if (!target) return;
  state.spendEnergy(state.stats['lightningShield.procCost']);
  dischargeLightningShield(state, lane, target, random, emit);
  state.lightningShieldProcCooldown = state.stats['lightningShield.procCooldown'];
}

export function tickLightningShield(
  state: GameState,
  dt: number,
  random: RandomSource,
  emit: EmitEvent,
): void {
  if (state.lightningShieldPeriodicTimer === 0) return;
  state.lightningShieldPeriodicTimer -= dt;
  if (state.lightningShieldPeriodicTimer > 1e-9) return;
  state.lightningShieldPeriodicTimer = state.lightningShieldPeriodicInterval;
  const cost = state.stats['lightningShield.procCost'];
  if (!state.canSpendEnergy(cost)) return;
  const targets = [...state.spiders.values()].filter(isOnField);
  if (targets.length === 0) return;
  const target = targets[randomInt(random, 0, targets.length - 1)];
  if (dischargeLightningShield(state, target.lane, target, random, emit)) state.modifyEnergy(-cost);
}

function dischargeLightningShield(
  state: GameState,
  lane: number,
  target: Spider,
  random: RandomSource,
  emit: EmitEvent,
): boolean {
  emit({
    type: 'lightning',
    from: { lane, y: 1 },
    to: { lane: target.lane, y: target.y },
  });
  if (state.hitSpiderWithMagic(target, MAGIC_HIT_DAMAGE) === 0) return false;
  startChainLightning(
    state,
    target,
    state.stats['lightningArrows.jumps'] - 1,
    state.stats['lightningArrows.delay'],
    random,
  );
  return true;
}

export function applyIceArrows(state: GameState, hit: Spider, random: RandomSource): void {
  const vulnerable = ICE_VULNERABLE_SPIDERS.has(hit.originalType);
  const chance = state.stats[vulnerable ? 'iceArrows.fastChance' : 'iceArrows.chance'];
  if (chance === 0 || random() >= chance) return;
  const duration = vulnerable ? ICE_ARROWS.fastDuration : ICE_ARROWS.duration;
  for (const spider of state.spiders.values()) {
    if (!spider.dying && !spider.hasAntimagicShell && Math.abs(spider.lane - hit.lane) <= 1)
      spider.rootTimer = Math.max(spider.rootTimer, duration);
  }
}

export function startChainLightning(
  state: GameState,
  source: Spider,
  jumps: number,
  delay: number,
  random: RandomSource,
  allLanes?: true,
): void {
  if (jumps === 0 || source.hasAntimagicShell) return;
  const target = lightningTarget(state, source.lane, source.id, random, allLanes);
  if (!target) return;
  state.chainLightning = [
    ...state.chainLightning,
    {
      sourceId: source.id,
      sourceLane: source.lane,
      sourceY: source.y,
      targetId: target.id,
      remaining: delay,
      jumps,
      delay,
      allLanes,
    },
  ];
}

export function tickChainLightning(
  state: GameState,
  dt: number,
  random: RandomSource,
  emit: EmitEvent,
): void {
  const pending = state.chainLightning;
  state.chainLightning = [];
  for (const chain of pending) {
    const remaining = chain.remaining - dt;
    if (remaining > 1e-9) {
      state.chainLightning = [...state.chainLightning, { ...chain, remaining }];
      continue;
    }
    const target = state.spiders.get(chain.targetId);
    if (!target || target.dying) continue;
    const source = state.spiders.get(chain.sourceId);
    emit({
      type: 'lightning',
      from: { lane: source?.lane ?? chain.sourceLane, y: source?.y ?? chain.sourceY },
      to: { lane: target.lane, y: target.y },
    });
    state.hitSpiderWithMagic(target, MAGIC_HIT_DAMAGE);
    startChainLightning(state, target, chain.jumps - 1, chain.delay, random, chain.allLanes);
  }
}

export function resolveArrowExplosions(
  state: GameState,
  explosionHits: readonly Spider[],
  emit: EmitEvent,
): void {
  for (const source of explosionHits) {
    const radius = state.stats['fireExplosion.radius'];
    emit({
      type: 'fireExplosion',
      lane: source.lane,
      y: source.y,
      radius,
      verticalRadius: radius * FIRE_EXPLOSION.verticalReach,
    });
    for (const target of state.spiders.values()) {
      if (
        target.dying ||
        (target.lane !== source.lane && state.fireExplosionRank < FIRE_EXPLOSION.adjacentRank) ||
        Math.hypot(
          target.lane - source.lane,
          ((target.y - source.y) * WORLD.lanes) / FIRE_EXPLOSION.verticalReach,
        ) >
          radius + 1e-9
      )
        continue;
      state.hitSpiderWithMagic(target, MAGIC_HIT_DAMAGE);
    }
  }
}
