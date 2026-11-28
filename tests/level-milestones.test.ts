import { describe, expect, it } from 'vitest';
import { ABILITIES } from '../src/content/abilities.js';
import { levelMilestones } from '../src/ui/levelMilestones.js';
import { game } from './helpers.js';

function prepareLevel(level: number) {
  const session = game(level - 1);
  session.state.levelTimer = 0.001;
  session.tick(0.001);
  expect(session.state.phase).toBe('levelUp');
  expect(session.state.levelAfterConfirm).toBe(level);
  return session.state;
}

describe('changes shown before starting a level', () => {
  it.each(Object.values(ABILITIES).filter((ability) => !ability.talent))(
    'announces $name and its shortcut as soon as it opens',
    ({ unlockLevel, name, key }) => {
      expect(levelMilestones(prepareLevel(unlockLevel))).toContain(
        `Открывается «${name}» (${key}).`,
      );
    },
  );

  it.each([
    [10, ['толстый паук', 'Бездействие']],
    [30, ['Армагеддон', 'Начальная помощь']],
    [55, ['болезнетворный паук', 'проклинающий паук', 'Дезориентацию']],
    [61, ['Пробивающий удар']],
    [70, ['перепрыгнуть', 'Повышается шанс']],
    [75, ['становятся прочнее']],
    [100, ['становятся прочнее']],
    [120, ['победой']],
  ] as const)('lists gameplay changes on level %i', (level, messages) => {
    const changes = levelMilestones(prepareLevel(level)).join('\n');
    for (const message of messages) expect(changes).toContain(message);
  });

  it('does not list abilities that only unlock through learning talents', () => {
    const changes = levelMilestones(prepareLevel(60)).join('\n');
    expect(changes).not.toMatch(/Прицельный огонь|Перезарядка|Адреналин/);
  });

  it.each([3, 74, 99])('shows no changes on level %i', (level) => {
    expect(levelMilestones(prepareLevel(level))).toEqual([]);
  });
});
