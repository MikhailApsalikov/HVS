import { describe, expect, it } from 'vitest';
import type { GameSession } from '../src/domain/GameSession.js';
import { WORLD } from '../src/domain/rules/world.js';
import { parseSave, restore, snapshot } from '../src/domain/save.js';
import type { TalentId } from '../src/domain/types.js';
import { addSpider, game } from './helpers.js';
import { playerEffectDescription } from '../src/ui/presenters.js';

function maxEnergy(session: GameSession, amount: number) {
  session.state.character.removeModifiers('test:max-energy');
  session.refreshStats();
  session.state.character.setModifiers('test:max-energy', [
    { stat: 'maxEnergy', kind: 'flat', value: amount - session.state.maxEnergy },
  ]);
  session.refreshStats();
  session.state.energy = amount;
}

function arena(rank: number, talents: { id: TalentId; rank: number }[] = []) {
  const session = game(8);
  session.talents.loadFromSave([{ id: 'fireExplosion', rank }, ...talents]);
  session.state.levelTimer = session.state.levelTimerMax = 100;
  session.state.character.setModifiers('test:arena', [
    { stat: 'spawnProbability', kind: 'percent', value: -100 },
    { stat: 'energyRegen', kind: 'percent', value: -100 },
  ]);
  maxEnergy(session, 250);
  return session;
}

describe('Fire Volley through the volley slot', () => {
  it('requires the talent and unlocks at exactly 250 maximum energy', () => {
    const unlearned = arena(0);
    expect(unlearned.activateAbility('fireVolley')).toBe('level_locked');
    expect(unlearned.activateAbility('volley')).toBe('activated');
    expect(unlearned.state.arrows.size).toBe(4);

    const session = arena(1);
    const { state } = session;
    maxEnergy(session, 249);
    expect(state.maxEnergy).toBe(249);
    expect(state.abilityInSlot('volley')).toBe('volley');
    expect(session.activateAbility('fireVolley')).toBe('level_locked');
    expect(session.activateAbility('volley')).toBe('activated');
    expect(state.arrows.size).toBe(4);

    maxEnergy(session, 250);
    expect(state.abilityInSlot('volley')).toBe('fireVolley');
    expect(session.activateAbility('volley')).toBe('on_cooldown');
    session.tick(state.getAbility('volley').remainingCooldown + 0.01);
    expect(session.activateAbility('volley')).toBe('activated');
    maxEnergy(session, 249);
    expect(state.abilityInSlot('volley')).toBe('volley');
    expect(session.activateAbility('fireVolley')).toBe('level_locked');
    expect(session.activateAbility('volley')).toBe('on_cooldown');
  });

  it('charges 250 energy, fires on every lane and ignores ordinary Volley upgrades', () => {
    const session = arena(1, [
      { id: 'volleyMastery', rank: 5 },
      { id: 'rapidFire', rank: 5 },
      { id: 'masochism', rank: 5 },
      { id: 'hunterArsenal', rank: 2 },
    ]);
    session.items.loadFromSave(['l007', 'l008', 'l009'], session.state.stats.inventorySlots);
    session.refreshStats();
    const { state } = session;
    expect(state.stats['volley.cost']).toBeLessThan(100);
    expect(state.stats['volley.cooldown']).toBeLessThan(36);
    state.energy = 249;
    state.hp = state.maxHp;
    expect(session.activateAbility('volley')).toBe('not_enough_energy');
    expect(state.energy).toBe(249);
    expect(state.hp).toBe(state.maxHp);
    state.energy = 250;
    for (let lane = 0; lane < WORLD.lanes; lane++) addSpider(session, 'normal', lane, 0.95);

    expect(session.activateAbility('volley')).toBe('activated');
    expect([...state.arrows.values()].map((arrow) => [arrow.lane, arrow.fiery])).toEqual(
      Array.from({ length: WORLD.lanes }, (_, lane) => [lane, true]),
    );
    expect(state.getAbility('fireVolley').remainingCooldown).toBe(1);
    expect(session.activateAbility('volley')).toBe('on_cooldown');
    session.tick(0.4);
    expect(state.spiders.size).toBe(0);
    expect(state.energy).toBe(0);
    expect(session.drainEvents().filter((event) => event.type === 'fireExplosion')).toHaveLength(
      WORLD.lanes,
    );
  });

  it.each([1, 6])('uses the current rank %s for the explosion area', (rank) => {
    const session = arena(rank);
    const direct = addSpider(session, 'fat', 4, 0.95);
    const adjacent = addSpider(session, 'normal', 3, 0.85);
    expect(session.activateAbility('fireVolley')).toBe('activated');
    session.tick(0.05);
    expect(direct.dying).toBe(true);
    expect(adjacent.dying).toBe(rank === 6);
    expect(session.drainEvents().filter((event) => event.type === 'fireExplosion')).toEqual([
      expect.objectContaining({ lane: 4, radius: session.state.stats['fireExplosion.radius'] }),
    ]);
  });

  it('keeps general ability discounts and cooldown resets', () => {
    const session = arena(1, [
      { id: 'quickInstinct', rank: 2 },
      { id: 'economy', rank: 1 },
      { id: 'recharge', rank: 1 },
    ]);
    expect(session.activateAbility('fireVolley')).toBe('activated');
    expect(session.state.energy).toBe(10);
    expect(session.state.getAbility('fireVolley').remainingCooldown).toBe(0.96);
    const debuff = session.state.activeEffects.find(({ id }) => id === 'fireVolleyCost')!;
    expect(debuff.remaining).toBe(24);
    expect(playerEffectDescription(debuff)).toContain('повышена на 96 энергии');
    session.state.energy = session.state.maxEnergy;
    expect(session.activateAbility('recharge')).toBe('activated');
    expect(session.activateAbility('fireVolley')).toBe('not_enough_energy');
    expect(session.state.stats['fireVolley.cost']).toBe(336);
  });

  it('adds cost stacks and refreshes their shared timer, including after loading', () => {
    const session = arena(1);
    maxEnergy(session, 1500);
    expect(session.activateAbility('volley')).toBe('activated');
    expect(session.state.stats['fireVolley.cost']).toBe(350);
    expect(session.state.fireVolleyCostTimer).toBe(25);
    session.tick(1);
    expect(session.activateAbility('volley')).toBe('activated');
    expect(session.state.energy).toBe(900);
    expect(session.state.stats['fireVolley.cost']).toBe(450);
    expect(session.state.activeEffects).toContainEqual(
      expect.objectContaining({ id: 'fireVolleyCost', stacks: 2, remaining: 28 }),
    );
    session.tick(1);
    expect(session.activateAbility('volley')).toBe('activated');
    expect(session.state.fireVolleyCostTimer).toBe(31);
    session.tick(2);
    const resumed = restore(parseSave(snapshot(session))!);
    expect(resumed.state.stats['fireVolley.cost']).toBe(550);
    resumed.tick(28);
    expect(resumed.state.stats['fireVolley.cost']).toBe(550);
    expect(resumed.state.activeEffects).toContainEqual(
      expect.objectContaining({ id: 'fireVolleyCost', stacks: 3, remaining: 1 }),
    );
    resumed.tick(1);
    expect(resumed.state.stats['fireVolley.cost']).toBe(250);
    expect(resumed.state.activeEffects.some(({ id }) => id === 'fireVolleyCost')).toBe(false);
  });

  it('leaves Lightning Arrows charges untouched by fire arrows', () => {
    const session = arena(1, [{ id: 'lightningArrows', rank: 1 }]);
    maxEnergy(session, 500);
    expect(session.activateAbility('lightningArrows')).toBe('activated');
    expect(session.activateAbility('volley')).toBe('activated');
    expect(session.state.lightningCharges).toEqual(Array(WORLD.lanes).fill(1));
    expect([...session.state.arrows.values()].every((arrow) => arrow.lightningJumps === 0)).toBe(
      true,
    );
    expect(session.shootLane(0)).toBe('shot');
    expect([...session.state.arrows.values()].at(-1)?.lightningJumps).toBe(1);
  });

  it('loads legacy stacks with the longest remaining duration as their shared timer', () => {
    const saved = snapshot(arena(1));
    const legacy = {
      ...saved,
      version: 40,
      state: { ...saved.state, fireVolleyCostStacks: [1, 3] },
    };
    const resumed = restore(parseSave(legacy)!);
    resumed.tick(1);
    expect(resumed.state.stats['fireVolley.cost']).toBe(450);
    expect(resumed.state.activeEffects).toContainEqual(
      expect.objectContaining({ id: 'fireVolleyCost', stacks: 2, remaining: 2 }),
    );
    resumed.tick(2);
    expect(resumed.state.stats['fireVolley.cost']).toBe(250);
    expect(
      parseSave({ ...legacy, state: { ...legacy.state, fireVolleyCostStacks: [3, 1] } }),
    ).toBeNull();
  });

  it('preserves fire arrows and accepts previous saves with ordinary arrows in flight', () => {
    const session = arena(1);
    const ordinary = addSpider(session, 'fat', 8, 0.95);
    expect(session.shootLane(8)).toBe('shot');
    const previous = JSON.parse(JSON.stringify(snapshot(session)));
    expect(previous.arrows[0]).not.toHaveProperty('fiery');
    previous.version = 39;
    delete previous.state.fireVolleyCostStacks;
    delete previous.state.lightningShieldPeriodicTimer;
    const loaded = restore(parseSave(previous)!, () => 0.999999);
    loaded.tick(0.05);
    expect(loaded.state.spiders.get(ordinary.id)?.dying).toBe(false);
    expect(loaded.drainEvents()).toEqual([]);

    session.state.arrows.clear();
    session.state.energy = 250;
    expect(session.activateAbility('fireVolley')).toBe('activated');
    const current = JSON.parse(JSON.stringify(snapshot(session)));
    const resumed = restore(parseSave(current)!, () => 0.999999);
    expect(resumed.activateAbility('volley')).toBe('on_cooldown');
    resumed.tick(0.05);
    expect(resumed.state.spiders.get(ordinary.id)?.dying).toBe(true);
    expect(resumed.drainEvents()).toEqual([expect.objectContaining({ type: 'fireExplosion' })]);
    current.arrows[0].fiery = 'invalid';
    expect(parseSave(current)).toBeNull();
  });
});
