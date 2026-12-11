import { describe, expect, it } from 'vitest';
import { ITEM_MAP } from '../src/content/items.js';
import { GameSession } from '../src/domain/GameSession.js';
import type { StatModifier } from '../src/domain/rules/stats.js';
import { parseSave, restore, snapshot } from '../src/domain/save.js';
import type { TalentId } from '../src/domain/types.js';
import { generateItemSvg } from '../src/ui/ItemSpriteGenerator.js';
import { itemTooltip } from '../src/ui/itemPresentation.js';
import { abilityDescription, playerEffectDescription } from '../src/ui/presenters.js';
import { addSpider } from './helpers.js';

function shop(talents: readonly { id: TalentId; rank: number }[] = []) {
  const session = new GameSession('normal', () => 0.999999, { level: 60, coins: 1_000_000 });
  session.talents.loadFromSave([{ id: 'hunterArsenal', rank: 5 }, ...talents]);
  session.state.character.setModifiers('test:arena', [
    { stat: 'spawnProbability', kind: 'percent', value: -100 },
    { stat: 'dodgeChance', kind: 'percent', value: -100 },
  ]);
  session.state.pendingTalentPoints = 0;
  session.refreshStats();
  return session;
}

function start(session: GameSession) {
  expect(session.confirmLevelUp()).toBe(true);
  return session.state;
}

const lightningTalents = [
  { id: 'lightningArrows', rank: 1 },
  { id: 'lightningShield', rank: 1 },
  { id: 'improvedLightning', rank: 1 },
] as const;

describe('heirlooms through session commands', () => {
  it('adds four equal-attribute items and stacks their level time reductions', () => {
    const session = shop();
    const base = session.state.stats;
    const baseTime = session.state.rules.levelDuration(60);
    let cost = 0;
    for (const [id, price, points] of [
      ['h001', 50000, 200],
      ['h002', 75000, 280],
      ['h003', 100000, 350],
      ['h004', 200000, 620],
    ] as const) {
      const item = ITEM_MAP.get(id)!;
      expect(Math.abs(item.price - price)).toBeLessThan(price * 0.025);
      expect(item.stats.map(({ value }) => value)).toEqual([points, points, points]);
      expect(generateItemSvg(item)).not.toContain('>?</text>');
      expect(itemTooltip(item, session.state, '')).toContain('Сокращает длительность уровня');
      expect(session.buyItem(id)).toBe(true);
      cost += item.price;
    }
    const state = start(session);
    expect(state.coins).toBe(1_000_000 - cost);
    expect(state.stats.endurance).toBe(base.endurance + 1450);
    expect(state.stats.agility).toBe(base.agility + 1450);
    expect(state.stats.intellect).toBe(base.intellect + 1450);
    expect(state.levelTimerMax).toBe(
      baseTime - (Math.floor(state.stats.endurance / 25) - Math.floor(base.endurance / 25)) - 60,
    );
  });

  it('reduces direct damage and poison by 10% and boosts health from all endurance', () => {
    const session = shop();
    const before = session.state.stats;
    expect(session.buyItem('h005')).toBe(true);
    const armoredFactor = session.state.stats.damageFactor;
    expect(armoredFactor).toBeCloseTo((1 - session.state.stats.armorReduction) * 0.9);
    expect(session.buyItem('h006')).toBe(true);
    const state = start(session);
    expect(state.maxHp).toBe(before.maxHp + (875 + 1570) * 10 + state.stats.endurance * 5);
    const hit = Math.round(state.stats.damageFactor * 1000);
    addSpider(session, 'poisonous', 0, 1, 1000);
    session.tick(0.001);
    expect(session.drainEvents()).toContainEqual(
      expect.objectContaining({ type: 'damage', hp: hit }),
    );
    expect(state.stats['poison.tickDamage']).toBe(108);
  });

  it('calculates armor from total agility and removes it when the item is sold', () => {
    const session = shop([{ id: 'improvedAgility', rank: 3 }]);
    const armor = session.state.stats.armor;
    expect(session.buyItem('h007')).toBe(true);
    expect(session.state.stats.armor).toBe(armor + session.state.stats.agility * 75);
    expect(session.sellItem(0)).toBe(true);
    expect(session.state.stats.armor).toBe(armor);
  });

  it('applies the rapid shot buff strictly above 100 energy and keeps the crossing shot free of cooldown', () => {
    const session = shop();
    expect(session.buyItem('h008')).toBe(true);
    session.state.character.setModifiers('test:regen', [
      { stat: 'energyRegen', kind: 'flat', value: 12 },
      { stat: 'maxEnergy', kind: 'flat', value: 400 },
    ]);
    session.refreshStats();
    const state = start(session);
    state.energy = 100 + state.currentShootCost;
    const buff = state.activeEffects.find(({ id }) => id === 'rapidShots')!;
    expect(buff).toMatchObject({ kind: 'buff', remaining: null, details: { energyPenalty: 10 } });
    expect(playerEffectDescription(buff)).toContain('без перезарядки');
    expect(state.currentEnergyRegen).toBeCloseTo(state.stats.energyRegen - 10);
    expect(session.shootLane(0)).toBe('shot');
    expect(state.energy).toBe(100);
    expect(state.activeEffects.some(({ id }) => id === 'rapidShots')).toBe(false);
    expect(state.archers[0].isReady).toBe(true);
    expect(session.shootLane(0)).toBe('shot');
    expect(session.shootLane(0)).toBe('blocked');

    state.energy = 99;
    session.tick(0.1);
    expect(state.energy).toBeCloseTo(
      100 + (0.1 - 1 / state.stats.energyRegen) * (state.stats.energyRegen - 10),
    );
    expect(state.archers[0].isReady).toBe(true);
    expect(session.shootLane(0)).toBe('shot');
  });

  it('charges for and continues cross-field arrow lightning after saving', () => {
    const session = shop(lightningTalents);
    expect(session.buyItem('h009')).toBe(true);
    const state = start(session);
    state.energy = 797;
    expect(session.activateAbility('lightningArrows')).toBe('not_enough_energy');
    state.energy = 798;
    expect(session.activateAbility('lightningArrows')).toBe('activated');
    expect(state.energy).toBe(0);
    expect(abilityDescription(state, 'lightningArrows')).toContain('на любой линии поля');
    state.energy = 150;
    const first = addSpider(session, 'normal', 0, 0.94);
    const far = addSpider(session, 'megaFat', 8, 0.45);
    expect(session.shootLane(0)).toBe('shot');
    session.tick(0.05);
    expect(first.dying).toBe(true);
    const save = JSON.parse(JSON.stringify(snapshot(session)));
    expect(save.state.chainLightning).toEqual([expect.objectContaining({ allLanes: true })]);
    const loaded = restore(parseSave(save)!, () => 0.999999);
    loaded.tick(0.6);
    expect(loaded.state.spiders.get(far.id)?.hits).toBe(2);
    expect(loaded.drainEvents()).toContainEqual(
      expect.objectContaining({ type: 'lightning', to: { lane: 8, y: 0.45 } }),
    );
  });

  it('adds 40 energy to reactive and periodic shield procs', () => {
    const session = shop(lightningTalents);
    expect(session.buyItem('h009')).toBe(true);
    const modifiers: Omit<StatModifier, 'source'>[] = [
      { stat: 'energyRegen', kind: 'percent', value: -100 },
      { stat: 'energyPerBreach', kind: 'percent', value: -100 },
    ];
    session.state.character.setModifiers('test:energy', modifiers);
    session.refreshStats();
    const state = start(session);
    state.energy = 160;
    expect(session.activateAbility('lightningShield')).toBe('activated');
    const target = addSpider(session, 'megaFat', 1, 0.45);
    addSpider(session, 'normal', 0, 1, 100);
    session.tick(0.001);
    expect(state.energy).toBe(100);
    expect(target.hits).toBe(2);
    session.tick(12);
    expect(state.energy).toBe(40);
    expect(target.hits).toBe(1);
  });

  it('pays for Recharge before clearing Fire Volley and refilling all energy', () => {
    const session = shop([
      { id: 'recharge', rank: 1 },
      { id: 'fireExplosion', rank: 1 },
    ]);
    expect(session.buyItem('h010')).toBe(true);
    const state = start(session);
    state.energy = state.maxEnergy;
    expect(session.activateAbility('volley')).toBe('activated');
    session.tick(1);
    expect(session.activateAbility('volley')).toBe('activated');
    expect(state.fireVolleyCostStacks).toBe(2);
    state.energy = 64;
    expect(session.activateAbility('recharge')).toBe('not_enough_energy');
    expect(state.fireVolleyCostStacks).toBe(2);
    state.energy = 65;
    expect(session.activateAbility('recharge')).toBe('activated');
    expect(state.energy).toBe(state.maxEnergy);
    expect(state.stats['fireVolley.cost']).toBe(250);
    expect(state.fireVolleyCostStacks).toBe(0);
    expect(state.fireVolleyCostTimer).toBe(0);
    expect(state.getAbility('fireVolley').isReady).toBe(true);
  });
});
