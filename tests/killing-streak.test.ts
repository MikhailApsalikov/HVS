import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/domain/GameSession.js';
import { parseSave, restore, snapshot } from '../src/domain/save.js';
import type { TalentId } from '../src/domain/types.js';
import {
  abilityDescription,
  attributeDescription,
  killingStreakDescription,
  playerEffectDescription,
  talentDescription,
} from '../src/ui/presenters.js';
import { addNearbySpider as addSpider } from './helpers.js';

function arena(talents: { id: TalentId; rank: number }[] = [], roll = 0.999999) {
  const session = new GameSession('normal', () => roll);
  session.talents.loadFromSave(talents);
  session.state.character.restoreBase({ endurance: 0, agility: 0, intellect: 0 });
  session.state.character.setModifiers('test:quiet', [
    { stat: 'spawnProbability', kind: 'percent', value: -100 },
    { stat: 'hpRegen', kind: 'percent', value: -100 },
    { stat: 'energyRegen', kind: 'percent', value: -100 },
    { stat: 'coinsPerSec', kind: 'percent', value: -100 },
  ]);
  session.refreshStats();
  session.state.phase = 'playing';
  session.state.initialTalentPick = false;
  session.state.pendingTalentPoints = 0;
  session.state.levelTimer = session.state.levelTimerMax = 10000;
  return session;
}
const streak = [{ id: 'killingStreak' as const, rank: 5 }];
function hit(session: GameSession, damage = 10) {
  addSpider(session, 'normal', 8, 1, damage);
  session.tick(0.001);
  return session.drainEvents().find((event) => event.type === 'damage');
}

describe('agility dodge and breach effects', () => {
  it.each([
    [1, 0],
    [100, 0],
    [101, 0.000225],
    [200, 0.0225],
    [3433, 0.749925],
    [3434, 0.75],
    [10000, 0.75],
  ])('%s agility grants %s dodge chance', (agility, chance) => {
    const session = arena();
    session.state.character.setBase('agility', agility);
    session.refreshStats();
    expect(session.state.stats.dodgeChance).toBe(chance);
    const description = attributeDescription(session.state, 'agility');
    if (chance > 0)
      expect(description).toContain(
        `Повышает шанс уклонения на ${Number((chance * 100).toFixed(4))}%.`,
      );
    else expect(description).not.toContain('шанс уклонения');
  });
  it.each([
    [0.022499, true],
    [0.0225, false],
    [0.999999, false],
  ])('checks dodge boundary %s', (roll, dodged) => {
    const session = arena([], roll);
    session.state.character.setBase('agility', 200);
    session.refreshStats();
    expect(hit(session)).toMatchObject({
      hp: dodged ? 0 : 10,
      ...(dodged ? { dodged: true } : {}),
    });
    expect(session.state.hp).toBe(dodged ? 100 : 90);
  });
  it('uses final agility with growth, talent and equipment modifiers and caps it', () => {
    const session = arena([{ id: 'improvedAgility', rank: 1 }]);
    session.state.level = 10;
    session.state.character.setBase('agility', 100);
    session.state.character.setModifiers('test:item', [
      { stat: 'agility', kind: 'flat', value: 6 },
    ]);
    session.refreshStats();
    expect(session.state.stats).toMatchObject({ agility: 135, dodgeChance: 0.007875 });
  });
  it('avoids energy burns but grants breach energy and gold, and fires an unlearned counter volley on dodge', () => {
    const session = arena(
      [
        { id: 'endurance', rank: 1 },
        { id: 'bestDefense', rank: 10 },
        { id: 'marauder', rank: 1 },
      ],
      0,
    );
    session.state.character.setBase('agility', 200);
    session.refreshStats();
    expect(session.state.isAbilityUnlocked('volley')).toBe(false);
    session.state.getAbility('volley').start(20);
    const hp = session.state.hp;
    session.state.energy = 80;
    addSpider(session, 'burner', 0, 1, 20);
    session.tick(0.001);
    expect(session.state.hp).toBe(hp);
    expect(session.state.energy).toBe(84);
    expect(session.drainEvents()).toContainEqual(
      expect.objectContaining({ type: 'damage', hp: 0, energy: 0, dodged: true }),
    );
    expect(session.state.arrows.size).toBe(4);
    expect(session.state.bestDefenseCooldown).toBe(4);
    expect(session.state.getAbility('volley').remainingCooldown).toBeCloseTo(19.999);
    session.tick(0.4);
    expect(session.drainEvents()).toContainEqual(expect.objectContaining({ type: 'coinDrop' }));
  });
});

describe('resilience through session breaches', () => {
  it.each([
    ['no defense', 5],
    ['partial block', 9],
    ['full block', 9],
    ['dodge', 9],
    ['enthusiasm', 9],
    ['invulnerability', 5],
  ] as const)('%s awards %i energy', (defense, energy) => {
    const session = arena(
      [
        { id: 'endurance', rank: 2 },
        { id: 'divineShield', rank: 1 },
        ...(defense === 'enthusiasm' ? [...streak, { id: 'enthusiasm' as const, rank: 5 }] : []),
      ],
      0,
    );
    session.state.character.setBase('endurance', 100);
    session.state.character.setModifiers('test:defense', [
      { stat: 'blockChance', kind: 'flat', value: defense.endsWith('block') ? 1 : 0 },
      { stat: 'blockPower', kind: 'flat', value: defense === 'full block' ? 500 : 0 },
      { stat: 'dodgeChance', kind: 'flat', value: defense === 'dodge' ? 0.5 : 0 },
    ]);
    session.refreshStats();
    if (defense === 'enthusiasm') session.tick(12);
    if (defense === 'invulnerability') expect(session.activateAbility('stand')).toBe('activated');
    session.state.energy = 0;
    const spider = addSpider(session, 'normal', 0, 1, 100);
    session.tick(0.001);
    expect(session.state.energy).toBe(energy);
    expect(session.drainEvents()).toContainEqual({
      type: 'resourceGain',
      spiderId: spider.id,
      hp: 0,
      energy,
      reason: 'breach',
    });
  });
});

describe('killing streak through gameplay time', () => {
  it.each(Array.from({ length: 5 }, (_, i) => i + 1))('rank %s sets the stack interval', (rank) => {
    const session = arena([{ id: 'killingStreak', rank }]);
    const interval = [60, 48, 36, 24, 12][rank - 1];
    expect(session.state.stats['killingStreak.interval']).toBe(interval);
    session.tick(interval - 0.01);
    expect(session.state.killingStreakStacks).toBe(0);
    expect(session.state.killingStreakRemaining).toBeCloseTo(0.01);
    session.tick(0.01);
    expect(session.state.killingStreakStacks).toBe(1);
    expect(session.state.killingStreakRemaining).toBe(interval);
  });
  it('does not accumulate without the talent and starts when learned', () => {
    const session = arena();
    session.tick(100);
    expect(session.state.killingStreakProgress).toBe(0);
    session.state.phase = 'levelUp';
    session.state.level = 20;
    session.state.pendingTalentPoints = 1;
    session.talents.loadFromSave([
      { id: 'hunterMastery', rank: 5 },
      { id: 'criticalShot', rank: 5 },
      { id: 'piercingReward', rank: 4 },
      { id: 'hunterArsenal', rank: 5 },
      { id: 'greed', rank: 1 },
    ]);
    expect(session.upgradeTalent('killingStreak')).toBe(true);
    session.state.phase = 'playing';
    session.tick(61);
    expect(session.state.killingStreakStacks).toBe(1);
  });
  it('caps at five, discards time at cap and reduces the actual energy spent', () => {
    const session = arena(streak);
    session.tick(205);
    expect(session.state.killingStreakStacks).toBe(5);
    expect(session.state.killingStreakProgress).toBe(0);
    expect(session.state.killingStreakFraction).toBe(1);
    expect(session.state.killingStreakRemaining).toBe(0);
    expect(session.shootLane(0)).toBe('shot');
    expect(session.state.energy).toBe(70);
    expect(killingStreakDescription(session.state)).toContain(
      'Стоимость выстрела снижена на 5 энергии',
    );
    hit(session);
    expect(session.state.killingStreakStacks).toBe(0);
    expect(session.state.killingStreakRemaining).toBe(12);
    session.tick(11);
    expect(session.state.killingStreakStacks).toBe(0);
    session.tick(1);
    expect(session.state.killingStreakStacks).toBe(1);
  });
  it('clears every stack on a breach and restarts progress, including at zero stacks', () => {
    const session = arena(streak);
    session.tick(37);
    addSpider(session, 'normal', 0, 1, 10);
    addSpider(session, 'normal', 1, 1, 10);
    session.tick(0.001);
    expect(session.state.killingStreakStacks).toBe(0);
    expect(session.state.killingStreakProgress).toBe(0);
    hit(session);
    session.tick(4);
    hit(session);
    expect(session.state.killingStreakStacks).toBe(0);
    expect(session.state.killingStreakRemaining).toBe(12);
  });
  it.each(['dodge', 'block', 'shield', 'reduction', 'zero'] as const)(
    'resets stacks and progress even with %s',
    (protection) => {
      const session = arena([...streak, { id: 'divineShield', rank: 1 }], 0);
      const modifiers =
        protection === 'block'
          ? [
              { stat: 'blockChance' as const, kind: 'flat' as const, value: 1 },
              { stat: 'blockPower' as const, kind: 'flat' as const, value: 100 },
            ]
          : protection === 'reduction'
            ? [{ stat: 'incomingDamage' as const, kind: 'percent' as const, value: -100 }]
            : [];
      session.state.character.setModifiers('test:protection', modifiers);
      if (protection === 'dodge') session.state.character.setBase('agility', 2500);
      session.refreshStats();
      session.tick(25);
      if (protection === 'shield') session.activateAbility('stand');
      hit(session, protection === 'zero' ? 0 : 10);
      expect(session.state.killingStreakStacks).toBe(0);
      expect(session.state.killingStreakProgress).toBe(0);
    },
  );
  it('partial blocks still clear the streak and reset the timer', () => {
    const session = arena(streak, 0);
    session.state.character.setModifiers('test:block', [
      { stat: 'blockChance', kind: 'flat', value: 1 },
      { stat: 'blockPower', kind: 'flat', value: 4 - session.state.stats.blockPower },
    ]);
    session.refreshStats();
    session.tick(25);
    expect(hit(session)).toMatchObject({ hp: 6, blockedDamage: 4 });
    expect(session.state.killingStreakStacks).toBe(0);
    expect(session.state.killingStreakProgress).toBe(0);
  });
  it('pauses the countdown during time freeze and talent selection', () => {
    const session = arena(streak);
    session.tick(2);
    session.state.level = 4;
    expect(session.activateAbility('freeze')).toBe('activated');
    session.tick(100);
    expect(session.state.killingStreakRemaining).toBe(10);
    session.activateAbility('freeze');
    session.state.phase = 'levelUp';
    session.tick(100);
    expect(session.state.killingStreakProgress).toBe(2);
    session.state.phase = 'playing';
    session.tick(10);
    expect(session.state.killingStreakStacks).toBe(1);
  });
  it('applies the discount after other modifiers, clamps at zero and combines with adrenaline', () => {
    const session = arena([...streak, { id: 'adrenaline', rank: 1 }]);
    session.state.character.setModifiers('test:cost', [
      { stat: 'shootCost', kind: 'percent', value: -90 },
    ]);
    session.refreshStats();
    session.tick(100);
    expect(session.state.currentShootCost).toBe(0);
    session.state.energy = 0;
    expect(session.shootLane(0)).toBe('shot');
    session.activateAbility('adrenaline');
    expect(session.shootLane(0)).toBe('shot');
    expect(session.state.killingStreakStacks).toBe(5);
    expect(session.state.adrenalineShots).toBe(29);
  });
});

describe('enthusiasm and improved streak', () => {
  it.each([1, 2, 3, 4])(
    'rank %s dodges at most that many breaches, starting with the reset',
    (rank) => {
      const session = arena([...streak, { id: 'enthusiasm', rank }]);
      session.tick(60);
      expect(hit(session)).toMatchObject({ hp: 0, dodged: true });
      expect(session.state.killingStreakStacks).toBe(0);
      expect(session.state.killingStreakProgress).toBe(0);
      expect(session.state.enthusiasmCharges).toBe(rank - 1);
      for (let i = 1; i < rank; i++) expect(hit(session)).toMatchObject({ hp: 0, dodged: true });
      expect(session.state.enthusiasmTimer).toBe(0);
      expect(hit(session)).toMatchObject({ hp: 10 });
    },
  );
  it('converts every stack at rank five and spends charges on simultaneous breaches', () => {
    const session = arena([
      ...streak,
      { id: 'enthusiasm', rank: 5 },
      { id: 'improvedKillingStreak', rank: 5 },
    ]);
    session.tick(120);
    expect(session.state.killingStreakStacks).toBe(10);
    for (const lane of [0, 1, 2]) addSpider(session, 'normal', lane, 1, 10);
    session.tick(0.001);
    const hits = session.drainEvents().filter((event) => event.type === 'damage');
    expect(hits).toHaveLength(3);
    expect(hits.every((event) => event.dodged && event.hp === 0)).toBe(true);
    expect(session.state.killingStreakStacks).toBe(0);
    expect(session.state.enthusiasmCharges).toBe(7);
    expect(session.state.enthusiasmTimer).toBe(30);
  });
  it('spends charges before shields and keeps the next streak until the charges run out', () => {
    const session = arena([
      ...streak,
      { id: 'enthusiasm', rank: 3 },
      { id: 'divineShield', rank: 1 },
    ]);
    session.tick(60);
    expect(session.activateAbility('stand')).toBe('activated');
    expect(hit(session)).toMatchObject({ hp: 0, dodged: true });
    expect(session.state.enthusiasmCharges).toBe(2);
    session.tick(13);
    expect(session.state.killingStreakStacks).toBe(1);
    expect(session.state.killingStreakProgress).toBeCloseTo(1);
    session.state.energy = 80;
    addSpider(session, 'burner', 0, 1, 20);
    addSpider(session, 'cleanser', 1, 1, 20);
    session.tick(0.001);
    expect(session.state.energy).toBe(80);
    expect(session.state.killingStreakStacks).toBe(1);
    expect(session.state.killingStreakProgress).toBeCloseTo(1.001);
    expect(session.state.enthusiasmCharges).toBe(0);
    expect(hit(session)).toMatchObject({ hp: 0, dodged: true });
    expect(session.state.killingStreakStacks).toBe(0);
    expect(session.state.enthusiasmCharges).toBe(0); // The new streak only had one stack.
  });
  it('saves the charges, pauses their timer and lets them expire after 30 seconds', () => {
    const session = arena([...streak, { id: 'enthusiasm', rank: 3 }]);
    session.tick(60);
    hit(session);
    session.tick(10);
    const loaded = restore(parseSave(snapshot(session))!, () => 0.999999);
    loaded.state.level = 4;
    const effect = loaded.state.activeEffects.find(({ id }) => id === 'enthusiasm')!;
    expect(effect).toMatchObject({ stacks: 2, remaining: 20 });
    expect(playerEffectDescription(effect)).toContain('Осталось зарядов — 2.');
    expect(loaded.activateAbility('freeze')).toBe('activated');
    loaded.tick(30);
    expect(loaded.state.enthusiasmTimer).toBe(20);
    loaded.activateAbility('freeze');
    loaded.tick(19.999);
    expect(loaded.state.enthusiasmCharges).toBe(2);
    loaded.tick(0.001);
    expect(loaded.state.activeEffects.find(({ id }) => id === 'enthusiasm')).toBeUndefined();
    expect(loaded.state.enthusiasmCharges).toBe(0);
    expect(loaded.state.killingStreakStacks).toBe(2);
  });
  it('migrates a version 36 streak with its progress ready for the first new breach', () => {
    const session = arena([...streak, { id: 'enthusiasm', rank: 3 }]);
    session.tick(49);
    const saved = snapshot(session);
    const { enthusiasmTimer: _timer, enthusiasmCharges: _charges, ...state } = saved.state;
    const migrated = parseSave({ ...saved, version: 36, state })!;
    expect(migrated.version).toBe(37);
    const loaded = restore(migrated, () => 0.999999);
    expect(loaded.state.killingStreakStacks).toBe(4);
    expect(loaded.state.killingStreakProgress).toBe(1);
    expect(loaded.state.enthusiasmCharges).toBe(0);
    expect(hit(loaded)).toMatchObject({ hp: 0, dodged: true });
    expect(loaded.state.enthusiasmCharges).toBe(2);
  });
  it('rejects saved charges without a timer or above the talent rank limit', () => {
    const session = arena([...streak, { id: 'enthusiasm', rank: 2 }]);
    session.tick(60);
    hit(session);
    const saved = snapshot(session);
    expect(parseSave({ ...saved, state: { ...saved.state, enthusiasmTimer: 0 } })).toBeNull();
    expect(parseSave({ ...saved, state: { ...saved.state, enthusiasmTimer: 31 } })).toBeNull();
    expect(parseSave({ ...saved, state: { ...saved.state, enthusiasmCharges: 3 } })).toBeNull();
  });
  it('suppresses kill acceleration while Enthusiasm is active and resumes it when spent', () => {
    const session = arena([
      ...streak,
      { id: 'enthusiasm', rank: 2 },
      { id: 'improvedKillingStreak', rank: 5 },
    ]);
    session.state.character.setBase('agility', 400);
    session.refreshStats();
    session.tick(24);
    hit(session);
    addSpider(session, 'normal', 0, 0.9);
    expect(session.shootLane(0)).toBe('shot');
    session.tick(0.4);
    expect(session.state.killingStreakProgress).toBeCloseTo(0.4);
    expect(hit(session)).toMatchObject({ hp: 0, dodged: true });
    expect(session.state.enthusiasmCharges).toBe(0);
    addSpider(session, 'normal', 1, 0.9);
    expect(session.shootLane(1)).toBe('shot');
    session.tick(0.4);
    expect(session.state.killingStreakProgress).toBeCloseTo(1.001);
  });
  it.each([1, 2, 3, 4, 5])(
    'improvement rank %s raises the cap and advances the timer on kills',
    (rank) => {
      const session = arena([...streak, { id: 'improvedKillingStreak', rank }]);
      session.state.character.setBase('agility', 100);
      session.refreshStats();
      session.tick(12 * (5 + rank) + 7);
      expect(session.state.killingStreakStacks).toBe(5 + rank);
      expect(session.state.killingStreakProgress).toBe(0);
      hit(session);
      addSpider(session, 'normal', 0, 0.9);
      session.shootLane(0);
      session.tick(0.4);
      expect(session.state.killingStreakProgress).toBeCloseTo(0.4 + 0.01 * rank);
    },
  );
  it.each([
    ['critical', 0.4, 0.4],
    ['volley', 0.4, 0.4],
    ['aimedFire', 1.4, 0.4],
    ['armageddon', 3, 0],
  ] as const)(
    'treats %s as eligible only when an arrow killed the spider',
    (source, dt, advance) => {
      const session = arena(
        [
          ...streak,
          { id: 'improvedKillingStreak', rank: 5 },
          { id: 'criticalShot', rank: 5 },
          { id: 'aimedFire', rank: 1 },
        ],
        0,
      );
      session.state.character.setBase('agility', 400);
      session.refreshStats();
      addSpider(session, 'normal', 0, 0.9);
      addSpider(session, 'normal', source === 'critical' ? 0 : 1, 0.7);
      if (source === 'critical') session.shootLane(0);
      else {
        if (source === 'volley') session.state.level = 8;
        if (source === 'armageddon') session.state.level = 30;
        if (source === 'aimedFire') session.state.level = 60;
        expect(session.activateAbility(source)).toBe('activated');
      }
      session.tick(dt);
      expect(session.drainEvents().filter(({ type }) => type === 'spiderKilled')).toHaveLength(2);
      expect(session.state.killingStreakProgress).toBeCloseTo(dt + advance);
      session.state.armageddonPhase = 'none';
      addSpider(session, 'normal', 8, 1, 0);
      session.tick(0.4);
      expect(session.state.killingStreakProgress).toBe(0);
    },
  );
  it('kill acceleration can complete a stack and retains the remainder', () => {
    const session = arena([...streak, { id: 'improvedKillingStreak', rank: 5 }]);
    session.state.character.setBase('agility', 400);
    session.refreshStats();
    session.tick(11.55);
    addSpider(session, 'normal', 0, 0.9);
    session.shootLane(0);
    session.tick(0.4);
    expect(session.state.killingStreakStacks).toBe(1);
    expect(session.state.killingStreakProgress).toBeCloseTo(0.15);
  });

  it('preserves an arrow kill pending collection across save and load', () => {
    const session = arena([...streak, { id: 'improvedKillingStreak', rank: 5 }]);
    session.state.character.setBase('agility', 200);
    session.refreshStats();
    const spider = addSpider(session, 'normal', 0, 0.9);
    expect(session.shootLane(0)).toBe('shot');
    session.tick(0.04);
    expect(spider.dying).toBe(true);
    const loaded = restore(parseSave(snapshot(session))!, () => 0.999999);
    loaded.tick(0.3);
    expect(loaded.state.killingStreakProgress).toBeCloseTo(0.44);
    expect(loaded.drainEvents().filter(({ type }) => type === 'spiderKilled')).toHaveLength(1);
  });
});

describe('shooting rebalance, tooltips and save compatibility', () => {
  it.each([
    ['enthusiasm', 'killingStreak', 5, 0],
    ['enthusiasm', 'killingStreak', 5, 1],
    ['improvedKillingStreak', 'enthusiasm', 5, 0],
    ['improvedKillingStreak', 'enthusiasm', 5, 1],
  ] as const)(
    '%s requires all %s ranks (%s) before upgrading from rank %s',
    (id, prerequisite, maxRanks, currentRank) => {
      const session = new GameSession('normal');
      session.state.level = 40;
      session.state.pendingTalentPoints = 30;
      session.talents.loadFromSave([
        { id: 'hunterMastery', rank: 5 },
        { id: 'criticalShot', rank: 5 },
        { id: 'piercingReward', rank: 7 },
        { id: 'improvedAgility', rank: 5 },
        { id: 'killingStreak', rank: 5 },
        { id: 'vampirism', rank: 3 },
        { id: 'hunterArsenal', rank: 5 },
        { id: 'greed', rank: 5 },
        { id: prerequisite, rank: 0 },
        { id, rank: currentRank },
      ]);
      for (let rank = 0; rank < maxRanks; rank++) {
        expect(session.talents.getRank(prerequisite)).toBe(rank);
        expect(session.talents.upgradeBlockReason(id)).toBe('prerequisite');
        expect(session.upgradeTalent(id)).toBe(false);
        expect(session.state.pendingTalentPoints).toBe(30 - rank);
        expect(session.talents.getRank(id)).toBe(currentRank);
        expect(session.upgradeTalent(prerequisite)).toBe(true);
      }
      expect(session.upgradeTalent(id)).toBe(true);
      expect(session.talents.getRank(id)).toBe(currentRank + 1);
      expect(session.state.pendingTalentPoints).toBe(29 - maxRanks);
    },
  );
  it.each([1, 2, 3, 4, 5])(
    'agile critical shot rank %s adds two eagle-eye charges per rank',
    (rank) => {
      const session = arena([
        { id: 'eagleEye', rank: 1 },
        { id: 'agileCriticalShot', rank },
      ]);
      session.activateAbility('eagleEye');
      expect(session.state.eagleEyeShots).toBe(5 + rank * 2);
    },
  );
  it('keeps the extra improvement chance for the last eagle-eye arrow and removes it afterwards', () => {
    const session = arena(
      [
        { id: 'eagleEye', rank: 1 },
        { id: 'agileCriticalShot', rank: 5 },
        { id: 'improvedCriticalShot', rank: 8 },
        { id: 'adrenaline', rank: 1 },
      ],
      0.4,
    );
    session.state.character.setModifiers('test:critical', [
      { stat: 'criticalShotChance', kind: 'flat', value: 1 },
    ]);
    session.refreshStats();
    session.activateAbility('adrenaline');
    session.shootLane(0);
    expect([...session.state.arrows.values()].at(-1)?.power).toBe(2);
    session.activateAbility('eagleEye');
    for (let i = 0; i < 15; i++) {
      session.shootLane(0);
      expect([...session.state.arrows.values()].at(-1)?.power).toBe(3);
    }
    expect(session.state.eagleEyeActive).toBe(false);
    session.shootLane(0);
    expect([...session.state.arrows.values()].at(-1)?.power).toBe(2);
  });
  it.each(['easy', 'normal', 'hard'] as const)(
    'new tiers, prerequisites, ranks and gold on %s',
    (difficulty) => {
      const session = new GameSession(difficulty);
      expect(session.state.coins).toBe({ easy: 0, normal: 250, hard: 2000 }[difficulty]);
      for (const [id, tier, maxRanks] of [
        ['piercingReward', 2, 7],
        ['volleyMastery', 2, 5],
        ['titanPreparation', 5, 5],
        ['aimedFire', 7, 1],
        ['killingStreak', 3, 5],
        ['enthusiasm', 4, 5],
        ['rapidFire', 5, 7],
        ['improvedKillingStreak', 5, 5],
      ] as const)
        expect(session.talents.getTalent(id)).toMatchObject({ tier, maxRanks });
      session.state.level = 40;
      session.state.pendingTalentPoints = 100;
      session.talents.loadFromSave([
        { id: 'hunterMastery', rank: 5 },
        { id: 'criticalShot', rank: 5 },
        { id: 'improvedAgility', rank: 5 },
        { id: 'vampirism', rank: 5 },
        { id: 'piercingReward', rank: 7 },
        { id: 'hunterArsenal', rank: 5 },
      ]);
      expect(session.upgradeTalent('enthusiasm')).toBe(false);
      expect(session.upgradeTalent('volleyMastery')).toBe(true);
      for (let i = 0; i < 5; i++) expect(session.upgradeTalent('killingStreak')).toBe(true);
      expect(session.upgradeTalent('killingStreak')).toBe(false);
      for (const id of ['enthusiasm', 'improvedKillingStreak'] as const) {
        for (let i = 0; i < 5; i++) expect(session.upgradeTalent(id)).toBe(true);
        expect(session.upgradeTalent(id)).toBe(false);
      }
    },
  );
  it('volley unlocks at level eight without a talent', () => {
    const session = arena();
    session.state.level = 7;
    expect(session.activateAbility('volley')).toBe('level_locked');
    expect(abilityDescription(session.state, 'volley')).toContain('Требуется уровень 8');
    session.state.level = 8;
    session.refreshStats();
    expect(session.activateAbility('volley')).toBe('activated');
  });
  it('mastery increases Volley arrows and rapid fire reduces its cooldown', () => {
    const session = arena([
      { id: 'volleyMastery', rank: 5 },
      { id: 'rapidFire', rank: 7 },
    ]);
    session.state.character.removeModifiers('test:quiet');
    session.refreshStats();
    expect(session.state.stats).toMatchObject({
      'volley.cost': 100,
      'volley.cooldown': 23.39,
      'volley.lanes': 9,
      shootCooldown: 1.95,
      arrowSpeed: 0.333333,
    });
    session.state.level = 8;
    expect(session.activateAbility('volley')).toBe('activated');
    expect(session.state.energy).toBe(0);
    expect(session.state.arrows.size).toBe(9);
  });
  it('describes the bonuses without leaking placeholders or rules internals', () => {
    const session = arena(streak);
    expect(talentDescription('killingStreak', 1, session.state.stats)).toContain('60 с');
    expect(talentDescription('killingStreak', 5, session.state.stats)).toContain('12 с');
    expect(talentDescription('enthusiasm', 4, session.state.stats)).toContain(
      'на 30 с, до 4 за один сброс',
    );
    expect(talentDescription('enthusiasm', 5, session.state.stats)).toContain(
      'на 30 с.\nКаждый заряд гарантирует уклонение',
    );
    expect(talentDescription('rapidFire', 1, session.state.stats)).toContain('на 5%.');
    expect(talentDescription('rapidFire', 7, session.state.stats)).toContain('на 35%.');
    expect(talentDescription('improvedKillingStreak', 5, session.state.stats)).toContain(
      '0.05 с за каждые 100 ловкости',
    );
    const volleyMastery = talentDescription('volleyMastery', 5, session.state.stats);
    expect(volleyMastery).toContain('число стрел «Залпа» на 5.');
    expect(volleyMastery).toContain('до 50% энергии');
    expect(volleyMastery).not.toContain('стоимость');
    expect(talentDescription('improvedCriticalShot', 8, session.state.stats)).toContain('75%');
    expect(talentDescription('agileCriticalShot', 5, session.state.stats)).toContain(
      '10 критических стрел',
    );
    expect(killingStreakDescription(session.state)).toContain(
      'Прорыв паука сбрасывает все эффекты',
    );
  });
  it('retains stacks, timer and fifteen eagle-eye charges across save and load', () => {
    const session = arena([
      ...streak,
      { id: 'improvedKillingStreak', rank: 5 },
      { id: 'eagleEye', rank: 1 },
      { id: 'agileCriticalShot', rank: 5 },
    ]);
    session.tick(73.5);
    session.activateAbility('eagleEye');
    expect(session.state.eagleEyeShots).toBe(15);
    const saved = snapshot(session);
    const loaded = restore(parseSave(JSON.parse(JSON.stringify(saved)))!, () => 0.999999);
    expect(snapshot(loaded)).toEqual(saved);
    expect(loaded.state.currentShootCost).toBe(29);
    loaded.tick(6.5);
    session.tick(6.5);
    expect(snapshot(loaded)).toEqual(snapshot(session));
  });
  it.each([1, 5, 10])(
    'migrates the version thirteen countdown at rank %s without losing stacks',
    (rank) => {
      const saved = snapshot(arena([{ id: 'killingStreak', rank }]));
      const previous = {
        ...saved,
        version: 13,
        abilities: saved.abilities.slice(0, 11),
        talents: [{ id: 'killingStreak', rank }],
        state: {
          ...saved.state,
          killingStreakStacks: 2,
          killingStreakProgress: (40 - 2 * rank) / 2,
        },
      };
      const parsed = parseSave(previous)!;
      expect(parsed.version).toBe(37);
      const session = restore(parsed, () => 0.999999);
      expect(session.state.killingStreakStacks).toBe(2);
      expect(session.state.killingStreakProgress).toBe((72 - 12 * Math.min(rank, 5)) / 2);
      expect(session.state.killingStreakFraction).toBe(0.5);
      expect(session.state.currentShootCost).toBe(33);
      expect(session.state.coins).toBe(previous.state.coins);
      expect(snapshot(restore(parseSave(snapshot(session))!))).toEqual(snapshot(session));
      session.tick((72 - 12 * Math.min(rank, 5)) / 2);
      expect(session.state.killingStreakStacks).toBe(3);
      expect(session.state.killingStreakProgress).toBe(0);
    },
  );
  it('keeps full stacks and an unlearned streak unchanged when migrating version thirteen', () => {
    for (const talents of [[], streak]) {
      const session = arena(talents);
      session.tick(60);
      const saved = snapshot(session);
      expect(parseSave({ ...saved, version: 13, abilities: saved.abilities.slice(0, 11) })).toEqual(
        saved,
      );
    }
  });
  it('rejects progress beyond the old interval in a version thirteen save', () => {
    const saved = snapshot(arena(streak));
    expect(
      parseSave({
        ...saved,
        version: 13,
        abilities: saved.abilities.slice(0, 11),
        state: { ...saved.state, killingStreakProgress: 30 },
      }),
    ).toBeNull();
  });
  it('migrates version twelve with unchanged gold, cooldowns, moved ranks and ninja progress', () => {
    const session = arena([
      { id: 'volleyMastery', rank: 5 },
      { id: 'rapidFire', rank: 7 },
    ]);
    session.state.level = 105;
    const spider = addSpider(session, 'ninja');
    spider.jumpsMade = 2;
    session.state.getAbility('volley').start(9);
    const saved = snapshot(session);
    const {
      killingStreakStacks: _stacks,
      killingStreakProgress: _progress,
      ...state
    } = saved.state;
    const previous = {
      ...saved,
      version: 12,
      abilities: saved.abilities.slice(0, 11),
      state,
      talents: saved.talents.filter(
        (t) => !['killingStreak', 'enthusiasm', 'improvedKillingStreak', 'volley'].includes(t.id),
      ),
    };
    const loaded = restore(parseSave(previous)!, () => 0.999999);
    expect(loaded.state.coins).toBe(250);
    expect(loaded.state.killingStreakProgress).toBe(0);
    expect(loaded.state.killingStreakStacks).toBe(0);
    expect(loaded.state.getAbility('volley').remainingCooldown).toBe(9);
    expect(loaded.talents.getRank('volleyMastery')).toBe(5);
    expect(loaded.talents.getRank('rapidFire')).toBe(7);
    expect([...loaded.state.spiders.values()][0]).toMatchObject({ jumpsMade: 2, jumpLimit: 3 });
    expect(snapshot(restore(parseSave(snapshot(loaded))!))).toEqual(snapshot(loaded));
  });
  it.each([
    { killingStreakStacks: -1 },
    { killingStreakStacks: 1.5 },
    { killingStreakStacks: 6 },
    { killingStreakProgress: -1 },
    { killingStreakProgress: 12 },
    { killingStreakProgress: null },
    { killingStreakStacks: 5, killingStreakProgress: 1 },
  ])('rejects invalid streak data %j', (invalid) => {
    const saved = snapshot(arena(streak));
    expect(parseSave({ ...saved, state: { ...saved.state, ...invalid } })).toBeNull();
  });
  it('rejects an active streak without its talent', () => {
    const saved = snapshot(arena());
    expect(parseSave({ ...saved, state: { ...saved.state, killingStreakStacks: 1 } })).toBeNull();
  });
});
