import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/domain/GameSession.js';
import { parseSave, restore, snapshot } from '../src/domain/save.js';
import {
  abilityDescription,
  attributeDescription,
  talentDescription,
} from '../src/ui/presenters.js';
import { addSpider, game } from './helpers.js';
import { ABILITIES, ABILITY_ORDER } from '../src/content/abilities.js';

describe('magic talent update through session commands', () => {
  it('adds 120 maximum energy for each rank of Efficiency', () => {
    const session = game(30);
    session.state.phase = 'levelUp';
    session.state.pendingTalentPoints = 10;
    const initialEnergy = session.state.maxEnergy;
    for (let rank = 1; rank <= 10; rank++) {
      expect(session.upgradeTalent('agility')).toBe(true);
      expect(session.state.maxEnergy).toBe(initialEnergy + 120 * rank);
      expect(talentDescription('agility', rank, session.state.stats)).toContain(`${120 * rank}`);
    }
  });

  it.each([1, 5, 10])(
    'reduces every ability cooldown by 2 percent per Quick Instinct rank: %s',
    (rank) => {
      for (const id of ABILITY_ORDER) {
        const session = game(60);
        session.talents.loadFromSave([
          { id: 'quickInstinct', rank },
          ...(ABILITIES[id].talent ? [{ id: ABILITIES[id].talent!, rank: 1 }] : []),
        ]);
        session.state.character.setModifiers('test:energy', [
          { stat: 'maxEnergy', kind: 'flat', value: 1000 },
          { stat: 'agility', kind: 'percent', value: -100 },
        ]);
        session.refreshStats();
        session.state.energy = session.state.maxEnergy;
        expect(session.activateAbility(id)).toBe('activated');
        expect(session.state.getAbility(id).duration).toBeCloseTo(
          session.state.config.abilities[id].cooldown *
            (1 - 0.02 * rank) *
            (id === 'volley' || id === 'aimedFire' ? 2 ** (-1 / 1200) : 1),
          1,
        );
      }
      const session = game(60);
      expect(talentDescription('quickInstinct', rank, session.state.stats)).toContain(
        `${2 * rank}%`,
      );
    },
  );

  it.each(['easy', 'normal', 'hard'] as const)(
    'requires tier seven and ten quick instinct ranks for recharge on %s',
    (difficulty) => {
      const session = new GameSession(difficulty);
      session.state.level = 100;
      session.state.phase = 'playing';
      session.refreshStats();
      expect(session.activateAbility('recharge')).toBe('level_locked');
      expect(abilityDescription(session.state, 'recharge')).toContain(
        'Требуется талант «Перезарядка»',
      );
      session.state.phase = 'levelUp';
      session.state.pendingTalentPoints = 100;
      session.talents.loadFromSave([
        { id: 'improvedIntellect', rank: 5 },
        { id: 'agility', rank: 5 },
        { id: 'hunterArsenal', rank: 5 },
        { id: 'tireless', rank: 5 },
        { id: 'blizzardMastery', rank: 6 },
        { id: 'magicArmor', rank: 5 },
        { id: 'improvedPrep', rank: 2 },
        { id: 'quickInstinct', rank: 9 },
        { id: 'endurance', rank: 7 },
        { id: 'improvedEndurance', rank: 5 },
        { id: 'greed', rank: 5 },
      ]);
      expect(session.upgradeTalent('recharge')).toBe(false);
      expect(session.upgradeTalent('quickInstinct')).toBe(true);
      session.state.level = 1;
      expect(session.upgradeTalent('recharge')).toBe(true);
      expect(session.upgradeTalent('recharge')).toBe(false);
      expect(session.talents.getTalent('recharge')).toMatchObject({
        tier: 7,
        branch: 'magic',
        requiredBranchPoints: 42,
        maxRanks: 1,
      });
      session.state.phase = 'playing';
      session.state.energy = session.state.maxEnergy;
      session.state.getAbility('prep').start(10);
      expect(session.activateAbility('recharge')).toBe('activated');
      expect(session.state.getAbility('prep').isReady).toBe(true);
      expect(session.state.getAbility('recharge').remainingCooldown).toBe(96);
    },
  );

  it('keeps preparation available from level twelve without a talent', () => {
    const session = game(11);
    expect(session.activateAbility('prep')).toBe('level_locked');
    session.state.level = 12;
    session.refreshStats();
    session.state.energy = 0;
    expect(session.activateAbility('prep')).toBe('activated');
    expect(session.state.energy).toBe(session.state.maxEnergy);
  });

  it.each(['easy', 'normal', 'hard'] as const)(
    'grants four percent slow per permafrost rank up to rank ten from one source on %s',
    (difficulty) => {
      const session = new GameSession(difficulty);
      session.state.level = 50;
      session.state.pendingTalentPoints = 11;
      session.talents.loadFromSave([
        { id: 'improvedIntellect', rank: 5 },
        { id: 'agility', rank: 5 },
        { id: 'hunterArsenal', rank: 4 },
        { id: 'tireless', rank: 7 },
        { id: 'improvedPrep', rank: 5 },
        { id: 'fireExplosion', rank: 9 },
        { id: 'endurance', rank: 7 },
        { id: 'greed', rank: 5 },
        { id: 'hunterMastery', rank: 3 },
      ]);
      session.refreshStats();
      expect(session.state.stats.intellect).toBe(381);
      for (let rank = 1; rank <= 10; rank++) {
        expect(session.upgradeTalent('permafrost')).toBe(true);
        expect(session.state.stats.permafrostSlow).toBeCloseTo(0.04 * rank);
        expect(session.state.rules.explain('permafrostSlow').modifiers).toHaveLength(1);
      }
      expect(session.upgradeTalent('permafrost')).toBe(false);
      session.state.character.setModifiers('test:intellect', [
        { stat: 'intellect', kind: 'flat', value: 20 },
      ]);
      session.refreshStats();
      expect(session.state.stats.intellect).toBe(406);
      expect(session.state.stats.permafrostSlow).toBe(0.4);
      session.state.character.removeModifiers('test:intellect');
      session.refreshStats();
      expect(session.state.stats.permafrostSlow).toBe(0.4);
    },
  );

  it.each([
    [0, 1, 0.04],
    [19, 1, 0.04],
    [20, 2, 0.08],
    [39, 3, 0.12],
    [40, 4, 0.16],
    [1799, 5, 0.2],
    [100000, 5, 0.2],
    [0, 6, 0.24],
    [19, 7, 0.28],
    [20, 8, 0.32],
    [39, 9, 0.36],
    [40, 10, 0.4],
    [100000, 10, 0.4],
  ])(
    'slows movement by rank regardless of intellect: intellect %s, rank %s',
    (intellect, rank, slow) => {
      const session = game();
      session.talents.loadFromSave([{ id: 'permafrost', rank }]);
      session.state.character.setBase('intellect', intellect);
      session.refreshStats();
      expect(session.state.stats.permafrostSlow).toBe(slow);
      const spider = addSpider(session, 'normal', 0, 0, 0, 0.1);
      session.tick(1);
      expect(spider.y).toBeCloseTo(0.1 * (1 - slow));
      expect(attributeDescription(session.state, 'intellect')).not.toContain('Вечная мерзлота');
      expect(talentDescription('permafrost', rank, session.state.stats)).toContain(
        `Снижает скорость передвижения всех пауков на ${Number((slow * 100).toFixed(4))}%`,
      );
    },
  );

  it.each(['normal', 'fat', 'fast', 'ninja', 'burner', 'tank'] as const)(
    'slows existing and new %s spiders independently of blizzard and recalculates live',
    (type) => {
      const session = game(20);
      const spider = addSpider(session, type, 0, 0, 0, 0.1);
      session.talents.loadFromSave([{ id: 'permafrost', rank: 5 }]);
      session.state.character.setBase('intellect', 164);
      session.refreshStats();
      expect(session.state.stats.intellect).toBe(200);
      session.tick(0.5);
      expect(spider.y).toBeCloseTo(0.04);
      expect(session.activateAbility('blizzard')).toBe('activated');
      const newcomer = addSpider(session, type, 1, 0, 0, 0.1);
      session.tick(0.5);
      expect(spider.y).toBeCloseTo(0.064);
      expect(newcomer.y).toBeCloseTo(0.04);
      session.state.character.setBase('intellect', 364);
      session.refreshStats();
      session.tick(0.5);
      expect(spider.y).toBeCloseTo(0.088);
      expect(newcomer.y).toBeCloseTo(0.08);
      session.tick(4);
      expect(spider.slowFactor).toBe(1);
      expect(spider.y).toBeCloseTo(0.088 + 3 * 0.048 + 0.08);
      session.talents.loadFromSave([]);
      session.refreshStats();
      session.tick(0.5);
      expect(spider.y).toBeCloseTo(0.362);
    },
  );

  it.each([
    [1, 0.44, 0.0336],
    [2, 0.48, 0.0312],
    [3, 0.52, 0.0288],
    [4, 0.56, 0.0264],
    [5, 0.6, 0.024],
    [6, 0.64, 0.0216],
  ])(
    'adds four percentage points of blizzard slow per mastery rank and combines with permafrost: %s',
    (rank, slow, distance) => {
      const session = game(30);
      session.talents.loadFromSave([
        { id: 'blizzardMastery', rank },
        { id: 'permafrost', rank: 10 },
      ]);
      session.refreshStats();
      expect(session.state.stats['blizzard.slow']).toBe(slow);
      expect(session.state.stats['blizzard.duration']).toBe(4 + rank);
      expect(talentDescription('blizzardMastery', rank, session.state.stats)).toContain(
        `Добавляет ${4 * rank}% к замедлению`,
      );
      const spider = addSpider(session, 'normal', 0, 0, 0, 0.1);
      expect(session.activateAbility('blizzard')).toBe('activated');
      expect(spider.slowTimer).toBe(4 + rank);
      session.tick(1);
      expect(spider.y).toBeCloseTo(distance);
    },
  );

  it('caps only permafrost while allowing blizzard to slow further', () => {
    const session = game(20);
    session.talents.loadFromSave([{ id: 'permafrost', rank: 10 }]);
    session.state.character.setBase('intellect', 10000);
    session.refreshStats();
    const spider = addSpider(session, 'normal', 0, 0, 0, 0.1);
    session.activateAbility('blizzard');
    session.tick(1);
    expect(spider.y).toBe(0.036);
    const description = talentDescription('permafrost', 10, session.state.stats);
    expect(description).not.toContain('интеллекта');
    expect(description).toContain('40%');
    expect(talentDescription('recharge', 1, session.state.stats)).toContain(
      'Открывает способность «Перезарядка»',
    );
  });

  it.each([
    [5, 0.08],
    [10, 0.06],
  ])('restores permafrost rank %s and applies its slow to saved spiders', (rank, distance) => {
    const session = game(60);
    session.talents.loadFromSave([
      { id: 'recharge', rank: 1 },
      { id: 'permafrost', rank },
    ]);
    session.refreshStats();
    addSpider(session, 'normal', 0, 0, 0, 0.1);
    const loaded = restore(
      parseSave(JSON.parse(JSON.stringify(snapshot(session))))!,
      () => 0.999999,
    );
    expect(loaded.state.isAbilityUnlocked('recharge')).toBe(true);
    expect(loaded.talents.getRank('permafrost')).toBe(rank);
    loaded.tick(1);
    expect([...loaded.state.spiders.values()][0].y).toBeCloseTo(distance);
  });

  it('loads saves without the new talents without granting recharge or a passive slow', () => {
    const session = game(60);
    const data = snapshot(session);
    const legacy = {
      ...data,
      talents: data.talents.filter(({ id }) => id !== 'recharge' && id !== 'permafrost'),
    };
    const loaded = restore(parseSave(JSON.parse(JSON.stringify(legacy)))!);
    expect(loaded.state.isAbilityUnlocked('prep')).toBe(true);
    expect(loaded.state.isAbilityUnlocked('recharge')).toBe(false);
    expect(loaded.state.stats.permafrostSlow).toBe(0);
  });
});
