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
    ({ unlockLevel, name, key, sprite }) => {
      expect(levelMilestones(prepareLevel(unlockLevel))).toContainEqual({
        icon: sprite,
        text: expect.stringContaining('«' + name + '» (' + key + ')'),
      });
    },
  );

  it.each([
    [10, ['толстый паук', 'полную энергию']],
    [30, ['Армагеддон', 'начальной помощи']],
    [55, ['болезнетворный паук', 'проклинающий паук', 'шанс блока']],
    [61, ['могут оглушить']],
    [70, ['перепрыгнуть', 'будут чаще появляться']],
    [75, ['титановым панцирем', '5 обычных выстрелов']],
    [100, ['панцирем богов', 'Обычные пауки перестают появляться']],
    [120, ['побеждаете']],
  ] as const)('lists gameplay changes on level %i', (level, messages) => {
    const changes = levelMilestones(prepareLevel(level))
      .map(({ text }) => text)
      .join('\n');
    for (const message of messages) expect(changes).toContain(message);
  });

  it('does not list abilities that only unlock through learning talents', () => {
    const changes = levelMilestones(prepareLevel(60))
      .map(({ text }) => text)
      .join('\n');
    expect(changes).not.toMatch(/Прицельный огонь|Перезарядка|Адреналин/);
  });

  it.each([3, 74, 99])('shows no changes on level %i', (level) => {
    expect(levelMilestones(prepareLevel(level))).toEqual([]);
  });
});
