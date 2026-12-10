import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/domain/GameSession.js';
import { parseSave, restore, snapshot } from '../src/domain/save.js';
import { addNearbySpider, addSpider, game } from './helpers.js';

const noRandomProc = () => 0.999999;
const damageEvents = (session: GameSession) =>
  session.drainEvents().filter((event) => event.type === 'damage' || event.type === 'absorb');

function magicArena(level: number): GameSession {
  const session = game(level);
  session.state.character.setModifiers('test:magicEnergy', [
    { stat: 'maxEnergy', kind: 'flat', value: 300 },
  ]);
  session.refreshStats();
  session.state.energy = session.state.maxEnergy;
  return session;
}

describe('attacks after a spider reaches the castle', () => {
  it('attacks twice, with a separate defense check and only one reward for the breach', () => {
    const session = game(50);
    session.talents.loadFromSave([{ id: 'divineShield', rank: 1 }]);
    session.refreshStats();
    session.state.energy = session.state.maxEnergy - 20;
    const spider = addSpider(session, 'twoHeadedFast', 3, 1, 80);
    session.tick(0.01);
    expect(session.drainEvents()).toEqual([
      expect.objectContaining({ type: 'damage', spiderId: spider.id, hp: expect.any(Number) }),
      expect.objectContaining({ type: 'resourceGain', reason: 'breach' }),
    ]);
    session.tick(0.249);
    expect(damageEvents(session)).toEqual([]);
    expect(session.activateAbility('stand')).toBe('activated');
    session.tick(0.001);
    expect(session.drainEvents()).toEqual([{ type: 'absorb' }]);
    session.tick(1);
    expect(damageEvents(session)).toEqual([]);
  });

  it('preserves two remaining attacks across a pause and save, including the hit after removal', () => {
    const session = game(60);
    const spider = addSpider(session, 'threeHeaded', 4, 1, 50);
    const damage = session.state.rules.value('incomingDamage', spider.damage);
    session.tick(0.01);
    expect(damageEvents(session)).toEqual([
      { type: 'damage', spiderId: spider.id, hp: damage, energy: 0 },
    ]);
    session.tick(0.1);
    expect(session.activateAbility('freeze')).toBe('activated');
    const saved = snapshot(session);
    const loaded = restore(parseSave(JSON.parse(JSON.stringify(saved)))!, noRandomProc);
    loaded.tick(1);
    expect(damageEvents(loaded)).toEqual([]);
    expect(loaded.activateAbility('freeze')).toBe('deactivated');
    loaded.tick(0.149);
    expect(damageEvents(loaded)).toEqual([]);
    loaded.tick(0.001);
    const reply = { type: 'damage', spiderId: spider.id, breachLane: 4, hp: damage, energy: 0 };
    expect(damageEvents(loaded)).toEqual([reply]);
    loaded.tick(0.249);
    expect(loaded.state.spiders.size).toBe(0);
    expect(damageEvents(loaded)).toEqual([]);
    loaded.tick(0.001);
    expect(damageEvents(loaded)).toEqual([reply]);
    loaded.tick(0.5);
    expect(damageEvents(loaded)).toEqual([]);
  });

  it('handles multiple series in one tick and stops when an attack defeats the castle', () => {
    const session = game(60);
    const first = addSpider(session, 'threeHeaded', 2, 1, 50);
    const second = addSpider(session, 'twoHeadedFast', 3, 1, 50);
    session.tick(0.01);
    expect(damageEvents(session)).toHaveLength(2);
    const perHit = session.state.rules.value('incomingDamage', 50);
    session.state.hp = perHit + 1;
    session.tick(1);
    expect(damageEvents(session)).toEqual([
      { type: 'damage', spiderId: first.id, breachLane: 2, hp: perHit, energy: 0 },
      { type: 'damage', spiderId: second.id, breachLane: 3, hp: perHit, energy: 0 },
    ]);
    expect(session.state.phase).toBe('gameOver');
    expect(session.state.fatalHit).toEqual({ spider: 'twoHeadedFast', damage: perHit });
  });

  it.each(['superFast', 'twoHeadedFast'] as const)('piercing %s hits apply no debuffs', (type) => {
    const session = new GameSession('normal', () => 0);
    session.upgradeTalent('hunterMastery');
    session.confirmLevelUp();
    session.state.level = 70;
    session.state.character.setModifiers('test:breach', [
      { stat: 'spawnProbability', kind: 'percent', value: -100 },
      { stat: 'dodgeChance', kind: 'percent', value: -100 },
    ]);
    session.refreshStats();
    addSpider(session, type, 0, 1, 20);
    session.tick(0.01);
    session.tick(0.25);
    const events = damageEvents(session);
    expect(events).toHaveLength(type === 'twoHeadedFast' ? 2 : 1);
    expect(events).toEqual(events.map(() => expect.objectContaining({ piercing: true })));
    expect(session.state.activeEffects.filter((effect) => effect.kind === 'debuff')).toEqual([]);
  });
});

describe('the antimagic shell in combat', () => {
  it('absorbs lightning while letting the projectile remove the shell', () => {
    const session = magicArena(40);
    session.talents.loadFromSave([{ id: 'lightningArrows', rank: 1 }]);
    session.refreshStats();
    const armored = addNearbySpider(session, 'antimagic', 3);
    const neighbor = addSpider(session, 'normal', 4);
    expect(session.activateAbility('lightningArrows')).toBe('activated');
    expect(session.shootLane(3)).toBe('shot');
    session.tick(0.06);
    expect(armored).toMatchObject({ type: 'normal', hits: 1, dying: false });
    expect(session.state.chainLightning).toEqual([]);
    session.tick(0.5);
    expect(neighbor).toMatchObject({ hits: 1, dying: false });
    expect(session.drainEvents().some((event) => event.type === 'lightning')).toBe(false);
    session.tick(session.state.archers[3].remainingCooldown);
    expect(session.shootLane(3)).toBe('shot');
    session.tick(0.05);
    expect(armored.dying).toBe(true);
  });

  it('stops incoming chain lightning and resists nearby magic and slows', () => {
    const session = magicArena(40);
    session.talents.loadFromSave([
      { id: 'lightningArrows', rank: 1 },
      { id: 'improvedLightning', rank: 1 },
      { id: 'fireExplosion', rank: 6 },
      { id: 'permafrost', rank: 10 },
      { id: 'iceArrows', rank: 5 },
    ]);
    session.state.character.setModifiers('test:magic', [
      { stat: 'fireExplosion.chance', kind: 'flat', value: 1 },
      { stat: 'globalSpiderSlow', kind: 'flat', value: 0.15 },
      { stat: 'iceArrows.chance', kind: 'flat', value: 1 },
    ]);
    const armed = addNearbySpider(session, 'antimagic', 3, 0.7, 20, 0.02);
    const normal = addNearbySpider(session, 'normal', 2, 0.7);
    const last = addSpider(session, 'normal', 4, 0.2);
    session.refreshStats();
    expect(session.activateAbility('blizzard')).toBe('activated');
    expect(armed.slowFactor).toBe(1);
    expect(session.activateAbility('lightningArrows')).toBe('activated');
    expect(session.shootLane(2)).toBe('shot');
    session.tick(0.06);
    expect(normal.dying).toBe(true);
    expect(session.state.chainLightning[0]).toMatchObject({ targetId: armed.id, jumps: 2 });
    const y = armed.y;
    session.tick(1.25);
    expect(armed.y).toBeCloseTo(y + armed.speed * 1.25);
    expect(session.state.chainLightning).toEqual([]);
    expect(armed).toMatchObject({ type: 'antimagic', hits: 2, rootTimer: 0, dying: false });
    expect(last).toMatchObject({ hits: 1, dying: false });
    const events = session.drainEvents();
    expect(events).toContainEqual(expect.objectContaining({ type: 'fireExplosion' }));
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'lightning', to: expect.objectContaining({ lane: 3 }) }),
    );
    expect(events).not.toContainEqual(
      expect.objectContaining({ type: 'lightning', to: expect.objectContaining({ lane: 4 }) }),
    );
  });

  it('applies passive slows and Ice Arrows after the projectile breaks the shell', () => {
    const session = magicArena(40);
    session.talents.loadFromSave([
      { id: 'permafrost', rank: 10 },
      { id: 'iceArrows', rank: 5 },
    ]);
    session.state.character.setModifiers('test:slow', [
      { stat: 'globalSpiderSlow', kind: 'flat', value: 0.15 },
      { stat: 'iceArrows.chance', kind: 'flat', value: 1 },
    ]);
    session.refreshStats();
    const armored = addNearbySpider(session, 'antimagic', 4, 0.7, 20, 0.01);
    expect(session.shootLane(4)).toBe('shot');
    session.tick(0.06);
    expect(armored).toMatchObject({ type: 'normal', hits: 1, rootTimer: 2 });
    const y = armored.y;
    session.tick(2);
    expect(armored.y).toBeCloseTo(y);
    session.tick(1);
    expect(armored.y).toBeCloseTo(y + 0.0051);
  });

  it('survives Armageddon until an arrow strips the shell during the burn', () => {
    const session = magicArena(40);
    const armored = addNearbySpider(session, 'antimagic', 0);
    const ordinary = addSpider(session, 'normal', 1);
    expect(session.activateAbility('armageddon')).toBe('activated');
    session.tick(session.state.stats['armageddon.charge']);
    expect(ordinary.dying).toBe(true);
    expect(armored).toMatchObject({ hits: 2, dying: false });
    expect(session.shootLane(0)).toBe('shot');
    session.tick(0.06);
    expect(armored).toMatchObject({ type: 'normal', hits: 1, dying: true, killedByArrow: false });
  });

  it.each([
    [0.949, true],
    [0.94, false],
  ])('uses the actual hit time when the burn ends in the same tick (position %s)', (y, dies) => {
    const session = magicArena(40);
    const armored = addSpider(session, 'antimagic', 0, y);
    expect(session.activateAbility('armageddon')).toBe('activated');
    const stats = session.state.stats;
    session.tick(stats['armageddon.charge'] + stats['armageddon.duration'] - 0.015);
    expect(session.shootLane(0)).toBe('shot');
    session.tick(0.06);
    expect(armored).toMatchObject({ type: 'normal', hits: 1, dying: dies });
  });

  it.each(['volley', 'aimedFire'] as const)('allows an arrow from %s to pierce the shell', (id) => {
    const session = magicArena(60);
    const armored = addNearbySpider(session, 'antimagic', 8);
    session.talents.loadFromSave([{ id: 'aimedFire', rank: 1 }]);
    session.refreshStats();
    expect(session.activateAbility(id)).toBe('activated');
    if (id === 'aimedFire') session.tick(1);
    session.tick(0.06);
    expect(armored.hits).toBe(id === 'volley' ? 1 : 0);
  });
});

describe('migration to spider attack series', () => {
  it('loads a version 37 run with legacy poison and a curse from before the new unlocks', () => {
    const session = game(55);
    const { pendingBreachAttacks: _pendingBreachAttacks, ...state } = snapshot(session).state;
    const previous = {
      ...snapshot(session),
      version: 37,
      state: { ...state, curseTimer: 20, poisonTimer: 34, poisonTickTimer: 2, poisonDamage: [100] },
    };
    const migrated = parseSave(previous)!;
    expect(migrated.version).toBe(39);
    expect(migrated.state).toMatchObject({
      pendingBreachAttacks: [],
      poisonTimer: 34,
      curseTimer: 20,
    });
    const loaded = restore(migrated, noRandomProc);
    loaded.tick(2);
    expect(loaded.state).toMatchObject({
      pendingBreachAttacks: [],
      poisonTimer: 32,
      curseTimer: 18,
    });
    expect(parseSave(snapshot(loaded))).toEqual(snapshot(loaded));
  });
});
