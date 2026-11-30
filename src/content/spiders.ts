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
}

export const SPIDERS: Readonly<Record<SpiderType, SpiderDefinition>> = {
  normal: { name: 'Обычный', unlockLevel: 1, speedPercent: 0, damagePercent: 0, hits: 1 },
  golden: {
    name: 'Золотой',
    unlockLevel: 40,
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
    unlockLevel: 20,
    chanceKey: 'spiderChanceFast',
    speedPercent: 200,
    damagePercent: -50,
    hits: 1,
  },
  poisonous: {
    name: 'Ядовитый',
    unlockLevel: 8,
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
    unlockLevel: 55,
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
    unlockLevel: 5,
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
    unlockLevel: 15,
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
export const SPECIAL_SPIDER_ORDER: readonly SpiderType[] = [
  'golden',
  'tank',
  'burner',
  'fast',
  'poisonous',
  'cleanser',
  'ninja',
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
