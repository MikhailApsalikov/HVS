import { SPIDERS } from '../../content/spiders.js';
import type { SpiderType } from '../types.js';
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

export const SPIDER_DURABILITY = [
  { level: 75, hits: { 1: 2, 2: 3, 3: 5 } },
  { level: 100, hits: { 1: 3, 2: 6, 3: 10 } },
] as const;

export function spiderDurability(type: SpiderType, level: number): number {
  const base = SPIDERS[type].hits;
  let hits: number = base;
  for (const tier of SPIDER_DURABILITY) {
    if (level < tier.level) break;
    hits = tier.hits[base];
  }
  return hits;
}

export const PIERCING_STRIKE = {
  unlockLevel: 61,
  chancePerLevel: 0.01,
  damageMultiplier: 2.5,
} as const;

export function piercingStrikeChance(level: number): number {
  return clamp((level - PIERCING_STRIKE.unlockLevel + 1) * PIERCING_STRIKE.chancePerLevel, 0, 1);
}
