import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/domain/GameSession.js';
import { parseSave, restore, snapshot } from '../src/domain/save.js';
import type { SpiderType, TalentId } from '../src/domain/types.js';
import { SPIDERS } from '../src/content/spiders.js';
import { WORLD } from '../src/domain/rules/world.js';
import { addNearbySpider as addSpider, addSpider as addDistantSpider } from './helpers.js';

function arena(talents: { id: TalentId; rank: number }[] = []) {
  const session = new GameSession('normal', () => 0);
  session.talents.loadFromSave([{ id: 'piercingReward', rank: 7 }, ...talents]);
  session.state.character.restoreBase({ endurance: 0, agility: 0, intellect: 0 });
  session.state.character.setModifiers('test:arena', [
    { stat: 'spawnProbability', kind: 'percent', value: -100 },
    { stat: 'energyRegen', kind: 'percent', value: -100 },
    { stat: 'maxEnergy', kind: 'flat', value: 1000 },
    { stat: 'shootCooldown', kind: 'percent', value: -100 },
  ]);
  session.refreshStats();
  session.state.initialTalentPick = false;
  session.state.pendingTalentPoints = 0;
  session.state.phase = 'playing';
  session.state.energy = 200;
  return session;
}

describe('energy refunds from individual shots', () => {
  it.each(Object.keys(SPIDERS) as SpiderType[])(
    'rewards an ordinary arrow kill of %s exactly once, never a wound',
    (type) => {
      const session = arena();
      const spider = addSpider(session, type, 0, 0.05);
      for (let hit = 1; hit <= SPIDERS[type].hits; hit++) {
        session.state.energy = 200;
        expect(session.shootLane(0)).toBe('shot');
        const energy = session.state.energy;
        session.tick(0.4);
        const killed = hit === SPIDERS[type].hits;
        expect(session.state.energy).toBe(energy + (killed ? 7 : 0));
        expect(spider.dying).toBe(killed);
      }
      expect(session.state.spiders.size).toBe(0);
      const energy = session.state.energy;
      session.tick(1);
      expect(session.state.energy).toBe(energy);
    },
  );

  it.each(['volley', 'counterVolley'] as const)('does not refund any energy for %s', (attack) => {
    const session = arena(
      attack === 'volley'
        ? []
        : [
            { id: 'bestDefense', rank: 1 },
            { id: 'volleyMastery', rank: 5 },
          ],
    );
    session.state.level = 8;
    session.state.character.setModifiers('test:volley', [
      { stat: 'volley.lanes', kind: 'flat', value: 5 },
    ]);
    session.refreshStats();
    for (let lane = 0; lane < WORLD.lanes; lane++) addSpider(session, 'normal', lane, 0.05);
    if (attack === 'volley') expect(session.activateAbility('volley')).toBe('activated');
    else {
      session.state.energy = 0;
      addSpider(session, 'normal', 0, 1, 0);
      session.tick(0.01);
      expect(session.state.energy).toBe(0);
    }
    expect(session.state.arrows.size).toBe(WORLD.lanes);
    const energy = session.state.energy;
    session.tick(0.4);
    expect(session.state.spiders.size).toBe(0);
    expect(session.state.energy).toBe(energy);
    session.tick(1);
    expect(session.state.energy).toBe(energy);
  });

  it.each([false, true])('does not refund free adrenaline shots with eagle eye=%s', (eagleEye) => {
    const session = arena([
      { id: 'adrenaline', rank: 1 },
      ...(eagleEye ? [{ id: 'eagleEye' as const, rank: 1 }] : []),
    ]);
    expect(session.activateAbility('adrenaline')).toBe('activated');
    if (eagleEye) expect(session.activateAbility('eagleEye')).toBe('activated');
    session.state.energy = 0;
    addSpider(session, 'normal', 0, 0.8);
    if (eagleEye) addSpider(session, 'normal', 0, 0.4);
    expect(session.shootLane(0)).toBe('shot');
    expect(session.state.energy).toBe(0);
    session.tick(0.4);
    expect(session.state.spiders.size).toBe(0);
    expect(session.state.energy).toBe(0);
  });

  it('refunds the direct arrow victim and excludes all Armageddon kills', () => {
    const session = arena();
    session.state.level = 30;
    session.refreshStats();
    expect(session.activateAbility('armageddon')).toBe('activated');
    session.tick(session.state.stats['armageddon.charge'] - 0.1);
    addSpider(session, 'normal', 0, 0.9);
    expect(session.shootLane(0)).toBe('shot');
    session.tick(0.02);
    expect([...session.state.spiders.values()][0].dying).toBe(true);
    const species = Object.keys(SPIDERS) as SpiderType[];
    for (const type of species.filter((type) => type !== 'antimagic'))
      addSpider(session, type, 0, 0.05);
    const energy = session.state.energy;
    const reward = session.state.stats.energyPerKill;
    session.tick(0.4);
    expect(session.state.spiders.size).toBe(0);
    expect(session.state.energy).toBe(energy + reward);
    addSpider(session, 'fat');
    session.tick(0.4);
    expect(session.state.spiders.size).toBe(0);
    expect(session.state.energy).toBe(energy + reward);
    session.tick(1);
    expect(session.state.energy).toBe(energy + reward);
  });

  it('caps energy from several kills at the maximum without banking the excess', () => {
    const session = arena([{ id: 'criticalShot', rank: 5 }]);
    addSpider(session, 'normal', 0, 0.8);
    addSpider(session, 'normal', 0, 0.4);
    session.shootLane(0);
    session.state.energy = session.state.maxEnergy - 3;
    session.tick(0.4);
    expect(session.state.spiders.size).toBe(0);
    expect(session.state.energy).toBe(session.state.maxEnergy);
    session.shootLane(1);
    const energy = session.state.energy;
    session.tick(0.4);
    expect(session.state.energy).toBe(energy);
  });

  it('keeps breach rewards separate even with Marauder', () => {
    const session = arena([{ id: 'marauder', rank: 1 }]);
    session.state.character.setModifiers('test:breach', [
      { stat: 'energyPerBreach', kind: 'flat', value: 3 },
    ]);
    session.refreshStats();
    const energy = session.state.energy;
    addSpider(session, 'normal', 0, 1, 0);
    session.tick(0.4);
    expect(session.state.spiders.size).toBe(0);
    expect(session.state.energy).toBe(energy + 3);
    expect(session.drainEvents().filter((event) => event.type === 'coinDrop')).toHaveLength(1);
  });
});

describe('Volley Mastery energy refunds', () => {
  function volleys(rank: number) {
    const session = arena([
      { id: 'volleyMastery', rank },
      { id: 'aimedFire', rank: 1 },
    ]);
    session.state.level = 60;
    session.state.levelTimer = session.state.levelTimerMax = 120;
    session.state.character.setModifiers('test:volley', [
      { stat: 'energyPerKill', kind: 'flat', value: 4 },
      { stat: 'aimedFire.cost', kind: 'flat', value: -20 },
    ]);
    session.refreshStats();
    return session;
  }

  it.each([1, 2, 3, 4, 5])(
    'charges full Volley cost at rank %i and shares its refund budget across all arrows',
    (rank) => {
      const session = volleys(rank);
      const cost = 100;
      const before = session.state.energy;
      expect(session.activateAbility('volley')).toBe('activated');
      expect(session.state.energy).toBe(before - cost);
      for (const { lane } of session.state.arrows.values()) addSpider(session, 'normal', lane);
      session.tick(0.4);
      expect(session.state.energy).toBeCloseTo(before - cost + (cost * rank) / 10, 10);
      if (rank === 5) {
        expect(
          session
            .drainEvents()
            .flatMap((event) => (event.type === 'resourceGain' ? [event.energy] : [])),
        ).toEqual([11, 11, 11, 11, 6]);
      }
    },
  );

  it('keeps the same Aimed Fire budget across arrows and waves after a save', () => {
    const session = volleys(5);
    expect(session.activateAbility('aimedFire')).toBe('activated');
    const spent = session.state.energy;
    session.tick(1);
    for (const lane of [0, 1]) addSpider(session, 'normal', lane);
    session.tick(0.4);
    expect(session.state.energy).toBe(spent + 22);
    const saved = snapshot(session);
    expect(saved.killEnergyBudgets).toEqual([18]);
    expect(saved.arrows.every((arrow) => arrow.killEnergyBudget === 0)).toBe(true);
    expect(saved.state.aimedFireWaves.every((wave) => wave.killEnergyBudget === 0)).toBe(true);
    const loaded = restore(parseSave(JSON.parse(JSON.stringify(saved)))!, () => 0);
    for (const lane of [2, 3, 4]) addSpider(loaded, 'normal', lane);
    loaded.tick(1.6);
    loaded.tick(0.4);
    expect(loaded.state.energy).toBe(spent + 40);
    expect(
      loaded
        .drainEvents()
        .flatMap((event) => (event.type === 'resourceGain' ? [event.energy] : [])),
    ).toEqual([11, 7]);
  });
});

describe('per-arrow kill energy budgets', () => {
  function tripleShot(cost: number, reward: number) {
    const session = arena([
      { id: 'criticalShot', rank: 5 },
      { id: 'improvedCriticalShot', rank: 8 },
    ]);
    session.state.character.setModifiers('test:energy', [
      { stat: 'shootCost', kind: 'flat', value: cost - session.state.currentShootCost },
      { stat: 'energyPerKill', kind: 'flat', value: reward - session.state.stats.energyPerKill },
    ]);
    session.refreshStats();
    return session;
  }

  it.each([
    [25, 10, [10, 10, 5]],
    [13, 15, [13]],
  ])(
    'returns at most %i energy at a reward of %i from one triple arrow',
    (cost, reward, amounts) => {
      const session = tripleShot(cost, reward);
      for (const y of [0.9, 0.6, 0.25]) addSpider(session, 'normal', 0, y);
      const energy = session.state.energy;
      expect(session.shootLane(0)).toBe('shot');
      expect(session.state.energy).toBe(energy - cost);
      session.tick(0.4);
      const events = session.drainEvents();
      expect(events.filter((event) => event.type === 'spiderKilled')).toHaveLength(3);
      expect(
        events.flatMap((event) => (event.type === 'resourceGain' ? [event.energy] : [])),
      ).toEqual(amounts);
      expect(session.state.energy).toBe(energy);
    },
  );

  it('limits a partially health-funded shot to its actual energy payment', () => {
    const session = arena([{ id: 'masochism', rank: 5 }]);
    session.state.character.setModifiers('test:health', [
      { stat: 'maxHp', kind: 'flat', value: 6000 },
    ]);
    session.refreshStats();
    session.state.energy = 4.5;
    addSpider(session);
    expect(session.shootLane(0)).toBe('shot');
    expect(session.state.energy).toBe(0);
    session.tick(0.4);
    expect(session.state.energy).toBe(4.5);
  });

  it.each([35, 36, 37, 38] as const)(
    'restores an in-flight arrow and its pending victim from version %i',
    (version) => {
      const session = tripleShot(25, 10);
      for (const y of [0.7, 0.5, 0.25]) addDistantSpider(session, 'normal', 0, y);
      expect(session.shootLane(0)).toBe('shot');
      session.tick(0.7);
      session.tick(0.1);
      const saved = snapshot(session);
      expect(saved.arrows[0]).toMatchObject({ power: 2, killEnergyBudget: 0 });
      expect(saved.killEnergyBudgets).toEqual([15]);
      expect(saved.spiders[0]).toMatchObject({ dying: true, killEnergy: 10 });
      const { pendingBreachAttacks: _pending, ...version37State } = saved.state;
      const { enthusiasmTimer: _timer, enthusiasmCharges: _charges, ...state } = version37State;
      const previous =
        version === 35
          ? {
              ...saved,
              version,
              state,
              spiders: saved.spiders.map(({ killEnergy: _killEnergy, ...spider }) => spider),
              arrows: saved.arrows.map(
                ({ killEnergyBudget: _killEnergyBudget, ...arrow }) => arrow,
              ),
            }
          : version === 36
            ? { ...saved, version, state }
            : version === 37
              ? { ...saved, version, state: version37State }
              : saved;
      const parsed = parseSave(previous)!;
      expect(parsed.version).toBe(40);
      if (version >= 36) expect(parsed).toEqual(saved);
      const resumed = restore(parsed, () => 0);
      resumed.tick(3);
      expect(resumed.state.energy).toBe(saved.state.energy + (version >= 36 ? 25 : 0));
      expect(resumed.drainEvents().filter((event) => event.type === 'coinDrop')).toHaveLength(3);
    },
  );
});
