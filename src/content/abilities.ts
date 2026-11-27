import type { AbilityId, TalentId } from '../domain/types.js';
import type { StatId } from '../domain/rules/stats.js';
import { AIMED_FIRE, LIGHTNING_SHIELD, RECHARGE_COOLDOWN_PER_USE } from '../domain/rules/stats.js';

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

export const ABILITIES: Readonly<Record<AbilityId, AbilityDefinition>> = {
  freeze: {
    name: 'Заморозка времени',
    key: 'Q',
    sprite: 'AbilityFreeze',
    unlockLevel: 4,
    usableWhileStunned: true,
    description: 'Останавливает время. Повторное нажатие возобновляет игру бесплатно.',
  },
  blizzard: {
    name: 'Вьюга',
    key: 'T',
    sprite: 'AbilityBlizzard',
    unlockLevel: 20,
    description:
      'На {blizzard.duration} с замедляет на {blizzard.slow} пауков, уже находящихся на поле в момент применения.',
    effectStat: 'blizzard.duration',
    effectKind: 'flat',
  },
  prep: {
    name: 'Подготовка',
    key: 'E',
    sprite: 'AbilityPrep',
    unlockLevel: 12,
    description:
      'Восстанавливает {prep.instant} энергии и {prep.overTime} в течение {prep.duration} секунд.',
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
    name: 'Залп',
    key: 'W',
    sprite: 'AbilityVolley',
    unlockLevel: 8,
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
    description:
      'Снимает дебаффы от пауков и штраф за бездействие. Даёт неуязвимость на {stand.duration} с. Во время «Истощения» способность недоступна.',
    effectStat: 'stand.duration',
    effectKind: 'flat',
  },
  armageddon: {
    name: 'Армагеддон',
    key: 'Y',
    sprite: 'AbilityArmageddon',
    unlockLevel: 30,
    description:
      'Через {armageddon.charge} с после применения сжигает всех пауков на поле.\nДействует {armageddon.duration} с и уничтожает также пауков, появляющихся в это время.',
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
      'Сбрасывает перезарядку лучников и даёт {adrenaline.shots} обычных выстрелов без расхода энергии. Сокращает их перезарядку на {adrenaline.shootCooldownReduction}%.\nДействует не более {adrenaline.duration} с или до расходования всех зарядов. Способности вроде «Залпа» заряды не тратят.',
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
      'Даёт {eagleEye.shots} зарядов для обычных выстрелов. Каждая вылетевшая за заряд стрела гарантированно критическая.\nСнимает все дебаффы от пауков.\nДействует не более {eagleEye.duration} с или до расходования всех зарядов. «Залп» и «Прицельный огонь» заряды не тратят.',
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
      'Заряжает всех лучников молнией. Число зарядов на лучника — {lightningArrows.charges}. Очередная выпущенная с линии стрела расходует заряд. При первом попадании такой стрелы молния совершает до {lightningArrows.jumps} дополнительных перескоков, выбирая случайную цель на соседней линии от текущей цели.',
  },
  lightningShield: {
    name: 'Щит молний',
    key: 'G',
    sprite: 'AbilityLightningShield',
    unlockLevel: 30,
    talent: 'lightningShield',
    description: `На {lightningShield.duration} с даёт щит, поглощающий до {lightningShield.absorption} урона. Поглощённый удар всё равно может наложить дебафф. Щит поглощает и урон яда.\nЕсли изучены «Стрелы молний» и у вас больше ${LIGHTNING_SHIELD.energyThreshold} энергии, поглощение урона может выпустить ответную молнию. Она выбирает цель на соседней линии, а при поглощении яда — среди всех живых пауков. Срабатывает не чаще раза в {lightningShield.procCooldown} с. Ответная молния расходует {lightningShield.procCost} энергии, только если найдена цель.`,
  },
};
/** Stable storage order; the HUD has its own order by level, then keyboard position. */
export const ABILITY_ORDER = Object.keys(ABILITIES) as AbilityId[];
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
