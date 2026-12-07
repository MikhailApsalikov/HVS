import { ABILITIES, ABILITY_DISPLAY_ORDER } from '../content/abilities.js';
import { DEBUFFS } from '../content/debuffs.js';
import { PLAYER_EFFECTS } from '../content/playerEffects.js';
import {
  DURABILITY_SPAWN,
  SPIDERS,
  SPIDERS_BY_UNLOCK_LEVEL,
  spiderName,
} from '../content/spiders.js';
import type { GameState } from '../domain/model/GameState.js';
import type { SpiderType } from '../domain/types.js';
import { ANTI_AFK, INITIAL_ASSISTANCE } from '../domain/rules/stats.js';
import { PIERCING_STRIKE, WORLD } from '../domain/rules/world.js';
import { abilityEffectDescription, formatStat } from './presenters.js';
import { breachSeriesDescription } from './spiderPresentation.js';
import { SPIDER_SPRITE_MAP } from './spiderSprites.js';

export interface LevelMilestone {
  readonly text: string;
  readonly icon: string;
}

const hitsToKill = (type: SpiderType) => {
  const { hits } = SPIDERS[type];
  return `Чтобы убить его, нужны ${hits} обычных ${hits < 5 ? 'попадания' : 'попаданий'}.`;
};

const spiderUnlockDescription: Record<Exclude<SpiderType, 'normal'>, string> = {
  golden:
    'За его убийство вы получите дополнительное золото. Если он ударит по замку, ваш пассивный доход уменьшится.',
  fat: hitsToKill('fat'),
  megaFat: hitsToKill('megaFat'),
  titanium: hitsToKill('titanium'),
  godArmor: hitsToKill('godArmor'),
  fast: 'Быстро добирается до замка. Его удар ослабляет восстановление здоровья.',
  twoHeadedFast: `${breachSeriesDescription('twoHeadedFast')} Каждый удар наносит ${100 + SPIDERS.twoHeadedFast.damagePercent}% обычного урона.`,
  superFast: `Движется со скоростью ${100 + SPIDERS.superFast.speedPercent}% от обычной и наносит ${100 + SPIDERS.superFast.damagePercent}% обычного урона.`,
  threeHeaded: `${breachSeriesDescription('threeHeaded')} Каждый удар по силе как у обычного паука.`,
  antimagic: 'Панцирь защищает от магии. Сбейте его стрелой, чтобы превратить паука в обычного.',
  poisonous: 'Если он ударит по замку, яд ослабит броню и будет отнимать здоровье.',
  diseased:
    'Если он ударит по замку, болезнь замедлит восстановление энергии и уменьшит её награды.',
  cursing: 'Если он ударит по замку, проклятие может сорвать ваши следующие выстрелы.',
  cleanser: 'Дойдя до замка, снимает временные усиления, например «Подготовку».',
  ninja: 'Перепрыгивает на соседние линии и может уйти с пути стрелы.',
  burner: 'Если он дойдёт до вас, то выжжет часть вашей энергии.',
  tank: `Движется медленно, но бьёт в ${1 + SPIDERS.tank.damagePercent / 100} раз сильнее обычного паука.`,
};

export function levelMilestones(
  state: Pick<GameState, 'levelAfterConfirm' | 'rules'>,
): LevelMilestone[] {
  const level = state.levelAfterConfirm;
  if (level === WORLD.maxLevel)
    return [{ text: `На ${level}-м уровне вы побеждаете.`, icon: 'Castle' }];

  const changes: LevelMilestone[] = [];
  const add = (text: string, icon: string) => changes.push({ text, icon });
  const chance = (type: SpiderType, at: number) => state.rules.spiderTypeProbability(type, at);
  const percent = (value: number) => formatStat('spiderTypeProbability', value);
  for (const id of ABILITY_DISPLAY_ORDER) {
    const { unlockLevel, talent, sprite, name, key } = ABILITIES[id];
    if (unlockLevel !== level || talent) continue;
    const cost = state.rules.value(`${id}.cost`);
    const effect =
      id === 'freeze'
        ? `Теперь вы можете поставить игру на паузу ${cost > 0 ? `за ${cost} энергии` : 'без затрат энергии'}.`
        : abilityEffectDescription(id, state.rules.snapshot()).replaceAll('\n', ' ');
    add(`Открывается новая способность «${name}» (${key}). ${effect}`, sprite);
  }
  for (const type of SPIDERS_BY_UNLOCK_LEVEL) {
    if (type === 'normal' || SPIDERS[type].unlockLevel !== level || chance(type, level) === 0)
      continue;
    const name =
      type === 'titanium' || type === 'godArmor' || type === 'antimagic'
        ? spiderName(type)
        : SPIDERS[type].name;
    const where =
      type === 'titanium' || type === 'godArmor' ? ' среди прочных и обычных пауков' : '';
    add(
      `Открывается новый паук «${name}». ${spiderUnlockDescription[type]} Базовый шанс появления${where} — ${percent(chance(type, level))}.`,
      SPIDER_SPRITE_MAP[type],
    );
  }
  if (level === ANTI_AFK.unlockLevel)
    add(
      `Пауки начнут наносить больше урона за бездействие. Если на поле есть пауки и ваша энергия остаётся полной ${ANTI_AFK.idleDuration} с, вы начнёте получать на ${ANTI_AFK.damagePerStack}% больше урона. Пока вы бездействуете, каждый прорыв усиливает штраф.`,
      PLAYER_EFFECTS.antiAfk.sprite,
    );
  if (level === INITIAL_ASSISTANCE.endLevel)
    add(
      'Начальная помощь заканчивается. Дополнительное восстановление здоровья и энергии пропадает.',
      PLAYER_EFFECTS.initialAssistance.sprite,
    );
  if (level === DEBUFFS.disorientation.unlockLevel)
    add(
      'У паука-ниндзя появляется «Дезориентация». Если его удар нанесёт урон, вам станет сложнее блокировать атаки и уклоняться за счёт ловкости.',
      SPIDER_SPRITE_MAP.ninja,
    );
  if (level === PIERCING_STRIKE.unlockLevel)
    add(
      `У пауков появляются пробивающие удары. Шанс такого удара — ${percent(PIERCING_STRIKE.chancePerLevel)} и растёт с уровнем. Пробивающий удар наносит в ${PIERCING_STRIKE.damageMultiplier} раза больше урона и может оглушить.`,
      PLAYER_EFFECTS.stun.sprite,
    );
  if (
    level > SPIDERS.ninja.unlockLevel &&
    state.rules.spiderJumpLimit('ninja', level) > state.rules.spiderJumpLimit('ninja', level - 1)
  )
    add(
      `Паук-ниндзя теперь может перепрыгнуть на соседнюю линию до ${state.rules.spiderJumpLimit('ninja', level)} раз за путь к замку.`,
      SPIDER_SPRITE_MAP.ninja,
    );
  if (level === DURABILITY_SPAWN.growthStartLevel)
    add(
      'Толстые и мегатолстые пауки с каждым уровнем будут чаще появляться вместо обычных.',
      SPIDER_SPRITE_MAP.megaFat,
    );
  if (level === DURABILITY_SPAWN.normalEndLevel)
    add(
      'Обычные пауки перестают появляться. Дальше среди прочных пауков становится больше мегатолстых и бронированных.',
      SPIDER_SPRITE_MAP.normal,
    );
  for (const type of SPIDERS_BY_UNLOCK_LEVEL) {
    if (SPIDERS[type].unlockLevel >= level) continue;
    const previous = chance(type, level - 1);
    const current = chance(type, level);
    if (current > previous)
      add(
        `«${spiderName(type)}» — базовый шанс появления повышается с ${percent(previous)} до ${percent(current)}.`,
        SPIDER_SPRITE_MAP[type],
      );
  }
  return changes;
}
