import { describe, expect, it } from 'vitest';
import { helpContent, HELP_SECTIONS } from '../src/ui/helpContent.js';
import { ITEM_CATALOG } from '../src/content/items.js';
import { TALENTS } from '../src/content/talents.js';
import { SPIDERS, spiderName } from '../src/content/spiders.js';
import { abilityDescription, escapeHtml } from '../src/ui/presenters.js';
import { SPIDER_SPRITE_MAP, spiderImageUrl } from '../src/ui/spiderSprites.js';
import { ABILITIES } from '../src/content/abilities.js';
import { GameSession } from '../src/domain/GameSession.js';
import { poisonDuration } from '../src/domain/rules/debuffs.js';

describe('first-time player handbook', () => {
  it('renders every reference section with all catalog entries and no unresolved values', () => {
    const help = helpContent();
    for (const [id] of HELP_SECTIONS) expect(help).toContain(`id="help-${id}"`);
    for (const { name } of [...ITEM_CATALOG, ...Object.values(TALENTS)])
      expect(help).toContain(escapeHtml(name));
    expect(help).not.toMatch(/undefined|NaN|\{[\w.]+\}/);
    expect(help).not.toMatch(/п\.\s*п\.|процентн\S* пункт/);
    expect(help).toContain('250%');
    expect(help).toContain('16%');
    expect(help).toContain('распределите первое очко');
    for (const type of Object.keys(SPIDER_SPRITE_MAP) as (keyof typeof SPIDER_SPRITE_MAP)[]) {
      expect(help).toContain(escapeHtml(spiderName(type)));
      expect(spiderImageUrl(type)).toMatch(/^(?:data:image\/svg\+xml,|\/.*\.svg)/);
      expect(help).toContain(`src="${escapeHtml(spiderImageUrl(type))}"`);
    }
    expect(help.match(/class="help__spider"/g)).toHaveLength(Object.keys(SPIDERS).length);
    expect(help).toContain('Очки своей ветки входят в общую сумму');
    expect(help).toContain('Требования к уровню нет');
  });

  it('shows the real unlock conditions and no battle-state warnings in the ability reference', () => {
    const help = helpContent();
    const abilities = help.split('id="help-abilities"')[1].split('id="help-talents"')[0];
    const session = new GameSession('normal', () => 0.5, {
      level: ABILITIES.freeze.unlockLevel - 1,
    });
    expect(session.state.isAbilityUnlocked('freeze')).toBe(false);
    expect(abilities).toContain(`Требуется уровень ${ABILITIES.freeze.unlockLevel}`);
    expect(abilities).toContain('Требуется талант «Божественный щит»');
    expect(abilities).not.toMatch(
      /action-unavailable|Недостаточно энергии|Заморозка открыта сразу/,
    );
  });

  it('lists spiders from the earliest to the latest unlock, including all four new species', () => {
    const spiders = helpContent().split('id="help-spiders"')[1].split('id="help-effects"')[0];
    const names = [...spiders.matchAll(/loading="lazy">([^<]+)<\/summary>/g)].map(
      (match) => match[1],
    );
    expect(names).toEqual([
      'Обычный паук',
      'Золотой паук',
      'Толстый паук',
      'Быстрый паук',
      'Паук-поджигатель',
      'Паук с антимагическим панцирем',
      'Ядовитый паук',
      'Паук-танк',
      'Паук-ниндзя',
      'Сверхбыстрый паук',
      'Паук-очиститель',
      'Мегатолстый паук',
      'Двухголовый быстрый',
      'Болезнетворный паук',
      'Трехголовый паук',
      'Проклинающий паук',
      'Паук с титановым панцирем',
      'Паук с панцирем богов',
    ]);
  });

  it('describes the antimagic shell in the spider entry and omits it from ability descriptions', () => {
    const help = helpContent();
    const abilities = help.split('id="help-abilities"')[1].split('id="help-talents"')[0];
    const spider = help.split('Паук с антимагическим панцирем</summary>')[1].split('</details>')[0];
    expect(abilities).not.toMatch(/панцир/i);
    expect(spider).toContain('Панцирь защищает от магии, включая замедление и обездвиживание.');
    expect(spider).toContain('Если «Армагеддон» всё ещё действует, он сразу его сжигает.');
    expect(spider).toContain('Панцирь гасит молнию, даже если стрела сбивает его.');
    const session = new GameSession('normal', () => 0.5, { level: 60 });
    for (const id of ['blizzard', 'armageddon', 'lightningArrows'] as const)
      expect(abilityDescription(session.state, id)).not.toMatch(/панцир/i);
  });

  it('explains the poison at unlock, inactivity exemptions and critical kill rewards', () => {
    const help = helpContent();
    const poisonLevel = SPIDERS.poisonous.unlockLevel;
    expect(help).toContain(`Яд длится ${poisonDuration(poisonLevel)} с на уровне ${poisonLevel}`);
    expect(help).toContain('во время «Адреналина», «Блока последней надежды» и неуязвимости');
    expect(help).toContain(
      'Выстрел лучника может вернуть энергию за убийство в пределах затрат на этот выстрел.',
    );
  });
});
