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
    [4, ['Заморозка времени', 'поставить игру на паузу за 25 энергии']],
    [5, ['«Золотой»', 'дополнительное золото', '0.5%']],
    [10, ['«Толстый»', '«Быстрый»', 'больше урона за бездействие']],
    [15, ['«Поджигатель»', 'выжжет часть вашей энергии', '1%']],
    [20, ['антимагическим панцирем', 'Сбейте его стрелой']],
    [30, ['Армагеддон', 'Начальная помощь заканчивается', '«Танк»']],
    [40, ['«Сверхбыстрый»', '425%', 'повышается с 2% до 3%']],
    [50, ['«Двухголовый быстрый»', 'атакует 2 раза', '0,25 с']],
    [55, ['«Болезнетворный»', 'Дезориентация']],
    [60, ['«Трехголовый»', 'атакует 3 раза']],
    [61, ['может оглушить']],
    [65, ['«Проклинающий»', 'может сорвать ваши следующие выстрелы']],
    [70, ['перепрыгнуть', 'будут чаще появляться']],
    [75, ['титановым панцирем', '5 обычных попаданий']],
    [76, ['повышается с 2% до 2.2%']],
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

  it.each([3, 74])('shows no changes on level %i', (level) => {
    expect(levelMilestones(prepareLevel(level))).toEqual([]);
  });

  it('shows the old and new base chance for every species gaining a step at the same level', () => {
    const changes = levelMilestones(prepareLevel(35)).map(({ text }) => text);
    expect(changes).toContain('«Толстый паук» — базовый шанс появления повышается с 5% до 6%.');
    expect(changes).toContain('«Паук-поджигатель» — базовый шанс появления повышается с 1% до 2%.');
  });
});
