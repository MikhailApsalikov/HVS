export type Difficulty = 'easy' | 'normal' | 'hard';
export type AbilityId =
  | 'freeze'
  | 'blizzard'
  | 'prep'
  | 'heal'
  | 'volley'
  | 'fireVolley'
  | 'stand'
  | 'armageddon'
  | 'recharge'
  | 'lastHope'
  | 'adrenaline'
  | 'eagleEye'
  | 'aimedFire'
  | 'lightningArrows'
  | 'lightningShield';
export type TalentId =
  | 'endurance'
  | 'spiderArmor'
  | 'tireless'
  | 'agility'
  | 'healBoost'
  | 'hunterMastery'
  | 'piercingReward'
  | 'criticalShot'
  | 'eagleEye'
  | 'improvedCriticalShot'
  | 'agileCriticalShot'
  | 'vampirism'
  | 'masochism'
  | 'learningFromMistakes'
  | 'improvedPrep'
  | 'recharge'
  | 'permafrost'
  | 'lightningArrows'
  | 'lightningShield'
  | 'improvedLightning'
  | 'fireExplosion'
  | 'improvedArmageddon'
  | 'iceArrows'
  | 'volleyMastery'
  | 'titanPreparation'
  | 'aimedFire'
  | 'killingStreak'
  | 'enthusiasm'
  | 'improvedKillingStreak'
  | 'rapidFire'
  | 'dutyBound'
  | 'blizzardMastery'
  | 'hunterReward'
  | 'greed'
  | 'quickInstinct'
  | 'hunterArsenal'
  | 'economy'
  | 'rationality'
  | 'improvedEndurance'
  | 'improvedAgility'
  | 'improvedIntellect'
  | 'magicArmor'
  | 'warriorArmor'
  | 'titanArmor'
  | 'divineShield'
  | 'shieldBlock'
  | 'lastHope'
  | 'improvedLastHope'
  | 'bestDefense'
  | 'willToWin'
  | 'poisonResistance'
  | 'adrenaline'
  | 'marauder';
export type TalentBranch = 'defense' | 'shooting' | 'magic';
export type SpiderType =
  | 'normal'
  | 'golden'
  | 'megaFat'
  | 'fat'
  | 'titanium'
  | 'godArmor'
  | 'fast'
  | 'superFast'
  | 'twoHeadedFast'
  | 'threeHeaded'
  | 'antimagic'
  | 'poisonous'
  | 'diseased'
  | 'cursing'
  | 'cleanser'
  | 'ninja'
  | 'burner'
  | 'tank';
export type GamePhase = 'menu' | 'playing' | 'paused' | 'levelUp' | 'gameOver';

export type AbilityResult =
  'activated' | 'deactivated' | 'on_cooldown' | 'not_enough_energy' | 'level_locked' | 'stunned';

export type ShootResult = 'shot' | 'not_enough_energy' | 'blocked';

export interface AbilityConfig {
  readonly cost: number;
  readonly cooldown: number;
}

export interface TalentConfig {
  readonly maxRanks: number;
  readonly tier: number;
}

export interface DifficultyConfig {
  readonly initialAssistanceMultiplier: number;
  readonly armorEffectiveness: number;
  readonly baseHp: number;
  readonly baseEnergy: number;
  readonly hpRegen: number;
  readonly energyRegen: number;
  readonly coinsPerSec: number;
  readonly startingCoins: number;

  readonly shootCost: number;
  readonly shootCooldown: number;
  readonly arrowTravelTime: number;

  readonly abilities: Readonly<Record<AbilityId, AbilityConfig>>;

  readonly levelTimerBase: number;
  readonly levelTimerStep: number;

  readonly spawnTickInterval: number;
  readonly spawnP0: number;
  readonly spawnDP: number;
  readonly spawnCurveGrowth: number;

  readonly spiderSpeedBase: number;
  readonly spiderSpeedStep: number;
  readonly spiderDamageBase: number;
  readonly spiderDamageGrowth: number;
  readonly spiderVariance: number;

  readonly spiderChanceGolden: number;
  readonly spiderChanceMegaFat: number;
  readonly spiderChanceFat: number;
  readonly spiderChanceFast: number;
  readonly spiderChancePoisonous: number;
  readonly spiderChanceNinja: number;
  readonly spiderChanceBurner: number;
  readonly spiderChanceTank: number;

  readonly talents: Readonly<Record<TalentId, TalentConfig>>;
}
