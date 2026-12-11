import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/domain/GameSession.js';
import { GameRules } from '../src/domain/rules/GameRules.js';
import { normalConfig } from '../src/content/normal.js';
import { DIFFICULTIES } from '../src/content/difficulties.js';
import { ITEM_CATALOG } from '../src/content/items.js';
import { TALENTS, TALENT_ORDER } from '../src/content/talents.js';
import { ABILITIES, ABILITY_ORDER } from '../src/content/abilities.js';
import { STATS } from '../src/domain/rules/stats.js';
import { salePrice } from '../src/domain/rules/economy.js';
import { computeItemPrice } from '../src/domain/rules/economy.js';
import { itemModifiers } from '../src/domain/rules/itemModifiers.js';
import { Character } from '../src/domain/model/Character.js';

describe('talent strength and independent sources', () => {
  it('treats two ranks of a +5% talent as one +10% bonus', () => {
    const session = new GameSession('normal');
    session.talents.loadFromSave([{ id: 'improvedEndurance', rank: 2 }]);
    session.refreshStats();
    expect(session.state.stats.endurance).toBe(30);
    expect(session.talents.getModifiers()).toEqual([
      { source: 'talent:improvedEndurance', stat: 'endurance', kind: 'percent', value: 10 },
    ]);
  });
  it('applies improved attribute growth retroactively for every rank', () => {
    const session = new GameSession('normal');
    session.state.level = 10;
    session.state.pendingTalentPoints = 6;
    for (const talent of ['improvedEndurance', 'improvedAgility', 'improvedIntellect'] as const)
      for (let rank = 0; rank < 2; rank++) expect(session.upgradeTalent(talent)).toBe(true);

    expect(session.state.stats).toMatchObject({
      endurance: 68, // (27 + (2.3 + 1.6) × 9) × 1.1
      agility: 58, // (23 + (1.7 + 1.6) × 9) × 1.1
      intellect: 52, // (16 + (1.9 + 1.6) × 9) × 1.1
      armor: 136,
    });
  });
  it('multiplies independent cooldown reductions and leaves Preparation cooldown to Quick Instinct', () => {
    const session = new GameSession('normal');
    session.talents.loadFromSave([
      { id: 'rapidFire', rank: 2 },
      { id: 'quickInstinct', rank: 2 },
      { id: 'improvedPrep', rank: 1 },
    ]);
    session.refreshStats();
    expect(session.state.stats['volley.cooldown']).toBe(30.69); // 36 × .90 × .96 × 2^(-23/1200)
    expect(session.state.stats['prep.cooldown']).toBe(57.6); // 60 × .96
    expect(session.state.stats.shootCooldown).toBe(2.66);
  });
  it('adds flat item, intellect and tireless regeneration', () => {
    const session = new GameSession('normal');
    session.talents.loadFromSave([{ id: 'tireless', rank: 2 }]);
    session.items.buyItem('c068');
    session.refreshStats();
    expect(session.state.stats.energyRegen).toBe(12.11);
  });
  it('all modifiers of different equipped items work on the same ability', () => {
    const session = new GameSession('normal');
    session.upgradeTalent('hunterArsenal');
    session.state.coins = 100000;
    const item = ITEM_CATALOG.find(
      (item) => item.abilityMod?.modType === 'effectBoost' && item.abilityMod.abilityId === 'prep',
    )!;
    const cooldownItem = ITEM_CATALOG.find(
      (item) =>
        item.abilityMod?.modType === 'cooldownReduction' && item.abilityMod.abilityId === 'prep',
    )!;
    expect(session.buyItem(item.id)).toBe(true);
    expect(session.buyItem(cooldownItem.id)).toBe(true);
    const percent = item.abilityMod!.value;
    expect(session.state.stats['prep.restore']).toBe(
      Math.round((250 + Math.floor(session.state.stats.intellect / 3)) * (1 + percent)),
    );
    expect(session.state.stats['prep.cooldown']).toBe(60 - cooldownItem.abilityMod!.value);
    expect(
      session.items.getModifiers().filter((modifier) => modifier.stat === 'prep.restore'),
    ).toHaveLength(1);
  });
  it('stacks defenses from a talent and two items independently', () => {
    const session = new GameSession('normal');
    session.talents.loadFromSave([{ id: 'spiderArmor', rank: 2 }]);
    session.state.coins = 100000;
    expect(session.upgradeTalent('hunterArsenal')).toBe(true);
    expect(session.buyItem('c055')).toBe(true);
    expect(session.buyItem('c046')).toBe(true);
    expect(session.state.rules.value('incomingDamage', 1000)).toBe(225); // 1000 × .25 × .90
  });
  it.each(TALENT_ORDER)('validates rank and unlock constraints: %s', (id) => {
    const session = new GameSession('normal');
    const talent = session.talents.getTalent(id);
    expect(session.talents.canUpgrade(id)).toBe(talent.tier === 1);
    session.talents.loadFromSave(
      TALENT_ORDER.filter((other) => other !== id).map((id) => ({ id, rank: 999 })),
    );
    expect(session.upgradeTalent(id)).toBe(true);
    session.talents.loadFromSave([{ id, rank: 99999 }]);
    expect(session.talents.getRank(id)).toBe(talent.maxRanks);
    expect(session.talents.upgrade(id)).toBe(false);
    session.talents.loadFromSave([{ id, rank: -1 }]);
    expect(session.talents.getRank(id)).toBe(0);
    expect(
      TALENTS[id].effects.length > 0 ||
        TALENTS[id].scaling !== undefined ||
        id === 'masochism' || // Resource payment is handled by the session's combat commands.
        id === 'learningFromMistakes' ||
        id === 'enthusiasm' ||
        ABILITY_ORDER.some((ability) => ABILITIES[ability].talent === id),
    ).toBe(true);
  });
});

describe('primary attribute sources', () => {
  it('stores three primary attributes independently of old same-name talents', () => {
    const session = new GameSession('normal');
    session.state.character.setBase('agility', 53);
    session.state.character.setModifiers('equipment', [
      { stat: 'agility', kind: 'flat', value: 9 },
    ]);
    session.state.character.setModifiers('buff', [{ stat: 'agility', kind: 'percent', value: 20 }]);
    session.refreshStats();
    expect(session.state.stats.agility).toBe(74);
    expect(session.state.stats.maxEnergy).toBe(100);
    session.state.character.removeModifiers('buff');
    session.refreshStats();
    expect(session.state.stats.agility).toBe(62);
  });
  it('replaces a source and rejects invalid bases', () => {
    const character = new Character();
    character.setModifiers('x', [{ stat: 'intellect', kind: 'flat', value: 3 }]);
    character.setModifiers('x', [{ stat: 'intellect', kind: 'flat', value: 7 }]);
    expect(character.getModifiers()).toHaveLength(1);
    expect(() => character.setBase('agility', -1)).toThrow();
    character.restoreBase({});
    expect(character.base).toEqual({ endurance: 27, agility: 23, intellect: 16 });
  });
});

describe('content contracts', () => {
  it('retains all difficulties, talents, abilities and unique items', () => {
    expect(Object.keys(DIFFICULTIES)).toHaveLength(3);
    expect(TALENT_ORDER).toHaveLength(53);
    expect(ABILITY_ORDER).toHaveLength(14);
    expect(new Set(ITEM_CATALOG.map((item) => item.id)).size).toBe(ITEM_CATALOG.length);
  });
  it.each(ITEM_CATALOG)('every item is valid, priced and resolves: $id $name', (item) => {
    expect(Number.isInteger(item.price)).toBe(true);
    expect(item.price).toBeGreaterThan(0);
    expect(item.price).toBe(computeItemPrice(item));
    const rules = new GameRules(normalConfig, itemModifiers(item, 'item'));
    for (const value of Object.values(rules.snapshot())) expect(Number.isFinite(value)).toBe(true);
    expect(salePrice(item.price)).toBe(Math.floor(item.price / 2));
  });
  it.each([
    ['easy', 0.000495],
    ['normal', 0.000463],
    ['hard', 0.000484],
  ] as const)('uses difficulty config for %s', (name, initialSpawnProbability) => {
    const config = DIFFICULTIES[name];
    const rules = new GameRules(config);
    expect(rules.levelDuration(1)).toBe(16);
    expect(rules.levelDuration(20)).toBe(54);
    expect(rules.spawnProbability(1)).toBe(initialSpawnProbability);
    expect(rules.value('coinsPerSec')).toBeCloseTo(config.coinsPerSec);
    expect(rules.spawnProbability(1_000_000)).toBe(1);
  });
  it('assigns a rounding policy to every tunable value', () => {
    for (const definition of Object.values(STATS))
      expect(definition.policy.digits).toBeGreaterThanOrEqual(0);
  });
});
