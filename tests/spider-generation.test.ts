import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/domain/GameSession.js';
import { parseSave, restore, snapshot } from '../src/domain/save.js';
import type { Difficulty, SpiderType } from '../src/domain/types.js';
import { DURABILITY_SPIDERS, SPIDERS } from '../src/content/spiders.js';
import { addSpider, game, previousSpiders } from './helpers.js';

const priority = [
  ['golden', 5],
  ['tank', 30],
  ['burner', 15],
  ['twoHeadedFast', 50],
  ['superFast', 40],
  ['megaFat', 50],
  ['fat', 10],
  ['fast', 10],
  ['poisonous', 25],
  ['cleanser', 45],
  ['ninja', 35],
  ['antimagic', 20],
  ['threeHeaded', 60],
  ['diseased', 55],
  ['cursing', 65],
] as const;

function encounter(level: number, rolls: number[], difficulty: Difficulty = 'normal') {
  const session = new GameSession(difficulty, () => rolls.shift() ?? 0.999999);
  session.upgradeTalent('hunterMastery');
  session.confirmLevelUp();
  session.state.level = level;
  session.refreshStats();
  session.state.levelTimer = session.state.levelTimerMax = session.state.rules.levelDuration(level);
  return session;
}

const specialPriority = priority.filter(([type]) => type !== 'fat' && type !== 'megaFat');
const testRules = game().state.rules;

function speciesRolls(type: SpiderType, level: number, roll: number) {
  const rolls = [0];
  for (const [candidate, unlock] of specialPriority) {
    if (level < unlock) continue;
    if (candidate === type) return [...rolls, roll, 0.5, 0.5, 0.5];
    rolls.push(0.999999);
  }
  const shares = testRules.spiderSpawnShares(level);
  const group = DURABILITY_SPIDERS.reduce((sum, candidate) => sum + shares[candidate], 0);
  if (group > shares.normal) {
    const before = DURABILITY_SPIDERS.slice(
      0,
      DURABILITY_SPIDERS.findIndex((candidate) => candidate === type),
    );
    const offset = before.reduce((sum, candidate) => sum + shares[candidate], 0);
    rolls.push((offset + shares[type] / 2) / group);
  }
  return [...rolls, 0.5, 0.5, 0.5];
}

describe('spider generation through session ticks', () => {
  it.each([74, 75, 99, 100, 119])(
    'spawns eligible spiders at level %i with fixed durability',
    (level) => {
      for (const [type, definition] of Object.entries(SPIDERS)) {
        if (testRules.spiderSpawnShares(level)[type as SpiderType] === 0) continue;
        const session = encounter(level, speciesRolls(type as SpiderType, level, 0));
        session.tick(0.02);
        expect([...session.state.spiders.values()]).toEqual([
          expect.objectContaining({ type, hits: definition.hits }),
        ]);
      }
    },
  );

  it.each([
    ['titanium', 75, ['titanium', 'megaFat', 'fat', 'normal', 'normal'], 0.7],
    [
      'godArmor',
      100,
      ['godArmor', 'godArmor', 'titanium', 'titanium', 'megaFat', 'fat', 'normal', 'normal'],
      0.6,
    ],
  ] as const)(
    'sheds each layer of %s and keeps its speed and damage',
    (type, level, forms, speedFactor) => {
      const session = encounter(level, speciesRolls(type, level, 0));
      session.state.character.setModifiers('test:instantShots', [
        { stat: 'shootCooldown', kind: 'percent', value: -100 },
      ]);
      session.refreshStats();
      session.tick(0.02);
      const spider = [...session.state.spiders.values()][0];
      const ordinary = session.state.rules.spiderStats('normal', level, 0.5, 0.5);
      expect(spider.speed).toBeCloseTo(ordinary.speed * speedFactor, 6);
      spider.y = spider.previousY = 0.95;
      for (const [step, appearance] of forms.entries()) {
        session.state.energy = session.state.maxEnergy;
        expect(session.shootLane(0)).toBe('shot');
        session.tick(0.001);
        expect(spider).toMatchObject({
          originalType: type,
          type: appearance,
          hits: forms.length - step - 1,
          damage: ordinary.damage,
          dying: step === forms.length - 1,
        });
        expect(spider.speed).toBeCloseTo(ordinary.speed * speedFactor, 6);
      }
      session.tick(0.3);
      const events = session.drainEvents();
      expect(events).toContainEqual({
        type: 'spiderKilled',
        spiderId: spider.id,
        spiderType: type,
      });
      expect(events.filter((event) => event.type === 'coinDrop')).toHaveLength(1);
    },
  );

  it.each([74, 99])('leaves wounded spiders at one hit after leveling up from %i', (level) => {
    const session = game(level);
    const spider = addSpider(session, 'fat', 0, 0.95);
    expect(session.shootLane(0)).toBe('shot');
    session.state.levelTimer = 0.001;
    session.tick(0.001);
    expect(session.state.phase).toBe('levelUp');
    const loaded = restore(parseSave(snapshot(session))!, () => 0.999999);
    expect(loaded.upgradeTalent('hunterMastery')).toBe(true);
    expect(loaded.confirmLevelUp()).toBe(true);
    expect(loaded.state.spiders.get(spider.id)).toMatchObject({
      originalType: 'fat',
      type: 'normal',
      hits: 1,
      dying: false,
    });
  });

  it.each([
    [75, 2, 5],
    [100, 5, 10],
  ] as const)(
    'removes v35 reinforcement at level %i while retaining wounds',
    (level, woundedHits, fullHits) => {
      const session = game(level);
      const wounded = addSpider(session, 'diseased');
      const full = addSpider(session, 'megaFat', 1, 0.4, 100, 0.25);
      const dead = addSpider(session, 'golden');
      dead.startDying();
      const previous = {
        ...snapshot(session),
        version: 35,
        spiders: snapshot(session).spiders.map(({ killEnergy: _killEnergy, ...spider }) => ({
          ...spider,
          hits: spider.id === full.id ? fullHits : spider.id === wounded.id ? woundedHits : 1,
        })),
      };
      const migrated = parseSave(previous)!;
      expect(migrated.version).toBe(38);
      const loaded = restore(migrated, () => 0.999999);
      expect(loaded.state.spiders.get(wounded.id)).toMatchObject({ hits: 1, type: 'diseased' });
      expect(loaded.state.spiders.get(full.id)).toMatchObject({
        hits: 3,
        type: 'megaFat',
        speed: 0.2,
      });
      expect(loaded.state.spiders.get(dead.id)).toMatchObject({ hits: 1, dying: true });
      expect(parseSave(snapshot(loaded))).toEqual(migrated);
    },
  );

  it.each([
    [70, [0.8717, 0.1012, 0.027, 0, 0]],
    [75, [0.7095, 0.1727, 0.0978, 0.02, 0]],
    [99, [0.0259, 0.4911, 0.4149, 0.068, 0]],
    [100, [0, 0.4985, 0.4215, 0.07, 0.01]],
    [119, [0, 2 / 7, 5 / 7 - 0.156, 0.108, 0.048]],
  ] as const)(
    'uses the agreed conditional shares at level %i without disturbing special types',
    (level, expected) => {
      const session = encounter(level, []);
      const { rules } = session.state;
      const shares = rules.spiderSpawnShares(level);
      let remaining = 1;
      for (const [type] of priority) {
        const previousShare = remaining * rules.spiderTypeProbability(type, level);
        remaining -= previousShare;
        if (type !== 'fat' && type !== 'megaFat')
          expect(shares[type]).toBeCloseTo(previousShare, 12);
      }
      const group = DURABILITY_SPIDERS.reduce((sum, type) => sum + shares[type], 0);
      const groupTypes = ['normal', 'fat', 'megaFat', 'titanium', 'godArmor'] as const;
      for (const [index, type] of groupTypes.entries())
        expect(shares[type] / group).toBeCloseTo(expected[index], 4);
      let start = 0;
      for (const type of DURABILITY_SPIDERS) {
        const width = shares[type] / group;
        if (width === 0) continue;
        for (const roll of [start + 1e-10, start + width - 1e-10]) {
          const attempt = encounter(level, [
            0,
            ...specialPriority.filter(([, unlock]) => unlock <= level).map(() => 0.999999),
            roll,
            0.5,
            0.5,
            0.5,
          ]);
          attempt.tick(0.02);
          expect([...attempt.state.spiders.values()][0]?.type).toBe(type);
        }
        start += width;
      }
    },
  );

  it.each([
    ['diseased', 55, 0.14208, 597],
    ['cursing', 65, 0.163804, 796],
  ] as const)(
    'spawns %s at level %i with 60 percent speed and 130 percent damage',
    (type, level, speed, damage) => {
      const session = encounter(level, speciesRolls(type, level, 0));
      session.tick(0.02);
      expect([...session.state.spiders.values()][0]).toMatchObject({
        type,
        speed,
        damage,
        hits: 2,
      });
      const failure = encounter(level, speciesRolls(type, level, 0.5));
      failure.tick(0.02);
      expect([...failure.state.spiders.values()][0].type).toBe('normal');
    },
  );

  it.each([
    ['easy', 1, 12],
    ['easy', 25, 90],
    ['easy', 80, 548],
    ['normal', 1, 12],
    ['normal', 25, 131],
    ['normal', 80, 884],
    ['hard', 1, 13],
    ['hard', 25, 181],
    ['hard', 80, 1300],
  ] as const)('spawns quadratic damage on %s at level %i: %i', (difficulty, level, damage) => {
    const session = encounter(level, speciesRolls('normal', level, 0), difficulty);
    session.tick(0.02);
    expect([...session.state.spiders.values()][0]).toMatchObject({ type: 'normal', damage });
  });

  it.each([
    ['easy', 1, 0.0392, 0.056, 0.0728],
    ['easy', 60, 0.13832, 0.1976, 0.25688],
    ['easy', 80, 0.190085573209, 0.27155081887, 0.35301606453],
    ['easy', 100, 0.2569, 0.367, 0.4771],
    ['normal', 1, 0.0448, 0.064, 0.0832],
    ['normal', 60, 0.17696, 0.2528, 0.32864],
    ['normal', 80, 0.245320797949, 0.350458282784, 0.45559576762],
    ['normal', 100, 0.3332, 0.476, 0.6188],
    ['hard', 1, 0.0504, 0.072, 0.0936],
    ['hard', 60, 0.2156, 0.308, 0.4004],
    ['hard', 80, 0.30055602269, 0.429365746699, 0.558175470709],
    ['hard', 100, 0.4095, 0.585, 0.7605],
  ] as const)(
    'applies level speed and variance to every eligible species on %s at level %i',
    (difficulty, level, minimumSpeed, averageSpeed, maximumSpeed) => {
      for (const type of Object.keys(SPIDERS) as SpiderType[]) {
        if (testRules.spiderSpawnShares(level)[type] === 0) continue;
        for (const [roll, speed] of [
          [0, minimumSpeed],
          [0.5, averageSpeed],
          [1, maximumSpeed],
        ] as const) {
          const rolls = speciesRolls(type, level, 0);
          rolls[rolls.length - 3] = roll;
          const session = encounter(level, rolls, difficulty);
          session.tick(0.02);
          expect(session.state.spiders.size).toBe(1);
          const spider = [...session.state.spiders.values()][0];
          const speciesMultiplier = 1 + SPIDERS[type].speedPercent / 100;
          expect(spider.type).toBe(type);
          expect(spider.speed).toBeCloseTo(speed * speciesMultiplier, 6);
          const before = spider.y;
          session.tick(0.1);
          expect(spider.y - before).toBeCloseTo(speed * speciesMultiplier * 0.1, 6);
        }
      }
    },
  );

  it('keeps existing speed and damage through level-up and reload while new spawns accelerate', () => {
    const session = encounter(60, speciesRolls('golden', 60, 0));
    session.tick(0.02);
    const [first] = [...session.state.spiders.values()];
    session.state.levelTimer = 0.001;
    session.tick(0.001);
    expect(session.upgradeTalent('hunterMastery')).toBe(true);
    expect(session.confirmLevelUp()).toBe(true);
    expect(session.state.level).toBe(61);
    const nextRolls = speciesRolls('golden', 61, 0);
    const loaded = restore(parseSave(snapshot(session))!, () => nextRolls.shift() ?? 0.999999);
    loaded.tick(0.02);
    expect([...loaded.state.spiders.values()]).toMatchObject([
      { id: first.id, type: 'golden', speed: 0.2528, damage: 533 },
      { type: 'golden', speed: 0.256376, damage: 548 },
    ]);
  });

  it.each([
    ['normal', 0, 273],
    ['normal', 1, 508],
    ['fat', 0.5, 391],
    ['megaFat', 0.5, 391],
    ['golden', 0.5, 391],
    ['poisonous', 0.5, 391],
    ['ninja', 0.5, 391],
    ['fast', 0, 137],
    ['burner', 1, 254],
    ['tank', 1, 5078],
  ] as const)('keeps species and variance modifiers for %s with roll %s', (type, roll, damage) => {
    const rolls = speciesRolls(type, 50, 0);
    rolls[rolls.length - 2] = roll;
    const session = encounter(50, rolls);
    session.tick(0.02);
    expect([...session.state.spiders.values()][0]).toMatchObject({ type, damage });
  });

  it.each(specialPriority)('checks %s before selecting a common or armored spider', (type) => {
    const session = encounter(
      100,
      speciesRolls(type, 100, 0).map((roll) => (roll === 0.5 ? 0 : roll)),
    );
    session.tick(0.02);
    expect([...session.state.spiders.values()][0].type).toBe(type);
  });

  it.each([
    ['golden', 5, 0.005],
    ['golden', 40, 0.005],
    ['diseased', 55, 0.01],
    ['diseased', 56, 0.01],
    ['diseased', 119, 0.01],
    ['cursing', 65, 0.01],
    ['cursing', 66, 0.01],
    ['cursing', 119, 0.01],
    ['golden', 50, 0.005],
    ['golden', 500, 0.005],
    ['megaFat', 50, 0.01],
    ['megaFat', 89, 0.01],
    ['megaFat', 90, 0.02],
    ['megaFat', 129, 0.02],
    ['megaFat', 130, 0.03],
    ['tank', 30, 0.02],
    ['tank', 44, 0.02],
    ['tank', 45, 0.03],
    ['tank', 60, 0.04],
    ['burner', 15, 0.01],
    ['burner', 34, 0.01],
    ['burner', 35, 0.02],
    ['burner', 55, 0.03],
    ['fat', 10, 0.05],
    ['fat', 34, 0.05],
    ['fat', 35, 0.06],
    ['fat', 60, 0.07],
    ['fast', 10, 0.07],
    ['fast', 70, 0.07],
    ['fast', 140, 0.07],
    ['poisonous', 25, 0.01],
    ['poisonous', 32, 0.01],
    ['poisonous', 33, 0.02],
    ['poisonous', 40, 0.02],
    ['poisonous', 41, 0.03],
    ['cleanser', 45, 0.01],
    ['cleanser', 100, 0.01],
    ['cleanser', 500, 0.01],
    ['ninja', 35, 0.02],
    ['ninja', 69, 0.02],
    ['ninja', 70, 0.03],
    ['ninja', 105, 0.04],
    ['antimagic', 20, 0.02],
    ['antimagic', 39, 0.02],
    ['antimagic', 40, 0.03],
    ['antimagic', 60, 0.04],
    ['superFast', 40, 0.01],
    ['superFast', 119, 0.01],
    ['twoHeadedFast', 50, 0.01],
    ['twoHeadedFast', 119, 0.01],
    ['threeHeaded', 60, 0.01],
    ['threeHeaded', 119, 0.01],
  ] as const)('%s at level %i uses chance %s', (type, level, probability) => {
    expect(testRules.spiderTypeProbability(type, level)).toBe(probability);
  });

  it.each(priority)('does not select %s before level %i', (type, unlock) => {
    const session = encounter(unlock - 1, [0, 0, 0, 0, 0, 0]);
    session.tick(0.02);
    expect([...session.state.spiders.values()].some((spider) => spider.type === type)).toBe(false);
    expect(session.state.rules.spiderTypeProbability(type, unlock - 1)).toBe(0);
    expect(session.state.rules.spiderTypeProbability('normal', unlock)).toBe(0);
  });

  it.each(priority)('can select %s as soon as level %i starts', (type, level) => {
    const session = encounter(level, speciesRolls(type, level, 0));
    session.tick(0.02);
    expect([...session.state.spiders.values()].map((spider) => spider.type)).toEqual([type]);
  });

  it('caps a growing species chance at 100 percent', () => {
    const session = encounter(1500, [0, 0.999999, 0.999999, 0.5, 0.5, 0.5]);
    session.tick(0.02);
    expect([...session.state.spiders.values()][0].type).toBe('tank');
    expect(session.state.rules.spiderTypeProbability('tank', 1500)).toBe(1);
  });

  it.each([
    ['easy', 1, 0.000495],
    ['easy', 40, 0.001194],
    ['easy', 60, 0.002273],
    ['easy', 80, 0.003488],
    ['easy', 100, 0.004833],
    ['normal', 1, 0.000463],
    ['normal', 39, 0.0015],
    ['normal', 40, 0.001526],
    ['normal', 41, 0.001557],
    ['normal', 60, 0.00299],
    ['normal', 80, 0.004832],
    ['normal', 100, 0.007028],
    ['hard', 1, 0.000484],
    ['hard', 40, 0.001892],
    ['hard', 60, 0.003757],
    ['hard', 80, 0.006255],
    ['hard', 100, 0.009362],
  ] as const)(
    'uses the curved spawn probability on %s at level %i: %s',
    (difficulty, level, probability) => {
      const spawned = encounter(level, [probability - 0.000001], difficulty);
      spawned.tick(0.01);
      expect(spawned.state.spiders.size).toBe(0);
      spawned.tick(0.01);
      expect(spawned.state.spiders.size).toBe(1);
      const empty = encounter(level, [probability], difficulty);
      empty.tick(0.02);
      expect(empty.state.spiders.size).toBe(0);
    },
  );

  it('still checks all nine lanes independently, including occupied lanes', () => {
    const session = encounter(1, Array(72).fill(0));
    session.tick(0.04);
    expect(session.state.spiders.size).toBe(18);
    for (let lane = 0; lane < 9; lane++)
      expect(
        [...session.state.spiders.values()].filter((spider) => spider.lane === lane),
      ).toHaveLength(2);
  });
});

describe('burner damage and energy', () => {
  it.each([
    ['easy', 15, 24, 120],
    ['normal', 25, 66, 140],
    ['hard', 50, 281, 190],
  ] as const)(
    'spawns and breaches with scaled damage on %s level %i',
    (difficulty, level, damage, energy) => {
      const session = encounter(level, speciesRolls('burner', level, 0), difficulty);
      session.state.character.setModifiers('test', [
        { stat: 'maxHp', kind: 'flat', value: 10000 },
        { stat: 'maxEnergy', kind: 'flat', value: 1000 },
        { stat: 'hpRegen', kind: 'percent', value: -100 },
        { stat: 'energyRegen', kind: 'percent', value: -100 },
        { stat: 'energyPerBreach', kind: 'flat', value: 3 },
      ]);
      session.refreshStats();
      session.state.energy = 500;
      session.tick(0.02);
      const spider = [...session.state.spiders.values()][0];
      expect(spider).toMatchObject({ type: 'burner', damage });
      spider.y = 1;
      const hp = session.state.rules.value('incomingDamage', damage);
      session.tick(0.001);
      expect(session.drainEvents()).toContainEqual({
        type: 'damage',
        spiderId: spider.id,
        hp,
        energy,
      });
      expect(session.state.energy).toBe(500 - energy + session.state.stats.energyPerBreach);
    },
  );

  it('uses the current level for burning, limits loss to available energy, and respects invulnerability', () => {
    const session = game(35);
    session.state.character.setModifiers('test', [
      { stat: 'maxEnergy', kind: 'flat', value: 500 },
      { stat: 'energyRegen', kind: 'percent', value: -100 },
    ]);
    session.refreshStats();
    const spider = addSpider(session, 'burner', 0, 0.5, 0);
    session.state.levelTimer = 0;
    session.tick(0.001);
    session.upgradeTalent('hunterMastery');
    expect(session.confirmLevelUp()).toBe(true);
    expect(session.state.level).toBe(36);
    session.state.energy = 300;
    spider.y = 1;
    session.tick(0.001);
    expect(session.drainEvents()).toContainEqual({
      type: 'damage',
      spiderId: spider.id,
      hp: 0,
      energy: 162,
    });
    const second = addSpider(session, 'burner', 1, 1, 0);
    session.state.energy = 17;
    session.tick(0.001);
    expect(session.drainEvents()).toContainEqual({
      type: 'damage',
      spiderId: second.id,
      hp: 0,
      energy: 17,
    });
    const invulnerableBreach = addSpider(session, 'burner', 2, 1, 0);
    session.state.energy = 100;
    session.state.invulnerableTimer = 1;
    session.tick(0.001);
    expect(session.drainEvents()).toEqual([
      { type: 'absorb' },
      {
        type: 'resourceGain',
        spiderId: invulnerableBreach.id,
        hp: 0,
        energy: session.state.stats.energyPerBreach,
        reason: 'breach',
      },
    ]);
    expect(session.state.energy).toBe(100 + session.state.stats.energyPerBreach);
  });
});

describe('ninja jumps and saved progress', () => {
  it.each([
    [35, 1],
    [69, 1],
    [70, 2],
    [104, 2],
    [105, 3],
    [140, 4],
  ] as const)(
    'assigns %i-level ninjas %i jumps spread along the remaining path',
    (level, limit) => {
      const session = encounter(level, speciesRolls('ninja', level, 0));
      session.tick(0.02);
      const spider = [...session.state.spiders.values()][0];
      expect(spider.jumpLimit).toBe(limit);
      expect(spider.jumpThreshold).toBeCloseTo(0.3);
      for (let jump = 0; jump < limit; jump++) {
        const threshold = 0.3 + (0.7 * jump) / limit;
        spider.y = threshold - 0.001;
        session.tick(0.000001);
        expect(spider.jumpsMade).toBe(jump);
        spider.y = threshold + 0.000001;
        const lane = spider.lane;
        session.tick(0.000001);
        expect(spider.jumpsMade).toBe(jump + 1);
        expect(Math.abs(spider.lane - lane)).toBe(1);
      }
      spider.y = 0.99;
      const lane = spider.lane;
      session.tick(0.000001);
      expect(spider.jumpsMade).toBe(limit);
      expect(spider.lane).toBe(lane);
    },
  );

  it.each([0, 8])('never leaves the field during repeated jumps from edge %i', (lane) => {
    const session = game(140);
    const spider = addSpider(session, 'ninja', lane, 0.99);
    session.tick(0.001);
    expect(spider.jumpsMade).toBe(4);
    expect(spider.lane).toBeGreaterThanOrEqual(0);
    expect(spider.lane).toBeLessThan(9);
  });

  it('keeps a spawned ninja jump allowance through level-up and saves completed jumps', () => {
    const session = game(104);
    const spider = addSpider(session, 'ninja', 4, 0.3);
    session.tick(0.001);
    expect(spider.jumpsMade).toBe(1);
    session.state.levelTimer = 0;
    session.tick(0.001);
    session.upgradeTalent('hunterMastery');
    expect(session.confirmLevelUp()).toBe(true);
    expect(session.state.level).toBe(105);
    const saved = snapshot(session);
    const loaded = restore(parseSave(JSON.parse(JSON.stringify(saved)))!, () => 0.999999);
    expect(snapshot(loaded)).toEqual(saved);
    const ninja = [...loaded.state.spiders.values()][0];
    expect(ninja).toMatchObject({ jumpLimit: 2, jumpsMade: 1 });
    ninja.y = 0.8;
    loaded.tick(0.001);
    expect(ninja).toMatchObject({ jumpLimit: 2, jumpsMade: 2, lane: 6 });
    loaded.tick(0.001);
    expect(ninja.lane).toBe(6);
    expect(addSpider(loaded, 'ninja').jumpLimit).toBe(3);
  });

  it.each([false, true])(
    'migrates version 11 ninja with hasJumped=%s without granting extra jumps',
    (hasJumped) => {
      const session = game(105);
      addSpider(session, 'ninja', 4, 0.8);
      session.state.eagleEyeTimer = 9;
      session.state.eagleEyeShots = 3;
      session.shootLane(0);
      const current = snapshot(session);
      const previous = {
        ...current,
        version: 11,
        abilities: current.abilities.slice(0, 11),
        spiders: previousSpiders(current).map((spider) => ({ ...spider, hasJumped })),
      };
      const migrated = parseSave(previous)!;
      expect(migrated.version).toBe(38);
      expect(migrated.state).toEqual(current.state);
      expect(migrated.arrows).toEqual(
        current.arrows.map((arrow) => ({ ...arrow, killEnergyBudget: undefined })),
      );
      const loaded = restore(migrated, () => 0.999999);
      const spider = [...loaded.state.spiders.values()][0];
      expect(spider).toMatchObject({ jumpLimit: 1, jumpsMade: hasJumped ? 1 : 0 });
      loaded.tick(0.001);
      expect(spider).toMatchObject({ jumpLimit: 1, jumpsMade: 1, lane: hasJumped ? 4 : 5 });
      const saved = snapshot(loaded);
      expect(snapshot(restore(parseSave(saved)!))).toEqual(saved);
    },
  );

  it.each([
    { jumpsMade: -1 },
    { jumpsMade: 0.5 },
    { jumpsMade: 4 },
    { jumpLimit: 0 },
    { jumpLimit: 1.5 },
    { jumpLimit: null },
    { jumpThreshold: 0.09 },
    { jumpThreshold: 0.51 },
  ])('rejects invalid saved jump state %j', (invalid) => {
    const session = game(105);
    addSpider(session, 'ninja');
    const saved = snapshot(session);
    expect(parseSave({ ...saved, spiders: [{ ...saved.spiders[0], ...invalid }] })).toBeNull();
  });
});
