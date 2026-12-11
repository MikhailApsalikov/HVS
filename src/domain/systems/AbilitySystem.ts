import type { AbilityId, AbilityResult } from '../types.js';
import type { GameState } from '../model/GameState.js';
import type { KillEnergyBudget } from '../model/Arrow.js';
import type { EmitEvent } from '../events.js';
import type { RandomSource } from '../rules/random.js';
import { pickLanes } from '../rules/random.js';
import { WORLD } from '../rules/world.js';
import { ABILITIES, ABILITY_ORDER } from '../../content/abilities.js';
import { AIMED_FIRE, fireVolleyDebuffDuration } from '../rules/stats.js';
import { createArrow } from './ArrowFactory.js';
import { clearDebuffs, clearSpiderDebuffs } from './DebuffSystem.js';

type Effect = (state: GameState, random: RandomSource, killEnergyBudget?: KillEnergyBudget) => void;
export function fireVolley(
  state: GameState,
  random: RandomSource,
  killEnergyBudget?: KillEnergyBudget,
): void {
  for (const lane of pickLanes(random, state.stats['volley.lanes'], WORLD.lanes)) {
    const arrow = createArrow(state, random, lane, { fromVolley: true, canCrit: false });
    if (arrow) {
      arrow.killEnergyBudget = killEnergyBudget;
      state.arrows.set(arrow.id, arrow);
    }
  }
}
const EFFECTS: Record<AbilityId, Effect> = {
  lightningArrows: (state) => {
    state.lightningCharges.fill(state.stats['lightningArrows.charges']);
  },
  lightningShield: (state) => {
    state.lightningShieldTimer = state.stats['lightningShield.duration'];
    state.lightningShieldAbsorption = state.stats['lightningShield.absorption'];
    state.lightningShieldPeriodicTimer = state.lightningShieldPeriodicInterval;
  },
  freeze: (state) => {
    state.freezeActive = true;
    state.phase = 'paused';
  },
  blizzard: (state) => {
    state.blizzardTimer = state.stats['blizzard.duration'];
    state.blizzardSpawnSlowTimer = Math.min(
      state.blizzardTimer,
      state.stats['iceArrows.blizzardSpawnSlowDuration'],
    );
    for (const spider of state.spiders.values())
      spider.applySlow(1 - state.stats['blizzard.slow'], state.blizzardTimer);
  },
  prep: (state) => {
    state.modifyEnergy(state.stats['prep.instant']);
    state.prepTimer = state.stats['prep.duration'];
    state.prepareKillingStreak();
  },
  heal: (state) => state.modifyHp(state.stats['heal.amount']),
  volley: fireVolley,
  fireVolley: (state, random) => {
    state.fireVolleyCostStacks += 1;
    state.fireVolleyCostTimer = state.rules.value(
      'fireVolley.debuffDuration',
      fireVolleyDebuffDuration(state.fireVolleyCostStacks),
    );
    for (let lane = 0; lane < WORLD.lanes; lane++) {
      const arrow = createArrow(state, random, lane, {
        fromVolley: true,
        canCrit: false,
        fiery: true,
      });
      if (arrow) state.arrows.set(arrow.id, arrow);
    }
  },
  aimedFire: (state, _random, killEnergyBudget) => {
    state.aimedFireWaves = [
      ...state.aimedFireWaves,
      ...Array.from({ length: state.stats['aimedFire.waves'] }, (_, index) => ({
        remaining: AIMED_FIRE.firstDelay + index * AIMED_FIRE.interval,
        guaranteedCritical: index === 0,
        killEnergyBudget,
      })),
    ];
  },
  stand: (state) => {
    clearDebuffs(state);
    state.invulnerableTimer = state.stats['stand.duration'];
  },
  lastHope: (state) => {
    state.lastHopeTimer = state.stats['lastHope.duration'];
  },
  adrenaline: (state) => {
    state.adrenalineTimer = state.stats['adrenaline.duration'];
    state.adrenalineShots = state.stats['adrenaline.shots'];
    for (const archer of state.archers) archer.start(0);
  },
  eagleEye: (state) => {
    clearSpiderDebuffs(state);
    state.eagleEyeTimer = state.stats['eagleEye.duration'];
    state.eagleEyeShots = state.stats['eagleEye.shots'];
  },
  armageddon: (state) => {
    state.armageddonPhase = 'charging';
    state.armageddonTimer = state.stats['armageddon.charge'];
  },
  recharge: (state) => {
    state.rechargeUses += 1;
    for (const id of ABILITY_ORDER) if (id !== 'recharge') state.getAbility(id).start(0);
    for (const archer of state.archers) archer.start(0);
    if (state.stats['recharge.fullRestore'] > 0) {
      state.clearFireVolleyCost();
      state.modifyEnergy(state.maxEnergy);
    }
  },
};

/** Called at a wave boundary, after existing arrows have moved for this interval. */
export function tickAimedFire(
  state: GameState,
  dt: number,
  random: RandomSource,
  emit: EmitEvent,
): void {
  const pending = state.aimedFireWaves.map((wave) => ({ ...wave, remaining: wave.remaining - dt }));
  state.aimedFireWaves = pending.filter((wave) => wave.remaining > 1e-9);
  for (const wave of pending) {
    if (wave.remaining > 1e-9) continue;
    let arrows = 0;
    for (let lane = 0; lane < WORLD.lanes; lane++) {
      const arrow = createArrow(state, random, lane, {
        fromVolley: true,
        guaranteedCritical: wave.guaranteedCritical,
      });
      if (arrow) {
        arrow.killEnergyBudget = wave.killEnergyBudget;
        state.arrows.set(arrow.id, arrow);
        arrows += 1;
      }
    }
    if (arrows > 0) emit({ type: 'aimedFireVolley', arrows });
  }
}

export function activateAbility(
  state: GameState,
  id: AbilityId,
  random: RandomSource,
): AbilityResult {
  if (!Object.hasOwn(ABILITIES, id)) return 'level_locked';
  if (id === 'freeze' && state.phase === 'paused' && state.freezeActive) {
    state.freezeActive = false;
    state.phase = 'playing';
    return 'deactivated';
  }
  if (state.phase !== 'playing' || !state.isAbilityUnlocked(id)) return 'level_locked';
  if (state.isAbilityBlockedByStun(id)) return 'stunned';
  if (id === 'stand' && state.exhaustionTimer > 0) return 'level_locked';
  const ability = state.getAbility(id);
  if (ability.isOnCooldown) return 'on_cooldown';
  const cost = state.stats[`${id}.cost`];
  const energySpent = Math.min(state.energy, cost);
  if (!state.spendEnergy(cost, id)) return 'not_enough_energy';
  ability.start(state.stats[`${id}.cooldown`]);
  const refund =
    id === 'volley' || id === 'aimedFire' ? energySpent * state.stats.volleyKillRefund : 0;
  EFFECTS[id](state, random, refund > 0 ? { remaining: refund } : undefined);
  return 'activated';
}

export function tickAbilities(state: GameState, dt: number): number {
  for (const cooldown of [...state.abilities.values(), ...state.archers]) cooldown.tick(dt);
  state.invulnerableTimer = Math.max(0, state.invulnerableTimer - dt);
  state.lastHopeTimer = Math.max(0, state.lastHopeTimer - dt);
  const prepRemaining = state.prepTimer - dt;
  state.prepTimer = prepRemaining > 1e-9 ? prepRemaining : 0;
  state.bestDefenseCooldown = Math.max(0, state.bestDefenseCooldown - dt);
  state.adrenalineTimer = Math.max(0, state.adrenalineTimer - dt);
  if (state.adrenalineTimer === 0) state.adrenalineShots = 0;
  state.eagleEyeTimer = Math.max(0, state.eagleEyeTimer - dt);
  if (state.eagleEyeTimer === 0) state.eagleEyeShots = 0;
  state.blizzardTimer = Math.max(0, state.blizzardTimer - dt);
  const spawnSlowRemaining = state.blizzardSpawnSlowTimer - dt;
  state.blizzardSpawnSlowTimer = spawnSlowRemaining > 1e-9 ? spawnSlowRemaining : 0;
  if (state.armageddonPhase === 'none') return 0;
  const burnEndsIn =
    state.armageddonTimer +
    (state.armageddonPhase === 'charging' ? state.stats['armageddon.duration'] : 0);
  state.armageddonTimer -= dt;
  if (state.armageddonPhase === 'charging' && state.armageddonTimer <= 1e-9) {
    state.armageddonPhase = 'firing';
    state.armageddonTimer += state.stats['armageddon.duration'];
  }
  if (state.armageddonPhase === 'firing') {
    for (const spider of state.spiders.values()) state.defeatSpiderWithMagic(spider);
    if (state.armageddonTimer <= 1e-9) {
      state.armageddonPhase = 'none';
      state.armageddonTimer = 0;
    }
    return burnEndsIn;
  }
  return 0;
}
