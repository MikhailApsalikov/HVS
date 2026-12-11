import { DEBUFFS, STUN_RESISTANCE } from '../../content/debuffs.js';
import type { GameState } from '../model/GameState.js';
import { clearPlayerEffects } from '../model/PlayerEffect.js';
import type { Spider } from '../model/Spider.js';
import {
  disorientationDuration,
  disorientationPercent,
  goldIncomePercent,
  healingReductionDuration,
  healingReductionPercent,
  lateSpiderDebuffDuration,
  poisonArmorPercent,
  poisonDuration,
  stunDuration,
} from '../rules/debuffs.js';
import type { Modifier } from '../rules/numbers.js';
import { FIRE_VOLLEY, type StatModifier } from '../rules/stats.js';

export function debuffModifiers(state: GameState, resistance: number): StatModifier[] {
  const effects: StatModifier[] = [];
  if (state.fireVolleyCostStacks > 0)
    effects.push({
      source: 'debuff:fireVolleyCost',
      stat: 'fireVolley.cost',
      kind: 'flat',
      value: state.fireVolleyCostStacks * FIRE_VOLLEY.costPerStack,
    });
  if (state.diseaseTimer > 0)
    for (const stat of ['energyRegen', 'energyPerKill', 'energyPerBreach'] as const)
      effects.push({
        source: 'debuff:disease',
        stat,
        kind: 'flat',
        value: -DEBUFFS.disease.energyPenalty * (1 - resistance),
      });
  if (state.curseTimer > 0)
    effects.push({
      source: 'debuff:curse',
      stat: 'curseFailureChance',
      kind: 'flat',
      value: DEBUFFS.curse.failureChance * (1 - resistance),
    });
  if (state.isStunned)
    for (const stat of ['blockChance', 'energyPerKill', 'energyPerBreach'] as const)
      effects.push({ source: 'debuff:stun', stat, kind: 'percent', value: -100 });
  if (state.disorientationTimer > 0)
    effects.push({
      source: 'debuff:disorientation',
      stat: 'blockChance',
      kind: 'percent',
      value: -disorientationPercent(state.level, 'block', resistance),
    });
  if (state.goldLockTimer > 0)
    effects.push({
      source: 'debuff:goldLock',
      stat: 'coinsPerSec',
      kind: 'percent',
      value: -goldIncomePercent(state.level, resistance),
    });
  if (state.healingReductionTimer > 0)
    effects.push({
      source: 'debuff:healingReduction',
      stat: 'healingReceived',
      kind: 'percent',
      value: -healingReductionPercent(state.level, resistance),
    });
  if (state.poisonTimer > 0)
    effects.push(
      {
        source: 'debuff:poison',
        stat: 'armor',
        kind: 'percent',
        value: -poisonArmorPercent(state, resistance),
      },
      {
        source: 'debuff:poison',
        stat: 'poison.tickDamage',
        kind: 'flat',
        value: state.poisonDamage.reduce((total, damage) => total + damage, 0),
      },
      {
        source: 'debuff:poison',
        stat: 'poison.tickDamage',
        kind: 'percent',
        value: DEBUFFS.poison.damagePercent - 100,
      },
      {
        source: 'spiderDebuffResistance',
        stat: 'poison.tickDamage',
        kind: 'percent',
        value: -resistance * 100,
      },
    );
  return effects;
}

/** This penalty affects only the dodge chance contributed by agility. */
export function debuffAgilityDodgeModifiers(
  state: GameState,
  resistance: number,
): readonly Modifier[] {
  return state.disorientationTimer > 0
    ? [
        {
          source: 'debuff:disorientation',
          kind: 'percent',
          value: -disorientationPercent(state.level, 'agilityDodge', resistance),
        },
      ]
    : [];
}

/** Called after a breach damages health or a damage-absorption shield. */
export function applySpiderDebuff(
  state: GameState,
  spider: Pick<Spider, 'type' | 'damage'>,
): boolean {
  if (state.stats.spiderDebuffResistance === 1) return false;
  const duration = (base: number) => state.rules.value('spiderDebuffDuration', base);
  if (spider.type === 'golden') state.goldLockTimer = duration(DEBUFFS.goldLock.duration);
  else if (spider.type === 'diseased')
    state.diseaseTimer = duration(lateSpiderDebuffDuration('disease', state.level));
  else if (spider.type === 'cursing')
    state.curseTimer = duration(lateSpiderDebuffDuration('curse', state.level));
  else if (spider.type === 'ninja' && state.level >= DEBUFFS.disorientation.unlockLevel)
    state.disorientationTimer = duration(disorientationDuration(state.level));
  else if (spider.type === 'fast')
    state.healingReductionTimer = duration(healingReductionDuration(state.level));
  else if (spider.type === 'poisonous') {
    if (state.poisonTimer === 0) state.poisonTickTimer = DEBUFFS.poison.interval;
    state.poisonTimer = duration(poisonDuration(state.level));
    state.poisonDamage = [...state.poisonDamage, spider.damage].slice(-DEBUFFS.poison.maxStacks);
  } else return false;
  return true;
}

export function clearSpiderDebuffs(state: GameState): void {
  clearPlayerEffects(state, (effect) => effect.kind === 'debuff' && effect.source === 'spider');
}

export function clearResistedSpiderDebuffs(state: GameState): void {
  clearPlayerEffects(
    state,
    (effect) => effect.kind === 'debuff' && effect.source === 'spider' && !effect.ignoresMagicArmor,
  );
}

export function applyPiercingStun(state: GameState): void {
  if (state.stunResistanceStacks >= STUN_RESISTANCE.maxStacks) return;
  const duration = state.rules.value('spiderDebuffDuration', stunDuration(state.level), [
    {
      source: 'effect:stunResistance',
      kind: 'percent',
      value: -state.stunDurationReductionPercent,
    },
  ]);
  if (duration <= state.stunTimer + 1e-9) return;
  state.stunTimer = duration;
  state.stunResistanceStacks += 1;
  state.stunResistanceTimer = STUN_RESISTANCE.duration;
}

export function clearDebuffs(state: GameState): void {
  clearPlayerEffects(state, (effect) => effect.kind === 'debuff');
}

export function nextDebuffBoundary(state: GameState): number {
  return Math.min(
    ...[
      state.goldLockTimer,
      state.healingReductionTimer,
      state.disorientationTimer,
      state.stunTimer,
      state.diseaseTimer,
      state.curseTimer,
      state.poisonTimer,
      state.poisonTickTimer,
      state.fireVolleyCostTimer,
    ].filter((timer) => timer > 0),
  );
}

/** Session steps stop at every expiry and poison tick, including a tick exactly at expiry. */
export function tickDebuffs(
  state: GameState,
  dt: number,
  absorbDamage: (damage: number) => number,
): boolean {
  const wasGoldLocked = state.goldLockTimer > 0;
  const wasHealingReduced = state.healingReductionTimer > 0;
  const wasDisoriented = state.disorientationTimer > 0;
  const wasStunned = state.isStunned;
  const wasDiseased = state.diseaseTimer > 0;
  const wasCursed = state.curseTimer > 0;
  const wasPoisoned = state.poisonTimer > 0;
  const wasFireVolleyCostActive = state.fireVolleyCostTimer > 0;
  const remaining = (timer: number) => (timer - dt > 1e-9 ? timer - dt : 0);
  state.fireVolleyCostTimer = remaining(state.fireVolleyCostTimer);
  const fireVolleyCostExpired = wasFireVolleyCostActive && state.fireVolleyCostTimer === 0;
  if (fireVolleyCostExpired) state.fireVolleyCostStacks = 0;
  state.goldLockTimer = remaining(state.goldLockTimer);
  state.healingReductionTimer = remaining(state.healingReductionTimer);
  state.disorientationTimer = remaining(state.disorientationTimer);
  state.stunTimer = remaining(state.stunTimer);
  state.diseaseTimer = remaining(state.diseaseTimer);
  state.curseTimer = remaining(state.curseTimer);
  if (wasPoisoned) {
    state.poisonTimer = remaining(state.poisonTimer);
    state.poisonTickTimer = remaining(state.poisonTickTimer);
    if (state.poisonTickTimer === 0) {
      const damage = Math.min(state.stats['poison.tickDamage'], Math.max(0, state.hp - 1));
      state.modifyHp(-(damage - absorbDamage(damage)));
      state.poisonTickTimer = DEBUFFS.poison.interval;
    }
    if (state.poisonTimer === 0) {
      state.poisonTickTimer = 0;
      state.poisonDamage = [];
    }
  }
  return (
    fireVolleyCostExpired ||
    (wasGoldLocked && state.goldLockTimer === 0) ||
    (wasHealingReduced && state.healingReductionTimer === 0) ||
    (wasDisoriented && state.disorientationTimer === 0) ||
    (wasStunned && !state.isStunned) ||
    (wasDiseased && state.diseaseTimer === 0) ||
    (wasCursed && state.curseTimer === 0) ||
    (wasPoisoned && state.poisonTimer === 0)
  );
}
