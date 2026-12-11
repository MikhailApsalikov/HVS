import type { Difficulty, TalentId } from './types.js';
import type { PrimaryStatId, StatModifier } from './rules/stats.js';
import { GameSession } from './GameSession.js';
import { clearResistedSpiderDebuffs } from './systems/DebuffSystem.js';
import type { AimedFireWave, GameState } from './model/GameState.js';
import { Spider } from './model/Spider.js';
import { Arrow, type KillEnergyBudget } from './model/Arrow.js';
import { poisonDuration, stunDuration } from './rules/debuffs.js';
import { ABILITY_ORDER } from '../content/abilities.js';
import {
  ANTI_AFK,
  BEST_DEFENSE_COOLDOWN,
  CRITICAL_SHOT_POWER,
  IMPROVED_CRITICAL_SHOT_POWER,
  IMPROVED_CRITICAL_SHOT,
  PRIMARY_STATS,
  STATS,
  KILLING_STREAK,
  ENTHUSIASM,
  HUNTER_REWARD,
  LEARNING_FROM_MISTAKES,
  learningFatalShieldDuration,
  aimedFireDuration,
  ICE_ARROWS,
  fireVolleyDebuffDuration,
  LIGHTNING_SHIELD,
  MASOCHISM,
  CRITICAL_HEALTH,
} from './rules/stats.js';
import { TALENTS } from '../content/talents.js';
import { SPIDERS, spiderAppearance } from '../content/spiders.js';
import { DEBUFFS, STUN_RESISTANCE } from '../content/debuffs.js';
import { DIFFICULTIES } from '../content/difficulties.js';
import { BREACH_ATTACK_INTERVAL, PIERCING_STRIKE, WORLD } from './rules/world.js';
import { calculate } from './rules/numbers.js';
import type { RandomSource } from './rules/random.js';

const STATE_FIELDS = [
  'level',
  'hp',
  'energy',
  'coins',
  'pendingTalentPoints',
  'record',
  'phase',
  'rechargeUses',
  'initialTalentPick',
  'levelTimer',
  'levelTimerMax',
  'freezeActive',
  'criticalHealthReached',
  'invulnerableTimer',
  'lightningShieldTimer',
  'lightningShieldAbsorption',
  'lightningShieldProcCooldown',
  'masochismTimer',
  'learningShieldTimer',
  'fatalShieldTimer',
  'fatalSaves',
  'learningShieldCooldown',
  'exhaustionTimer',
  'hunterRewardTimer',
  'agileCriticalShotTimer',
  'improvedCriticalShotTimer',
  'improvedCriticalShotStacks',
  'goldLockTimer',
  'healingReductionTimer',
  'disorientationTimer',
  'stunTimer',
  'stunResistanceTimer',
  'stunResistanceStacks',
  'diseaseTimer',
  'curseTimer',
  'poisonTimer',
  'poisonTickTimer',
  'poisonDamage',
  'lastHopeTimer',
  'prepTimer',
  'bestDefenseCooldown',
  'adrenalineTimer',
  'adrenalineShots',
  'eagleEyeTimer',
  'eagleEyeShots',
  'killingStreakStacks',
  'killingStreakProgress',
  'killingStreakDecayProgress',
  'enthusiasmTimer',
  'enthusiasmCharges',
  'lightningCharges',
  'chainLightning',
  'antiAfkIdleTimer',
  'antiAfkStacks',
  'antiAfkRecoveryTimer',
  'blizzardTimer',
  'blizzardSpawnSlowTimer',
  'armageddonPhase',
  'armageddonTimer',
  'coinAccumulator',
  'spawnAccumulator',
  'nextEntityId',
] as const;
interface SavedAimedFireWave extends Omit<AimedFireWave, 'killEnergyBudget'> {
  readonly killEnergyBudget?: number;
}
type SavedState = Pick<GameState, (typeof STATE_FIELDS)[number]> & {
  readonly aimedFireWaves: readonly SavedAimedFireWave[];
  readonly pendingBreachAttacks: GameState['pendingBreachAttacks'];
  readonly fireVolleyCostStacks: readonly number[];
  readonly lightningShieldPeriodicTimer: number;
};
type SavedSpider = Pick<
  Spider,
  | 'id'
  | 'type'
  | 'originalType'
  | 'lane'
  | 'speed'
  | 'damage'
  | 'hits'
  | 'jumpThreshold'
  | 'y'
  | 'previousY'
  | 'slowFactor'
  | 'slowTimer'
  | 'rootTimer'
  | 'dying'
  | 'dyingTimer'
  | 'reachedCastle'
  | 'killedByArrow'
  | 'killEnergy'
  | 'jumpsMade'
  | 'jumpLimit'
>;
type SavedArrow = Pick<
  Arrow,
  | 'id'
  | 'lane'
  | 'speed'
  | 'fromVolley'
  | 'critical'
  | 'triple'
  | 'power'
  | 'y'
  | 'previousY'
  | 'lightningJumps'
  | 'lightningDelay'
> & { readonly killEnergyBudget?: number; readonly fiery?: true };
interface SavedCooldown {
  readonly duration: number;
  readonly remainingCooldown: number;
}
export interface SaveData {
  readonly version: 40;
  readonly difficulty: Difficulty;
  readonly state: SavedState;
  readonly talents: readonly { id: TalentId; rank: number }[];
  readonly inventory: readonly string[];
  readonly character: Readonly<Record<PrimaryStatId, number>>;
  readonly characterModifiers: readonly StatModifier[];
  readonly spiders: readonly SavedSpider[];
  readonly arrows: readonly SavedArrow[];
  readonly killEnergyBudgets: readonly number[];
  readonly archers: readonly SavedCooldown[];
  readonly abilities: readonly SavedCooldown[];
}

export function snapshot(session: GameSession): SaveData {
  const state = session.state;
  const fields = Object.fromEntries(STATE_FIELDS.map((key) => [key, state[key]])) as Omit<
    SavedState,
    | 'aimedFireWaves'
    | 'pendingBreachAttacks'
    | 'fireVolleyCostStacks'
    | 'lightningShieldPeriodicTimer'
  >;
  fields.lightningCharges = [...state.lightningCharges];
  const budgetIds = new Map<KillEnergyBudget, number>();
  const killEnergyBudgets: number[] = [];
  const saveBudget = (budget?: KillEnergyBudget): number | undefined => {
    if (!budget || budget.remaining === 0) return undefined;
    const existing = budgetIds.get(budget);
    if (existing !== undefined) return existing;
    const id = killEnergyBudgets.length;
    budgetIds.set(budget, id);
    killEnergyBudgets.push(budget.remaining);
    return id;
  };
  return {
    version: 40,
    difficulty: state.difficulty,
    state: {
      ...fields,
      // Version 40 stores one remaining duration per stack.
      fireVolleyCostStacks: Array.from(
        { length: state.fireVolleyCostStacks },
        () => state.fireVolleyCostTimer,
      ),
      lightningShieldPeriodicTimer: state.lightningShieldPeriodicTimer,
      aimedFireWaves: state.aimedFireWaves.map(({ killEnergyBudget, ...wave }) => ({
        ...wave,
        killEnergyBudget: saveBudget(killEnergyBudget),
      })),
      pendingBreachAttacks: state.pendingBreachAttacks.map((attack) => ({ ...attack })),
    },
    talents: session.talents.toSaveData(),
    inventory: session.items.toSaveData(),
    character: { ...state.character.base },
    characterModifiers: state.character.getModifiers(),
    spiders: [...state.spiders.values()].map((spider) => ({ ...spider })),
    arrows: [...state.arrows.values()].map(({ killEnergyBudget, fiery, ...arrow }) => ({
      ...arrow,
      ...(fiery ? { fiery: true as const } : {}),
      killEnergyBudget: saveBudget(killEnergyBudget),
    })),
    killEnergyBudgets,
    archers: state.archers.map((cooldown) => ({ ...cooldown })),
    abilities: ABILITY_ORDER.map((id) => ({ ...state.getAbility(id) })),
  };
}

export function restore(data: SaveData, random?: RandomSource): GameSession {
  const session = new GameSession(data.difficulty, random);
  const state = session.state;
  const budgets: KillEnergyBudget[] =
    data.version >= 36 ? data.killEnergyBudgets.map((remaining) => ({ remaining })) : [];
  const restoreBudget = (id?: number): KillEnergyBudget | undefined =>
    id === undefined ? undefined : budgets[id];
  state.aimedFireWaves = (data.state.aimedFireWaves ?? []).map(({ killEnergyBudget, ...wave }) => ({
    ...wave,
    killEnergyBudget: restoreBudget(killEnergyBudget),
  }));
  state.pendingBreachAttacks =
    data.version < 38 ? [] : data.state.pendingBreachAttacks.map((attack) => ({ ...attack }));
  if (data.version >= 40) {
    state.fireVolleyCostStacks = data.state.fireVolleyCostStacks.length;
    state.fireVolleyCostTimer = data.state.fireVolleyCostStacks.at(-1) ?? 0;
  }
  state.level = data.state.level;
  state.rechargeUses = data.version < 29 ? 0 : data.state.rechargeUses;
  state.lastHopeTimer = data.state.lastHopeTimer;
  state.adrenalineTimer = data.state.adrenalineTimer;
  state.adrenalineShots = data.state.adrenalineShots;
  state.eagleEyeTimer = data.state.eagleEyeTimer;
  state.eagleEyeShots = data.state.eagleEyeShots;
  state.antiAfkStacks = data.state.antiAfkStacks;
  state.hunterRewardTimer = data.state.hunterRewardTimer;
  const criticalShotBuffs = {
    agileCriticalShotTimer: data.version >= 34 ? data.state.agileCriticalShotTimer : 0,
    improvedCriticalShotTimer: data.version >= 34 ? data.state.improvedCriticalShotTimer : 0,
    improvedCriticalShotStacks: data.version >= 34 ? data.state.improvedCriticalShotStacks : 0,
  };
  Object.assign(state, criticalShotBuffs);
  state.learningShieldTimer = data.state.learningShieldTimer;
  state.fatalShieldTimer = data.state.fatalShieldTimer;
  state.learningShieldCooldown = data.state.learningShieldCooldown;
  state.exhaustionTimer = data.state.exhaustionTimer;
  const fatalSaves = data.version < 32 ? Number(state.exhaustionTimer > 0) : data.state.fatalSaves;
  state.fatalSaves = fatalSaves;
  state.masochismTimer = data.version < 28 ? 0 : data.state.masochismTimer;
  state.goldLockTimer = data.state.goldLockTimer;
  state.healingReductionTimer = data.state.healingReductionTimer;
  state.disorientationTimer = data.state.disorientationTimer;
  state.stunTimer = data.version < 25 ? 0 : data.state.stunTimer;
  state.diseaseTimer = data.version < 30 ? 0 : data.state.diseaseTimer;
  state.curseTimer = data.version < 30 ? 0 : data.state.curseTimer;
  state.poisonTimer = data.state.poisonTimer;
  state.poisonTickTimer = data.state.poisonTickTimer;
  state.poisonDamage = [...data.state.poisonDamage];
  const talentRefund = session.talents.loadFromSave(data.talents);
  state.character.restoreBase(data.character);
  for (const source of new Set(data.characterModifiers.map((modifier) => modifier.source))) {
    state.character.setModifiers(
      source,
      data.characterModifiers.filter((modifier) => modifier.source === source),
    );
  }
  session.refreshStats(false);
  const duplicateRefund = session.items.loadFromSave(data.inventory, state.stats.inventorySlots);
  session.refreshStats(false);
  Object.assign(
    state,
    Object.fromEntries(
      STATE_FIELDS.map((key) => [
        key,
        (key === 'rechargeUses' && data.version < 29) ||
        (key === 'stunTimer' && data.version < 25) ||
        (data.version < 33 && (key === 'stunResistanceTimer' || key === 'stunResistanceStacks')) ||
        (data.version < 30 && (key === 'diseaseTimer' || key === 'curseTimer')) ||
        (data.version < 28 &&
          [
            'lightningShieldTimer',
            'lightningShieldAbsorption',
            'lightningShieldProcCooldown',
            'masochismTimer',
          ].includes(key))
          ? 0
          : data.state[key],
      ]),
    ),
    {
      fatalSaves,
      ...criticalShotBuffs,
      enthusiasmTimer: data.version >= 37 ? data.state.enthusiasmTimer : 0,
      enthusiasmCharges: data.version >= 37 ? data.state.enthusiasmCharges : 0,
      blizzardSpawnSlowTimer: data.version >= 39 ? data.state.blizzardSpawnSlowTimer : 0,
    },
  );
  state.poisonDamage = [...data.state.poisonDamage];
  state.lightningShieldPeriodicTimer =
    data.version >= 40
      ? data.state.lightningShieldPeriodicTimer
      : state.lightningShieldTimer > 0
        ? state.lightningShieldPeriodicInterval
        : 0;
  if (state.stats.spiderDebuffResistance === 1) clearResistedSpiderDebuffs(state);
  if (!state.antiAfkEnabled) {
    state.antiAfkIdleTimer = 0;
    state.antiAfkStacks = 0;
    state.antiAfkRecoveryTimer = 0;
  }
  const minimumDuration = STATS.levelDuration.policy.min!;
  state.lightningCharges =
    data.version < 26
      ? Array.from({ length: WORLD.lanes }, () => 0)
      : data.state.lightningCharges.map(Number);
  if (data.version >= 20 && data.version < 34) {
    const savedRank = data.talents.reduce(
      (rank, entry) => (entry.id === 'killingStreak' ? entry.rank : rank),
      0,
    );
    const previousInterval =
      data.version < 28 ? 34 - Math.min(8, savedRank) * 3 : 35 - Math.min(5, savedRank) * 5;
    state.killingStreakProgress =
      (data.state.killingStreakProgress / previousInterval) * state.stats['killingStreak.interval'];
  }
  state.chainLightning =
    data.version < 26 ? [] : data.state.chainLightning.map((chain) => ({ ...chain }));
  if (state.levelTimerMax < minimumDuration) {
    if (state.levelTimer > 0) state.levelTimer += minimumDuration - state.levelTimerMax;
    state.levelTimerMax = minimumDuration;
  }
  state.coins += duplicateRefund;
  state.pendingTalentPoints += talentRefund;
  state.modifyHp(0);
  state.modifyEnergy(0);
  if (data.version < 31)
    state.criticalHealthReached =
      (state.phase === 'playing' || state.phase === 'paused') &&
      state.hp > 0 &&
      state.hp <= state.maxHp * CRITICAL_HEALTH.triggerFraction;
  for (const entry of data.spiders) {
    const originalType = data.version < 35 ? entry.type : entry.originalType;
    const baseHits = SPIDERS[originalType].hits;
    // Version 35 increased existing spiders' max HP at levels 75 and 100.
    const oldMax = state.level >= 100 ? [3, 6, 10] : state.level >= 75 ? [2, 3, 5] : [];
    const extraHits =
      data.version >= 35 && data.version < 36 ? (oldMax[baseHits - 1] ?? baseHits) - baseHits : 0;
    const hits = entry.dying ? entry.hits : Math.max(1, entry.hits - extraHits);
    const speedChanged = originalType === 'fat' || originalType === 'megaFat';
    const speed =
      data.version < 36 && speedChanged
        ? calculate(
            entry.speed,
            [
              {
                source: `species:${originalType}`,
                kind: 'percent',
                value: SPIDERS[originalType].speedPercent,
              },
            ],
            STATS.spiderSpeed.policy,
          ).value
        : entry.speed;
    const spider = new Spider(
      entry.id,
      extraHits > 0 && !entry.dying ? spiderAppearance(originalType, hits) : entry.type,
      entry.lane,
      speed,
      entry.damage,
      hits,
      entry.jumpThreshold,
      entry.jumpLimit,
      originalType,
    );
    for (const key of [
      'y',
      'previousY',
      'slowFactor',
      'slowTimer',
      'dying',
      'dyingTimer',
      'reachedCastle',
      'jumpsMade',
    ] as const) {
      Object.assign(spider, { [key]: entry[key] });
    }
    spider.rootTimer = data.version < 27 ? 0 : entry.rootTimer;
    spider.killedByArrow = data.version >= 32 && entry.killedByArrow;
    spider.killEnergy = data.version >= 36 ? entry.killEnergy : 0;
    state.spiders.set(spider.id, spider);
  }
  for (const entry of data.arrows) {
    const arrow = new Arrow(
      entry.id,
      entry.lane,
      state.stats.arrowSpeed,
      entry.fromVolley,
      entry.critical,
      entry.power,
      entry.fiery === true,
      data.version < 26 ? 0 : entry.lightningJumps,
      data.version < 26 ? STATS['lightningArrows.delay'].base : entry.lightningDelay,
      data.version >= 34 ? entry.triple : entry.power === IMPROVED_CRITICAL_SHOT_POWER,
    );
    arrow.killEnergyBudget = restoreBudget(entry.killEnergyBudget);
    arrow.y = entry.y;
    arrow.previousY = entry.previousY;
    state.arrows.set(arrow.id, arrow);
  }
  data.archers.forEach((entry, index) =>
    Object.assign(state.archers[index], {
      duration: entry.duration,
      remainingCooldown: entry.remainingCooldown,
    }),
  );
  data.abilities.forEach((entry, index) =>
    Object.assign(state.getAbility(ABILITY_ORDER[index]), {
      duration: entry.duration,
      remainingCooldown: entry.remainingCooldown,
    }),
  );
  if (state.adrenalineActive || state.rapidShotsActive)
    for (const archer of state.archers) archer.start(0);
  if (state.level >= WORLD.maxLevel) {
    state.level = WORLD.maxLevel;
    state.phase = 'gameOver';
    state.initialTalentPick = false;
    session.refreshStats(false);
  }
  return session;
}

type JsonObject = Record<string, unknown>;
const object = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const number = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;
const integer = (value: unknown): value is number => number(value) && Number.isSafeInteger(value);
const member = (value: unknown, options: object): value is string =>
  typeof value === 'string' && Object.hasOwn(options, value);
const arrayOf = (
  value: unknown,
  valid: (entry: unknown, index: number, entries: unknown[]) => boolean,
): value is unknown[] => Array.isArray(value) && value.length <= 100_000 && value.every(valid);
const cooldown = (entry: unknown) =>
  object(entry) &&
  number(entry.duration) &&
  number(entry.remainingCooldown) &&
  entry.remainingCooldown <= entry.duration;
const talent = (entry: unknown, allowRetired = false) =>
  object(entry) &&
  (member(entry.id, TALENTS) || (allowRetired && entry.id === 'volley')) &&
  integer(entry.rank);
const lane = (value: unknown) => integer(value) && value < WORLD.lanes;
const legacyPoisonUnlock = 8;
const legacyCurseUnlock = 55;
// Keep the bounds of timers that could already have been written before the duration rebalance.
const savedDebuffLimits = {
  late: (level: number, unlockLevel: number) => 20 + 20 * Math.max(0, level - unlockLevel),
  disorientation: (level: number) => 10 + 3 * Math.max(0, level - 55),
  healingReduction: (level: number) => 4 + 0.6 * level,
};

/** Validate at the trust boundary. Bad/future saves are left intact in storage. */
export function parseSave(value: unknown): SaveData | null {
  try {
    let data = parseSaveUnchecked(value);
    if (data && object(value) && (value.version as number) < 24) {
      const session = restore(data);
      const state = session.state;
      state.killingStreakStacks = Math.min(
        state.killingStreakStacks,
        Math.max(state.killingStreakMaximum, state.stats['prep.stacks']),
      );
      state.fatalShieldTimer = Math.min(
        state.fatalShieldTimer,
        learningFatalShieldDuration(state.learningFromMistakesRank),
      );
      data = snapshot(session);
    }
    // Structural validity also has to produce a usable set of game values.
    if (data) {
      const { state } = restore(data);
      if (
        state.eagleEyeShots > STATS['eagleEye.shots'].policy.max! ||
        data.state.killingStreakStacks > KILLING_STREAK.maxStacks ||
        state.enthusiasmCharges > state.enthusiasmChargeLimit ||
        state.killingStreakStacks >
          Math.max(state.killingStreakMaximum, state.stats['prep.stacks']) ||
        (state.killingStreakExcess > 0 && state.stats['prep.stacks'] === 0) ||
        (state.killingStreakExcess === 0 && state.killingStreakDecayProgress > 0) ||
        (state.aimedFireWaves.length > 0 && !state.isAbilityUnlocked('aimedFire')) ||
        ((state.chainLightning.length > 0 ||
          state.lightningCharges.some(Boolean) ||
          [...state.arrows.values()].some((arrow) => arrow.lightningJumps > 0)) &&
          !state.isAbilityUnlocked('lightningArrows')) ||
        state.killingStreakProgress >= state.stats['killingStreak.interval'] ||
        (state.killingStreakFull && state.killingStreakProgress > 0) ||
        (!state.killingStreakLearned && state.killingStreakProgress > 0) ||
        (state.lightningShieldTimer > 0 && !state.isAbilityUnlocked('lightningShield')) ||
        state.lightningShieldPeriodicTimer > state.lightningShieldPeriodicInterval ||
        state.lightningShieldPeriodicTimer > 0 !==
          (state.lightningShieldTimer > 0 && state.lightningShieldPeriodicInterval > 0) ||
        (state.masochismTimer > 0 && state.masochismRank === 0) ||
        state.agileCriticalShotTimer > state.stats['agileCriticalShot.duration'] ||
        (state.improvedCriticalShotStacks > 0 && state.improvedCriticalShotRank === 0) ||
        state.prepTimer > state.stats['prep.duration'] ||
        state.blizzardSpawnSlowTimer > state.stats['iceArrows.blizzardSpawnSlowDuration']
      )
        return null;
    }
    return data;
  } catch {
    return null;
  }
}

function parseSaveUnchecked(value: unknown): SaveData | null {
  if (!object(value) || !member(value.difficulty, DIFFICULTIES)) return null;
  if (value.version === 1 || value.version === 2) return migrateLegacy(value);
  if (
    ![
      3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27,
      28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40,
    ].includes(value.version as number) ||
    !object(value.state)
  )
    return null;
  const state = value.state;
  if (
    (value.version as number) >= 40 &&
    (!arrayOf(state.fireVolleyCostStacks, (timer, index, timers) => {
      const previous = timers[index - 1];
      return (
        number(timer) &&
        timer > 0 &&
        timer <= fireVolleyDebuffDuration(timers.length) &&
        (index === 0 || (number(previous) && timer >= previous))
      );
    }) ||
      !number(state.lightningShieldPeriodicTimer))
  )
    return null;
  if (
    (value.version as number) >= 38 &&
    !arrayOf(state.pendingBreachAttacks, (entry) => {
      if (!object(entry) || !member(entry.type, SPIDERS)) return false;
      const { attacksPerBreach = 1 } = SPIDERS[entry.type as keyof typeof SPIDERS];
      return (
        typeof entry.id === 'string' &&
        entry.originalType === entry.type &&
        lane(entry.lane) &&
        number(entry.damage) &&
        integer(entry.attacksLeft) &&
        entry.attacksLeft > 0 &&
        entry.attacksLeft < attacksPerBreach &&
        number(entry.remaining) &&
        entry.remaining > 0 &&
        entry.remaining <= BREACH_ATTACK_INTERVAL
      );
    })
  )
    return null;
  if (
    (value.version as number) >= 37 &&
    (!number(state.enthusiasmTimer) ||
      state.enthusiasmTimer > ENTHUSIASM.duration ||
      !integer(state.enthusiasmCharges) ||
      state.enthusiasmCharges > KILLING_STREAK.maxStacks ||
      state.enthusiasmTimer > 0 !== state.enthusiasmCharges > 0)
  )
    return null;
  const budgetValues = value.killEnergyBudgets;
  if ((value.version as number) >= 36 && !arrayOf(budgetValues, number)) return null;
  const validBudget = (id: unknown) =>
    (value.version as number) < 36 ||
    id === undefined ||
    (Array.isArray(budgetValues) && integer(id) && id < budgetValues.length);
  if (
    (value.version as number) >= 34 &&
    (!number(state.agileCriticalShotTimer) ||
      !number(state.improvedCriticalShotTimer) ||
      state.improvedCriticalShotTimer > IMPROVED_CRITICAL_SHOT.duration ||
      !integer(state.improvedCriticalShotStacks) ||
      state.improvedCriticalShotStacks > IMPROVED_CRITICAL_SHOT.maxStacks ||
      state.improvedCriticalShotTimer > 0 !== state.improvedCriticalShotStacks > 0)
  )
    return null;
  if (
    (value.version as number) >= 33 &&
    (!number(state.stunResistanceTimer) ||
      state.stunResistanceTimer > STUN_RESISTANCE.duration ||
      !integer(state.stunResistanceStacks) ||
      state.stunResistanceStacks > STUN_RESISTANCE.maxStacks ||
      state.stunResistanceTimer > 0 !== state.stunResistanceStacks > 0 ||
      (state.stunResistanceStacks > 0 &&
        (!number(state.level) || state.level < PIERCING_STRIKE.unlockLevel)))
  )
    return null;
  if ((value.version as number) >= 31 && typeof state.criticalHealthReached !== 'boolean')
    return null;
  if (
    (value.version as number) >= 32 &&
    (!integer(state.fatalSaves) ||
      (state.fatalSaves === 0 && (state.exhaustionTimer as number) > 0))
  )
    return null;
  if ((value.version as number) >= 30) {
    for (const [id, type] of [
      ['disease', 'diseased'],
      ['curse', 'cursing'],
    ] as const) {
      const timer = state[`${id}Timer`];
      // A saved curse can still be running from before its spider moved to a later level.
      const unlockLevel = id === 'curse' ? legacyCurseUnlock : SPIDERS[type].unlockLevel;
      if (
        !number(timer) ||
        !number(state.level) ||
        timer > savedDebuffLimits.late(state.level, unlockLevel) ||
        (state.level < unlockLevel && timer > 0)
      )
        return null;
    }
  }
  if (
    (value.version as number) >= 29 &&
    (!integer(state.rechargeUses) || !integer(state.level) || state.level > WORLD.maxLevel)
  )
    return null;
  if (
    (value.version as number) >= 28 &&
    (!number(state.masochismTimer) ||
      state.masochismTimer > MASOCHISM.duration ||
      !number(state.lightningShieldTimer) ||
      state.lightningShieldTimer > LIGHTNING_SHIELD.duration ||
      !number(state.lightningShieldAbsorption) ||
      !number(state.lightningShieldProcCooldown) ||
      state.lightningShieldProcCooldown > LIGHTNING_SHIELD.procCooldown ||
      state.lightningShieldTimer > 0 !== state.lightningShieldAbsorption > 0)
  )
    return null;
  if (
    (value.version as number) >= 25 &&
    (!number(state.stunTimer) ||
      !number(state.level) ||
      state.stunTimer > stunDuration(state.level) ||
      (state.level < PIERCING_STRIKE.unlockLevel && state.stunTimer > 0))
  )
    return null;
  if (
    (value.version as number) >= 26 &&
    (!arrayOf(state.lightningCharges, (charge) =>
      (value.version as number) < 28
        ? typeof charge === 'boolean'
        : integer(charge) && charge <= STATS['lightningArrows.charges'].policy.max!,
    ) ||
      state.lightningCharges.length !== WORLD.lanes ||
      !arrayOf(
        state.chainLightning,
        (chain) =>
          object(chain) &&
          typeof chain.sourceId === 'string' &&
          /^spider-\d+$/.test(chain.sourceId) &&
          typeof chain.targetId === 'string' &&
          /^spider-\d+$/.test(chain.targetId) &&
          lane(chain.sourceLane) &&
          number(chain.sourceY) &&
          integer(chain.jumps) &&
          chain.jumps > 0 &&
          chain.jumps <= STATS['lightningArrows.jumps'].policy.max! &&
          number(chain.delay) &&
          chain.delay >= STATS['lightningArrows.delay'].policy.min! &&
          chain.delay <= STATS['lightningArrows.delay'].base &&
          (chain.allLanes === undefined || chain.allLanes === true) &&
          number(chain.remaining) &&
          chain.remaining > 0 &&
          chain.remaining <= chain.delay,
      ))
  )
    return null;
  if (
    (value.version as number) >= 23 &&
    (!number(state.learningShieldTimer) ||
      state.learningShieldTimer > LEARNING_FROM_MISTAKES.shieldDurationPerRank * 5 ||
      !number(state.fatalShieldTimer) ||
      state.fatalShieldTimer >
        (value.version === 23 ? 5 : Math.max(...LEARNING_FROM_MISTAKES.fatalShieldDurations)) ||
      !number(state.learningShieldCooldown) ||
      state.learningShieldCooldown > LEARNING_FROM_MISTAKES.shieldCooldown ||
      !number(state.exhaustionTimer) ||
      state.exhaustionTimer > LEARNING_FROM_MISTAKES.exhaustionDuration ||
      state.fatalShieldTimer > state.exhaustionTimer ||
      (state.exhaustionTimer > 0 &&
        (state.learningShieldTimer > 0 || (state.invulnerableTimer as number) > 0)))
  )
    return null;
  if (
    (value.version as number) >= 22 &&
    (!number(state.hunterRewardTimer) || state.hunterRewardTimer > HUNTER_REWARD.duration)
  )
    return null;
  if (
    (value.version as number) >= 23 &&
    (!number(state.disorientationTimer) ||
      !number(state.level) ||
      state.disorientationTimer > savedDebuffLimits.disorientation(state.level) ||
      (state.level < DEBUFFS.disorientation.unlockLevel && state.disorientationTimer > 0))
  )
    return null;
  if (
    (value.version as number) >= 18 &&
    (!number(state.goldLockTimer) ||
      state.goldLockTimer > DEBUFFS.goldLock.duration ||
      !number(state.healingReductionTimer) ||
      !number(state.level) ||
      state.healingReductionTimer >
        (value.version === 18
          ? 2 + 0.3 * state.level
          : savedDebuffLimits.healingReduction(state.level)) ||
      !number(state.poisonTimer) ||
      state.poisonTimer >
        (value.version === 18
          ? 40
          : (value.version as number) >= 22
            ? poisonDuration(state.level, legacyPoisonUnlock)
            : 20 + 0.5 * state.level) ||
      !number(state.poisonTickTimer) ||
      state.poisonTickTimer > DEBUFFS.poison.interval ||
      !arrayOf(state.poisonDamage, number) ||
      state.poisonDamage.length > (value.version === 18 ? 5 : DEBUFFS.poison.maxStacks) ||
      state.poisonTimer > 0 !== state.poisonTickTimer > 0 ||
      state.poisonTimer > 0 !== state.poisonDamage.length > 0)
  )
    return null;
  if (
    (value.version as number) >= 17 &&
    (!number(state.killingStreakDecayProgress) ||
      state.killingStreakDecayProgress >= KILLING_STREAK.decayInterval ||
      !arrayOf(
        state.aimedFireWaves,
        (wave) =>
          object(wave) &&
          number(wave.remaining) &&
          wave.remaining > 0 &&
          wave.remaining <= aimedFireDuration(STATS['aimedFire.waves'].policy.max!) &&
          typeof wave.guaranteedCritical === 'boolean' &&
          validBudget(wave.killEnergyBudget),
      ))
  )
    return null;
  if (
    (value.version as number) >= 15 &&
    (!number(state.prepTimer) || state.prepTimer > STATS['prep.duration'].policy.max!)
  )
    return null;
  if (
    (value.version as number) >= 13 &&
    (!integer(state.killingStreakStacks) ||
      state.killingStreakStacks >
        ((value.version as number) < 24 ? 20 : KILLING_STREAK.maxStacks) ||
      !number(state.killingStreakProgress))
  )
    return null;
  if (
    (value.version as number) >= 10 &&
    (!number(state.antiAfkIdleTimer) ||
      state.antiAfkIdleTimer > ANTI_AFK.idleDuration ||
      !integer(state.antiAfkStacks) ||
      !number(state.antiAfkRecoveryTimer) ||
      state.antiAfkRecoveryTimer > ANTI_AFK.recoveryDuration ||
      (state.antiAfkRecoveryTimer > 0 && state.antiAfkStacks === 0))
  )
    return null;
  if (
    (value.version as number) >= 11 &&
    (!number(state.eagleEyeTimer) ||
      state.eagleEyeTimer > STATS['eagleEye.duration'].policy.max! ||
      !integer(state.eagleEyeShots) ||
      state.eagleEyeTimer > 0 !== state.eagleEyeShots > 0)
  )
    return null;
  const numeric = [
    'level',
    'hp',
    'energy',
    'coins',
    'pendingTalentPoints',
    'record',
    'levelTimer',
    'levelTimerMax',
    'invulnerableTimer',
    'blizzardTimer',
    'armageddonTimer',
    'coinAccumulator',
    'spawnAccumulator',
    'nextEntityId',
  ];
  if (!numeric.every((key) => number(state[key]))) return null;
  if (
    (value.version as number) >= 39 &&
    (!number(state.blizzardSpawnSlowTimer) ||
      state.blizzardSpawnSlowTimer > (state.blizzardTimer as number))
  )
    return null;
  if ((value.version as number) >= 5 && !number(state.lastHopeTimer)) return null;
  if (
    (value.version as number) >= 8 &&
    (!number(state.bestDefenseCooldown) || state.bestDefenseCooldown > BEST_DEFENSE_COOLDOWN)
  )
    return null;
  if ((value.version as number) >= 7) {
    if (
      !number(state.adrenalineTimer) ||
      state.adrenalineTimer > STATS['adrenaline.duration'].policy.max! ||
      !integer(state.adrenalineShots) ||
      state.adrenalineShots > STATS['adrenaline.shots'].policy.max! ||
      state.adrenalineTimer > 0 !== state.adrenalineShots > 0
    )
      return null;
  }
  if (
    !['level', 'coins', 'pendingTalentPoints', 'record', 'nextEntityId'].every((key) =>
      integer(state[key]),
    )
  )
    return null;
  if (
    (state.level as number) < 1 ||
    (state.nextEntityId as number) < 1 ||
    (state.levelTimer as number) > (state.levelTimerMax as number)
  )
    return null;
  if (
    !['playing', 'paused', 'levelUp'].includes(String(state.phase)) ||
    !['none', 'charging', 'firing'].includes(String(state.armageddonPhase))
  )
    return null;
  if (typeof state.initialTalentPick !== 'boolean' || typeof state.freezeActive !== 'boolean')
    return null;
  if (
    (state.phase === 'paused') !== state.freezeActive ||
    (state.initialTalentPick && state.phase !== 'levelUp')
  )
    return null;
  if (
    (state.coinAccumulator as number) >= 1 ||
    (state.spawnAccumulator as number) >
      DIFFICULTIES[value.difficulty as Difficulty].spawnTickInterval
  )
    return null;
  if (
    !arrayOf(value.talents, (entry) => talent(entry, (value.version as number) < 17)) ||
    !arrayOf(value.inventory, (entry) => typeof entry === 'string')
  )
    return null;
  if (
    !object(value.character) ||
    !['endurance', 'agility', 'intellect'].every((key) =>
      number((value.character as JsonObject)[key]),
    )
  )
    return null;
  if (
    !arrayOf(
      value.characterModifiers,
      (entry) =>
        object(entry) &&
        typeof entry.source === 'string' &&
        member(entry.stat, STATS) &&
        ['flat', 'percent'].includes(String(entry.kind)) &&
        typeof entry.value === 'number' &&
        Number.isFinite(entry.value) &&
        (entry.kind !== 'percent' || entry.value >= -100),
    )
  )
    return null;
  if (
    !arrayOf(value.archers, cooldown) ||
    value.archers.length !== WORLD.lanes ||
    !arrayOf(value.abilities, cooldown) ||
    value.abilities.length !==
      ((value.version as number) >= 17
        ? (value.version as number) >= 26
          ? (value.version as number) >= 28
            ? ABILITY_ORDER.length
            : 13
          : 12
        : (value.version as number) >= 11
          ? 11
          : (value.version as number) >= 7
            ? 10
            : (value.version as number) >= 5
              ? 9
              : 8)
  )
    return null;
  if (
    !arrayOf(
      value.spiders,
      (entry) =>
        object(entry) &&
        typeof entry.id === 'string' &&
        member(entry.type, SPIDERS) &&
        ((value.version as number) < 35 || member(entry.originalType, SPIDERS)) &&
        lane(entry.lane) &&
        [
          'speed',
          'damage',
          'hits',
          'jumpThreshold',
          'y',
          'previousY',
          'slowFactor',
          'slowTimer',
        ].every((key) => number(entry[key])) &&
        integer(entry.hits) &&
        typeof entry.dyingTimer === 'number' &&
        Number.isFinite(entry.dyingTimer) &&
        ['dying', 'reachedCastle'].every((key) => typeof entry[key] === 'boolean') &&
        ((value.version as number) < 32 ||
          (typeof entry.killedByArrow === 'boolean' &&
            (!entry.killedByArrow ||
              (entry.dying === true && entry.reachedCastle === false && entry.hits === 0)))) &&
        ((value.version as number) < 36 ||
          (number(entry.killEnergy) && (entry.killEnergy === 0 || entry.killedByArrow === true))) &&
        ((value.version as number) < 27 ||
          (number(entry.rootTimer) && entry.rootTimer <= ICE_ARROWS.fastDuration)) &&
        ((value.version as number) < 12
          ? typeof entry.hasJumped === 'boolean'
          : integer(entry.jumpsMade) &&
            integer(entry.jumpLimit) &&
            entry.jumpsMade <= entry.jumpLimit &&
            (entry.type === 'ninja' ? entry.jumpLimit >= 1 : entry.jumpLimit === 0) &&
            number(entry.jumpThreshold) &&
            entry.jumpThreshold <= WORLD.ninjaJumpMax &&
            entry.jumpThreshold >= WORLD.ninjaJumpMin),
    )
  )
    return null;
  if (
    !arrayOf(
      value.arrows,
      (entry) =>
        object(entry) &&
        typeof entry.id === 'string' &&
        lane(entry.lane) &&
        number(entry.speed) &&
        number(entry.y) &&
        number(entry.previousY) &&
        typeof entry.fromVolley === 'boolean' &&
        (entry.fiery === undefined ||
          (entry.fiery === true &&
            ((value.version as number) >= 40 ||
              (entry.fromVolley &&
                entry.critical === false &&
                entry.killEnergyBudget === undefined)))) &&
        validBudget(entry.killEnergyBudget) &&
        ((value.version as number) < 34 ||
          (typeof entry.triple === 'boolean' &&
            (entry.triple
              ? entry.critical === true
              : entry.power !== IMPROVED_CRITICAL_SHOT_POWER))) &&
        ((value.version as number) < 26 ||
          (integer(entry.lightningJumps) &&
            entry.lightningJumps <= STATS['lightningArrows.jumps'].policy.max! &&
            number(entry.lightningDelay) &&
            entry.lightningDelay >= STATS['lightningArrows.delay'].policy.min! &&
            entry.lightningDelay <= STATS['lightningArrows.delay'].base)) &&
        ((value.version as number) < 9 ||
          (typeof entry.critical === 'boolean' &&
            ((value.version as number) >= 17 || !entry.critical || !entry.fromVolley))) &&
        // Versions 9–10 stored kills instead of remaining arrow power.
        ((value.version as number) < 9 ||
          (value.version as number) >= 11 ||
          (integer(entry.kills) &&
            (entry.critical ? entry.kills < CRITICAL_SHOT_POWER : entry.kills === 0))) &&
        ((value.version as number) < 11 ||
          (integer(entry.power) &&
            entry.power > 0 &&
            (entry.critical ? entry.power <= IMPROVED_CRITICAL_SHOT_POWER : entry.power === 1))),
    )
  )
    return null;
  const ids = [...value.spiders, ...value.arrows].map((entry) => (entry as JsonObject).id);
  if (new Set(ids).size !== ids.length) return null;
  if (
    ids.some(
      (id) =>
        typeof id !== 'string' ||
        !/^(spider|arrow)-\d+$/.test(id) ||
        Number(id.split('-')[1]) >= (state.nextEntityId as number),
    )
  )
    return null;
  if (value.version === 18) return upgradeTalentBalanceSave(upgradeHunterRewardSave(value), 18);
  if (value.version === 17) return upgradeTalentBalanceSave(upgradeDebuffSave(value), 17);
  if ([13, 14, 15, 16].includes(value.version as number)) {
    return upgradeTalentBalanceSave(
      upgradeShootingSave({
        ...value,
        state: { ...state, prepTimer: (value.version as number) >= 15 ? state.prepTimer : 0 },
      }),
      value.version as number,
    );
  }
  if ((value.version as number) < 13) {
    const previous = upgradeShootingSave({
      ...value,
      spiders: value.spiders.map((entry) => {
        if ((value.version as number) >= 12) return entry;
        const { hasJumped, ...spider } = entry as JsonObject;
        return {
          ...spider,
          jumpLimit: spider.type === 'ninja' ? 1 : 0,
          jumpsMade: spider.type === 'ninja' && hasJumped ? 1 : 0,
        };
      }),
      arrows: value.arrows.map((entry) => ({
        ...(entry as JsonObject),
        critical: (value.version as number) >= 9 ? (entry as JsonObject).critical : false,
        power:
          (value.version as number) >= 11
            ? (entry as JsonObject).power
            : (value.version as number) >= 9 && (entry as JsonObject).critical
              ? CRITICAL_SHOT_POWER - ((entry as JsonObject).kills as number)
              : 1,
      })),
      state: {
        ...state,
        prepTimer: 0,
        killingStreakStacks: 0,
        killingStreakProgress: 0,
        lastHopeTimer: (value.version as number) >= 5 ? state.lastHopeTimer : 0,
        bestDefenseCooldown: (value.version as number) >= 8 ? state.bestDefenseCooldown : 0,
        adrenalineTimer: (value.version as number) >= 7 ? state.adrenalineTimer : 0,
        adrenalineShots: (value.version as number) >= 7 ? state.adrenalineShots : 0,
        eagleEyeTimer: (value.version as number) >= 11 ? state.eagleEyeTimer : 0,
        eagleEyeShots: (value.version as number) >= 11 ? state.eagleEyeShots : 0,
        antiAfkIdleTimer: (value.version as number) >= 10 ? state.antiAfkIdleTimer : 0,
        antiAfkStacks: (value.version as number) >= 10 ? state.antiAfkStacks : 0,
        antiAfkRecoveryTimer: (value.version as number) >= 10 ? state.antiAfkRecoveryTimer : 0,
      },
      abilities: [
        ...value.abilities,
        ...ABILITY_ORDER.slice(value.abilities.length).map(() => ({
          duration: 0,
          remainingCooldown: 0,
        })),
      ],
    });
    if (value.version !== 3) return snapshot(restore(previous));
    const character = Object.fromEntries(
      PRIMARY_STATS.map((id) => [id, previous.character[id] + STATS[id].base]),
    ) as Record<PrimaryStatId, number>;
    const session = restore({ ...previous, character });
    const duration = session.state.rules.levelDuration(session.state.level);
    session.state.levelTimer =
      previous.state.levelTimerMax > 0
        ? (duration * previous.state.levelTimer) / previous.state.levelTimerMax
        : 0;
    session.state.levelTimerMax = duration;
    return snapshot(session);
  }
  if (value.version === 19) return upgradeTalentBalanceSave(upgradeHunterRewardSave(value), 19);
  if (value.version === 20 || value.version === 21)
    return snapshot(restore(upgradeHunterRewardSave(value)));
  if (value.version === 22) return snapshot(restore(upgradeDisorientationSave(value)));
  if (value.version === 24) return snapshot(restore(value as unknown as SaveData));
  if (value.version === 25) return snapshot(restore(value as unknown as SaveData));
  if (value.version === 26) return snapshot(restore(value as unknown as SaveData));
  if (value.version === 27) return snapshot(restore(value as unknown as SaveData));
  if (value.version === 28) return snapshot(restore(value as unknown as SaveData));
  if (value.version === 29) return snapshot(restore(value as unknown as SaveData));
  if ([30, 31, 32, 33, 34, 35, 36, 37, 38, 39].includes(value.version as number))
    return snapshot(restore(value as unknown as SaveData));
  return value as unknown as SaveData;
}

/** Refund removed ranks once and retain earned progress under the new intervals. */
function upgradeTalentBalanceSave(data: SaveData, previousVersion: number): SaveData | null {
  const previousRank = Math.min(
    10,
    data.talents.reduce((rank, entry) => (entry.id === 'killingStreak' ? entry.rank : rank), 0),
  );
  const previousInterval = previousVersion === 13 ? 40 - 2 * previousRank : 20 - previousRank;
  if (data.state.killingStreakProgress >= previousInterval) return null;
  const session = restore(data);
  session.state.killingStreakProgress =
    (data.state.killingStreakProgress / previousInterval) *
    session.state.stats['killingStreak.interval'];
  return snapshot(session);
}

function upgradeShootingSave(value: JsonObject): SaveData {
  const abilities = value.abilities as unknown[];
  return upgradeDebuffSave({
    ...value,
    version: 17,
    state: { ...(value.state as JsonObject), killingStreakDecayProgress: 0, aimedFireWaves: [] },
    abilities: [
      ...abilities,
      ...ABILITY_ORDER.slice(abilities.length).map(() => ({ duration: 0, remainingCooldown: 0 })),
    ],
  });
}

function upgradeDebuffSave(value: JsonObject): SaveData {
  return {
    ...value,
    version: 25,
    state: {
      ...(value.state as JsonObject),
      hunterRewardTimer: 0,
      learningShieldTimer: 0,
      fatalShieldTimer: 0,
      learningShieldCooldown: 0,
      exhaustionTimer: 0,
      goldLockTimer: 0,
      healingReductionTimer: 0,
      disorientationTimer: 0,
      stunTimer: 0,
      poisonTimer: 0,
      poisonTickTimer: 0,
      poisonDamage: [],
    },
  } as unknown as SaveData;
}

/** Keep legacy poison stacks and tick rhythm while shortening its remaining duration. */
function upgradeHunterRewardSave(value: JsonObject): SaveData {
  const state = value.state as JsonObject;
  return {
    ...value,
    version: 25,
    state: {
      ...state,
      hunterRewardTimer: 0,
      learningShieldTimer: 0,
      fatalShieldTimer: 0,
      learningShieldCooldown: 0,
      exhaustionTimer: 0,
      disorientationTimer: 0,
      stunTimer: 0,
      poisonTimer: Math.min(
        state.poisonTimer as number,
        poisonDuration(state.level as number, legacyPoisonUnlock),
      ),
    },
  } as unknown as SaveData;
}

function upgradeDisorientationSave(value: JsonObject): SaveData {
  return {
    ...value,
    version: 25,
    state: {
      ...(value.state as JsonObject),
      disorientationTimer: 0,
      stunTimer: 0,
      learningShieldTimer: 0,
      fatalShieldTimer: 0,
      learningShieldCooldown: 0,
      exhaustionTimer: 0,
    },
  } as unknown as SaveData;
}

function migrateLegacy(value: JsonObject): SaveData | null {
  if (
    !['level', 'coins', 'pendingTalentPoints', 'record'].every((key) => integer(value[key])) ||
    !number(value.hp) ||
    !number(value.energy) ||
    (value.level as number) < 1
  )
    return null;
  if (
    !arrayOf(value.talents, (entry) => talent(entry, true)) ||
    (value.inventory !== undefined &&
      !arrayOf(value.inventory, (entry) => typeof entry === 'string'))
  )
    return null;
  const session = new GameSession(value.difficulty as Difficulty);
  session.state.level = value.level as number;
  const talentRefund = session.talents.loadFromSave(
    value.talents as { id: string; rank: number }[],
  );
  session.refreshStats(false);
  const duplicateRefund = session.items.loadFromSave(
    (value.inventory ?? []) as string[],
    session.state.stats.inventorySlots,
  );
  session.refreshStats(false);
  const state = session.state;
  state.level = value.level as number;
  state.coins = (value.coins as number) + duplicateRefund;
  state.hp = Math.min(value.hp, state.maxHp);
  state.energy = Math.min(value.energy, state.maxEnergy);
  state.pendingTalentPoints = (value.pendingTalentPoints as number) + talentRefund;
  state.record = Math.max(value.record as number, state.level);
  state.initialTalentPick = false;
  state.phase = state.pendingTalentPoints > 0 ? 'levelUp' : 'playing';
  state.levelTimer = state.levelTimerMax = state.rules.levelDuration(state.level);
  return snapshot(session);
}
