import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/domain/GameSession.js';
import { parseSave, restore, snapshot } from '../src/domain/save.js';
import { talentDescription } from '../src/ui/presenters.js';
import type { SpiderType, TalentId } from '../src/domain/types.js';
import { addSpider } from './helpers.js';

function arena(rank = 1, roll = 0.04, additional: { id: TalentId; rank: number }[] = []) {
  const session = new GameSession('normal', () => roll, { level: 60 });
  session.talents.loadFromSave([{ id: 'iceArrows', rank }, ...additional]);
  session.state.character.setModifiers('test:arena', [
    { stat: 'spawnProbability', kind: 'percent', value: -100 },
    { stat: 'shootCost', kind: 'percent', value: -100 },
    { stat: 'shootCooldown', kind: 'percent', value: -100 },
    { stat: 'maxEnergy', kind: 'flat', value: 1000 },
  ]);
  session.refreshStats();
  session.state.phase = 'playing';
  session.state.initialTalentPick = false;
  session.state.energy = session.state.maxEnergy;
  session.state.levelTimer = session.state.levelTimerMax = 1000;
  return session;
}
function impact(session: GameSession, lane = 4, type: SpiderType = 'normal') {
  const hit = addSpider(session, type, lane, 0.95, 0);
  hit.jumpsMade = hit.jumpLimit;
  expect(session.shootLane(lane)).toBe('shot');
  session.tick(0.001);
  return hit;
}

describe('ice arrows through session commands', () => {
  it.each(['easy', 'normal', 'hard'] as const)(
    'requires tier five, 28 magic points and all six blizzard ranks on %s',
    (difficulty) => {
      const session = new GameSession(difficulty, () => 0.999999, { level: 40 });
      expect(session.talents.getTalent('iceArrows')).toMatchObject({
        branch: 'magic',
        tier: 5,
        maxRanks: 5,
        requiredBranchPoints: 28,
        requiredTotalPoints: 40,
      });
      const invested = [
        { id: 'improvedIntellect', rank: 5 },
        { id: 'agility', rank: 5 },
        { id: 'hunterArsenal', rank: 5 },
        { id: 'tireless', rank: 5 },
        { id: 'permafrost', rank: 3 },
        { id: 'blizzardMastery', rank: 5 },
        { id: 'endurance', rank: 7 },
        { id: 'greed', rank: 5 },
      ] as const;
      session.talents.loadFromSave(invested);
      expect(session.upgradeTalent('iceArrows')).toBe(false);
      expect(session.upgradeTalent('blizzardMastery')).toBe(true);
      session.state.level = 1;
      session.state.level = 40;
      session.talents.loadFromSave([
        ...invested.filter(({ id }) => id !== 'permafrost' && id !== 'blizzardMastery'),
        { id: 'rationality', rank: 1 },
        { id: 'blizzardMastery', rank: 6 },
      ]);
      expect(session.talents.branchPoints('magic')).toBe(27);
      expect(session.upgradeTalent('iceArrows')).toBe(false);
      expect(session.upgradeTalent('rationality')).toBe(true);
      for (let rank = 1; rank <= 5; rank++) {
        expect(session.upgradeTalent('iceArrows')).toBe(true);
        expect(session.state.stats['iceArrows.chance']).toBeCloseTo(0.08 * rank);
        expect(session.state.stats['iceArrows.fastChance']).toBeCloseTo(0.2 * rank);
        expect(session.state.rules.explain('iceArrows.chance').modifiers).toHaveLength(1);
      }
      expect(session.upgradeTalent('iceArrows')).toBe(false);
    },
  );

  it.each([1, 2, 3, 4, 5])('uses one chance for all three lanes at rank %s', (rank) => {
    for (const [type, chance, duration] of [
      ['normal', (rank * 8) / 100, 2],
      ['fast', rank / 5, 4],
    ] as const) {
      for (const [roll, freezes] of [
        [chance - 0.000001, true],
        [chance, false],
      ] as const) {
        const session = arena(rank, roll);
        const targets = [3, 4, 5].map((lane) => addSpider(session, 'megaFat', lane, 0.1));
        const far = addSpider(session, 'normal', 2, 0.5);
        expect(impact(session, 4, type).dying).toBe(true);
        expect(targets.map((spider) => spider.rootTimer)).toEqual(
          Array(3).fill(freezes ? duration : 0),
        );
        expect(far.rootTimer).toBe(0);
      }
    }
  });

  it.each(['fast', 'twoHeadedFast', 'superFast', 'ninja'] as const)(
    'uses the higher chance and longer root when the projectile hits a %s spider',
    (type) => {
      const session = arena(1, 0.15);
      const targets = [3, 4, 5].map((lane) => addSpider(session, 'normal', lane, 0.1));
      impact(session, 4, type);
      expect(targets.map((spider) => spider.rootTimer)).toEqual([4, 4, 4]);
    },
  );

  it('makes exactly one random roll for a hit and no extra rolls without the talent', () => {
    let calls = 0;
    const session = new GameSession('normal', () => {
      calls++;
      return 0;
    });
    session.state.phase = 'playing';
    session.talents.loadFromSave([{ id: 'iceArrows', rank: 5 }]);
    session.refreshStats();
    addSpider(session, 'normal', 3, 0.1);
    impact(session);
    expect(calls).toBe(1);
    const noTalent = arena(0, 0);
    const target = addSpider(noTalent, 'normal', 4, 0.1);
    impact(noTalent);
    expect(target.rootTimer).toBe(0);
  });

  it.each([
    'normal',
    'fat',
    'megaFat',
    'fast',
    'golden',
    'poisonous',
    'cleanser',
    'burner',
    'tank',
    'ninja',
  ] as const)('roots live %s spiders without requiring a kill', (type) => {
    const session = arena();
    const target = addSpider(session, type, 4, 0.1, 0, 0.1);
    const struck = impact(session, 4, 'megaFat');
    expect(struck.dying).toBe(false);
    expect(struck.hits).toBe(2);
    expect(struck.rootTimer).toBe(2);
    expect(target.rootTimer).toBe(2);
    const y = target.y;
    session.tick(1.999);
    expect(target.y).toBe(y);
    expect(target.rootTimer).toBeCloseTo(0.001);
    session.tick(0.001);
    expect(target.rootTimer).toBe(0);
    expect(target.y).toBeCloseTo(y, 12);
    session.tick(0.1);
    expect(target.y).toBeCloseTo(y + 0.01);
  });

  it.each([0, 8])('uses actual adjacent lanes without wrapping around edge %s', (lane) => {
    const session = arena(5, 0);
    const neighbor = addSpider(session, 'normal', lane === 0 ? 1 : 7, 0.1);
    const opposite = addSpider(session, 'normal', lane === 0 ? 8 : 0, 0.1);
    const dying = addSpider(session, 'normal', lane, 0.1);
    dying.startDying();
    impact(session, lane);
    expect(neighbor.rootTimer).toBe(2);
    expect(opposite.rootTimer).toBe(0);
    expect(dying.rootTimer).toBe(0);
    const newcomer = addSpider(session, 'normal', lane, 0, 0, 0.1);
    session.tick(0.1);
    expect(newcomer.rootTimer).toBe(0);
    expect(newcomer.y).toBeCloseTo(0.01);
  });

  it.each(['volley', 'aimedFire'] as const)('works with actual %s arrows', (ability) => {
    const session = arena(1, 0, [{ id: 'aimedFire', rank: 1 }]);
    const target = addSpider(session, 'normal', 0, 0.1);
    addSpider(session, 'normal', 0, 0.95);
    expect(session.activateAbility(ability)).toBe('activated');
    if (ability === 'aimedFire') session.tick(1);
    session.tick(0.001);
    expect(target.rootTimer).toBe(2);
  });

  it('works with electric arrows, while chain lightning hits cannot refresh roots', () => {
    const session = arena(1, 0.04, [{ id: 'lightningArrows', rank: 1 }]);
    const same = addSpider(session, 'normal', 4, 0.1);
    const side = addSpider(session, 'megaFat', 5, 0.1);
    session.activateAbility('lightningArrows');
    impact(session);
    expect(same.rootTimer).toBe(2);
    expect(side.rootTimer).toBe(2);
    session.tick(0.65);
    expect(side.hits).toBe(2);
    expect(side.rootTimer).toBeCloseTo(1.35);
    expect(same.rootTimer).toBeCloseTo(1.35);
  });

  it('rolls on every hit of the same critical arrow', () => {
    const session = arena(1, 0.04);
    session.state.character.setModifiers('test:critical', [
      { stat: 'criticalShotChance', kind: 'flat', value: 1 },
    ]);
    session.refreshStats();
    const farther = addSpider(session, 'megaFat', 4, 0.8);
    impact(session);
    session.tick(0.2);
    expect(farther.rootTimer).toBeCloseTo(1.8);
    session.tick(0.251);
    expect(farther.hits).toBe(2);
    expect(farther.rootTimer).toBe(2);
  });

  it('preserves a longer root and refreshes it without stacking while slows expire independently', () => {
    const session = arena(1, 0.04, [{ id: 'permafrost', rank: 5 }]);
    const target = addSpider(session, 'normal', 4, 0.1, 0, 0.1);
    session.activateAbility('blizzard');
    impact(session, 4, 'fast');
    session.tick(1);
    const y = target.y;
    expect(target.rootTimer).toBeCloseTo(3);
    impact(session);
    expect(target.rootTimer).toBeCloseTo(2.999);
    impact(session, 4, 'ninja');
    expect(target.rootTimer).toBe(4);
    session.tick(4.5);
    expect(target.rootTimer).toBe(0);
    expect(target.y).toBeCloseTo(
      y + target.effectiveSpeed(session.state.stats.permafrostSlow) * 0.5,
    );
    expect(target.slowFactor).toBe(1);
  });

  it('prevents ninja lane jumps until the root has expired', () => {
    const session = arena();
    const ninja = addSpider(session, 'ninja', 4, 0.19, 0, 0.05);
    impact(session, 4, 'fast');
    expect(ninja.jumpsMade).toBe(0);
    const lane = ninja.lane;
    session.tick(4);
    expect(ninja.lane).toBe(lane);
    session.tick(0.3);
    expect(ninja.jumpsMade).toBe(0);
    session.tick(0.01);
    expect(ninja.jumpsMade).toBe(1);
    expect(ninja.lane).not.toBe(lane);
  });

  it('pauses the root during time freeze and talent selection', () => {
    const session = arena();
    const target = addSpider(session, 'normal', 4, 0.1, 0, 0.1);
    impact(session);
    session.tick(1);
    session.activateAbility('freeze');
    session.tick(10);
    expect(target.rootTimer).toBe(1);
    session.activateAbility('freeze');
    session.state.levelTimer = 0.5;
    session.tick(0.5);
    expect(session.state.phase).toBe('levelUp');
    const remaining = target.rootTimer;
    session.tick(10);
    expect(target.rootTimer).toBe(remaining);
  });

  it('describes the two impact chances and the Blizzard buff at the current rank', () => {
    const session = arena(5);
    const description = talentDescription('iceArrows', 5, session.state.stats);
    expect(description).toContain('вероятностью 40%');
    expect(description).toContain('шанс составляет 100%');
    expect(description).toContain('в первые 5 с');
    expect(description).toContain('на 2 с');
    expect(description).toContain('длится 4 с');
    expect(description).not.toContain('Действует со стрелами');
    expect(description).not.toContain('{');
  });
});

function blizzardArena(rank: number) {
  const session = arena(rank, 0.999999, [{ id: 'blizzardMastery', rank: 6 }]);
  session.state.character.setModifiers('test:arena', [
    { stat: 'spawnProbability', kind: 'flat', value: 1 },
    { stat: 'spawnInterval', kind: 'flat', value: 0.23 },
    { stat: 'maxEnergy', kind: 'flat', value: 1000 },
  ]);
  session.refreshStats();
  return session;
}

describe('Blizzard with Ice Arrows', () => {
  it.each([0, 1, 2, 3, 4, 5])('grants a dispellable buff for the first %s seconds', (rank) => {
    const session = blizzardArena(rank);
    expect(session.activateAbility('blizzard')).toBe('activated');
    const active = () => session.state.activeEffects.find(({ id }) => id === 'blizzardSpawnSlow');
    if (rank === 0) {
      expect(active()).toBeUndefined();
      session.tick(0.25);
      expect([...session.state.spiders.values()][0].slowTimer).toBe(0);
      return;
    }
    expect(active()).toMatchObject({ remaining: rank, kind: 'buff', removableByCleanser: true });
    session.tick(rank - 0.25);
    expect(active()?.remaining).toBeCloseTo(0.25);
    session.tick(0.25);
    expect(active()).toBeUndefined();
    const spiders = [...session.state.spiders.values()];
    expect(spiders[0].slowTimer).toBeCloseTo(10 - rank);
    expect(spiders.at(-1)?.slowTimer).toBe(0);
  });

  it('stops applying the slow after a cleanser breach and keeps the original shared expiry', () => {
    const session = blizzardArena(5);
    const existing = addSpider(session, 'normal', 4, 0.1, 0, 0.02);
    expect(session.activateAbility('blizzard')).toBe('activated');
    session.tick(0.25);
    const first = [...session.state.spiders.values()].find((spider) => spider !== existing)!;
    const firstY = first.y;
    session.tick(0.25);
    const later = [...session.state.spiders.values()].at(-1)!;
    expect(first.y - firstY).toBeCloseTo(first.speed * 0.36 * 0.25);
    expect(first.slowTimer).toBeCloseTo(9.5);
    expect(later.slowTimer).toBeCloseTo(9.5);

    addSpider(session, 'cleanser', 4, 1, 0);
    session.tick(0.01);
    expect(session.state.activeEffects.some(({ id }) => id === 'blizzardSpawnSlow')).toBe(false);
    const laterY = later.y;
    session.tick(0.24);
    const afterCleanser = [...session.state.spiders.values()].at(-1)!;
    expect(afterCleanser.slowTimer).toBe(0);
    expect(later.y - laterY).toBeCloseTo(later.speed * 0.36 * 0.24);
    expect([existing, first, later].map(({ slowTimer }) => slowTimer)).toEqual([9.25, 9.25, 9.25]);
    expect(session.state.blizzardTimer).toBeCloseTo(9.25);
  });

  it('saves the remaining buff and migrates a version 38 Blizzard without it', () => {
    const session = blizzardArena(3);
    const existing = addSpider(session);
    expect(session.activateAbility('blizzard')).toBe('activated');
    session.tick(0.5);
    const saved = snapshot(session);
    const loaded = restore(parseSave(saved)!, () => 0.999999);
    expect(loaded.state.activeEffects).toContainEqual(
      expect.objectContaining({ id: 'blizzardSpawnSlow', remaining: 2.5 }),
    );
    loaded.tick(0.25);
    expect([...loaded.state.spiders.values()].at(-1)?.slowTimer).toBeCloseTo(9.25);

    const { blizzardSpawnSlowTimer: _timer, ...state } = saved.state;
    const legacy = restore(parseSave({ ...saved, version: 38, state })!, () => 0.999999);
    expect(legacy.state.activeEffects.some(({ id }) => id === 'blizzardSpawnSlow')).toBe(false);
    legacy.tick(0.25);
    expect(legacy.state.spiders.get(existing.id)?.slowTimer).toBeCloseTo(9.25);
    expect([...legacy.state.spiders.values()].at(-1)?.slowTimer).toBe(0);
  });
});

describe('ice arrow save compatibility', () => {
  it('restores a partially elapsed root and its precise movement boundary', () => {
    const session = arena();
    const target = addSpider(session, 'normal', 4, 0.1, 0, 0.1);
    impact(session);
    session.tick(1.75);
    const saved = snapshot(session);
    const parsed = parseSave(JSON.parse(JSON.stringify(saved)));
    expect(parsed).not.toBeNull();
    const loaded = restore(parsed!, () => 0.999999);
    expect(snapshot(loaded)).toEqual(saved);
    const restored = loaded.state.spiders.get(target.id)!;
    loaded.tick(0.25);
    expect(restored.y).toBe(target.y);
    expect(restored.rootTimer).toBe(0);
    loaded.tick(0.1);
    expect(restored.y).toBeCloseTo(target.y + 0.01);
  });

  it('migrates version 26 spiders without granting roots or changing lightning state', () => {
    const session = arena(0, 0.999999, [{ id: 'lightningArrows', rank: 1 }]);
    session.activateAbility('lightningArrows');
    addSpider(session, 'fat', 3, 0.2, 0, 0.1);
    const data = snapshot(session);
    const previous = {
      ...data,
      version: 26,
      abilities: data.abilities.slice(0, 13),
      state: { ...data.state, lightningCharges: data.state.lightningCharges.map(Boolean) },
      talents: data.talents.filter(({ id }) => id !== 'iceArrows'),
      spiders: data.spiders.map(({ rootTimer: _timer, ...spider }) => spider),
    };
    const parsed = parseSave(previous);
    expect(parsed?.version).toBe(40);
    const loaded = restore(parsed!, () => 0.999999);
    expect(loaded.talents.getRank('iceArrows')).toBe(0);
    expect(loaded.state.lightningCharges).toEqual(data.state.lightningCharges);
    const spider = [...loaded.state.spiders.values()][0];
    expect(spider.rootTimer).toBe(0);
    loaded.tick(1);
    expect(spider.y).toBeCloseTo(0.29);
    expect(snapshot(restore(parseSave(snapshot(loaded))!))).toEqual(snapshot(loaded));
  });

  it.each([-1, 4.001, null, '4'])('rejects an invalid saved root timer %s', (rootTimer) => {
    const session = arena();
    addSpider(session);
    const data = snapshot(session);
    expect(
      parseSave({ ...data, spiders: data.spiders.map((spider) => ({ ...spider, rootTimer })) }),
    ).toBeNull();
  });
});
