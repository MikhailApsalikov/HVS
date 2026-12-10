import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/domain/GameSession.js';
import { ITEM_CATALOG } from '../src/content/items.js';
import { TALENTS, TALENT_ORDER } from '../src/content/talents.js';
import type { TalentId } from '../src/domain/types.js';
import { parseSave, restore, snapshot } from '../src/domain/save.js';
import { addSpider, game } from './helpers.js';

describe('primary attributes through the session API', () => {
  it('clamps all three primary attributes to one after penalties and on restoration', () => {
    const session = game();
    session.state.character.restoreBase({ endurance: 0, agility: 0, intellect: 0 });
    session.refreshStats();
    expect(session.state.stats).toMatchObject({ endurance: 1, agility: 1, intellect: 1 });
    session.state.character.restoreBase({ endurance: 50, agility: 50, intellect: 50 });
    session.state.character.setModifiers('test:primary-penalties', [
      { stat: 'endurance', kind: 'percent', value: -100 },
      { stat: 'agility', kind: 'flat', value: -300 },
      { stat: 'intellect', kind: 'flat', value: -200 },
    ]);
    session.refreshStats();
    const loaded = restore(parseSave(snapshot(session))!);
    for (const state of [session.state, loaded.state]) {
      expect(state.stats).toMatchObject({ endurance: 1, agility: 1, intellect: 1 });
      expect(state.stats).toMatchObject({ blockPower: 50, maxEnergy: 100, 'heal.amount': 152 });
    }
  });
  it('ignores every arrow-speed modifier while retaining cooldown bonuses on all arrow sources', () => {
    const session = game(60);
    session.talents.loadFromSave([
      { id: 'rapidFire', rank: 7 },
      { id: 'aimedFire', rank: 1 },
    ]);
    session.state.character.setBase('agility', 1500);
    session.state.character.setModifiers('item:speed', [
      { stat: 'arrowSpeed', kind: 'percent', value: 10000 },
      { stat: 'arrowSpeed', kind: 'flat', value: 100 },
      { stat: 'maxEnergy', kind: 'flat', value: 1000 },
      { stat: 'spawnProbability', kind: 'percent', value: -100 },
    ]);
    session.refreshStats();
    session.state.energy = session.state.maxEnergy;
    expect(session.state.stats.shootCooldown).toBe(0.77);
    session.shootLane(0);
    session.activateAbility('volley');
    session.activateAbility('aimedFire');
    session.tick(1);
    expect([...session.state.arrows.values()]).toHaveLength(14);
    expect([...session.state.arrows.values()].every(({ speed }) => speed === 0.333333)).toBe(true);
    expect(session.state.rules.explain('arrowSpeed').modifiers).toEqual([]);
  });
  it('starts with first-level bases and applies growth once on each completed level', () => {
    const session = new GameSession('normal', () => 0.999999);
    expect(session.state.stats).toMatchObject({
      endurance: 27,
      agility: 23,
      intellect: 16,
      armor: 54,
      maxHp: 100,
      maxEnergy: 100,
      hpRegen: 6.88,
      energyRegen: 9.61,
      shootCooldown: 2.96,
      arrowSpeed: 0.333333,
      'volley.cooldown': 35.52,
      'heal.amount': 182,
      'prep.restore': 255,
      coinsPerSec: 4,
    });
    session.upgradeTalent('hunterMastery');
    session.confirmLevelUp();
    for (const [level, endurance, agility, intellect] of [
      [2, 29, 25, 18],
      [3, 32, 26, 20],
      [4, 34, 28, 22],
      [5, 36, 30, 24],
      [6, 39, 32, 26],
      [7, 41, 33, 27],
    ]) {
      session.tick(session.state.levelTimerMax);
      expect(session.state.phase).toBe('levelUp');
      expect(session.upgradeTalent(level < 6 ? 'hunterMastery' : 'agility')).toBe(true);
      expect(session.confirmLevelUp()).toBe(true);
      expect(session.state.stats).toMatchObject({ endurance, agility, intellect });
      expect(session.state.stats.armor).toBe(2 * endurance);
    }
    expect(session.state.maxHp).toBe(110);
    expect(session.state.hp).toBe(110);
    session.refreshStats();
    expect(session.state.stats.endurance).toBe(41);
  });

  it.each([
    [39, 'maxHp', 100],
    [40, 'maxHp', 100],
    [41, 'maxHp', 110],
    [55, 'maxHp', 250],
    [24, 'levelDuration', 17],
    [25, 'levelDuration', 16],
    [49, 'levelDuration', 16],
    [50, 'levelDuration', 15],
    [74, 'levelDuration', 15],
    [75, 'levelDuration', 14],
    [79, 'levelDuration', 14],
    [80, 'levelDuration', 14],
    [159, 'levelDuration', 11],
    [160, 'levelDuration', 11],
    [240, 'levelDuration', 10],
    [100000, 'levelDuration', 10],
    [99, 'energyPerBreach', 0],
    [100, 'energyPerBreach', 1],
    [200, 'energyPerBreach', 2],
    [239, 'coinsPerKill', 0],
    [240, 'coinsPerKill', 1],
    [480, 'coinsPerKill', 2],
    [39, 'coinsPerSec', 4],
    [40, 'coinsPerSec', 4.1],
    [79, 'coinsPerSec', 4.1],
    [80, 'coinsPerSec', 4.2],
    [120, 'coinsPerSec', 4.3],
    [1, 'hpRegen', 5.84],
    [55, 'hpRegen', 8],
    [55, 'armor', 110],
    [19, 'blockPower', 50],
    [20, 'blockPower', 51],
    [39, 'blockPower', 51],
    [40, 'blockPower', 52],
  ] as const)('endurance %s resolves %s to %s at its threshold', (value, stat, expected) => {
    const session = new GameSession('normal');
    session.state.character.setBase('endurance', value);
    session.refreshStats();
    expect(
      stat === 'levelDuration' ? session.state.rules.levelDuration(1) : session.state.stats[stat],
    ).toBe(expected);
  });

  it.each([
    [11, 'shootCooldown', 2.98],
    [12, 'shootCooldown', 2.98],
    [23, 'shootCooldown', 2.96],
    [24, 'shootCooldown', 2.96],
    [1200, 'shootCooldown', 1.5],
    [2400, 'shootCooldown', 0.75],
    [3600, 'shootCooldown', 0.38],
    [10000, 'shootCooldown', 0.01],
    [11, 'arrowSpeed', 0.333333],
    [12, 'arrowSpeed', 0.333333],
    [10000, 'arrowSpeed', 0.333333],
    [17, 'volley.cooldown', 35.65],
    [18, 'volley.cooldown', 35.63],
    [1200, 'volley.cooldown', 18],
    [2400, 'volley.cooldown', 9],
    [10000, 'volley.cooldown', 0.11],
    [1200, 'aimedFire.cooldown', 120],
    [2400, 'aimedFire.cooldown', 60],
    [10000, 'aimedFire.cooldown', 0.74],
    [239, 'energyPerKill', 0],
    [240, 'energyPerKill', 1],
    [480, 'energyPerKill', 2],
    [0, 'dodgeChance', 0],
    [99, 'dodgeChance', 0],
    [100, 'dodgeChance', 0],
    [101, 'dodgeChance', 0.000225],
    [102, 'dodgeChance', 0.00045],
    [3433, 'dodgeChance', 0.749925],
    [3434, 'dodgeChance', 0.75],
    [10000, 'dodgeChance', 0.75],
  ] as const)('agility %s resolves %s to %s at its threshold', (value, stat, expected) => {
    const session = new GameSession('normal');
    session.state.character.setBase('agility', value);
    session.refreshStats();
    expect(session.state.stats[stat]).toBe(expected);
  });

  it('keeps all three cooldown reductions uncapped and applies Rapid Fire independently', () => {
    const session = game(20);
    session.state.character.setBase('agility', 3600 - 32);
    session.talents.loadFromSave([
      { id: 'rapidFire', rank: 7 },

      { id: 'quickInstinct', rank: 2 },
    ]);
    session.refreshStats();
    expect(session.shootLane(0)).toBe('shot');
    expect(session.state.archers[0].duration).toBe(0.24);
    expect([...session.state.arrows.values()][0].speed).toBe(0.333333);
    session.state.energy = session.state.maxEnergy;
    expect(session.activateAbility('volley')).toBe('activated');
    expect(session.state.getAbility('volley').duration).toBe(2.84);
    expect([...session.state.arrows.values()].every((arrow) => arrow.speed === 0.333333)).toBe(
      true,
    );
  });

  it.each([
    [99, 100, 10.44, 348, 283],
    [100, 100, 10.45, 350, 283],
    [101, 100, 10.46, 352, 283],
    [199, 100, 11.44, 548, 316],
    [200, 100, 11.45, 550, 316],
    [201, 102, 11.46, 552, 317],
    [250, 200, 11.95, 650, 333],
  ])(
    'intellect %s respects the energy threshold and strengthens both abilities',
    (intellect, maxEnergy, energyRegen, heal, prep) => {
      const session = new GameSession('normal');
      session.state.character.setBase('intellect', intellect);
      session.refreshStats();
      expect(session.state.stats).toMatchObject({
        maxEnergy,
        energyRegen,
        'heal.amount': heal,
        'prep.restore': prep,
      });
    },
  );

  it('uses intellect healing and preparation amounts and clamps resources', () => {
    const session = game(20);
    session.state.character.setModifiers('test-resources', [
      { stat: 'maxEnergy', kind: 'flat', value: 1000 },
      { stat: 'maxHp', kind: 'flat', value: 1000 },
    ]);
    session.refreshStats(); // Intellect 52: +104 healing and +17 preparation.
    session.state.hp = 10;
    session.state.energy = 100;
    expect(session.activateAbility('heal')).toBe('activated');
    expect(session.state.hp).toBe(264);
    expect(session.state.energy).toBe(0);
    expect(session.activateAbility('prep')).toBe('activated');
    expect(session.state.energy).toBe(117);
  });

  it('grants discrete income, breach energy and kill rewards in the simulation', () => {
    const session = game();
    session.state.character.setBase('endurance', 240);
    session.state.character.setBase('agility', 240);
    session.state.character.setModifiers('no-regen', [
      { stat: 'energyRegen', kind: 'percent', value: -100 },
    ]);
    session.refreshStats();
    session.state.energy = 0;
    addSpider(session, 'normal', 0, 1, 10);
    session.tick(0.01);
    expect(session.state.energy).toBe(2);
    session.state.energy = 80;
    const cost = session.state.currentShootCost;
    addSpider(session, 'normal', 1, 0.95);
    expect(session.shootLane(1)).toBe('shot');
    session.tick(0.31);
    expect(session.state.energy).toBe(81 - cost);
    expect(session.drainEvents()).toContainEqual({
      type: 'coinDrop',
      spiderId: 'spider-2',
      coins: 6,
      jackpot: false,
    });
    expect(session.state.coins + session.state.coinAccumulator).toBeCloseTo(256 + 4.6 * 0.32);
    session.state.levelTimer = 0;
    session.tick(0.01);
    session.upgradeTalent('hunterMastery');
    session.confirmLevelUp();
    expect(session.state.levelTimerMax).toBe(10); // Level 2: 19 − floor(242 / 25).
  });

  it('converts all HP items to endurance, retains prices, and removes all derived effects on sale', () => {
    expect(
      ITEM_CATALOG.some((item) => item.stats.some((stat) => (stat.type as string) === 'maxHp')),
    ).toBe(false);
    const session = new GameSession('normal');
    session.state.coins = 10000;
    expect(session.buyItem('c009')).toBe(true); // Now +25 endurance at the original price.
    expect(session.state.stats).toMatchObject({
      endurance: 52,
      maxHp: 220,
      hpRegen: 7.88,
      armor: 104,
      coinsPerSec: 4.1,
    });
    expect(session.sellItem(0)).toBe(true);
    expect(session.state.stats).toMatchObject({
      endurance: 27,
      maxHp: 100,
      hpRegen: 6.88,
      armor: 54,
      coinsPerSec: 4,
    });
    expect(session.state.hp).toBe(100);
  });

  it.each([
    ['improvedEndurance', 'endurance', 34],
    ['improvedAgility', 'agility', 29],
    ['improvedIntellect', 'intellect', 20],
  ] as const)(
    'allows five ranks of %s and resolves the full 25%% as one source',
    (talent, stat, expected) => {
      const session = new GameSession('normal');
      session.state.pendingTalentPoints = 6;
      for (let rank = 0; rank < 5; rank++) expect(session.upgradeTalent(talent)).toBe(true);
      expect(session.state.stats[stat]).toBe(expected);
      expect(session.upgradeTalent(talent)).toBe(false);
      expect(session.state.pendingTalentPoints).toBe(1);
    },
  );

  it('combines primary item bonuses before a talent percentage', () => {
    const session = new GameSession('normal');
    session.state.pendingTalentPoints = 2;
    session.upgradeTalent('improvedEndurance');
    session.upgradeTalent('improvedEndurance');
    session.state.coins = 1000;
    expect(session.buyItem('c009')).toBe(true);
    expect(session.state.stats).toMatchObject({
      endurance: 57,
      maxHp: 270,
      armor: 114,
      hpRegen: 8.08,
    });
  });
});

describe('armor and talent branches', () => {
  it('spends healing ranks in defense and retains their healing and regeneration bonuses', () => {
    const session = new GameSession('normal');
    session.state.level = 30;
    session.state.pendingTalentPoints = 40;
    session.talents.loadFromSave([
      { id: 'tireless', rank: 5 },
      { id: 'improvedIntellect', rank: 5 },
      { id: 'hunterArsenal', rank: 2 },
      { id: 'agility', rank: 5 },
      { id: 'improvedPrep', rank: 4 },
    ]);
    expect(session.upgradeTalent('healBoost')).toBe(false);
    for (const [id, ranks] of [
      ['endurance', 7],
      ['improvedEndurance', 5],
      ['warriorArmor', 5],
      ['spiderArmor', 10],
      ['shieldBlock', 6],
    ] as const)
      for (let rank = 0; rank < ranks; rank++) expect(session.upgradeTalent(id)).toBe(true);
    session.state.level = 40;
    session.refreshStats();
    const before = session.state.stats;
    expect(session.upgradeTalent('healBoost')).toBe(true);
    expect(session.talents.branchPoints('defense')).toBe(34);
    expect(session.talents.branchPoints('magic')).toBe(21);
    expect(session.state.stats['heal.amount']).toBe(
      Math.round(before['heal.amount'] + before.endurance * 0.2),
    );
    expect(session.state.stats.hpRegen).toBeCloseTo(before.hpRegen + 5);
  });

  it('reduces spider damage by five percent per rank as one talent source', () => {
    const session = new GameSession('normal', () => 0.999999);
    session.talents.loadFromSave([
      { id: 'hunterArsenal', rank: 5 },
      { id: 'greed', rank: 1 },
    ]);
    session.state.level = 20;
    session.state.pendingTalentPoints = 30;
    for (let rank = 0; rank < 7; rank++) session.upgradeTalent('endurance');
    for (let rank = 0; rank < 5; rank++) session.upgradeTalent('warriorArmor');
    for (let rank = 0; rank < 2; rank++) session.upgradeTalent('improvedEndurance');
    session.state.character.setModifiers('test:no-armor', [
      { stat: 'armor', kind: 'percent', value: -100 },
    ]);
    session.refreshStats();
    for (let rank = 1; rank <= 10; rank++) {
      session.state.phase = 'levelUp';
      expect(session.upgradeTalent('spiderArmor')).toBe(true);
      session.state.phase = 'playing';
      const spider = addSpider(session, 'normal', 0, 1, 100);
      session.tick(0.001);
      expect(session.drainEvents()).toContainEqual({
        type: 'damage',
        spiderId: spider.id,
        hp: 100 - 5 * rank,
        energy: 0,
      });
    }
  });
  it.each([
    [1, 0, 100],
    [1, 50, 74],
    [1, 100, 59],
    [10, 50, 85],
    [10, 100, 74],
    [1, 300, 32],
    [1, 100000, 25],
    [10, 100000, 25],
  ])('level %s with %s armor takes %s from a 100 damage breach', (level, armor, expected) => {
    const session = game(level);
    session.state.character.setModifiers('test', [
      { stat: 'endurance', kind: 'percent', value: -100 },
      { stat: 'armor', kind: 'flat', value: armor - 2 },
      { stat: 'hpRegen', kind: 'percent', value: -100 },
    ]);
    session.refreshStats();
    session.state.hp = 100;
    addSpider(session, 'normal', 0, 1, 100);
    session.tick(0.01);
    expect(session.state.hp).toBe(100 - expected);
    expect(session.drainEvents()).toContainEqual({
      type: 'damage',
      spiderId: 'spider-1',
      hp: expected,
      energy: 0,
    });
    expect(session.state.stats.armorReduction).toBeLessThanOrEqual(0.75);
  });

  it.each([
    [1, 54, 0.333333, 0.272727, 0.2],
    [5, 72, 0.315706, 0.257069, 0.187441],
    [10, 96, 0.305585, 0.248147, 0.180349],
    [20, 142, 0.260808, 0.209249, 0.149959],
    [30, 188, 0.165853, 0.129771, 0.090425],
    [40, 234, 0.08261, 0.063264, 0.043085],
    [50, 280, 0.039626, 0.030017, 0.020214],
  ])(
    'level %s scales native armor %s inside the formula for each difficulty',
    (level, armor, easy, normal, hard) => {
      for (const [difficulty, reduction] of [
        ['easy', easy],
        ['normal', normal],
        ['hard', hard],
      ] as const) {
        const session = new GameSession(difficulty, () => 0.999999);
        session.state.level = level;
        session.state.phase = 'playing';
        session.refreshStats();
        expect(session.state.stats.armor).toBe(armor);
        expect(session.state.stats.armorReduction).toBeCloseTo(reduction, 6);
        const spider = addSpider(session, 'normal', 0, 1, 1000);
        session.tick(0.001);
        expect(session.drainEvents()).toContainEqual({
          type: 'damage',
          spiderId: spider.id,
          hp: Math.round(1000 * (1 - reduction)),
          energy: 0,
        });
      }
    },
  );

  it.each(['easy', 'normal', 'hard'] as const)(
    '%s retains zero armor and the reduction cap',
    (difficulty) => {
      for (const [armor, reduction, damage] of [
        [0, 0, 100],
        [100000, 0.75, 25],
      ]) {
        const session = new GameSession(difficulty, () => 0.999999);
        session.state.character.setBase('endurance', 0);
        session.state.character.setModifiers('test:armor', [
          { stat: 'armor', kind: 'flat', value: armor - 2 },
        ]);
        session.refreshStats();
        session.state.phase = 'playing';
        const spider = addSpider(session, 'normal', 0, 1, 100);
        session.tick(0.001);
        expect(session.state.stats.armorReduction).toBe(reduction);
        expect(session.drainEvents()).toContainEqual({
          type: 'damage',
          spiderId: spider.id,
          hp: damage,
          energy: 0,
        });
      }
    },
  );

  it('caps combined item armor independently of spider protection', () => {
    const session = game();
    session.talents.loadFromSave([{ id: 'spiderArmor', rank: 10 }]);
    session.items.buyItem('c050');
    session.state.character.setModifiers('armor', [{ stat: 'armor', kind: 'flat', value: 10000 }]);
    session.refreshStats();
    addSpider(session, 'normal', 0, 1, 1000);
    session.tick(0.01);
    expect(session.drainEvents()).toContainEqual({
      type: 'damage',
      spiderId: 'spider-1',
      hp: 125,
      energy: 0,
    });
    expect(session.state.stats.damageFactor).toBe(0.125);
  });

  it('requires total spending and spending in the specific branch for every new rank', () => {
    const session = new GameSession('normal');
    session.state.level = 10;
    session.state.pendingTalentPoints = 20;
    for (let rank = 0; rank < 7; rank++) expect(session.upgradeTalent('endurance')).toBe(true);
    expect(session.upgradeTalent('criticalShot')).toBe(false);
    expect(session.talents.upgradeBlockReason('criticalShot')).toBe('total');
    for (let rank = 0; rank < 5; rank++) expect(session.upgradeTalent('hunterMastery')).toBe(true);
    for (const points of [5, 6]) {
      const pending = session.state.pendingTalentPoints;
      expect(session.talents.branchPoints('shooting')).toBe(points);
      expect(session.upgradeTalent('criticalShot')).toBe(false);
      expect(session.talents.getRank('criticalShot')).toBe(0);
      expect(session.state.pendingTalentPoints).toBe(pending);
      expect(session.upgradeTalent('improvedAgility')).toBe(true);
    }
    session.state.level = 1;
    expect(session.upgradeTalent('criticalShot')).toBe(true);
    expect(session.upgradeTalent('criticalShot')).toBe(true);
    expect(session.talents.branchPoints('shooting')).toBe(9);
    expect(session.talents.branchPoints('defense')).toBe(7);
    expect(session.talents.branchPoints('magic')).toBe(0);
  });

  it.each([
    ['spiderArmor', 3, 14, 20],
    ['volleyMastery', 2, 7, 10],
    ['rapidFire', 5, 28, 40],
    ['blizzardMastery', 4, 21, 30],
    ['iceArrows', 5, 28, 40],
    ['magicArmor', 5, 28, 40],
    ['lightningShield', 4, 21, 30],
    ['permafrost', 6, 35, 50],
    ['economy', 6, 35, 50],
    ['rationality', 2, 7, 10],
    ['recharge', 7, 42, 60],
    ['dutyBound', 5, 28, 40],
    ['healBoost', 5, 28, 40],
    ['warriorArmor', 2, 7, 10],
    ['titanArmor', 6, 35, 50],
    ['quickInstinct', 5, 28, 40],
  ] as const)(
    '%s requires tier %s with %s branch points and %s total points',
    (id, tier, points, level) => {
      const session = new GameSession('normal');
      const talent = session.talents.getTalent(id);
      expect(talent).toMatchObject({
        tier,
        requiredBranchPoints: points,
        requiredTotalPoints: level,
      });
      session.state.level = level;
      session.state.pendingTalentPoints = 2;
      const prerequisite = TALENTS[id].prerequisite;
      let remaining = points - 1 - (prerequisite?.rank ?? 0);
      const ranks: { id: TalentId; rank: number }[] = prerequisite
        ? [{ id: prerequisite.id, rank: prerequisite.rank }]
        : [];
      for (const candidate of TALENT_ORDER.filter(
        (candidate) =>
          candidate !== prerequisite?.id &&
          TALENTS[candidate].branch === talent.branch &&
          session.talents.getTalent(candidate).tier < tier,
      )) {
        const rank = Math.min(remaining, session.talents.getTalent(candidate).maxRanks);
        ranks.push({ id: candidate, rank });
        remaining -= rank;
      }
      let extra = level - points;
      for (const candidate of TALENT_ORDER.filter(
        (candidate) => TALENTS[candidate].branch !== talent.branch,
      )) {
        const rank = Math.min(extra, session.talents.getTalent(candidate).maxRanks);
        ranks.push({ id: candidate, rank });
        extra -= rank;
      }
      session.talents.loadFromSave(ranks);
      expect(session.upgradeTalent(id)).toBe(false);
      const available = ranks.find((entry) => session.talents.canUpgrade(entry.id))!;
      expect(session.upgradeTalent(available.id)).toBe(true);
      expect(session.upgradeTalent(id)).toBe(true);
    },
  );

  it('offers the hunter arsenal in the first tier', () => {
    const session = new GameSession('normal');
    expect(session.talents.getTalent('hunterArsenal')).toMatchObject({
      tier: 1,
      requiredBranchPoints: 0,
      requiredTotalPoints: 0,
    });
    expect(session.state.stats.inventorySlots).toBe(1);
    expect(session.upgradeTalent('hunterArsenal')).toBe(true);
    expect(session.state.stats.inventorySlots).toBe(2);
  });

  it('magic armor grants fifteen armor per final intellect at every rank', () => {
    const session = new GameSession('normal');
    session.state.level = 40;
    session.state.pendingTalentPoints = 6;
    session.talents.loadFromSave([
      { id: 'tireless', rank: 5 },
      { id: 'agility', rank: 5 },
      { id: 'improvedPrep', rank: 5 },
      { id: 'hunterArsenal', rank: 5 },
      { id: 'permafrost', rank: 5 },
      { id: 'lightningShield', rank: 1 },
      { id: 'lightningArrows', rank: 1 },
      { id: 'fireExplosion', rank: 1 },
      { id: 'endurance', rank: 7 },
      { id: 'greed', rank: 5 },
    ]);
    session.refreshStats(); // 90 intellect, 234 armor from endurance.
    for (let rank = 1; rank <= 5; rank++) {
      expect(session.upgradeTalent('magicArmor')).toBe(true);
      expect(session.state.stats.armor).toBe(234 + 1350 * rank);
    }
    expect(session.upgradeTalent('magicArmor')).toBe(false);
    session.state.character.setModifiers('intellect-item', [
      { stat: 'intellect', kind: 'flat', value: 1 },
    ]);
    session.refreshStats();
    expect(session.state.stats.armor).toBe(7059); // 91 × 15 × 5 + 234.
    session.state.pendingTalentPoints = 1;
    session.upgradeTalent('improvedIntellect');
    expect(session.state.stats.intellect).toBe(128);
    expect(session.state.stats.armor).toBe(9834); // 128 × 15 × 5 + 234.
    session.state.character.removeModifiers('intellect-item');
    session.refreshStats();
    expect(session.state.stats.armor).toBe(9759); // 127 × 15 × 5 + 234.
  });
});
