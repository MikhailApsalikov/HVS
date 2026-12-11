import type { AbilityId, Difficulty, DifficultyConfig, GamePhase, SpiderType } from '../types.js';
import type { GameRules } from '../rules/GameRules.js';
import type { ResolvedStats } from '../rules/stats.js';
import {
  ANTI_AFK,
  CRITICAL_HEALTH,
  FIRE_VOLLEY,
  KILLING_STREAK,
  ENTHUSIASM,
  LEARNING_FROM_MISTAKES,
  RAPID_SHOTS_ENERGY_THRESHOLD,
  STATS,
  masochismHealthPerEnergy,
  masochismMinHpFraction,
  tripleArrowStackChance,
} from '../rules/stats.js';
import { ABILITIES, ABILITY_ORDER } from '../../content/abilities.js';
import { STUN_RESISTANCE } from '../../content/debuffs.js';
import { WORLD } from '../rules/world.js';
import { calculate, clamp } from '../rules/numbers.js';
import { Cooldown } from './Cooldown.js';
import { Character } from './Character.js';
import { Spider } from './Spider.js';
import { Arrow, type KillEnergyBudget } from './Arrow.js';
import { activePlayerEffects, type PlayerEffect } from './PlayerEffect.js';

export type ArmageddonPhase = 'none' | 'charging' | 'firing';
export interface AimedFireWave {
  readonly killEnergyBudget?: KillEnergyBudget;
  readonly remaining: number;
  readonly guaranteedCritical: boolean;
}
export interface ChainLightning {
  readonly sourceId: string;
  readonly sourceLane: number;
  readonly sourceY: number;
  readonly targetId: string;
  readonly remaining: number;
  readonly jumps: number;
  readonly delay: number;
  readonly allLanes?: true;
}

export type BreachAttacker = Pick<Spider, 'id' | 'type' | 'originalType' | 'lane' | 'damage'>;
export interface PendingBreachAttack extends BreachAttacker {
  readonly remaining: number;
  readonly attacksLeft: number;
}

export class GameState {
  phase: GamePhase = 'levelUp';
  fatalHit: { readonly spider: SpiderType; readonly damage: number } | null = null;
  rechargeUses = 0;
  level: number;
  levelTimer: number;
  levelTimerMax: number;
  hp: number;
  energy: number;
  coins: number;
  pendingTalentPoints: number;
  record: number;
  initialTalentPick = true;
  freezeActive = false;
  criticalHealthReached = false;
  invulnerableTimer = 0;
  lightningShieldTimer = 0;
  lightningShieldAbsorption = 0;
  lightningShieldProcCooldown = 0;
  lightningShieldPeriodicTimer = 0;
  lightningShieldPeriodicInterval = 0;
  fireVolleyCostTimer = 0;
  fireVolleyCostStacks = 0;
  masochismTimer = 0;
  learningFromMistakesRank = 0;
  learningShieldTimer = 0;
  fatalShieldTimer = 0;
  fatalSaves = 0;
  learningShieldCooldown = 0;
  exhaustionTimer = 0;
  goldLockTimer = 0;
  hunterRewardTimer = 0;
  agileCriticalShotTimer = 0;
  improvedCriticalShotTimer = 0;
  improvedCriticalShotStacks = 0;
  improvedCriticalShotRank = 0;
  healingReductionTimer = 0;
  disorientationTimer = 0;
  stunTimer = 0;
  stunResistanceTimer = 0;
  stunResistanceStacks = 0;
  diseaseTimer = 0;
  curseTimer = 0;
  poisonTimer = 0;
  poisonTickTimer = 0;
  poisonDamage: readonly number[] = [];
  lastHopeTimer = 0;
  prepTimer = 0;
  bestDefenseCooldown = 0;
  adrenalineTimer = 0;
  adrenalineShots = 0;
  eagleEyeTimer = 0;
  eagleEyeShots = 0;
  killingStreakLearned = false;
  enthusiasmRank = 0;
  enthusiasmTimer = 0;
  enthusiasmCharges = 0;
  masochismRank = 0;
  fireExplosionRank = 0;
  private streakStacks = 0;
  killingStreakProgress = 0;
  killingStreakDecayProgress = 0;
  aimedFireWaves: readonly AimedFireWave[] = [];
  lightningCharges = Array.from({ length: WORLD.lanes }, () => 0);
  chainLightning: readonly ChainLightning[] = [];
  pendingBreachAttacks: readonly PendingBreachAttack[] = [];
  antiAfkIdleTimer = 0;
  antiAfkStacks = 0;
  antiAfkRecoveryTimer = 0;
  readonly talentAbilities = new Set<AbilityId>();
  blizzardTimer = 0;
  blizzardSpawnSlowTimer = 0;
  armageddonPhase: ArmageddonPhase = 'none';
  armageddonTimer = 0;
  coinAccumulator = 0;
  spawnAccumulator = 0;
  nextEntityId = 1;
  readonly character = new Character();
  readonly archers = Array.from({ length: WORLD.lanes }, () => new Cooldown());
  readonly abilities = new Map<AbilityId, Cooldown>(
    ABILITY_ORDER.map((id) => [id, new Cooldown()]),
  );
  readonly spiders = new Map<string, Spider>();
  readonly arrows = new Map<string, Arrow>();
  stats: ResolvedStats;

  constructor(
    readonly difficulty: Difficulty,
    readonly config: DifficultyConfig,
    public rules: GameRules,
  ) {
    this.level = this.pendingTalentPoints = this.record = rules.level;
    this.stats = rules.snapshot();
    this.hp = this.maxHp;
    this.energy = this.maxEnergy;
    this.coins = config.startingCoins;
    this.levelTimer = this.levelTimerMax = rules.levelDuration(this.level);
  }
  get maxHp(): number {
    return this.stats.maxHp;
  }
  get isVictory(): boolean {
    return this.level >= WORLD.maxLevel && this.hp > 0;
  }
  get activeEffects(): readonly PlayerEffect[] {
    return activePlayerEffects(this);
  }
  get maxEnergy(): number {
    return this.stats.maxEnergy;
  }
  get isInvulnerable(): boolean {
    return (
      this.fatalShieldTimer > 0 ||
      (this.exhaustionTimer === 0 && (this.invulnerableTimer > 0 || this.learningShieldTimer > 0))
    );
  }
  get isStunned(): boolean {
    return this.stunTimer > 0;
  }
  get levelAfterConfirm(): number {
    return this.initialTalentPick ? this.level : this.level + 1;
  }
  hitSpider(spider: Spider, power: number): number {
    const damage = spider.takeHit(power);
    if (damage > 0 && spider.dying) this.onSpiderDefeated(spider);
    return damage;
  }
  hitSpiderWithMagic(spider: Spider, power: number): number {
    return spider.hasAntimagicShell ? 0 : this.hitSpider(spider, power);
  }
  clearLightningShield(): void {
    this.lightningShieldTimer = 0;
    this.lightningShieldAbsorption = 0;
    this.lightningShieldPeriodicTimer = 0;
  }
  clearFireVolleyCost(): void {
    this.fireVolleyCostTimer = 0;
    this.fireVolleyCostStacks = 0;
  }
  defeatSpiderWithMagic(spider: Spider): void {
    if (spider.dying || spider.hasAntimagicShell) return;
    spider.startDying();
    this.onSpiderDefeated(spider);
  }
  private onSpiderDefeated(spider: Spider): void {
    if (spider.type === 'golden' && !spider.reachedCastle)
      this.agileCriticalShotTimer = this.stats['agileCriticalShot.duration'];
  }
  get stunDurationReductionPercent(): number {
    return this.stunResistanceStacks * STUN_RESISTANCE.durationReductionPerStack;
  }
  get tripleArrowBuffChance(): number {
    return this.improvedCriticalShotStacks * tripleArrowStackChance(this.improvedCriticalShotRank);
  }
  get exhaustionAgilityPenalty(): number {
    return this.exhaustionTimer > 0
      ? this.fatalSaves * LEARNING_FROM_MISTAKES.exhaustionAgilityPerSave
      : 0;
  }
  isAbilityBlockedByStun(id: AbilityId): boolean {
    return (
      this.isStunned && !ABILITIES[id].clearsSpiderDebuffs && !ABILITIES[id].usableWhileStunned
    );
  }
  get blizzardActive(): boolean {
    return this.blizzardTimer > 0;
  }
  get adrenalineActive(): boolean {
    return this.adrenalineTimer > 0 && this.adrenalineShots > 0;
  }
  get rapidShotsActive(): boolean {
    return this.stats.rapidShotsRegenPenalty > 0 && this.energy > RAPID_SHOTS_ENERGY_THRESHOLD;
  }
  get currentShootCooldown(): number {
    return this.rapidShotsActive ? 0 : this.stats.shootCooldown;
  }
  private reducedEnergyRegen(rate: number): number {
    return calculate(
      rate,
      [{ source: 'effect:rapidShots', kind: 'flat', value: -this.stats.rapidShotsRegenPenalty }],
      STATS.energyRegen.policy,
    ).value;
  }
  get currentEnergyRegen(): number {
    const rate = this.prepTimer > 0 ? this.stats['prep.totalEnergyRegen'] : this.stats.energyRegen;
    return this.rapidShotsActive ? this.reducedEnergyRegen(rate) : rate;
  }
  get prepEnergyRegenBonus(): number {
    const base = this.stats.energyRegen;
    const boosted = this.stats['prep.totalEnergyRegen'];
    return this.rapidShotsActive
      ? this.reducedEnergyRegen(boosted) - this.reducedEnergyRegen(base)
      : boosted - base;
  }
  private *energyRegenPeriods(): Generator<readonly [rate: number, duration: number]> {
    // Regeneration must get strictly over the threshold before the penalty applies.
    const threshold = RAPID_SHOTS_ENERGY_THRESHOLD * (1 + Number.EPSILON);
    let untilBuff =
      this.stats.rapidShotsRegenPenalty > 0 && this.maxEnergy >= threshold
        ? Math.max(0, threshold - this.energy)
        : Infinity;
    for (const [rate, duration] of [
      [this.stats['prep.totalEnergyRegen'], this.prepTimer],
      [this.stats.energyRegen, Infinity],
    ]) {
      if (duration === 0) continue;
      const before =
        untilBuff === 0 ? 0 : Math.min(duration, rate > 0 ? untilBuff / rate : Infinity);
      if (before > 0) yield [rate, before];
      if (before < duration) {
        yield [this.reducedEnergyRegen(rate), duration - before];
        untilBuff = 0;
      } else if (Number.isFinite(untilBuff)) untilBuff = Math.max(0, untilBuff - rate * before);
    }
  }
  energyRegeneration(seconds: number): number {
    let gained = 0;
    for (const [rate, duration] of this.energyRegenPeriods()) {
      gained += rate * Math.min(seconds, duration);
      if (seconds <= duration) break;
      seconds -= duration;
    }
    return gained;
  }
  energyRefillTime(): number {
    let missing = this.maxEnergy - this.energy;
    if (missing <= 0) return 0;
    let elapsed = 0;
    for (const [rate, duration] of this.energyRegenPeriods()) {
      if (rate > 0) {
        if (missing / rate <= duration) return elapsed + missing / rate;
        missing -= rate * duration;
      }
      elapsed += duration;
    }
    return Infinity;
  }
  get currentShootCost(): number {
    return this.adrenalineActive
      ? 0
      : this.rules.value('shootCost', undefined, [
          { source: 'effect:killingStreak', kind: 'flat', value: -this.killingStreakStacks },
        ]);
  }
  get killingStreakFull(): boolean {
    return this.killingStreakStacks >= this.killingStreakMaximum;
  }
  get killingStreakStacks(): number {
    return this.streakStacks;
  }
  set killingStreakStacks(value: number) {
    this.streakStacks = clamp(Math.floor(value), 0, KILLING_STREAK.maxStacks);
    if (this.killingStreakFull) this.killingStreakProgress = 0;
    if (this.killingStreakExcess === 0) this.killingStreakDecayProgress = 0;
  }
  get enthusiasmChargeLimit(): number {
    return this.enthusiasmRank >= ENTHUSIASM.unlimitedRank
      ? KILLING_STREAK.maxStacks
      : this.enthusiasmRank;
  }
  resetKillingStreak(): void {
    this.enthusiasmCharges = Math.min(this.killingStreakStacks, this.enthusiasmChargeLimit);
    if (this.enthusiasmCharges > 0) this.enthusiasmTimer = ENTHUSIASM.duration;
    this.killingStreakStacks = 0;
    this.killingStreakProgress = 0;
  }
  consumeEnthusiasmCharge(): boolean {
    if (this.enthusiasmCharges === 0) return false;
    this.enthusiasmCharges -= 1;
    if (this.enthusiasmCharges === 0) this.enthusiasmTimer = 0;
    return true;
  }
  get killingStreakMaximum(): number {
    return this.killingStreakLearned ? this.stats['killingStreak.maxStacks'] : 0;
  }
  get killingStreakExcess(): number {
    return Math.max(0, this.killingStreakStacks - this.killingStreakMaximum);
  }
  get killingStreakDisplayMaximum(): number {
    return Math.max(this.killingStreakMaximum, this.stats['prep.stacks'], this.killingStreakStacks);
  }
  get killingStreakDecayRemaining(): number {
    return this.killingStreakExcess > 0
      ? KILLING_STREAK.decayInterval - this.killingStreakDecayProgress
      : 0;
  }
  get killingStreakDecayFraction(): number {
    return this.killingStreakDecayRemaining / KILLING_STREAK.decayInterval;
  }
  prepareKillingStreak(): void {
    if (this.stats['prep.stacks'] <= this.killingStreakStacks) return;
    this.killingStreakStacks = this.stats['prep.stacks'];
    this.killingStreakDecayProgress = 0;
  }
  tickKillingStreak(dt: number): void {
    if (this.killingStreakExcess > 0) {
      const progress = this.killingStreakDecayProgress + dt;
      const lost = Math.min(
        this.killingStreakExcess,
        Math.floor((progress + 1e-9) / KILLING_STREAK.decayInterval),
      );
      this.killingStreakStacks -= lost;
      this.killingStreakDecayProgress =
        this.killingStreakExcess > 0
          ? Math.max(0, progress - lost * KILLING_STREAK.decayInterval)
          : 0;
    }
    this.advanceKillingStreak(dt);
  }
  get killingStreakRemaining(): number {
    return this.killingStreakFull
      ? 0
      : Math.max(0, this.stats['killingStreak.interval'] - this.killingStreakProgress);
  }
  get killingStreakFraction(): number {
    return this.killingStreakFull
      ? 1
      : this.killingStreakProgress / this.stats['killingStreak.interval'];
  }
  advanceKillingStreak(seconds: number): void {
    if (!this.killingStreakLearned || this.killingStreakFull) return;
    const progress = this.killingStreakProgress + seconds;
    const interval = this.stats['killingStreak.interval'];
    const gained = Math.floor((progress + 1e-9) / interval);
    this.killingStreakStacks = Math.min(
      this.killingStreakMaximum,
      this.killingStreakStacks + gained,
    );
    this.killingStreakProgress = this.killingStreakFull
      ? 0
      : Math.max(0, progress - gained * interval);
  }
  get eagleEyeActive(): boolean {
    return this.eagleEyeTimer > 0 && this.eagleEyeShots > 0;
  }
  get currentCriticalShotChance(): number {
    return this.rules.criticalShotChance(this.eagleEyeActive);
  }
  get currentImprovedCriticalShotChance(): number {
    return this.rules.improvedCriticalShotChance(this.eagleEyeActive);
  }
  abilityActiveTimer(id: AbilityId): number {
    if (id === 'prep') return this.prepTimer;
    if (id === 'lastHope') return this.lastHopeTimer;
    if (id === 'stand') return this.invulnerableTimer;
    if (id === 'adrenaline') return this.adrenalineTimer;
    if (id === 'eagleEye') return this.eagleEyeTimer;
    return 0;
  }
  getAbility(id: AbilityId): Cooldown {
    return this.abilities.get(id === 'fireVolley' ? 'volley' : id)!;
  }
  abilityInSlot(id: AbilityId): AbilityId {
    return id === 'volley' &&
      this.level >= ABILITIES.volley.unlockLevel &&
      this.fireExplosionRank > 0 &&
      this.maxEnergy >= FIRE_VOLLEY.energyCost
      ? 'fireVolley'
      : id;
  }
  isAbilityUnlocked(id: AbilityId): boolean {
    if (id === 'volley' || id === 'fireVolley')
      return this.level >= ABILITIES.volley.unlockLevel && id === this.abilityInSlot('volley');
    return ABILITIES[id].talent
      ? this.talentAbilities.has(id)
      : this.level >= ABILITIES[id].unlockLevel;
  }
  newId(prefix: string): string {
    return `${prefix}-${this.nextEntityId++}`;
  }
  modifyHp(delta: number): void {
    this.hp = clamp(this.hp + delta, 0, this.maxHp);
    if (
      this.phase === 'playing' &&
      delta < 0 &&
      this.hp > 0 &&
      this.hp <= this.maxHp * CRITICAL_HEALTH.triggerFraction
    )
      this.criticalHealthReached = true;
  }
  modifyEnergy(delta: number): void {
    this.energy = clamp(this.energy + delta, 0, this.maxEnergy);
    if (this.rapidShotsActive) for (const archer of this.archers) archer.start(0);
  }
  private energyHealthCost(cost: number, action?: 'shoot' | AbilityId): number {
    if (this.energy >= cost) return 0;
    if (action !== 'shoot' && action !== 'volley' && action !== 'aimedFire') return Infinity;
    const healthPerEnergy = masochismHealthPerEnergy(this.masochismRank);
    return healthPerEnergy > 0 ? (cost - this.energy) * healthPerEnergy : Infinity;
  }
  canSpendEnergy(cost: number, action?: 'shoot' | AbilityId): boolean {
    if (this.energy >= cost) return true;
    // Fractional regeneration must not turn an exact threshold payment into a refusal.
    return (
      this.hp - this.energyHealthCost(cost, action) >=
      this.maxHp * masochismMinHpFraction(this.masochismRank) - 1e-9
    );
  }
  /** Only successful paid player commands count as activity, never enemy energy burns. */
  spendEnergy(cost: number, action?: 'shoot' | AbilityId): boolean {
    if (!this.canSpendEnergy(cost, action)) return false;
    const healthCost = this.energyHealthCost(cost, action);
    if (healthCost > 0)
      this.hp = clamp(
        this.hp - healthCost,
        this.maxHp * masochismMinHpFraction(this.masochismRank),
        this.maxHp,
      );
    this.modifyEnergy(-cost);
    if (cost <= 0) return true;
    this.antiAfkIdleTimer = 0;
    if (this.antiAfkStacks > 0 && this.antiAfkRecoveryTimer === 0)
      this.antiAfkRecoveryTimer = ANTI_AFK.recoveryDuration;
    return true;
  }
  get antiAfkEnabled(): boolean {
    return this.level >= ANTI_AFK.unlockLevel;
  }
  get antiAfkDamagePercent(): number {
    return this.antiAfkEnabled ? this.antiAfkStacks * ANTI_AFK.damagePerStack : 0;
  }
  get antiAfkRecoveryFraction(): number {
    return this.antiAfkRecoveryTimer / ANTI_AFK.recoveryDuration;
  }
  applyRules(rules: GameRules, grantHealthIncrease: boolean): void {
    const oldMaxHp = this.maxHp;
    this.rules = rules;
    this.stats = rules.snapshot();
    if (grantHealthIncrease) this.hp += Math.max(0, this.maxHp - oldMaxHp);
    this.modifyHp(0);
    this.modifyEnergy(0);
  }
}
