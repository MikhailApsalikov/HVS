import type { DifficultyConfig } from '../domain/types.js';
import { SPIDER_DAMAGE, SPIDER_SPAWN, SPIDER_SPEED } from '../domain/rules/stats.js';
import { normalConfig } from './normal.js';

export const hardConfig: DifficultyConfig = {
  ...normalConfig,
  initialAssistanceMultiplier: 0.25,
  armorEffectiveness: 1,
  coinsPerSec: 7,
  startingCoins: 2000,
  spiderSpeedBase: SPIDER_SPEED.hard.base,
  spiderSpeedStep: SPIDER_SPEED.hard.perLevel,
  spiderDamageBase: SPIDER_DAMAGE.base,
  spiderDamageGrowth: SPIDER_DAMAGE.growth.hard,
  spawnP0: SPIDER_SPAWN.hard.base,
  spawnDP: SPIDER_SPAWN.hard.perLevel,
  spawnCurveGrowth: SPIDER_SPAWN.hard.curveGrowth,
};
