import { ABILITIES, ABILITY_DISPLAY_ORDER } from '../content/abilities.js';
import { DEBUFFS } from '../content/debuffs.js';
import { PLAYER_EFFECTS } from '../content/playerEffects.js';
import { DURABILITY_SPAWN, SPECIAL_SPIDER_ORDER, SPIDERS, spiderName } from '../content/spiders.js';
import type { GameState } from '../domain/model/GameState.js';
import { ANTI_AFK, INITIAL_ASSISTANCE } from '../domain/rules/stats.js';
import { PIERCING_STRIKE, WORLD } from '../domain/rules/world.js';
import { SPIDER_SPRITE_MAP } from './spiderSprites.js';

export interface LevelMilestone {
  readonly text: string;
  readonly icon: string;
}

export function levelMilestones(
  state: Pick<GameState, 'levelAfterConfirm' | 'rules'>,
): LevelMilestone[] {
  const level = state.levelAfterConfirm;
  if (level === WORLD.maxLevel)
    return [{ text: `На ${level}-м уровне вы побеждаете.`, icon: 'Castle' }];

  const changes: LevelMilestone[] = [];
  const add = (text: string, icon: string) => changes.push({ text, icon });
  for (const id of ABILITY_DISPLAY_ORDER) {
    const { unlockLevel, unlockHint, sprite, name, key } = ABILITIES[id];
    if (unlockLevel === level && unlockHint) add(`${unlockHint} — «${name}» (${key}).`, sprite);
  }
  for (const type of [...SPECIAL_SPIDER_ORDER, 'fat', 'megaFat', 'titanium', 'godArmor'] as const) {
    if (SPIDERS[type].unlockLevel !== level || state.rules.spiderSpawnShares(level)[type] <= 0)
      continue;
    add(
      `Появится ${spiderName(type).toLowerCase()}. Его можно убить за ${SPIDERS[type].hits} ${SPIDERS[type].hits === 1 ? 'обычный выстрел' : SPIDERS[type].hits < 5 ? 'обычных выстрела' : 'обычных выстрелов'}.`,
      SPIDER_SPRITE_MAP[type],
    );
  }
  if (level === ANTI_AFK.unlockLevel)
    add(
      'Если долго не тратить полную энергию, пауки начнут бить сильнее.',
      PLAYER_EFFECTS.antiAfk.sprite,
    );
  if (level === INITIAL_ASSISTANCE.endLevel)
    add(
      'Здоровье и энергия больше не восстанавливаются быстрее за счёт начальной помощи.',
      PLAYER_EFFECTS.initialAssistance.sprite,
    );
  if (level === DEBUFFS.disorientation.unlockLevel)
    add(
      'Удар ниндзя по замку снижает шанс блока и ослабляет уклонение от ловкости.',
      SPIDER_SPRITE_MAP.ninja,
    );
  if (level === PIERCING_STRIKE.unlockLevel)
    add(
      'Удары пауков иногда наносят повышенный урон и могут оглушить.',
      PLAYER_EFFECTS.stun.sprite,
    );
  if (
    level > SPIDERS.ninja.unlockLevel &&
    state.rules.spiderJumpLimit('ninja', level) > state.rules.spiderJumpLimit('ninja', level - 1)
  )
    add('Паук-ниндзя может ещё один раз перепрыгнуть на соседнюю линию.', SPIDER_SPRITE_MAP.ninja);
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
  const increasingTypes =
    level < DURABILITY_SPAWN.growthStartLevel
      ? ([...SPECIAL_SPIDER_ORDER, 'fat', 'megaFat'] as const)
      : SPECIAL_SPIDER_ORDER;
  for (const type of increasingTypes) {
    if (
      SPIDERS[type].unlockLevel < level &&
      state.rules.spiderTypeProbability(type, level) >
        state.rules.spiderTypeProbability(type, level - 1)
    )
      add(`Чаще будет появляться ${spiderName(type).toLowerCase()}.`, SPIDER_SPRITE_MAP[type]);
  }
  return changes;
}
