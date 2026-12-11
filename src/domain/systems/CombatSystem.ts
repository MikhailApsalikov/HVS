import type { BreachAttacker, GameState, PendingBreachAttack } from '../model/GameState.js';
import type { EmitEvent } from '../events.js';
import type { RandomSource } from '../rules/random.js';
import type { SpiderType } from '../types.js';
import { randomInt } from '../rules/random.js';
import {
  BREACH_ATTACK_INTERVAL,
  PIERCING_STRIKE,
  WORLD,
  piercingStrikeChance,
} from '../rules/world.js';
import {
  BEST_DEFENSE_COOLDOWN,
  HUNTER_REWARD,
  IMPROVED_CRITICAL_SHOT,
  MASOCHISM,
  STATS,
} from '../rules/stats.js';
import { calculate } from '../rules/numbers.js';
import { DURABILITY_SPIDERS, SPIDERS, SPECIAL_SPIDER_ORDER } from '../../content/spiders.js';
import { Spider } from '../model/Spider.js';
import { fireVolley } from './AbilitySystem.js';
import { applySpiderDebuff, applyPiercingStun } from './DebuffSystem.js';
import { clearPlayerBuffs } from './BuffSystem.js';
import { protectFromBreach, shieldAfterBreach } from './LearningFromMistakesSystem.js';
import {
  absorbLightningShield,
  applyIceArrows,
  retaliateWithLightningShield,
  startChainLightning,
} from './MagicSystem.js';

function chooseSpider(
  shares: Readonly<Record<SpiderType, number>>,
  random: RandomSource,
): SpiderType {
  let remaining = 1;
  for (const type of SPECIAL_SPIDER_ORDER) {
    const chance = shares[type];
    if (chance > 0 && random() * remaining < chance) return type;
    remaining -= chance;
  }
  if (shares.fat + shares.megaFat + shares.titanium + shares.godArmor === 0) return 'normal';
  let roll = random() * remaining;
  for (const type of DURABILITY_SPIDERS) {
    if (roll < shares[type]) return type;
    roll -= shares[type];
  }
  return shares.normal > 0 ? 'normal' : 'megaFat';
}

export function spawnSpiders(
  state: GameState,
  dt: number,
  random: RandomSource,
): { occupiedAt: number; spawnTimes: Map<Spider, number> } {
  let occupiedAt = [...state.spiders.values()].some((spider) => !spider.dying) ? 0 : Infinity;
  const spawnTimes = new Map<Spider, number>();
  state.spawnAccumulator += dt;
  const interval = state.stats.spawnInterval;
  let shares: Readonly<Record<SpiderType, number>> | undefined;
  while (state.spawnAccumulator + Number.EPSILON >= interval) {
    state.spawnAccumulator = Math.max(0, state.spawnAccumulator - interval);
    const spawnedAt = Math.max(0, dt - state.spawnAccumulator);
    for (let lane = 0; lane < WORLD.lanes; lane++) {
      if (random() >= state.rules.spawnProbability(state.level)) continue;
      shares ??= state.rules.spiderSpawnShares(state.level);
      const type = chooseSpider(shares, random);
      const stats = state.rules.spiderStats(type, state.level, random(), random());
      const jump = WORLD.ninjaJumpMin + random() * (WORLD.ninjaJumpMax - WORLD.ninjaJumpMin);
      const spider = new Spider(
        state.newId('spider'),
        type,
        lane,
        stats.speed,
        stats.damage,
        SPIDERS[type].hits,
        jump,
        state.rules.spiderJumpLimit(type, state.level),
      );
      if (spawnedAt < state.blizzardSpawnSlowTimer - 1e-9) {
        spider.applySlow(1 - state.stats['blizzard.slow'], state.blizzardTimer - spawnedAt);
        if (spider.slowTimer > 0) spawnTimes.set(spider, spawnedAt);
      }
      state.spiders.set(spider.id, spider);
      occupiedAt = Math.min(occupiedAt, spawnedAt);
    }
  }
  return { occupiedAt, spawnTimes };
}

export function moveSpiders(
  state: GameState,
  dt: number,
  random: RandomSource,
  spawnTimes: ReadonlyMap<Spider, number>,
): void {
  for (const spider of state.spiders.values()) {
    if (spider.dying) continue;
    while (
      spider.rootTimer === 0 &&
      SPIDERS[spider.type].jumpLevelStep &&
      spider.jumpsMade < spider.jumpLimit &&
      spider.y >= spider.nextJumpThreshold
    ) {
      spider.lane +=
        spider.lane === 0 ? 1 : spider.lane === WORLD.lanes - 1 ? -1 : random() < 0.5 ? -1 : 1;
      spider.jumpsMade += 1;
    }
    const spawnedAt = spawnTimes.get(spider) ?? 0;
    spider.move(dt - spawnedAt, state.stats.permafrostSlow, state.stats.globalSpiderSlow);
  }
}

/** Swept collision catches fast arrows crossing a spider between two frames. */
export function tickArrows(
  state: GameState,
  dt: number,
  armageddonBurnEndsIn: number,
  random: RandomSource,
  emit: EmitEvent,
): Spider[] {
  const explosionHits: Spider[] = [];
  for (const [id, arrow] of state.arrows) {
    arrow.move(dt);
    const collisions: { spider: Spider; time: number }[] = [];
    for (const spider of state.spiders.values()) {
      if (spider.dying || spider.lane !== arrow.lane) continue;
      const before = arrow.previousY - spider.previousY;
      const after = arrow.y - spider.y;
      if (before < -WORLD.hitRadius || after > WORLD.hitRadius) continue;
      const time = Math.max(
        0,
        (before - WORLD.hitRadius) / Math.max(Number.EPSILON, before - after),
      );
      collisions.push({ spider, time });
    }
    collisions.sort((a, b) => a.time - b.time);
    for (const { spider: hit, time } of collisions) {
      if (hit.dying) continue;
      const hadAntimagicShell = hit.hasAntimagicShell;
      const damage = state.hitSpider(hit, arrow.power);
      if (hit.dying) {
        hit.killedByArrow = true;
        const budget = arrow.killEnergyBudget;
        if (budget) {
          hit.killEnergy = Math.min(budget.remaining, state.stats.energyPerKill);
          budget.remaining -= hit.killEnergy;
        }
      }
      if (arrow.fiery) explosionHits.push(hit);
      arrow.power -= damage;
      applyIceArrows(state, hit, random);
      if (arrow.lightningJumps > 0) {
        if (!hadAntimagicShell) {
          const point = { lane: hit.lane, y: hit.y };
          emit({ type: 'lightning', from: point, to: point });
          startChainLightning(
            state,
            hit,
            arrow.lightningJumps,
            arrow.lightningDelay,
            random,
            state.stats['lightningArrows.allLanes'] > 0 ? true : undefined,
          );
        }
        arrow.lightningJumps = 0;
      }
      if (hadAntimagicShell && !hit.hasAntimagicShell && time * dt < armageddonBurnEndsIn)
        state.defeatSpiderWithMagic(hit);
      if (arrow.power === 0) {
        if (arrow.triple && state.improvedCriticalShotRank > 0) {
          state.improvedCriticalShotTimer = IMPROVED_CRITICAL_SHOT.duration;
          state.improvedCriticalShotStacks = Math.min(
            IMPROVED_CRITICAL_SHOT.maxStacks,
            state.improvedCriticalShotStacks + 1,
          );
        }
        state.arrows.delete(id);
        break;
      }
    }
    if (arrow.y < 0) state.arrows.delete(id);
  }
  return explosionHits;
}

function resolveBreachAttack(
  state: GameState,
  spider: BreachAttacker,
  random: RandomSource,
  emit: EmitEvent,
  onEffectsChanged: () => void,
  followUp = false,
): boolean {
  const location = followUp ? { breachLane: spider.lane } : {};
  if (state.consumeEnthusiasmCharge()) {
    emit({ type: 'damage', spiderId: spider.id, hp: 0, energy: 0, dodged: true, ...location });
    return true;
  }
  if (state.isInvulnerable) {
    emit({ type: 'absorb' });
    return false;
  }
  const definition = SPIDERS[spider.type];
  const piercingChance = piercingStrikeChance(state.level);
  const piercing = spider.damage > 0 && piercingChance > 0 && random() < piercingChance;
  const rawDamage = piercing
    ? calculate(
        spider.damage,
        [
          {
            source: 'spider:piercingStrike',
            kind: 'percent',
            value: (PIERCING_STRIKE.damageMultiplier - 1) * 100,
          },
        ],
        STATS.spiderDamage.policy,
      ).value
    : spider.damage;
  const blocked =
    rawDamage > 0 &&
    state.stats.blockPower > 0 &&
    state.stats.blockChance > 0 &&
    random() < state.stats.blockChance;
  let hp = state.rules.value(
    'incomingDamage',
    rawDamage,
    blocked ? [{ source: 'block', kind: 'flat', value: -state.stats.blockPower }] : [],
  );
  const blockedDamage = blocked ? state.rules.value('incomingDamage', rawDamage) - hp : undefined;
  const canDodge = hp > 0 || definition.burnsEnergy === true || definition.clearsBuffs === true;
  const dodged = canDodge && state.stats.dodgeChance > 0 && random() < state.stats.dodgeChance;
  if (dodged) hp = 0;
  const absorbedDamage = spider.type === 'antimagic' ? 0 : absorbLightningShield(state, hp);
  hp -= absorbedDamage;
  if (absorbedDamage > 0) retaliateWithLightningShield(state, spider.lane, random, emit);
  const energy =
    definition.burnsEnergy && !dodged ? Math.min(state.energy, state.stats.burnerEnergy) : 0;
  const previousHp = state.hp;
  const previousFatalShield = state.fatalShieldTimer;
  hp = protectFromBreach(state, hp);
  state.modifyHp(-hp);
  if (previousHp > 0 && state.hp === 0)
    state.fatalHit = { spider: spider.originalType, damage: hp };
  const lostHealth = state.hp < previousHp;
  if (
    lostHealth &&
    state.hp > 0 &&
    state.hp < state.maxHp * MASOCHISM.triggerHpFraction &&
    state.masochismRank > 0
  )
    state.masochismTimer = MASOCHISM.duration;
  const damagingHit = lostHealth || absorbedDamage > 0;
  if (damagingHit && !definition.noDebuffs) {
    applySpiderDebuff(state, spider);
    if (piercing) applyPiercingStun(state);
  }
  if (definition.clearsBuffs && !dodged) {
    clearPlayerBuffs(state);
  }
  if (lostHealth) shieldAfterBreach(state, previousHp - state.hp);
  if (
    damagingHit ||
    previousFatalShield !== state.fatalShieldTimer ||
    (definition.clearsBuffs && !dodged)
  )
    onEffectsChanged();
  state.modifyEnergy(-energy);
  emit({
    type: 'damage',
    spiderId: spider.id,
    hp,
    energy,
    ...location,
    ...(blocked ? { blockedDamage } : {}),
    ...(absorbedDamage > 0 ? { absorbedDamage } : {}),
    ...(dodged ? { dodged: true } : {}),
    ...(piercing ? { piercing: true } : {}),
    ...(piercing || spider.type === 'tank'
      ? {
          rawDamageMultiplier:
            (1 + definition.damagePercent / 100) *
            (piercing ? PIERCING_STRIKE.damageMultiplier : 1),
        }
      : {}),
  });
  return blocked || dodged;
}

export function tickBreachAttacks(
  state: GameState,
  dt: number,
  random: RandomSource,
  emit: EmitEvent,
  onEffectsChanged: () => void,
): void {
  if (state.pendingBreachAttacks.length === 0) return;
  const pending: PendingBreachAttack[] = [];
  for (const attack of state.pendingBreachAttacks) {
    if (state.hp <= 0) break;
    const remaining = attack.remaining - dt;
    if (remaining > 1e-9) {
      pending.push({ ...attack, remaining });
      continue;
    }
    resolveBreachAttack(state, attack, random, emit, onEffectsChanged, true);
    if (attack.attacksLeft > 1 && state.hp > 0)
      pending.push({
        ...attack,
        attacksLeft: attack.attacksLeft - 1,
        remaining: BREACH_ATTACK_INTERVAL,
      });
  }
  state.pendingBreachAttacks = pending;
}

export function resolveBreaches(
  state: GameState,
  random: RandomSource,
  emit: EmitEvent,
  onBreach: () => void,
  onEffectsChanged: () => void,
): void {
  for (const spider of state.spiders.values()) {
    if (state.hp <= 0) break;
    if (spider.dying || spider.y < 1) continue;
    spider.reachedCastle = true;
    onBreach();
    if (state.enthusiasmCharges === 0) state.resetKillingStreak();
    const blockedOrDodged = resolveBreachAttack(state, spider, random, emit, onEffectsChanged);
    const attacksLeft = (SPIDERS[spider.type].attacksPerBreach ?? 1) - 1;
    if (attacksLeft > 0 && state.hp > 0) {
      const { id, type, originalType, lane, damage } = spider;
      state.pendingBreachAttacks = [
        ...state.pendingBreachAttacks,
        { id, type, originalType, lane, damage, attacksLeft, remaining: BREACH_ATTACK_INTERVAL },
      ];
    }
    if (
      !state.isStunned &&
      state.bestDefenseCooldown === 0 &&
      state.stats.blockVolleyChance > 0 &&
      random() < state.stats.blockVolleyChance
    ) {
      fireVolley(state, random);
      state.bestDefenseCooldown = BEST_DEFENSE_COOLDOWN;
    }
    const previousEnergy = state.energy;
    state.modifyEnergy(state.rules.energyForBreach(blockedOrDodged));
    const gainedEnergy = state.energy - previousEnergy;
    if (gainedEnergy > 0)
      emit({
        type: 'resourceGain',
        spiderId: spider.id,
        hp: 0,
        energy: gainedEnergy,
        reason: 'breach',
      });
    spider.startDying();
  }
}

export function collectDeadSpiders(
  state: GameState,
  dt: number,
  random: RandomSource,
  emit: EmitEvent,
  onEffectsChanged: () => void,
): void {
  for (const [id, spider] of state.spiders) {
    if (!spider.dying) continue;
    spider.dyingTimer -= dt;
    if (spider.dyingTimer > 0) continue;
    if (!spider.reachedCastle) {
      emit({ type: 'spiderKilled', spiderId: id, spiderType: spider.originalType });
      if (spider.killedByArrow && state.enthusiasmCharges === 0)
        state.advanceKillingStreak(state.stats['killingStreak.killAdvance']);
      const previousHp = state.hp;
      const previousEnergy = state.energy;
      state.modifyEnergy(spider.killEnergy);
      if (state.hp > 0) state.modifyHp(state.stats.hpPerKill);
      const gainedHp = state.hp - previousHp;
      const gainedEnergy = state.energy - previousEnergy;
      if (gainedHp > 0 || gainedEnergy > 0)
        emit({
          type: 'resourceGain',
          spiderId: id,
          hp: gainedHp,
          energy: gainedEnergy,
          reason: 'kill',
        });
    }
    if (!spider.reachedCastle || state.stats.breachRewardFraction > 0) {
      const base = randomInt(random, WORLD.coinMin, WORLD.coinMax);
      const goldenKill = !spider.reachedCastle && spider.type === 'golden';
      const jackpot =
        random() < (goldenKill ? state.stats.goldenJackpotChance : state.stats.jackpotChance);
      const coins = state.rules.killReward(
        base,
        jackpot,
        spider.reachedCastle ? state.stats.breachRewardFraction : 1,
        goldenKill,
      );
      state.coins += coins;
      emit({ type: 'coinDrop', spiderId: id, coins, jackpot });
      if (goldenKill && jackpot) {
        state.hunterRewardTimer = HUNTER_REWARD.duration;
        onEffectsChanged();
      }
    }
    state.spiders.delete(id);
  }
}
