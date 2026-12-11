import type { ItemConfig, ItemDefinition } from '../domain/itemTypes.js';
import { computeItemPrice } from '../domain/rules/economy.js';
import { PRIMARY_STATS, RAPID_SHOTS_ENERGY_THRESHOLD } from '../domain/rules/stats.js';
export type {
  ItemConfig,
  ItemDefinition,
  ItemRarity,
  StatType,
  AbilityModType,
} from '../domain/itemTypes.js';

const COMMON_ITEMS: readonly ItemConfig[] = [
  {
    id: 'c046',
    name: 'Рунный щит',
    rarity: 'common',
    stats: [{ type: 'armor', value: 300 }],
  },
  {
    id: 'c055',
    name: 'Адамантовый щит',
    rarity: 'common',
    stats: [{ type: 'armor', value: 900 }],
  },
  {
    id: 'c009',
    name: 'Боевая куртка',
    rarity: 'common',
    stats: [{ type: 'endurance', value: 25 }],
  },
  {
    id: 'c009-agility',
    name: 'Наручи охотника',
    rarity: 'common',
    stats: [{ type: 'agility', value: 25 }],
  },
  {
    id: 'c009-intellect',
    name: 'Посох чародея',
    rarity: 'common',
    stats: [{ type: 'intellect', value: 25 }],
  },
  {
    id: 'c015',
    name: 'Стальные наплечники',
    rarity: 'common',
    stats: [{ type: 'endurance', value: 50 }],
  },
  {
    id: 'c015-agility',
    name: 'Перчатки меткости',
    rarity: 'common',
    stats: [{ type: 'agility', value: 50 }],
  },
  {
    id: 'c015-intellect',
    name: 'Гримуар мага',
    rarity: 'common',
    stats: [{ type: 'intellect', value: 50 }],
  },
  {
    id: 'c025',
    name: 'Паучий антидот',
    rarity: 'common',
    stats: [{ type: 'hpRegen', value: 3 }],
  },
  {
    id: 'c030',
    name: 'Концентрированный бальзам',
    rarity: 'common',
    stats: [{ type: 'hpRegen', value: 6 }],
  },
  {
    id: 'c060',
    name: 'Амулет мудреца',
    rarity: 'common',
    stats: [{ type: 'maxEnergy', value: 30 }],
  },
  {
    id: 'c064',
    name: 'Лазуритовая сфера',
    rarity: 'common',
    stats: [{ type: 'maxEnergy', value: 50 }],
  },
  {
    id: 'c068',
    name: 'Стимулятор',
    rarity: 'common',
    stats: [{ type: 'energyRegen', value: 0.5 }],
  },
  {
    id: 'c-regen-flow',
    name: 'Настой ясности',
    rarity: 'common',
    stats: [{ type: 'energyRegen', value: 1 }],
  },
  {
    id: 'c078',
    name: 'Адреналин убийцы',
    rarity: 'common',
    stats: [{ type: 'energyPerKill', value: 1 }],
  },
  {
    id: 'c096',
    name: 'Кошелёк охотника',
    rarity: 'common',
    stats: [{ type: 'coinsPerKill', value: 1 }],
  },
  {
    id: 'c088',
    name: 'Наконечник меткости',
    rarity: 'common',
    stats: [{ type: 'criticalShotChance', value: 0.02 }],
  },
  {
    id: 'c-crit-focus',
    name: 'Прицел охотника',
    rarity: 'common',
    stats: [{ type: 'criticalShotChance', value: 0.03 }],
  },
  {
    id: 'c-block-charm',
    name: 'Оберег отражения',
    rarity: 'common',
    stats: [{ type: 'blockChance', value: 0.02 }],
  },
  {
    id: 'c-block-bracelet',
    name: 'Браслет стража',
    rarity: 'common',
    stats: [{ type: 'blockChance', value: 0.03 }],
  },
];

const RARE_ITEMS: readonly ItemConfig[] = [
  {
    id: 'r009',
    name: 'Зачарованный щит',
    rarity: 'rare',
    stats: [{ type: 'armor', value: 2500 }],
  },
  {
    id: 'r010',
    name: 'Несокрушимый доспех',
    rarity: 'rare',
    stats: [{ type: 'armor', value: 6490 }],
  },
  {
    id: 'r001',
    name: 'Грудная пластина бойца',
    rarity: 'rare',
    stats: [{ type: 'endurance', value: 90 }],
  },
  {
    id: 'r001-agility',
    name: 'Плащ следопыта',
    rarity: 'rare',
    stats: [{ type: 'agility', value: 90 }],
  },
  {
    id: 'r001-intellect',
    name: 'Посох провидца',
    rarity: 'rare',
    stats: [{ type: 'intellect', value: 90 }],
  },
  {
    id: 'r003',
    name: 'Латная куртка',
    rarity: 'rare',
    stats: [{ type: 'endurance', value: 135 }],
  },
  {
    id: 'r003-agility',
    name: 'Сапоги танцующего ветра',
    rarity: 'rare',
    stats: [{ type: 'agility', value: 135 }],
  },
  {
    id: 'r003-intellect',
    name: 'Гримуар тайных знаний',
    rarity: 'rare',
    stats: [{ type: 'intellect', value: 135 }],
  },
  {
    id: 'r005',
    name: 'Ядовитый антидот',
    rarity: 'rare',
    stats: [{ type: 'hpRegen', value: 9 }],
  },
  {
    id: 'r007',
    name: 'Зелье бессмертия',
    rarity: 'rare',
    stats: [{ type: 'hpRegen', value: 14 }],
  },
  {
    id: 'r011',
    name: 'Синий тотем',
    rarity: 'rare',
    stats: [{ type: 'maxEnergy', value: 80 }],
  },
  {
    id: 'r012',
    name: 'Магический топаз',
    rarity: 'rare',
    stats: [{ type: 'maxEnergy', value: 100 }],
  },
  {
    id: 'c076',
    name: 'Двойной стимулятор',
    rarity: 'rare',
    stats: [{ type: 'energyRegen', value: 2 }],
  },
  {
    id: 'r-regen-potion',
    name: 'Эликсир сосредоточения',
    rarity: 'rare',
    stats: [{ type: 'energyRegen', value: 1.5 }],
  },
  {
    id: 'c086',
    name: 'Двойной адреналин',
    rarity: 'rare',
    stats: [{ type: 'energyPerKill', value: 2 }],
  },
  {
    id: 'r-battle-rhythm',
    name: 'Кольцо боевого ритма',
    rarity: 'rare',
    stats: [
      { type: 'energyRegen', value: 1 },
      { type: 'energyPerKill', value: 1 },
    ],
  },
  {
    id: 'r-tide-rune',
    name: 'Руна прилива',
    rarity: 'rare',
    stats: [
      { type: 'energyRegen', value: 1.5 },
      { type: 'energyPerKill', value: 1 },
    ],
  },
  {
    id: 'r018',
    name: 'Серебряный прицел',
    rarity: 'rare',
    stats: [{ type: 'criticalShotChance', value: 0.04 }],
  },
  {
    id: 'r-block-sigil',
    name: 'Печать часового',
    rarity: 'rare',
    stats: [{ type: 'blockChance', value: 0.04 }],
  },
  {
    id: 'r-block-rune',
    name: 'Руна бастиона',
    rarity: 'rare',
    stats: [{ type: 'blockChance', value: 0.05 }],
  },
  {
    id: 'r-block-vest',
    name: 'Жилет дозорного',
    rarity: 'rare',
    stats: [
      { type: 'endurance', value: 25 },
      { type: 'blockChance', value: 0.03 },
    ],
  },
  {
    id: 'r-block-gauntlets',
    name: 'Рукавицы бастиона',
    rarity: 'rare',
    stats: [
      { type: 'endurance', value: 50 },
      { type: 'blockChance', value: 0.05 },
    ],
  },
  {
    id: 'r-coins',
    name: 'Кошелёк наёмника',
    rarity: 'rare',
    stats: [{ type: 'coinsPerKill', value: 2 }],
  },
  {
    id: 'r021',
    name: 'Живая броня',
    rarity: 'rare',
    stats: [
      { type: 'endurance', value: 50 },
      { type: 'hpRegen', value: 5 },
    ],
  },
  {
    id: 'r025',
    name: 'Латы долголетия',
    rarity: 'rare',
    stats: [
      { type: 'endurance', value: 90 },
      { type: 'hpRegen', value: 9 },
    ],
  },
  {
    id: 'r026',
    name: 'Кожаный доспех',
    rarity: 'rare',
    stats: [
      { type: 'endurance', value: 50 },
      { type: 'armor', value: 500 },
    ],
  },
  {
    id: 'r029',
    name: 'Непробиваемые латы',
    rarity: 'rare',
    stats: [
      { type: 'endurance', value: 90 },
      { type: 'armor', value: 2500 },
    ],
  },
  {
    id: 'r039',
    name: 'Трофейный нагрудник',
    rarity: 'rare',
    stats: [
      { type: 'endurance', value: 75 },
      { type: 'coinsPerKill', value: 1 },
    ],
  },
  {
    id: 'r030',
    name: 'Тактический жилет',
    rarity: 'rare',
    stats: [
      { type: 'endurance', value: 90 },
      { type: 'intellect', value: 45 },
    ],
  },
  {
    id: 'r035',
    name: 'Боевая мазь',
    rarity: 'rare',
    stats: [
      { type: 'agility', value: 50 },
      { type: 'energyPerKill', value: 1 },
    ],
  },
  {
    id: 'r036',
    name: 'Кулон убийцы',
    rarity: 'rare',
    stats: [
      { type: 'agility', value: 50 },
      { type: 'energyPerKill', value: 2 },
    ],
  },
  {
    id: 'r037',
    name: 'Оберег стрелка',
    rarity: 'rare',
    stats: [
      { type: 'agility', value: 25 },
      { type: 'criticalShotChance', value: 0.03 },
    ],
  },
  {
    id: 'r038',
    name: 'Талисман меткости',
    rarity: 'rare',
    stats: [
      { type: 'agility', value: 50 },
      { type: 'criticalShotChance', value: 0.05 },
    ],
  },
  {
    id: 'r040',
    name: 'Плащ торговца',
    rarity: 'rare',
    stats: [
      { type: 'agility', value: 75 },
      { type: 'coinsPerKill', value: 1 },
    ],
  },
  {
    id: 'r068',
    name: 'Кольцо берсерка',
    rarity: 'rare',
    stats: [
      { type: 'agility', value: 90 },
      { type: 'endurance', value: 45 },
    ],
  },
  {
    id: 'r033',
    name: 'Зелье чародея',
    rarity: 'rare',
    stats: [
      { type: 'intellect', value: 50 },
      { type: 'energyRegen', value: 1 },
    ],
  },
  {
    id: 'r034',
    name: 'Тоник чародея',
    rarity: 'rare',
    stats: [
      { type: 'intellect', value: 50 },
      { type: 'energyRegen', value: 2 },
    ],
  },
  {
    id: 'r031',
    name: 'Нагрудник мага',
    rarity: 'rare',
    stats: [
      { type: 'intellect', value: 60 },
      { type: 'maxEnergy', value: 40 },
    ],
  },
  {
    id: 'r032',
    name: 'Броня волшебника',
    rarity: 'rare',
    stats: [
      { type: 'intellect', value: 80 },
      { type: 'maxEnergy', value: 70 },
    ],
  },
  {
    id: 'r067',
    name: 'Сапфировый кошелёк',
    rarity: 'rare',
    stats: [
      { type: 'intellect', value: 75 },
      { type: 'coinsPerKill', value: 1 },
    ],
  },
  {
    id: 'r064',
    name: 'Реликвия скорости',
    rarity: 'rare',
    stats: [
      { type: 'intellect', value: 90 },
      { type: 'agility', value: 45 },
    ],
  },
];

const EPIC_ITEMS: readonly ItemConfig[] = [
  {
    id: 'e-shield',
    name: 'Щит бастиона',
    rarity: 'epic',
    stats: [{ type: 'armor', value: 10000 }],
  },
  {
    id: 'e002',
    name: 'Стальная твердыня',
    rarity: 'epic',
    stats: [{ type: 'endurance', value: 210 }],
  },
  {
    id: 'e002-agility',
    name: 'Крылья сокола',
    rarity: 'epic',
    stats: [{ type: 'agility', value: 210 }],
  },
  {
    id: 'e002-intellect',
    name: 'Око вечности',
    rarity: 'epic',
    stats: [{ type: 'intellect', value: 210 }],
  },
  {
    id: 'e003',
    name: 'Живой источник',
    rarity: 'epic',
    stats: [{ type: 'hpRegen', value: 30 }],
  },
  {
    id: 'e005',
    name: 'Средоточие энергии',
    rarity: 'epic',
    stats: [{ type: 'maxEnergy', value: 150 }],
  },
  {
    id: 'r-hunters-zeal',
    name: 'Амулет охотничьего азарта',
    rarity: 'epic',
    stats: [
      { type: 'energyRegen', value: 2 },
      { type: 'energyPerKill', value: 2 },
    ],
  },
  {
    id: 'e008',
    name: 'Око сокола',
    rarity: 'epic',
    stats: [{ type: 'criticalShotChance', value: 0.08 }],
  },
  {
    id: 'e-block-heart',
    name: 'Сердце бастиона',
    rarity: 'epic',
    stats: [{ type: 'blockChance', value: 0.08 }],
  },
  {
    id: 'e-block-warden',
    name: 'Доспех несменного стража',
    rarity: 'epic',
    stats: [
      { type: 'endurance', value: 130 },
      { type: 'blockChance', value: 0.06 },
    ],
  },
  {
    id: 'e-block-medic',
    name: 'Панцирь восстановления',
    rarity: 'epic',
    stats: [
      { type: 'endurance', value: 100 },
      { type: 'blockChance', value: 0.04 },
      { type: 'hpRegen', value: 6 },
    ],
  },
  {
    id: 'e-block-income',
    name: 'Знак хранителя казны',
    rarity: 'epic',
    stats: [
      { type: 'endurance', value: 140 },
      { type: 'blockChance', value: 0.03 },
      { type: 'coinsPerKill', value: 2 },
    ],
  },
  {
    id: 'e009',
    name: 'Доспех воина',
    rarity: 'epic',
    stats: [
      { type: 'endurance', value: 150 },
      { type: 'armor', value: 3000 },
    ],
  },
  {
    id: 'e010',
    name: 'Живая броня воителя',
    rarity: 'epic',
    stats: [
      { type: 'endurance', value: 150 },
      { type: 'hpRegen', value: 15 },
    ],
  },
  {
    id: 'e014',
    name: 'Трофей удачи',
    rarity: 'epic',
    stats: [
      { type: 'endurance', value: 160 },
      { type: 'coinsPerKill', value: 2 },
    ],
  },
  {
    id: 'e016',
    name: 'Доспех тактика',
    rarity: 'epic',
    stats: [
      { type: 'endurance', value: 150 },
      { type: 'agility', value: 90 },
    ],
  },
  {
    id: 'e013',
    name: 'Клинок охотника',
    rarity: 'epic',
    stats: [
      { type: 'agility', value: 150 },
      { type: 'energyPerKill', value: 2 },
    ],
  },
  {
    id: 'e023',
    name: 'Амулет охотника',
    rarity: 'epic',
    stats: [
      { type: 'agility', value: 130 },
      { type: 'criticalShotChance', value: 0.06 },
    ],
  },
  {
    id: 'e022',
    name: 'Кошелёк скорости',
    rarity: 'epic',
    stats: [
      { type: 'agility', value: 160 },
      { type: 'coinsPerKill', value: 2 },
    ],
  },
  {
    id: 'e021',
    name: 'Парный амулет',
    rarity: 'epic',
    stats: [
      { type: 'agility', value: 150 },
      { type: 'intellect', value: 90 },
    ],
  },
  {
    id: 'e018',
    name: 'Реликвия концентрации',
    rarity: 'epic',
    stats: [
      { type: 'intellect', value: 110 },
      { type: 'energyRegen', value: 2.5 },
    ],
  },
  {
    id: 'e011',
    name: 'Тактический жезл',
    rarity: 'epic',
    stats: [
      { type: 'intellect', value: 150 },
      { type: 'maxEnergy', value: 80 },
    ],
  },
  {
    id: 'e019',
    name: 'Посох богатства',
    rarity: 'epic',
    stats: [
      { type: 'intellect', value: 160 },
      { type: 'coinsPerKill', value: 2 },
    ],
  },
  {
    id: 'e012',
    name: 'Реликвия чародея',
    rarity: 'epic',
    stats: [
      { type: 'intellect', value: 150 },
      { type: 'endurance', value: 90 },
    ],
  },
  {
    id: 'e025',
    name: 'Пояс выносливости',
    rarity: 'epic',
    stats: [
      { type: 'endurance', value: 130 },
      { type: 'hpRegen', value: 12 },
      { type: 'armor', value: 2000 },
    ],
  },
  {
    id: 'e031',
    name: 'Доспех богача',
    rarity: 'epic',
    stats: [
      { type: 'endurance', value: 140 },
      { type: 'hpRegen', value: 10 },
      { type: 'coinsPerKill', value: 2 },
    ],
  },
  {
    id: 'e029',
    name: 'Дух победителя',
    rarity: 'epic',
    stats: [
      { type: 'endurance', value: 140 },
      { type: 'agility', value: 70 },
      { type: 'coinsPerKill', value: 2 },
    ],
  },
  {
    id: 'e027',
    name: 'Нагрудник воителя',
    rarity: 'epic',
    stats: [
      { type: 'endurance', value: 140 },
      { type: 'agility', value: 80 },
      { type: 'intellect', value: 40 },
    ],
  },
  {
    id: 'e030',
    name: 'Клинок силы',
    rarity: 'epic',
    stats: [
      { type: 'agility', value: 100 },
      { type: 'energyPerKill', value: 2 },
      { type: 'criticalShotChance', value: 0.04 },
    ],
  },
  {
    id: 'e039',
    name: 'Ожерелье берсерка',
    rarity: 'epic',
    stats: [
      { type: 'agility', value: 130 },
      { type: 'energyPerKill', value: 2 },
      { type: 'coinsPerKill', value: 1 },
    ],
  },
  {
    id: 'e037',
    name: 'Амулет авантюриста',
    rarity: 'epic',
    stats: [
      { type: 'agility', value: 140 },
      { type: 'intellect', value: 70 },
      { type: 'coinsPerKill', value: 2 },
    ],
  },
  {
    id: 'e028',
    name: 'Талисман охотника',
    rarity: 'epic',
    stats: [
      { type: 'agility', value: 140 },
      { type: 'intellect', value: 80 },
      { type: 'endurance', value: 40 },
    ],
  },
  {
    id: 'e026',
    name: 'Реликвия мудрости',
    rarity: 'epic',
    stats: [
      { type: 'intellect', value: 100 },
      { type: 'maxEnergy', value: 80 },
      { type: 'energyRegen', value: 2 },
    ],
  },
  {
    id: 'e036',
    name: 'Мантия казначея',
    rarity: 'epic',
    stats: [
      { type: 'intellect', value: 140 },
      { type: 'maxEnergy', value: 80 },
      { type: 'coinsPerKill', value: 1 },
    ],
  },
  {
    id: 'e034',
    name: 'Кулон стратега',
    rarity: 'epic',
    stats: [
      { type: 'intellect', value: 140 },
      { type: 'endurance', value: 70 },
      { type: 'coinsPerKill', value: 2 },
    ],
  },
  {
    id: 'e035',
    name: 'Доспех мага',
    rarity: 'epic',
    stats: [
      { type: 'intellect', value: 140 },
      { type: 'endurance', value: 80 },
      { type: 'agility', value: 40 },
    ],
  },
];

const LEGENDARY_ITEMS: readonly ItemConfig[] = [
  {
    id: 'e-victors-chalice',
    name: 'Кубок победителя',
    rarity: 'legendary',
    stats: [
      { type: 'energyRegen', value: 2.5 },
      { type: 'energyPerKill', value: 3 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'shoot',
      modType: 'costReduction',
      value: 1,
      description: 'Каждый выстрел лучника расходует на 1 энергии меньше.',
    },
  },
  {
    id: 'e006',
    name: 'Руна потока',
    rarity: 'legendary',
    stats: [{ type: 'energyRegen', value: 4 }],
  },
  {
    id: 'l007',
    name: 'Оберег Залпа',
    rarity: 'legendary',
    stats: [
      { type: 'endurance', value: 200 },
      { type: 'hpRegen', value: 20 },
      { type: 'coinsPerKill', value: 1 },
    ],
    abilityMod: {
      abilityId: 'volley',
      modType: 'effectBoost',
      value: 3,
      description: '«Залп»: +3 дополнительные линии',
    },
  },
  {
    id: 'l010',
    name: 'Щит Ни шагу назад!',
    rarity: 'legendary',
    stats: [
      { type: 'armor', value: 11111 },
      { type: 'endurance', value: 80 },
      { type: 'agility', value: 25 },
      { type: 'intellect', value: 25 },
      { type: 'hpRegen', value: 5 },
      { type: 'blockChance', value: 0.04 },
    ],
    abilityMod: {
      abilityId: 'stand',
      modType: 'cooldownReduction',
      value: 15,
      description: '«Божественный щит»: кулдаун −15 сек',
    },
  },
  {
    id: 'l001',
    name: 'Реликвия Армагеддона',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 200 },
      { type: 'endurance', value: 110 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'armageddon',
      modType: 'cooldownReduction',
      value: 30,
      description: '«Армагеддон»: кулдаун −30 сек',
    },
  },
  {
    id: 'l002',
    name: 'Гримуар Армагеддона',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 200 },
      { type: 'agility', value: 100 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'armageddon',
      modType: 'effectBoost',
      value: 1,
      description: '«Армагеддон»: длительность +1 сек.',
    },
  },
  {
    id: 'l003',
    name: 'Доспех Армагеддона',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 220 },
      { type: 'energyRegen', value: 2 },
    ],
    abilityMod: {
      abilityId: 'armageddon',
      modType: 'costReduction',
      value: 85,
      description: '«Армагеддон»: стоимость −85 энергии',
    },
  },
  {
    id: 'l004',
    name: 'Клинок Вьюги',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 180 },
      { type: 'agility', value: 80 },
      { type: 'maxEnergy', value: 80 },
    ],
    abilityMod: {
      abilityId: 'blizzard',
      modType: 'effectBoost',
      value: 2,
      description: '«Вьюга»: длительность +2 сек',
    },
  },
  {
    id: 'l005',
    name: 'Корона Вьюги',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 180 },
      { type: 'maxEnergy', value: 120 },
      { type: 'energyRegen', value: 1 },
    ],
    abilityMod: {
      abilityId: 'blizzard',
      modType: 'cooldownReduction',
      value: 3,
      description: '«Вьюга»: кулдаун −3 сек',
    },
  },
  {
    id: 'l006',
    name: 'Мантия Вьюги',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 200 },
      { type: 'endurance', value: 120 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'blizzard',
      modType: 'costReduction',
      value: 30,
      description: '«Вьюга»: стоимость −30 энергии',
    },
  },
  {
    id: 'l008',
    name: 'Перчатки Залпа',
    rarity: 'legendary',
    stats: [
      { type: 'agility', value: 200 },
      { type: 'criticalShotChance', value: 0.05 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'volley',
      modType: 'costReduction',
      value: 20,
      description: '«Залп»: стоимость −20 энергии',
    },
  },
  {
    id: 'l009',
    name: 'Тетива Залпа',
    rarity: 'legendary',
    stats: [
      { type: 'agility', value: 240 },
      { type: 'energyPerKill', value: 1 },
    ],
    abilityMod: {
      abilityId: 'volley',
      modType: 'cooldownReduction',
      value: 20,
      kind: 'percent',
      description: '«Залп»: время восстановления −20%',
    },
  },
  {
    id: 'l011',
    name: 'Оберег стойкости',
    rarity: 'legendary',
    stats: [
      { type: 'endurance', value: 200 },
      { type: 'hpRegen', value: 15 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'stand',
      modType: 'effectBoost',
      value: 3,
      description: '«Божественный щит»: длительность +3 сек',
    },
  },
  {
    id: 'l012',
    name: 'Амулет Подготовки',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 200 },
      { type: 'energyRegen', value: 2 },
      { type: 'maxEnergy', value: 80 },
    ],
    abilityMod: {
      abilityId: 'prep',
      modType: 'cooldownReduction',
      value: 8,
      description: '«Подготовка»: кулдаун −8 сек',
    },
  },
  {
    id: 'l013',
    name: 'Кулон Подготовки',
    rarity: 'legendary',
    stats: [
      { type: 'agility', value: 200 },
      { type: 'intellect', value: 100 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'prep',
      modType: 'effectBoost',
      value: 0.5,
      description: '«Подготовка»: количество восстанавливаемой энергии +150',
    },
  },
  {
    id: 'l015',
    name: 'Ледяная корона',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 240 },
      { type: 'maxEnergy', value: 80 },
    ],
    abilityMod: {
      abilityId: 'freeze',
      modType: 'costReduction',
      kind: 'percent',
      value: 100,
      description: '«Заморозка времени» не расходует энергию',
    },
  },
  {
    id: 'l016',
    name: 'Амулет Лечения',
    rarity: 'legendary',
    stats: [
      { type: 'endurance', value: 220 },
      { type: 'hpRegen', value: 12 },
      { type: 'armor', value: 3500 },
    ],
    abilityMod: {
      abilityId: 'heal',
      modType: 'effectBoost',
      value: 650,
      description: '«Лечение»: количество восстанавливаемого HP +650',
    },
  },
  {
    id: 'l017',
    name: 'Оберег Лечения',
    rarity: 'legendary',
    stats: [
      { type: 'endurance', value: 240 },
      { type: 'agility', value: 100 },
      { type: 'intellect', value: 60 },
    ],
    abilityMod: {
      abilityId: 'heal',
      modType: 'cooldownReduction',
      value: 3,
      description: '«Лечение»: кулдаун −3 сек',
    },
  },
  {
    id: 'l018',
    name: 'Кристалл Обновления',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 200 },
      { type: 'agility', value: 100 },
      { type: 'endurance', value: 60 },
    ],
    abilityMod: {
      abilityId: 'recharge',
      modType: 'cooldownReduction',
      value: 60,
      description: '«Обновление»: кулдаун −60 сек',
    },
  },
  {
    id: 'l020',
    name: 'Посох Обновления',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 210 },
      { type: 'energyRegen', value: 2 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'recharge',
      modType: 'costReduction',
      value: 60,
      description: '«Перезарядка»: стоимость −60 энергии',
    },
  },
  {
    id: 'l021',
    name: 'Эгида последней надежды',
    rarity: 'legendary',
    stats: [
      { type: 'endurance', value: 220 },
      { type: 'blockChance', value: 0.06 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'lastHope',
      modType: 'effectBoost',
      value: 2,
      description: '«Блок последней надежды»: длительность +2 сек',
    },
  },
  {
    id: 'l022',
    name: 'Сердце неутомимого',
    rarity: 'legendary',
    stats: [
      { type: 'endurance', value: 210 },
      { type: 'hpRegen', value: 12 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'adrenaline',
      modType: 'cooldownReduction',
      value: 45,
      description: '«Адреналин»: время восстановления −45 сек',
    },
  },
  {
    id: 'l023',
    name: 'Колчан неистового натиска',
    rarity: 'legendary',
    stats: [
      { type: 'endurance', value: 230 },
      { type: 'agility', value: 100 },
      { type: 'coinsPerKill', value: 1 },
    ],
    abilityMod: {
      abilityId: 'adrenaline',
      modType: 'effectBoost',
      value: 35,
      description: '«Адреналин»: +35 бесплатных стрел',
    },
  },
  {
    id: 'l024',
    name: 'Взгляд небесного охотника',
    rarity: 'legendary',
    stats: [
      { type: 'agility', value: 220 },
      { type: 'criticalShotChance', value: 0.03 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'eagleEye',
      modType: 'effectBoost',
      value: 5,
      description: '«Зоркость»: +5 критических стрел',
    },
  },
  {
    id: 'l025',
    name: 'Трофей безупречной охоты',
    rarity: 'legendary',
    stats: [
      { type: 'agility', value: 240 },
      { type: 'energyPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'killingStreak',
      modType: 'effectBoost',
      value: 2,
      description: '«Череда убийств»: максимум эффектов +2',
    },
  },
  {
    id: 'l026',
    name: 'Лук затяжной осады',
    rarity: 'legendary',
    stats: [
      { type: 'agility', value: 200 },
      { type: 'intellect', value: 110 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'aimedFire',
      modType: 'effectBoost',
      value: 2,
      description:
        '«Прицельный огонь»: каждый лучник делает ещё 2 выстрела — на 7-й и 9-й секундах.',
    },
  },
  {
    id: 'l027',
    name: 'Лук тройного удара',
    rarity: 'legendary',
    stats: [
      { type: 'agility', value: 240 },
      { type: 'criticalShotChance', value: 0.1 },
    ],
    abilityMod: {
      abilityId: 'improvedCriticalShot',
      modType: 'effectBoost',
      value: 0.36,
      description: 'Увеличивает шанс тройного критического выстрела на 36%.',
    },
  },
];

const FROZEN_TIME_ORB_SLOW = 0.15;

const MAGIC_LEGENDARY_ITEMS: readonly ItemConfig[] = [
  {
    id: 'l028',
    name: 'Сердце огненной бури',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 220 },
      { type: 'maxEnergy', value: 80 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'fireExplosion',
      modType: 'effectBoost',
      value: 0.25,
      description: 'Повышает вероятность «Огненного взрыва» на 25%.',
      effects: [{ stat: 'fireExplosion.chance', kind: 'flat', value: 0.25 }],
    },
  },
  {
    id: 'l029',
    name: 'Колчан двойной молнии',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 240 },
      { type: 'energyRegen', value: 1 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'lightningArrows',
      modType: 'effectBoost',
      value: 3,
      description: '«Стрелы молний» дают каждому лучнику ещё 3 заряда.',
      effects: [{ stat: 'lightningArrows.charges', kind: 'flat', value: 3 }],
    },
  },
  {
    id: 'l030',
    name: 'Призма блуждающих разрядов',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 230 },
      { type: 'maxEnergy', value: 90 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'lightningArrows',
      modType: 'effectBoost',
      value: 1,
      description:
        'Если на соседних линиях нет целей, цепная молния перескакивает на паука текущей линии.',
      effects: [{ stat: 'lightningArrows.sameLane', kind: 'flat', value: 1 }],
    },
  },
  {
    id: 'l031',
    name: 'Сфера застывшего времени',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 250 },
      { type: 'energyRegen', value: 1 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'permafrost',
      modType: 'effectBoost',
      value: FROZEN_TIME_ORB_SLOW,
      description: `Постоянно замедляет всех пауков на поле на ${FROZEN_TIME_ORB_SLOW * 100}%.`,
      effects: [{ stat: 'globalSpiderSlow', kind: 'flat', value: FROZEN_TIME_ORB_SLOW }],
    },
  },
  {
    id: 'l032',
    name: 'Эгида грозового мага',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 210 },
      { type: 'maxEnergy', value: 100 },
      { type: 'coinsPerKill', value: 2 },
    ],
    abilityMod: {
      abilityId: 'lightningShield',
      modType: 'cooldownReduction',
      value: 30,
      description: 'Сокращает время восстановления «Щита молний» на 30 секунд.',
    },
  },
  {
    id: 'l033',
    name: 'Корона громовержца',
    rarity: 'legendary',
    stats: [
      { type: 'intellect', value: 260 },
      { type: 'maxEnergy', value: 80 },
      { type: 'coinsPerKill', value: 1 },
    ],
    abilityMod: {
      abilityId: 'lightningArrows',
      modType: 'effectBoost',
      value: 5,
      description:
        'Добавляет 5 перескоков цепной молнии и сокращает интервал ответных молний «Щита молний» на 0,5 секунды.',
      effects: [
        { stat: 'lightningArrows.jumps', kind: 'flat', value: 5 },
        { stat: 'lightningShield.procCooldown', kind: 'flat', value: -0.5 },
      ],
    },
  },
];

const HEIRLOOM_ITEMS: readonly ItemConfig[] = [
  ...(
    [
      ['h001', 'Перстень первого дозора', 200, 5],
      ['h002', 'Печать старой крепости', 280, 10],
      ['h003', 'Знамя хранителей рубежа', 350, 15],
      ['h004', 'Часы последнего дозора', 620, 30],
    ] as const
  ).map(([id, name, value, seconds]): ItemConfig => ({
    id,
    name,
    rarity: 'heirloom',
    stats: PRIMARY_STATS.map((type) => ({ type, value })),
    special: {
      description: `Сокращает длительность уровня на ${seconds} с. Складывается с другими сокращениями.`,
      effects: [{ stat: 'levelDuration', kind: 'flat', value: -seconds }],
    },
  })),
  {
    id: 'h005',
    name: 'Щит железного рода',
    rarity: 'heirloom',
    stats: [{ type: 'endurance', value: 875 }],
    special: {
      description: 'Снижает получаемый урон на 10%.',
      effects: [
        { stat: 'incomingDamage', kind: 'percent', value: -10 },
        { stat: 'poison.tickDamage', kind: 'percent', value: -10 },
      ],
    },
  },
  {
    id: 'h006',
    name: 'Сердце древнего исполина',
    rarity: 'heirloom',
    stats: [{ type: 'endurance', value: 1570 }],
    special: {
      description: 'Каждая единица выносливости даёт дополнительно 5 здоровья.',
      effects: [{ stat: 'enduranceBonusHealthPerPoint', kind: 'flat', value: 5 }],
    },
  },
  {
    id: 'h007',
    name: 'Доспех танцующего клинка',
    rarity: 'heirloom',
    stats: [{ type: 'agility', value: 875 }],
    special: {
      description: 'Каждая единица ловкости даёт 75 брони.',
      effects: [{ stat: 'agilityArmorPerPoint', kind: 'flat', value: 75 }],
    },
  },
  {
    id: 'h008',
    name: 'Лук вихря',
    rarity: 'heirloom',
    stats: [{ type: 'agility', value: 1570 }],
    special: {
      description: `Пока у вас больше ${RAPID_SHOTS_ENERGY_THRESHOLD} энергии, обычные выстрелы мгновенно восстанавливаются, а регенерация энергии снижена на 10 в секунду.`,
      effects: [{ stat: 'rapidShotsRegenPenalty', kind: 'flat', value: 10 }],
    },
  },
  {
    id: 'h009',
    name: 'Скипетр дальней грозы',
    rarity: 'heirloom',
    stats: [{ type: 'intellect', value: 875 }],
    special: {
      description:
        'Молнии «Стрел молний» перескакивают между целями на любых линиях. «Стрелы молний» стоят на 500 энергии больше, разряд «Щита молний» — на 40 больше.',
      effects: [
        { stat: 'lightningArrows.allLanes', kind: 'flat', value: 1 },
        { stat: 'lightningArrows.cost', kind: 'flat', value: 500 },
        { stat: 'lightningShield.procCost', kind: 'flat', value: 40 },
      ],
    },
  },
  {
    id: 'h010',
    name: 'Часы возвращения',
    rarity: 'heirloom',
    stats: [{ type: 'intellect', value: 1570 }],
    special: {
      description:
        '«Перезарядка» снимает все стаки дебаффа «Огненного залпа» и полностью восстанавливает энергию.',
      effects: [{ stat: 'recharge.fullRestore', kind: 'flat', value: 1 }],
    },
  },
];

export const ITEM_CATALOG: readonly ItemDefinition[] = [
  ...COMMON_ITEMS,
  ...RARE_ITEMS,
  ...EPIC_ITEMS,
  ...LEGENDARY_ITEMS,
  ...MAGIC_LEGENDARY_ITEMS,
  ...HEIRLOOM_ITEMS,
].map((item) => ({ ...item, price: computeItemPrice(item) }));

export const ITEM_MAP: ReadonlyMap<string, ItemDefinition> = new Map(
  ITEM_CATALOG.map((item) => [item.id, item]),
);
