import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/domain/GameSession.js';
import { parseSave, restore, snapshot } from '../src/domain/save.js';
import { playerEffectDescription } from '../src/ui/presenters.js';
import { addSpider } from './helpers.js';

function arena(improvedRank = 0, agileRank = 0) {
  let roll = 0;
  const session = new GameSession('normal', () => roll, { level: 60 });
  session.talents.loadFromSave([
    { id: 'criticalShot', rank: 5 },
    { id: 'improvedCriticalShot', rank: improvedRank },
    { id: 'agileCriticalShot', rank: agileRank },
    { id: 'marauder', rank: 1 },
    { id: 'hunterReward', rank: 5 },
  ]);
  session.state.character.setModifiers('test:arena', [
    { stat: 'spawnProbability', kind: 'percent', value: -100 },
    { stat: 'energyRegen', kind: 'percent', value: -100 },
    { stat: 'maxEnergy', kind: 'flat', value: 300 },
  ]);
  session.refreshStats();
  session.state.initialTalentPick = false;
  session.state.pendingTalentPoints = 0;
  session.state.phase = 'playing';
  session.state.levelTimer = session.state.levelTimerMax = 500;
  return { session, setRoll: (next: number) => (roll = next) };
}

function shoot(session: GameSession, lane = 0) {
  session.state.energy = session.state.maxEnergy;
  session.state.archers[lane].start(0);
  expect(session.shootLane(lane)).toBe('shot');
}

function effect(session: GameSession, id: 'agileCriticalShot' | 'improvedCriticalShot') {
  return session.state.activeEffects.find((entry) => entry.id === id);
}

describe('agile critical shot', () => {
  it.each([1, 2, 3, 4, 5])('adds the same crit and dodge bonuses for 12s per rank (%s)', (rank) => {
    const { session, setRoll } = arena(0, rank);
    const { criticalShotChance, dodgeChance } = session.state.stats;
    setRoll(0.99999);
    shoot(session);
    addSpider(session, 'golden', 0, 0.95);
    session.tick(0.3);
    expect(effect(session, 'agileCriticalShot')?.remaining).toBe(rank * 12);
    expect(session.state.stats.criticalShotChance).toBeCloseTo(criticalShotChance + 0.2);
    expect(session.state.stats.dodgeChance).toBeCloseTo(dodgeChance + 0.15);
    expect(playerEffectDescription(effect(session, 'agileCriticalShot')!)).toContain(
      'Добавляет 20% к шансу критического выстрела и 15% к шансу уклонения.',
    );

    setRoll(criticalShotChance + 0.1);
    shoot(session, 1);
    expect([...session.state.arrows.values()].at(-1)?.critical).toBe(true);
    setRoll(dodgeChance + 0.1);
    const intruder = addSpider(session, 'normal', 2, 1, 100);
    session.tick(0.001);
    expect(session.drainEvents()).toContainEqual(
      expect.objectContaining({ type: 'damage', spiderId: intruder.id, dodged: true }),
    );
    session.tick(rank * 12 - 0.001);
    expect(effect(session, 'agileCriticalShot')).toBeUndefined();
    expect(session.state.stats).toMatchObject({ criticalShotChance, dodgeChance });
  });

  it('refreshes from another kill, including Armageddon, but a breach cannot grant it', () => {
    const { session, setRoll } = arena(0, 5);
    setRoll(0.99999);
    addSpider(session, 'golden', 2, 1, 0);
    session.tick(0.4);
    expect(effect(session, 'agileCriticalShot')).toBeUndefined();

    addSpider(session, 'golden', 0, 0.95);
    shoot(session);
    session.tick(0.3);
    const boostedChance = session.state.stats.criticalShotChance;
    session.tick(5);
    addSpider(session, 'golden', 2, 0.5);
    expect(session.activateAbility('armageddon')).toBe('activated');
    session.tick(3);
    expect(effect(session, 'agileCriticalShot')?.remaining).toBe(60);
    expect(session.state.stats.criticalShotChance).toBe(boostedChance);
  });
});

describe('fully used triple arrows', () => {
  it.each([
    [1, 0.001],
    [2, 0.002],
    [3, 0.003],
    [4, 0.004],
    [5, 0.005],
    [6, 0.006],
    [7, 0.008],
    [8, 0.01],
  ])('adds the correct chance per stack at rank %s', (rank, chance) => {
    const { session } = arena(rank);
    const initialChance = session.state.currentImprovedCriticalShotChance;
    addSpider(session, 'fat', 0, 0.92);
    addSpider(session, 'fat', 0, 0.88);
    shoot(session);
    session.tick(0.6);
    expect(effect(session, 'improvedCriticalShot')).toMatchObject({
      stacks: 1,
      remaining: 12,
      details: { improvedCriticalShotChance: chance },
    });
    expect(playerEffectDescription(effect(session, 'improvedCriticalShot')!)).toContain(
      `Добавляет ${Number((chance * 100).toFixed(1))}% к шансу тройной стрелы.`,
    );
    expect(session.state.currentImprovedCriticalShotChance).toBeCloseTo(initialChance + chance);
  });

  it('requires three spent units and refreshes one timer at the 20-stack cap', () => {
    const { session, setRoll } = arena(1);
    addSpider(session, 'fat', 0, 0.9);
    shoot(session);
    session.tick(4);
    expect(effect(session, 'improvedCriticalShot')).toBeUndefined();
    setRoll(0.12);
    addSpider(session, 'fat', 0, 0.9);
    shoot(session);
    expect([...session.state.arrows.values()]).toMatchObject([{ power: 2, triple: false }]);
    session.tick(4);
    expect(effect(session, 'improvedCriticalShot')).toBeUndefined();

    setRoll(0);
    for (let index = 0; index < 21; index++) {
      const lane = index % 2;
      addSpider(session, 'megaFat', lane, 0.95);
      shoot(session, lane);
      session.tick(0.4);
      expect(effect(session, 'improvedCriticalShot')).toMatchObject({
        stacks: Math.min(index + 1, 20),
        remaining: 12,
      });
    }
    session.tick(11);
    expect(effect(session, 'improvedCriticalShot')?.stacks).toBe(20);
    session.tick(1);
    expect(effect(session, 'improvedCriticalShot')).toBeUndefined();
  });

  it('lets a cleanser remove both buffs while preserving the hunter’s arrows', () => {
    const { session, setRoll } = arena(8, 5);
    const { criticalShotChance, dodgeChance, improvedCriticalShotChance } = session.state.stats;
    addSpider(session, 'golden', 0, 0.95);
    addSpider(session, 'fat', 0, 0.9);
    shoot(session);
    session.tick(0.8);
    expect(effect(session, 'agileCriticalShot')).toBeDefined();
    expect(effect(session, 'improvedCriticalShot')?.stacks).toBe(1);
    expect(session.state.activeEffects.some(({ id }) => id === 'hunterReward')).toBe(true);
    shoot(session, 1);
    setRoll(0.99999);
    addSpider(session, 'cleanser', 2, 1, 0);
    session.tick(0.001);
    expect(effect(session, 'agileCriticalShot')).toBeUndefined();
    expect(effect(session, 'improvedCriticalShot')).toBeUndefined();
    expect(session.state.activeEffects.some(({ id }) => id === 'hunterReward')).toBe(false);
    expect(session.state.stats).toMatchObject({
      criticalShotChance,
      dodgeChance,
      improvedCriticalShotChance,
    });
    expect([...session.state.arrows.values()]).toMatchObject([{ lane: 1, power: 3 }]);
  });

  it('saves both buffs and a partially spent triple arrow', () => {
    const { session } = arena(8, 5);
    addSpider(session, 'golden', 0, 0.95);
    addSpider(session, 'fat', 0, 0.9);
    shoot(session);
    session.tick(0.8);
    addSpider(session, 'normal', 1, 0.95);
    shoot(session, 1);
    session.tick(0.2);
    expect([...session.state.arrows.values()]).toMatchObject([{ power: 2, triple: true }]);
    const data = snapshot(session);
    const loaded = restore(parseSave(JSON.parse(JSON.stringify(data)))!, () => 0);
    expect(snapshot(loaded)).toEqual(data);
    expect(loaded.state.stats).toEqual(session.state.stats);
    for (const game of [session, loaded]) {
      addSpider(game, 'fat', 1, 0.75);
      game.tick(0.8);
      expect(effect(game, 'improvedCriticalShot')?.stacks).toBe(2);
    }
    expect(snapshot(loaded)).toEqual(snapshot(session));
  });

  it('migrates a version 33 save with an untouched triple arrow and half a streak stack', () => {
    const { session } = arena(8, 5);
    session.talents.loadFromSave([
      ...session.talents.toSaveData().filter(({ id }) => id !== 'killingStreak'),
      { id: 'killingStreak', rank: 2 },
    ]);
    session.refreshStats();
    shoot(session);
    const saved = snapshot(session);
    const {
      agileCriticalShotTimer: _agile,
      improvedCriticalShotTimer: _improved,
      improvedCriticalShotStacks: _stacks,
      ...state
    } = saved.state;
    const parsed = parseSave({
      ...saved,
      version: 33,
      state: { ...state, killingStreakStacks: 2, killingStreakProgress: 12.5 },
      arrows: saved.arrows.map(({ triple: _triple, ...arrow }) => arrow),
    })!;
    const loaded = restore(parsed, () => 0);
    expect(parsed.version).toBe(37);
    expect(loaded.state.killingStreakStacks).toBe(2);
    expect(loaded.state.killingStreakProgress).toBe(24);
    expect(effect(loaded, 'agileCriticalShot')).toBeUndefined();
    expect(effect(loaded, 'improvedCriticalShot')).toBeUndefined();
    addSpider(loaded, 'megaFat', 0, 0.95);
    loaded.tick(0.4);
    expect(effect(loaded, 'improvedCriticalShot')?.stacks).toBe(1);
  });
});
