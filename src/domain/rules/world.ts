import { clamp } from './numbers.js';

export const WORLD = {
  maxLevel: 120,
  lanes: 9,
  fixedStep: 1 / 60,
  maxFrameTime: 0.1,
  hitRadius: 0.05,
  deathDuration: 0.3,
  coinMin: 1,
  coinMax: 5,
  jackpotMultiplier: 3,
  saleFactor: 0.5,
  ninjaJumpMin: 0.1,
  ninjaJumpMax: 0.5,
} as const;

export const PIERCING_STRIKE = {
  unlockLevel: 61,
  chancePerLevel: 0.01,
  damageMultiplier: 2.5,
} as const;

export const BREACH_ATTACK_INTERVAL = 0.25;

export function piercingStrikeChance(level: number): number {
  return clamp((level - PIERCING_STRIKE.unlockLevel + 1) * PIERCING_STRIKE.chancePerLevel, 0, 1);
}
