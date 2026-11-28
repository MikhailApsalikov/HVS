import { ABILITIES, ABILITY_DISPLAY_ORDER } from '../content/abilities.js';
import { DEBUFFS } from '../content/debuffs.js';
import { SPECIAL_SPIDER_ORDER, SPIDERS, spiderName } from '../content/spiders.js';
import type { GameState } from '../domain/model/GameState.js';
import { ANTI_AFK, INITIAL_ASSISTANCE } from '../domain/rules/stats.js';
import { PIERCING_STRIKE, SPIDER_DURABILITY, WORLD } from '../domain/rules/world.js';

export function levelMilestones(state: Pick<GameState, 'levelAfterConfirm' | 'rules'>): string[] {
  const level = state.levelAfterConfirm;
  if (level === WORLD.maxLevel) return ['Достижение этого уровня завершает партию победой.'];

  const changes = ABILITY_DISPLAY_ORDER.flatMap((id) => {
    const ability = ABILITIES[id];
    return !ability.talent && ability.unlockLevel === level
      ? [`Открывается «${ability.name}» (${ability.key}).`]
      : [];
  });
  const newSpiders = SPECIAL_SPIDER_ORDER.filter(
    (type) =>
      SPIDERS[type].unlockLevel === level && state.rules.spiderTypeProbability(type, level) > 0,
  );
  for (const type of newSpiders)
    changes.push(`Новый противник — ${spiderName(type).toLowerCase()}.`);
  if (level === ANTI_AFK.unlockLevel)
    changes.push('Бездействие с полной энергией усиливает урон пауков.');
  if (level === INITIAL_ASSISTANCE.endLevel)
    changes.push('«Начальная помощь» перестаёт ускорять восстановление здоровья и энергии.');
  if (level === DEBUFFS.disorientation.unlockLevel)
    changes.push('Паук-ниндзя при прорыве может наложить «Дезориентацию».');
  if (level === PIERCING_STRIKE.unlockLevel)
    changes.push('Пауки могут нанести «Пробивающий удар» и оглушить защитника.');
  if (
    level > SPIDERS.ninja.unlockLevel &&
    state.rules.spiderJumpLimit('ninja', level) > state.rules.spiderJumpLimit('ninja', level - 1)
  )
    changes.push('Паук-ниндзя может перепрыгнуть на соседнюю линию ещё один раз.');
  if (SPIDER_DURABILITY.some((tier) => tier.level === level))
    changes.push(
      'Все виды пауков становятся прочнее. Чем меньше паук после попаданий, тем ближе он к гибели.',
    );
  const moreFrequent = SPECIAL_SPIDER_ORDER.filter(
    (type) =>
      SPIDERS[type].unlockLevel < level &&
      state.rules.spiderTypeProbability(type, level) >
        state.rules.spiderTypeProbability(type, level - 1),
  );
  if (moreFrequent.length)
    changes.push(
      `Повышается шанс появления следующих пауков — ${moreFrequent.map((type) => SPIDERS[type].name.toLowerCase()).join(', ')}.`,
    );
  return changes;
}
