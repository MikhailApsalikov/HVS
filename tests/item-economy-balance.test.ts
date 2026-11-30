import { describe, expect, it } from 'vitest';
import { ITEM_CATALOG, ITEM_MAP } from '../src/content/items.js';
import { GameSession } from '../src/domain/GameSession.js';
import { parseSave, restore, snapshot } from '../src/domain/save.js';
import { addNearbySpider } from './helpers.js';

describe('rebalanced equipment prices through session commands', () => {
  it.each([
    ['c068', 103],
    ['c-regen-flow', 655],
    ['r-regen-potion', 2140],
    ['c076', 4416],
    ['c078', 606],
    ['c086', 4416],
    ['c088', 600],
    ['c-crit-focus', 1350],
    ['e008', 12768],
    ['c-block-charm', 600],
    ['c-block-bracelet', 1350],
    ['r-block-sigil', 2760],
    ['r-block-rune', 4313],
    ['e-block-heart', 12768],
    ['e018', 13967],
    ['e006', 36487],
    ['l021', 28882],
    ['l010', 23117],
    ['l024', 21835],
    ['l027', 44107],
  ] as const)('buys and sells %s at its recalibrated price of %s', (id, price) => {
    const session = new GameSession('normal');
    expect(ITEM_MAP.get(id)?.price).toBe(price);
    session.state.coins = price - 1;
    expect(session.buyItem(id)).toBe(false);
    expect(session.state.coins).toBe(price - 1);
    expect(session.items.inventory).toEqual([]);
    session.state.coins = price;
    expect(session.buyItem(id)).toBe(true);
    expect(session.state.coins).toBe(0);
    const loaded = restore(parseSave(snapshot(session))!);
    expect(loaded.items.inventory).toEqual([id]);
    expect(loaded.sellItem(0)).toBe(true);
    expect(loaded.state.coins).toBe(Math.floor(price / 2));
  });

  it.each([
    ['c068', 10.11],
    ['c-regen-flow', 10.61],
    ['r-regen-potion', 11.11],
    ['c076', 11.61],
    ['e018', 13.21],
  ] as const)('restores fractional energy from %s over game time', (id, regeneration) => {
    const session = new GameSession('normal', () => 0.999999);
    session.state.coins = 100000;
    expect(session.buyItem(id)).toBe(true);
    expect(session.state.stats.energyRegen).toBe(regeneration);
    session.state.character.setModifiers('test:quiet', [
      { stat: 'spawnProbability', kind: 'percent', value: -100 },
    ]);
    session.refreshStats();
    session.state.phase = 'playing';
    session.state.energy = 0;
    session.tick(2);
    expect(session.state.energy).toBeCloseTo(regeneration * 2);
  });

  it.each([
    ['r-battle-rhythm', 'rare', 1450, 1, 1, 0],
    ['r-hunters-zeal', 'epic', 10214, 2, 2, 0],
    ['r-tide-rune', 'rare', 2836, 1.5, 1, 0],
    ['e-victors-chalice', 'legendary', 33934, 2.5, 3, 2],
  ] as const)(
    '%s adds its energy regeneration and kill rewards after purchase',
    (id, rarity, price, regeneration, energyPerKill, coinsPerKill) => {
      expect(ITEM_MAP.get(id)).toMatchObject({ rarity, price });
      const control = new GameSession('normal', () => 0.999999);
      const equipped = new GameSession('normal', () => 0.999999);
      equipped.state.coins = price;
      expect(equipped.buyItem(id)).toBe(true);
      expect(equipped.state.coins).toBe(0);

      for (const session of [control, equipped]) {
        expect(session.upgradeTalent('hunterMastery')).toBe(true);
        session.confirmLevelUp();
        session.state.energy = 30;
        session.tick(1);
      }
      expect(equipped.state.energy - control.state.energy).toBeCloseTo(regeneration);

      const coinDifference = equipped.state.coins - control.state.coins;
      for (const session of [control, equipped]) {
        addNearbySpider(session);
        expect(session.shootLane(0)).toBe('shot');
      }
      const energyDifference = equipped.state.energy - control.state.energy;
      for (const session of [control, equipped]) {
        session.tick(0.4);
        expect(session.state.spiders.size).toBe(0);
      }
      expect(equipped.state.energy - control.state.energy - energyDifference).toBeCloseTo(
        regeneration * 0.4 + energyPerKill,
      );
      expect(equipped.state.coins - control.state.coins - coinDifference).toBe(coinsPerKill);
    },
  );

  it('reduces ordinary shot cost with the chalice and stacks with Hunter Mastery', () => {
    const session = new GameSession('normal', () => 0.999999);
    const baseCost = session.state.currentShootCost;
    const volleyCost = session.state.stats['volley.cost'];
    session.state.coins = 33934;
    expect(session.buyItem('e-victors-chalice')).toBe(true);
    expect(session.state.currentShootCost).toBe(baseCost - 2);
    expect(session.state.stats['volley.cost']).toBe(volleyCost);
    expect(session.upgradeTalent('hunterMastery')).toBe(true);
    expect(session.confirmLevelUp()).toBe(true);

    const loaded = restore(parseSave(snapshot(session))!);
    const discountedCost = baseCost - 4;
    expect(loaded.state.currentShootCost).toBe(discountedCost);
    loaded.state.energy = discountedCost - 1;
    expect(loaded.shootLane(0)).toBe('not_enough_energy');
    loaded.state.energy = discountedCost;
    expect(loaded.shootLane(0)).toBe('shot');
    expect(loaded.state.energy).toBe(0);
  });

  it('keeps only the half-energy starter below 250 because its next variant costs 655', () => {
    expect(ITEM_CATALOG.filter((item) => item.price < 250).map((item) => item.id)).toEqual([
      'c068',
    ]);
    expect(ITEM_MAP.get('c-regen-flow')?.price).toBe(655);
    const chances = ITEM_CATALOG.flatMap((item) =>
      item.stats.filter((stat) => stat.type === 'criticalShotChance').map((stat) => stat.value),
    );
    expect(chances).toContain(0.03);
    expect(chances).toContain(0.05);
    expect(
      ITEM_CATALOG.filter((item) => item.name === 'Око сокола').map((item) => item.id),
    ).toEqual(['e008']);
  });
});

describe('retired cheap equipment in previous-version saves', () => {
  it.each([
    ['c001', 38],
    ['c001-agility', 38],
    ['c001-intellect', 38],
    ['c056', 43],
    ['c-shield', 50],
    ['c022', 91],
  ] as const)('refunds every removed %s once at its former full price', (id, refund) => {
    const session = new GameSession('normal');
    const previous = {
      ...snapshot(session),
      abilities: snapshot(session).abilities.slice(0, 12),
      version: 20,
      inventory: [id, id],
    };
    const loaded = restore(parseSave(previous)!);
    expect(loaded.items.inventory).toEqual([]);
    expect(loaded.state.coins).toBe(session.state.coins + refund * 2);
    expect(loaded.buyItem(id)).toBe(false);
    const saved = snapshot(loaded);
    expect(saved.version).toBe(37);
    expect(snapshot(restore(parseSave(saved)!))).toEqual(saved);
  });
});
