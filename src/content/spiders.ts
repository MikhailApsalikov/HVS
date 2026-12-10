import type { SpiderType, DifficultyConfig } from '../domain/types.js';

interface SpiderDefinition {
  readonly name: string;
  readonly fullName?: string;
  readonly unlockLevel: number;
  readonly chance?: number;
  readonly chanceKey?: keyof Pick<
    DifficultyConfig,
    | 'spiderChanceGolden'
    | 'spiderChanceMegaFat'
    | 'spiderChanceFat'
    | 'spiderChanceFast'
    | 'spiderChancePoisonous'
    | 'spiderChanceNinja'
    | 'spiderChanceBurner'
    | 'spiderChanceTank'
  >;
  readonly speedPercent: number;
  readonly damagePercent: number;
  readonly hits: number;
  readonly chanceGrowth?: { readonly levels: number; readonly percent: number };
  readonly burnsEnergy?: boolean;
  readonly clearsBuffs?: boolean;
  readonly jumpLevelStep?: number;
  readonly attacksPerBreach?: number;
  readonly noDebuffs?: boolean;
}

const fastSpeedPercent = 200;
export const ICE_VULNERABLE_SPIDERS: ReadonlySet<SpiderType> = new Set([
  'fast',
  'twoHeadedFast',
  'superFast',
  'ninja',
]);

export const SPIDERS: Readonly<Record<SpiderType, SpiderDefinition>> = {
  normal: { name: 'Обычный', unlockLevel: 1, speedPercent: 0, damagePercent: 0, hits: 1 },
  golden: {
    name: 'Золотой',
    unlockLevel: 5,
    chanceKey: 'spiderChanceGolden',
    speedPercent: 0,
    damagePercent: 0,
    hits: 1,
  },
  megaFat: {
    name: 'Мегатолстый',
    unlockLevel: 50,
    chanceKey: 'spiderChanceMegaFat',
    chanceGrowth: { levels: 40, percent: 1 },
    speedPercent: -20,
    damagePercent: 0,
    hits: 3,
  },
  fat: {
    name: 'Толстый',
    unlockLevel: 10,
    chanceKey: 'spiderChanceFat',
    chanceGrowth: { levels: 25, percent: 1 },
    speedPercent: -10,
    damagePercent: 0,
    hits: 2,
  },
  titanium: {
    name: 'С титановым панцирем',
    fullName: 'Паук с титановым панцирем',
    unlockLevel: 75,
    chance: 0.02,
    chanceGrowth: { levels: 1, percent: 0.2 },
    speedPercent: -30,
    damagePercent: 0,
    hits: 5,
  },
  godArmor: {
    name: 'С панцирем богов',
    fullName: 'Паук с панцирем богов',
    unlockLevel: 100,
    chance: 0.01,
    chanceGrowth: { levels: 1, percent: 0.2 },
    speedPercent: -40,
    damagePercent: 0,
    hits: 8,
  },
  fast: {
    name: 'Быстрый',
    unlockLevel: 10,
    chanceKey: 'spiderChanceFast',
    speedPercent: fastSpeedPercent,
    damagePercent: -50,
    hits: 1,
  },
  superFast: {
    name: 'Сверхбыстрый',
    unlockLevel: 40,
    chance: 0.01,
    speedPercent: 325,
    damagePercent: -80,
    hits: 1,
    noDebuffs: true,
  },
  twoHeadedFast: {
    name: 'Двухголовый быстрый',
    fullName: 'Двухголовый быстрый',
    unlockLevel: 50,
    chance: 0.01,
    speedPercent: fastSpeedPercent,
    damagePercent: -80,
    hits: 1,
    attacksPerBreach: 2,
    noDebuffs: true,
  },
  threeHeaded: {
    name: 'Трехголовый',
    unlockLevel: 60,
    chance: 0.01,
    speedPercent: 0,
    damagePercent: 0,
    hits: 1,
    attacksPerBreach: 3,
  },
  antimagic: {
    name: 'С антимагическим панцирем',
    fullName: 'Паук с антимагическим панцирем',
    unlockLevel: 20,
    chance: 0.02,
    chanceGrowth: { levels: 20, percent: 1 },
    speedPercent: 0,
    damagePercent: 0,
    hits: 2,
  },
  poisonous: {
    name: 'Ядовитый',
    unlockLevel: 25,
    chanceKey: 'spiderChancePoisonous',
    chanceGrowth: { levels: 8, percent: 1 },
    speedPercent: 0,
    damagePercent: 0,
    hits: 1,
  },
  cleanser: {
    name: 'Очиститель',
    fullName: 'Паук-очиститель',
    unlockLevel: 45,
    chance: 0.01,
    speedPercent: 0,
    damagePercent: 0,
    hits: 1,
    clearsBuffs: true,
  },
  diseased: {
    name: 'Болезнетворный',
    unlockLevel: 55,
    chance: 0.01,
    speedPercent: -40,
    damagePercent: 30,
    hits: 2,
  },
  cursing: {
    name: 'Проклинающий',
    unlockLevel: 65,
    chance: 0.01,
    speedPercent: -40,
    damagePercent: 30,
    hits: 2,
  },
  ninja: {
    name: 'Ниндзя',
    fullName: 'Паук-ниндзя',
    unlockLevel: 35,
    chanceKey: 'spiderChanceNinja',
    chanceGrowth: { levels: 35, percent: 1 },
    speedPercent: 0,
    damagePercent: 0,
    hits: 1,
    jumpLevelStep: 35,
  },
  burner: {
    name: 'Поджигатель',
    fullName: 'Паук-поджигатель',
    unlockLevel: 15,
    chanceKey: 'spiderChanceBurner',
    chanceGrowth: { levels: 20, percent: 1 },
    speedPercent: 0,
    damagePercent: -50,
    hits: 1,
    burnsEnergy: true,
  },
  tank: {
    name: 'Танк',
    fullName: 'Паук-танк',
    unlockLevel: 30,
    chanceKey: 'spiderChanceTank',
    chanceGrowth: { levels: 15, percent: 1 },
    speedPercent: -40,
    damagePercent: 900,
    hits: 1,
  },
};
export function spiderName(type: SpiderType): string {
  return SPIDERS[type].fullName ?? `${SPIDERS[type].name} паук`;
}
export const SPIDERS_BY_UNLOCK_LEVEL: readonly SpiderType[] = (
  Object.keys(SPIDERS) as SpiderType[]
).sort((left, right) => SPIDERS[left].unlockLevel - SPIDERS[right].unlockLevel);

export const SPECIAL_SPIDER_ORDER: readonly SpiderType[] = [
  'golden',
  'tank',
  'burner',
  'twoHeadedFast',
  'superFast',
  'fast',
  'poisonous',
  'cleanser',
  'ninja',
  'antimagic',
  'threeHeaded',
  'diseased',
  'cursing',
];

export const DURABILITY_SPIDERS = ['normal', 'fat', 'titanium', 'godArmor', 'megaFat'] as const;
export const DURABILITY_SPAWN = {
  growthStartLevel: 70,
  normalEndLevel: 100,
  finalFatToHeavierRatio: 0.4,
} as const;

export function spiderAppearance(type: SpiderType, hits: number): SpiderType {
  if (type === 'antimagic' && hits === SPIDERS.normal.hits) return 'normal';
  if (!(DURABILITY_SPIDERS as readonly SpiderType[]).includes(type)) return type;
  return hits <= SPIDERS.normal.hits
    ? 'normal'
    : hits <= SPIDERS.fat.hits
      ? 'fat'
      : hits <= SPIDERS.megaFat.hits
        ? 'megaFat'
        : hits <= SPIDERS.titanium.hits
          ? 'titanium'
          : 'godArmor';
}
