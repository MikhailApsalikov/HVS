import type { AbilityId, TalentId } from '../domain/types.js';
import type { StatId } from '../domain/rules/stats.js';
import {
  AIMED_FIRE,
  FIRE_VOLLEY,
  LIGHTNING_SHIELD,
  RECHARGE_COOLDOWN_PER_USE,
  STATS,
} from '../domain/rules/stats.js';

interface AbilityDefinition {
  readonly name: string;
  readonly key: string;
  readonly code?: string;
  readonly sprite: string;
  readonly unlockLevel: number;
  readonly talent?: TalentId;
  readonly clearsSpiderDebuffs?: boolean;
  readonly usableWhileStunned?: boolean;
  readonly description: string;
  readonly effectStat?: StatId;
  readonly effectKind?: 'flat' | 'percent';
}

const VOLLEY_SLOT = { key: 'W', unlockLevel: 8 } as const;

export const ABILITIES: Readonly<Record<AbilityId, AbilityDefinition>> = {
  freeze: {
    name: 'Заморозка времени',
    key: 'Q',
    sprite: 'AbilityFreeze',
    unlockLevel: 4,
    usableWhileStunned: true,
    description: 'Замораживает время.',
  },
  blizzard: {
    name: 'Вьюга',
    key: 'T',
    sprite: 'AbilityBlizzard',
    unlockLevel: 20,
    description: 'На {blizzard.duration} с замедляет на {blizzard.slow} пауков на поле.',
    effectStat: 'blizzard.duration',
    effectKind: 'flat',
  },
  prep: {
    name: 'Подготовка',
    key: 'E',
    sprite: 'AbilityPrep',
    unlockLevel: 12,
    description: `Мгновенно восстанавливает {prep.instant} энергии.\nУвеличивает регенерацию энергии на ${STATS['prep.energyRegen'].base} в секунду на {prep.duration} секунд.`,
    effectStat: 'prep.restore',
    effectKind: 'percent',
  },
  heal: {
    name: 'Лечение',
    key: 'R',
    sprite: 'AbilityHeal',
    unlockLevel: 16,
    description: 'Мгновенно восстанавливает {heal.amount} здоровья.',
    effectStat: 'heal.amount',
    effectKind: 'flat',
  },
  volley: {
    ...VOLLEY_SLOT,
    name: 'Залп',
    sprite: 'AbilityVolley',
    description: 'Выпускает {volley.lanes} обычных стрел из случайных разных линий.',
    effectStat: 'volley.lanes',
    effectKind: 'flat',
  },
  stand: {
    name: 'Божественный щит',
    key: 'I',
    sprite: 'AbilityStand',
    unlockLevel: 30,
    talent: 'divineShield',
    clearsSpiderDebuffs: true,
    description: 'Даёт неуязвимость на {stand.duration} с.',
    effectStat: 'stand.duration',
    effectKind: 'flat',
  },
  armageddon: {
    name: 'Армагеддон',
    key: 'Y',
    sprite: 'AbilityArmageddon',
    unlockLevel: 30,
    description:
      'Через {armageddon.charge} с после применения сжигает пауков на поле.\nДействует {armageddon.duration} с и уничтожает также пауков, появляющихся в это время.',
    effectStat: 'armageddon.duration',
    effectKind: 'flat',
  },
  recharge: {
    name: 'Перезарядка',
    key: '[',
    code: 'BracketLeft',
    sprite: 'AbilityRecharge',
    unlockLevel: 60,
    talent: 'recharge',
    description: `Сбрасывает перезарядку остальных способностей и лучников. Сначала запускает собственную перезарядку, затем увеличивает её на ${RECHARGE_COOLDOWN_PER_USE} с для всех следующих применений до конца игры.`,
  },
  lastHope: {
    name: 'Блок последней надежды',
    key: 'O',
    sprite: 'AbilityLastHope',
    unlockLevel: 20,
    talent: 'lastHope',
    description:
      'На {lastHope.duration} с добавляет {lastHope.blockChance} к шансу блока и повышает итоговую силу блока на {lastHope.blockPowerPercent}%.',
    effectStat: 'lastHope.duration',
    effectKind: 'flat',
  },
  adrenaline: {
    name: 'Адреналин',
    key: ']',
    code: 'BracketRight',
    sprite: 'AbilityAdrenaline',
    unlockLevel: 60,
    talent: 'adrenaline',
    description:
      'Даёт {adrenaline.shots} выстрелов без расхода энергии и без перезарядки.\nДействует не более {adrenaline.duration} с или до расходования всех зарядов.',
    effectStat: 'adrenaline.shots',
    effectKind: 'flat',
  },
  eagleEye: {
    name: 'Зоркость',
    key: 'U',
    sprite: 'AbilityEagleEye',
    unlockLevel: 20,
    talent: 'eagleEye',
    clearsSpiderDebuffs: true,
    description:
      'Следующие {eagleEye.shots} обычных выстрелов гарантированно будут критическими.\nСнимает все дебаффы от пауков.\nДействует не более {eagleEye.duration} с или до расходования всех зарядов.',
    effectStat: 'eagleEye.shots',
    effectKind: 'flat',
  },
  aimedFire: {
    name: 'Прицельный огонь',
    key: 'P',
    sprite: 'AbilityAimedFire',
    unlockLevel: 60,
    talent: 'aimedFire',
    description: `Все лучники стреляют каждые ${AIMED_FIRE.interval} секунды в течение {aimedFire.duration} секунд. Первый выстрел — через ${AIMED_FIRE.firstDelay} секунду.\nПервые стрелы всех лучников гарантированно критические, даже без таланта «Критический выстрел». Последующие используют обычный шанс критического выстрела.`,
    effectStat: 'aimedFire.waves',
    effectKind: 'flat',
  },
  lightningArrows: {
    name: 'Стрелы молний',
    key: 'F',
    sprite: 'AbilityLightningArrows',
    unlockLevel: 10,
    talent: 'lightningArrows',
    description:
      'Заряжает всех лучников молнией. Число зарядов на лучника — {lightningArrows.charges}. Заряд расходует только выпущенная стрела обычного выстрела. При первом попадании такой стрелы молния совершает до {lightningArrows.jumps} дополнительных перескоков.',
  },
  lightningShield: {
    name: 'Щит молний',
    key: 'G',
    sprite: 'AbilityLightningShield',
    unlockLevel: 30,
    talent: 'lightningShield',
    description: `На ${LIGHTNING_SHIELD.duration / 60} минут даёт щит, поглощающий до {lightningShield.absorption} единиц урона.\nЕсли у вас больше ${LIGHTNING_SHIELD.energyThreshold} энергии и изучены «Стрелы молний», поглощение урона может выпустить ответную молнию такой же силы. Она срабатывает не чаще раза в {lightningShield.procCooldown} секунды. Молния расходует {lightningShield.procCost} единиц энергии, только если поразила цель.`,
  },
  fireVolley: {
    ...VOLLEY_SLOT,
    name: 'Огненный залп',
    sprite: 'TalentFireExplosion',
    talent: 'fireExplosion',
    description: `Выпускает по одной огненной стреле на каждой линии. Каждая стрела при попадании вызывает «Огненный взрыв» текущего ранга.\nКаждый стак повышает базовую стоимость следующих залпов на ${FIRE_VOLLEY.costPerStack} энергии. Первый стак держится ${FIRE_VOLLEY.debuffBaseDuration} с, каждый следующий обновляет общий таймер и добавляет к его длительности ${FIRE_VOLLEY.durationPerStack} с. Стаки спадают одновременно.`,
  },
};
export const ABILITY_IDS = Object.keys(ABILITIES) as AbilityId[];
/** Stable order of cooldowns in saves and ability slots bound to keys. */
export const ABILITY_ORDER: readonly AbilityId[] = ABILITY_IDS.filter((id) => id !== 'fireVolley');
export const ABILITY_DISPLAY_ORDER: readonly AbilityId[] = [
  'freeze',
  'volley',
  'lightningArrows',
  'prep',
  'heal',
  'blizzard',
  'armageddon',
  'eagleEye',
  'stand',
  'lastHope',
  'lightningShield',
  'aimedFire',
  'recharge',
  'adrenaline',
];
