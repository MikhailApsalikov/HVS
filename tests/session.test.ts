import { describe, expect, it } from 'vitest';
import { GameSession } from '../src/domain/GameSession.js';
import { Arrow } from '../src/domain/model/Arrow.js';
import { GameRules } from '../src/domain/rules/GameRules.js';
import { normalConfig } from '../src/content/normal.js';
import { DIFFICULTIES } from '../src/content/difficulties.js';
import { TALENT_ORDER } from '../src/content/talents.js';
import { ABILITIES, ABILITY_ORDER } from '../src/content/abilities.js';
import { SPIDERS } from '../src/content/spiders.js';
import { ITEM_CATALOG } from '../src/content/items.js';
import type { SpiderType } from '../src/domain/types.js';
import { game, advance, addSpider } from './helpers.js';

describe('progression and player commands', () => {
  it.each(['easy', 'normal', 'hard'] as const)(
    'starts at the requested level with its stats, talent points and money on %s',
    (difficulty) => {
      const session = new GameSession(difficulty, () => 0.999999, { level: 50, coins: 1000 });
      const state = session.state;
      expect(state.level).toBe(50);
      expect(state.record).toBe(50);
      expect(state.pendingTalentPoints).toBe(50);
      expect(state.phase).toBe('levelUp');
      expect(state.initialTalentPick).toBe(true);
      expect(state.coins).toBe(1000);
      expect(state.stats).toMatchObject({ endurance: 140, agility: 106, intellect: 109 });
      expect(state.hp).toBe(state.maxHp);
      expect(state.energy).toBe(state.maxEnergy);
      expect(state.levelTimer).toBe(state.rules.levelDuration(50));
      expect(state.levelTimerMax).toBe(state.levelTimer);
      expect(state.levelTimerMax).toBeGreaterThan(10);
      expect(session.confirmLevelUp()).toBe(false);

      for (let point = 0; point < 50; point++) {
        const id = TALENT_ORDER.find((talent) => session.talents.canUpgrade(talent));
        expect(id).toBeDefined();
        expect(session.upgradeTalent(id!)).toBe(true);
      }
      expect(state.pendingTalentPoints).toBe(0);
      expect(session.confirmLevelUp()).toBe(true);
      expect(state.level).toBe(50);
      expect(state.phase).toBe('playing');
      expect(state.initialTalentPick).toBe(false);
      expect(state.levelTimerMax).toBe(state.rules.levelDuration(50));

      session.tick(state.levelTimer);
      expect(state.phase).toBe('levelUp');
      expect(state.pendingTalentPoints).toBe(1);
      const nextTalent = TALENT_ORDER.find((talent) => session.talents.canUpgrade(talent));
      expect(nextTalent).toBeDefined();
      expect(session.upgradeTalent(nextTalent!)).toBe(true);
      expect(session.confirmLevelUp()).toBe(true);
      expect(state.level).toBe(51);
      expect(state.record).toBe(51);
    },
  );
  it.each(['easy', 'normal', 'hard'] as const)(
    'defaults omitted options independently and accepts zero starting gold on %s',
    (difficulty) => {
      const atLevel = new GameSession(difficulty, () => 0.999999, { level: 50 });
      expect(atLevel.state.coins).toBe(DIFFICULTIES[difficulty].startingCoins);
      const withMoney = new GameSession(difficulty, () => 0.999999, { coins: 1000 });
      expect(withMoney.state.level).toBe(1);
      expect(withMoney.state.pendingTalentPoints).toBe(1);
      expect(withMoney.state.coins).toBe(1000);
      expect(withMoney.buyItem('c046')).toBe(true);
      const withoutMoney = new GameSession(difficulty, () => 0.999999, { coins: 0 });
      expect(withoutMoney.state.coins).toBe(0);
      expect(withoutMoney.buyItem('c046')).toBe(false);
    },
  );
  it.each([
    { level: 0 },
    { level: -1 },
    { level: 1.5 },
    { level: NaN },
    { level: Infinity },
    { level: Number.MAX_SAFE_INTEGER + 1 },
    { coins: -1 },
    { coins: 1.5 },
    { coins: NaN },
    { coins: Infinity },
    { coins: Number.MAX_SAFE_INTEGER + 1 },
  ])('rejects invalid starting values %j', (options) => {
    expect(() => new GameSession('normal', () => 0.999999, options)).toThrow(RangeError);
  });
  it.each(ITEM_CATALOG)(
    'allows only one $id, spends nothing on a duplicate and permits rebuy after sale',
    (item) => {
      const session = new GameSession('normal');
      session.upgradeTalent('hunterArsenal');
      session.state.coins = 1000000;
      expect(session.buyItem(item.id)).toBe(true);
      const coins = session.state.coins;
      const stats = session.state.stats;
      expect(session.buyItem(item.id)).toBe(false);
      expect(session.state.coins).toBe(coins);
      expect(session.state.stats).toEqual(stats);
      expect(session.items.inventory).toEqual([item.id]);
      expect(session.sellItem(0)).toBe(true);
      expect(session.buyItem(item.id)).toBe(true);
      expect(session.items.inventory).toEqual([item.id]);
    },
  );
  it('requires initial talent choice, starts at level 1 and advances exactly once', () => {
    const session = new GameSession('normal', () => 0.9999);
    expect(session.confirmLevelUp()).toBe(false);
    expect(session.upgradeTalent('tireless')).toBe(false);
    expect(session.upgradeTalent('endurance')).toBe(true);
    expect(session.upgradeTalent('endurance')).toBe(false);
    expect(session.state.hp).toBe(525);
    expect(session.confirmLevelUp()).toBe(true);
    expect(session.state.level).toBe(1);
    expect(session.confirmLevelUp()).toBe(false);
    advance(session, 17.02);
    expect(session.state.phase).toBe('levelUp');
    expect(session.state.pendingTalentPoints).toBe(1);
    expect(session.upgradeTalent('agility')).toBe(true);
    const health = session.state.hp;
    session.confirmLevelUp();
    expect(session.state.level).toBe(2);
    expect(session.state.levelTimer).toBe(18);
    expect(session.state.hp).toBe(health);
    expect(session.state.record).toBe(2);
  });
  it('accumulates fractional regeneration and passive coins without per-frame rounding', () => {
    const session = game();
    session.state.hp = 50;
    session.state.energy = 0;
    advance(session, 2.5);
    expect(session.state.hp).toBeCloseTo(67.2, 8);
    expect(session.state.energy).toBeCloseTo(24.025, 8);
    expect(session.state.coins + session.state.coinAccumulator).toBeCloseTo(260, 8);
  });
  it('rejects invalid timestep and blocks commands outside their phase', () => {
    const session = new GameSession('normal');
    expect(() => session.tick(NaN)).toThrow();
    expect(() => session.tick(-1)).toThrow();
    session.tick(0);
    expect(session.shootLane(0)).toBe('blocked');
    expect(session.activateAbility('heal')).toBe('level_locked');
    session.state.phase = 'playing';
    expect(session.upgradeTalent('endurance')).toBe(false);
    expect(session.buyItem('c046')).toBe(false);
    expect(session.sellItem(0)).toBe(false);
  });
  it('enforces money/slots and clamps resources after sale', () => {
    const session = new GameSession('normal');
    session.state.character.setBase('endurance', 40);
    session.refreshStats();
    expect(session.buyItem('missing')).toBe(false);
    expect(session.buyItem('c015')).toBe(false);
    session.state.coins = 1000;
    expect(session.buyItem('c009')).toBe(true);
    expect(session.state.maxHp).toBe(350);
    expect(session.state.hp).toBe(350);
    expect(session.buyItem('c009')).toBe(false);
    expect(session.sellItem(-1)).toBe(false);
    expect(session.sellItem(0.5)).toBe(false);
    expect(session.sellItem(0)).toBe(true);
    expect(session.state.hp).toBe(100);
    expect(session.state.maxHp).toBe(100);
    expect(session.state.coins).toBe(752);
    expect(session.sellItem(0)).toBe(false);
    session.state.coins = 1000;
    expect(session.buyItem('c060')).toBe(true);
    session.state.energy = 110;
    session.sellItem(0);
    expect(session.state.energy).toBe(100);
  });
});

describe('shooting and collision', () => {
  it('charges energy and locks only the selected lane', () => {
    const session = game();
    expect(session.shootLane(0)).toBe('shot');
    expect(session.state.energy).toBe(66);
    expect(session.shootLane(0)).toBe('blocked');
    expect(session.shootLane(1)).toBe('shot');
    expect(session.shootLane(-1)).toBe('blocked');
    expect(session.shootLane(9)).toBe('blocked');
    expect(session.shootLane(0.5)).toBe('blocked');
    session.state.energy = 0;
    expect(session.shootLane(2)).toBe('not_enough_energy');
    advance(session, 3);
    expect(session.state.archers[0].isReady).toBe(true);
  });
  it('hits the nearest live spider along a swept path even with fast arrows', () => {
    const session = game();
    const farther = addSpider(session, 'normal', 0, 0.3);
    const closer = addSpider(session, 'normal', 0, 0.7);
    const otherLane = addSpider(session, 'normal', 1, 0.8);
    const arrow = new Arrow(session.state.newId('arrow'), 0, 100);
    session.state.arrows.set(arrow.id, arrow);
    advance(session, 1 / 60);
    expect(closer.dying).toBe(true);
    expect(farther.dying).toBe(false);
    expect(otherLane.dying).toBe(false);
    expect(session.state.arrows.size).toBe(0);
  });
  it('fat spiders take two hits; the first changes their appearance', () => {
    const session = game();
    const spider = addSpider(session, 'fat');
    session.shootLane(0);
    advance(session, 1.8);
    expect(spider.type).toBe('normal');
    expect(spider.dying).toBe(false);
    session.state.archers[0].start(0);
    session.shootLane(0);
    advance(session, 1.8);
    expect(session.state.spiders.size).toBe(0);
    expect(session.drainEvents().filter((event) => event.type === 'coinDrop')).toHaveLength(1);
  });
  it('arrows pass corpses, miss other lanes and disappear off-screen', () => {
    const session = game();
    addSpider(session).startDying();
    addSpider(session, 'normal', 1);
    session.shootLane(0);
    advance(session, 3.1);
    expect(session.state.arrows.size).toBe(0);
    expect([...session.state.spiders.values()][0].lane).toBe(1);
  });
});

describe('all abilities', () => {
  it.each(ABILITY_ORDER)('enforces unlock, cost and cooldown for %s', (id) => {
    const session = game(ABILITIES[id].unlockLevel - 1);
    expect(session.activateAbility(id)).toBe('level_locked');
    session.state.level += 1;
    const talent = ABILITIES[id].talent;
    if (talent) session.talents.loadFromSave([{ id: talent, rank: 1 }]);
    session.refreshStats();
    session.state.energy = 0;
    if (session.state.stats[`${id}.cost`] > 0)
      expect(session.activateAbility(id)).toBe('not_enough_energy');
    session.state.energy = session.state.maxEnergy;
    expect(session.activateAbility(id)).toBe('activated');
    if (id !== 'freeze') expect(session.activateAbility(id)).toBe('on_cooldown');
  });
  it('freezes the entire simulation and resumes without paying twice', () => {
    const session = game(4);
    const spider = addSpider(session, 'normal', 0, 0.4, 20, 1);
    session.activateAbility('freeze');
    const timer = session.state.levelTimer;
    advance(session, 2);
    expect(session.state.levelTimer).toBe(timer);
    expect(spider.y).toBe(0.4);
    expect(session.state.energy).toBe(75);
    expect(session.activateAbility('heal')).toBe('level_locked');
    expect(session.activateAbility('freeze')).toBe('deactivated');
    expect(session.state.phase).toBe('playing');
    expect(session.state.energy).toBe(75);
  });
  it('slows existing spiders, then removes the slow', () => {
    const session = game(20);
    const spider = addSpider(session, 'normal', 0, 0.1, 20, 0.01);
    session.activateAbility('blizzard');
    expect(spider.effectiveSpeed()).toBe(0.006);
    const newcomer = addSpider(session, 'normal', 1, 0, 20, 0.01);
    expect(newcomer.slowFactor).toBe(1);
    advance(session, 4.02);
    expect(spider.slowFactor).toBe(1);
    expect(session.state.blizzardActive).toBe(false);
  });
  it('restores energy and health up to their caps', () => {
    const session = game(20);
    session.state.energy = 0;
    session.activateAbility('prep');
    expect(session.state.energy).toBe(100);
    session.state.hp = 100;
    session.activateAbility('heal');
    expect(session.state.hp).toBe(354);
    session.state.getAbility('heal').start(0);
    session.state.energy = 100;
    session.state.hp = session.state.maxHp - 1;
    session.activateAbility('heal');
    expect(session.state.hp).toBe(410);
  });
  it('fires a volley on four distinct lanes, capped at nine with bonuses', () => {
    const session = game(20);
    session.refreshStats();
    session.activateAbility('volley');
    expect(new Set([...session.state.arrows.values()].map((arrow) => arrow.lane)).size).toBe(4);
    expect([...session.state.arrows.values()].every((arrow) => arrow.fromVolley)).toBe(true);
  });
  it('stand absorbs breaches and expires', () => {
    const session = game(30);
    session.talents.loadFromSave([{ id: 'divineShield', rank: 1 }]);
    session.refreshStats();
    session.activateAbility('stand');
    addSpider(session, 'burner', 0, 1);
    advance(session, 1 / 60);
    expect(session.state.hp).toBe(640);
    expect(session.drainEvents()).toContainEqual({ type: 'absorb' });
    advance(session, 7);
    expect(session.state.isInvulnerable).toBe(false);
  });
  it('armageddon charges, burns current and new enemies and ends', () => {
    const session = game(30);
    const spider = addSpider(session);
    session.activateAbility('armageddon');
    expect(session.state.getAbility('armageddon').remainingCooldown).toBe(180);
    advance(session, 2);
    expect(spider.dying).toBe(false);
    advance(session, 0.52);
    expect(spider.dying).toBe(true);
    const newcomer = addSpider(session);
    advance(session, 1 / 60);
    expect(newcomer.dying).toBe(true);
    advance(session, 3.02);
    expect(session.state.armageddonPhase).toBe('none');
  });
  it('recharge resets every other ability and archer while keeping its own cooldown', () => {
    const session = game(60);
    session.talents.loadFromSave([{ id: 'recharge', rank: 1 }]);
    session.refreshStats();
    for (const id of ABILITY_ORDER) if (id !== 'recharge') session.state.getAbility(id).start(20);
    session.state.archers[0].start(10);
    session.activateAbility('recharge');
    for (const id of ABILITY_ORDER)
      expect(session.state.getAbility(id).remainingCooldown).toBe(id === 'recharge' ? 120 : 0);
    expect(session.state.archers[0].remainingCooldown).toBe(0);
  });
});

describe('enemy types and rewards', () => {
  it.each(Object.keys(SPIDERS) as SpiderType[])(
    'spawns %s using species and difficulty rules',
    (type) => {
      const rules = new GameRules(normalConfig);
      const stats = rules.spiderStats(type, 1, 0.5, 0.5);
      const expected = {
        normal: [0.064, 13],
        golden: [0.064, 13],
        megaFat: [0.0512, 13],
        fat: [0.0576, 13],
        titanium: [0.0448, 13],
        godArmor: [0.0384, 13],
        fast: [0.192, 6],
        poisonous: [0.064, 13],
        diseased: [0.0384, 16],
        cursing: [0.0384, 16],
        cleanser: [0.064, 13],
        ninja: [0.064, 13],
        burner: [0.064, 6],
        tank: [0.0384, 125],
      }[type];
      expect([stats.speed, stats.damage]).toEqual(expected);
    },
  );
  it.each([
    ['burner', 5],
    ['fat', 10],
    ['tank', 15],
    ['fast', 20],
    ['ninja', 35],
  ] as const)('unlocks %s at %s', (type, level) => {
    const candidates = [
      ['tank', 15],
      ['burner', 5],
      ['fast', 20],
      ['poisonous', 8],
      ['ninja', 35],
    ] as const;
    const rolls = [0];
    for (const [candidate, unlock] of candidates) {
      if (level < unlock) continue;
      rolls.push(candidate === type ? 0 : 0.999999);
      if (candidate === type) break;
    }
    if (type === 'fat') rolls.push(0.999999);
    rolls.push(0.5, 0.5, 0.5);
    const session = new GameSession('normal', () => rolls.shift() ?? 0.999999);
    session.upgradeTalent('hunterMastery');
    session.confirmLevelUp();
    session.state.level = level;
    session.refreshStats();
    session.tick(0.02);
    expect([...session.state.spiders.values()].map((spider) => spider.type)).toEqual([type]);
  });
  it.each([0, 4, 8])('ninja jumps once without leaving the field from lane %s', (lane) => {
    const session = game(35);
    const spider = addSpider(session, 'ninja', lane, 0.3);
    advance(session, 1 / 60);
    expect(spider.lane).toBe(lane === 0 ? 1 : lane === 8 ? 7 : 5);
    expect(spider.jumpsMade).toBe(1);
    const newLane = spider.lane;
    advance(session, 1);
    expect(spider.lane).toBe(newLane);
  });
  it('burner drains energy, breaches without marauder only receive passive income', () => {
    const session = game();
    addSpider(session, 'burner', 0, 1, 2);
    advance(session, 0.5);
    expect(session.state.energy).toBeCloseTo(12.805, 8);
    expect(session.drainEvents()).toEqual([
      { type: 'damage', spiderId: 'spider-1', hp: 1, energy: 92 },
    ]);
    expect(session.state.coins + session.state.coinAccumulator).toBeCloseTo(252);
  });
  it('lethal damage takes priority over regeneration and wave completion', () => {
    const session = game();
    session.state.hp = 1;
    session.state.levelTimer = 0;
    addSpider(session, 'normal', 0, 1, 100);
    advance(session, 1 / 60);
    expect(session.state.phase).toBe('gameOver');
    expect(session.state.hp).toBe(0);
    expect(session.state.pendingTalentPoints).toBe(0);
  });
});
