import { describe, expect, it, vi } from 'vitest';
import { FrameLoop, type FrameScheduler } from '../src/infrastructure/browser/FrameLoop.js';
import { GameEngine } from '../src/application/GameEngine.js';
import { SaveSystem } from '../src/infrastructure/storage/SaveSystem.js';
import { addSpider, MemoryStorage } from './helpers.js';
import {
  abilityDescription,
  attributeDescription,
  talentDescription,
  escapeHtml,
  describeModifier,
  formatSeconds,
  shootDescription,
} from '../src/ui/presenters.js';
import { game } from './helpers.js';
import { ABILITY_ORDER } from '../src/content/abilities.js';
import { parseNewGameOptions } from '../src/bootstrap.js';
import { GameSession } from '../src/domain/GameSession.js';

class Frames implements FrameScheduler {
  nextId = 1;
  readonly callbacks = new Map<number, (timestamp: number) => void>();
  request(callback: (timestamp: number) => void): number {
    const id = this.nextId++;
    this.callbacks.set(id, callback);
    return id;
  }
  cancel(id: number): void {
    this.callbacks.delete(id);
  }
  advance(timestamp: number): void {
    const callbacks = [...this.callbacks.values()];
    this.callbacks.clear();
    callbacks.forEach((callback) => callback(timestamp));
  }
}

describe('browser loop without a browser', () => {
  it('uses identical simulation time at 30, 60 and 144 fps', () => {
    for (const fps of [30, 60, 144]) {
      const frames = new Frames();
      const loop = new FrameLoop(frames);
      let elapsed = 0;
      loop.start(
        (dt) => {
          elapsed += dt;
        },
        () => true,
      );
      for (let frame = 0; frame <= fps; frame++) frames.advance((frame * 1000) / fps);
      expect(elapsed).toBeCloseTo(1, 8);
      loop.stop();
      expect(frames.callbacks.size).toBe(0);
    }
  });
  it('caps background catch-up and cancels old loops on restart', () => {
    const frames = new Frames();
    const loop = new FrameLoop(frames);
    const tick = vi.fn();
    loop.start(tick, () => true);
    const stale = [...frames.callbacks.values()][0];
    loop.start(tick, () => true);
    stale(0);
    expect(frames.callbacks.size).toBe(1);
    frames.advance(0);
    frames.advance(10000);
    expect(tick).toHaveBeenCalledTimes(6);
    loop.stop();
    loop.start(tick, () => false);
    frames.advance(20000);
    expect(frames.callbacks.size).toBe(0);
  });
});

describe('application orchestration', () => {
  it('forwards release, kill and level events without treating them as invulnerability', () => {
    const session = game(60);
    session.talents.loadFromSave([{ id: 'aimedFire', rank: 1 }]);
    session.refreshStats();
    session.state.energy = session.state.maxEnergy;
    session.activateAbility('aimedFire');
    session.state.levelTimer = 1.1;
    const killed = addSpider(session);
    killed.startDying();
    const frames = new Frames();
    const saves = new SaveSystem(new MemoryStorage());
    saves.save(session);
    const engine = new GameEngine(vi.fn(), saves, new FrameLoop(frames));
    const feedback = vi.fn();
    const absorb = vi.fn();
    engine.setEventCallback(feedback);
    engine.setAbsorbCallback(absorb);
    expect(engine.loadGame()).toBe(true);
    frames.advance(0);
    for (let frame = 1; frame <= 80; frame++) frames.advance((frame * 1000) / 60);
    expect(feedback).toHaveBeenCalledWith({
      type: 'spiderKilled',
      spiderId: killed.id,
      spiderType: 'normal',
    });
    expect(feedback).toHaveBeenCalledWith({ type: 'aimedFireVolley', arrows: 9 });
    expect(feedback).toHaveBeenCalledWith({ type: 'levelComplete', level: 60 });
    expect(absorb).not.toHaveBeenCalled();
    engine.stopLoop();
  });

  it('forwards lightning impact and jump events to the field feedback callback', () => {
    const session = game(60);
    session.talents.loadFromSave([{ id: 'lightningArrows', rank: 1 }]);
    session.state.character.setModifiers('test:energy', [
      { stat: 'maxEnergy', kind: 'flat', value: 100 },
    ]);
    session.refreshStats();
    session.state.energy = session.state.maxEnergy;
    session.activateAbility('lightningArrows');
    addSpider(session, 'normal', 0, 0.94);
    addSpider(session, 'normal', 1, 0.1);
    session.shootLane(0);
    const frames = new Frames();
    const saves = new SaveSystem(new MemoryStorage());
    saves.save(session);
    const engine = new GameEngine(vi.fn(), saves, new FrameLoop(frames));
    const feedback = vi.fn();
    engine.setMagicEffectCallback(feedback);
    expect(engine.loadGame()).toBe(true);
    frames.advance(0);
    for (let frame = 1; frame <= 50; frame++) frames.advance((frame * 1000) / 60);
    expect(feedback.mock.calls.filter(([event]) => event.type === 'lightning')).toHaveLength(2);
    engine.stopLoop();
  });
  it.each([
    ['', undefined, undefined],
    ['?test=50&money=1000', 50, 1000],
    ['?test=1&money=0', 1, 0],
    ['?test=50', 50, undefined],
    ['?money=1000', undefined, 1000],
    ['?test=true&money=1000', undefined, 1000],
    ['?test=false', undefined, undefined],
    ['?testing=50&coins=1000', undefined, undefined],
    ['?test=0&money=-1', undefined, undefined],
    ['?test=-50&money=1.5', undefined, undefined],
    ['?test=1.5&money=NaN', undefined, undefined],
    ['?test=&money=', undefined, undefined],
    ['?test=50abc&money=Infinity', undefined, undefined],
    ['?test=1e2&money=0x10', undefined, undefined],
    ['?test=9007199254740992&money=9007199254740992', undefined, undefined],
    ['?test=50&money=bad', 50, undefined],
  ])('parses independent new-game parameters from %s', (search, level, coins) => {
    expect(parseNewGameOptions(search)).toEqual({ level, coins });
  });

  it('applies URL starting level and money before rendering and saving a new game', () => {
    const frames = new Frames();
    const saves = new SaveSystem(new MemoryStorage());
    const engine = new GameEngine(
      vi.fn(),
      saves,
      new FrameLoop(frames),
      parseNewGameOptions('?test=50&money=1000'),
    );
    const phases = vi.fn();
    engine.setPhaseChangeCallback(phases);
    engine.startNewGame('normal');
    expect(engine.getState()).toMatchObject({
      level: 50,
      pendingTalentPoints: 50,
      coins: 1000,
      levelTimerMax: 110,
      initialTalentPick: true,
      record: 50,
    });
    frames.advance(0);
    expect(phases).toHaveBeenCalledWith('levelUp', engine.getState());
    expect(saves.load()!.state).toMatchObject({ level: 50, coins: 1000, pendingTalentPoints: 50 });
    engine.stopLoop();
  });

  it.each(['?test=50&money=1000', ''])(
    'preserves saved progress despite URL options %s',
    (search) => {
      const session = new GameSession('normal', () => 0.999999, { level: 7, coins: 300 });
      session.upgradeTalent('endurance');
      expect(session.buyItem('c046')).toBe(true);
      const saves = new SaveSystem(new MemoryStorage());
      saves.save(session);
      const engine = new GameEngine(
        vi.fn(),
        saves,
        new FrameLoop(new Frames()),
        parseNewGameOptions(search),
      );
      expect(engine.loadGame()).toBe(true);
      expect(engine.getState()).toMatchObject({
        level: 7,
        pendingTalentPoints: 6,
        coins: session.state.coins,
        levelTimer: session.state.levelTimer,
        levelTimerMax: session.state.levelTimerMax,
        initialTalentPick: true,
      });
      expect(engine.getTalentSystem()!.getRank('endurance')).toBe(1);
      expect(engine.getItemSystem()!.inventory).toEqual(['c046']);
      engine.stopLoop();
    },
  );

  it('starts, upgrades, trades, saves, reloads and restarts with one loop', () => {
    const frames = new Frames();
    const saves = new SaveSystem(new MemoryStorage());
    const render = vi.fn();
    const engine = new GameEngine(render, saves, new FrameLoop(frames));
    const phases = vi.fn();
    engine.setPhaseChangeCallback(phases);
    expect(engine.loadGame()).toBe(false);
    expect(engine.shootLane(0)).toBe('blocked');
    expect(engine.activateAbility('freeze')).toBe('level_locked');
    expect(engine.upgradeTalent('endurance')).toBe(false);
    engine.startNewGame('normal');
    expect(engine.isInitialTalentPick).toBe(true);
    frames.advance(0);
    expect(phases).toHaveBeenCalledWith('levelUp', engine.getState());
    expect(engine.upgradeTalent('endurance')).toBe(true);
    engine.getState()!.coins = 1000;
    expect(engine.buyItem('c046')).toBe(true);
    expect(engine.sellItem(0)).toBe(true);
    expect(engine.confirmLevelUp()).toBe(true);
    frames.advance(16.67);
    expect(engine.shootLane(0)).toBe('shot');
    expect(engine.getTalentSystem()).not.toBeNull();
    expect(engine.getItemSystem()).not.toBeNull();
    expect(engine.getSaveSystem()).toBe(saves);
    engine.persist();
    expect(engine.loadGame()).toBe(true);
    expect(engine.getState()!.arrows.size).toBe(1);
    engine.startNewGame('hard');
    expect(engine.getState()!.difficulty).toBe('hard');
    expect(frames.callbacks.size).toBe(1);
    engine.stopLoop();
    expect(frames.callbacks.size).toBe(0);
  });

  it('forwards piercing damage and healing while stun suppresses kill and breach energy', () => {
    const session = game(61);
    session.talents.loadFromSave([{ id: 'vampirism', rank: 1 }]);
    session.refreshStats();
    session.state.energy = 0;
    session.state.hp = session.state.maxHp - 100;
    const killed = addSpider(session);
    killed.startDying();
    killed.dyingTimer = 0;
    const breached = addSpider(session, 'tank', 1, 1, 100);
    const expectedDamage = session.state.rules.value('incomingDamage', 250);
    const frames = new Frames();
    const saves = new SaveSystem(new MemoryStorage());
    saves.save(session);
    const calls: unknown[][] = [];
    const engine = new GameEngine(() => calls.push(['render']), saves, new FrameLoop(frames));
    engine.setDamagePopCallback((...args) => calls.push(['damage', ...args]));
    engine.setCoinDropCallback((...args) => calls.push(['coin', ...args]));
    engine.setResourceGainCallback((...args) => calls.push(['gain', ...args]));
    const absorb = vi.fn();
    engine.setAbsorbCallback(absorb);
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.999999).mockReturnValueOnce(0);
    try {
      expect(engine.loadGame()).toBe(true);
      frames.advance(0);
      calls.length = 0;
      frames.advance(20);
      expect(calls).toEqual([
        ['damage', breached.id, expectedDamage, 0, undefined, undefined, true],
        ['gain', killed.id, session.state.stats.hpPerKill, 0, 'kill'],
        ['coin', killed.id, expect.any(Number), false],
        ['render'],
      ]);
      expect(absorb).not.toHaveBeenCalled();
    } finally {
      random.mockRestore();
      engine.stopLoop();
    }
  });
});

describe('presentation uses the actual resolved stats', () => {
  it('shows the current intellect bonus to Preparation once', () => {
    const session = game();
    session.state.character.setBase('intellect', 54);
    session.refreshStats();
    const tooltip = attributeDescription(session.state, 'intellect');
    expect(tooltip).toContain('«Подготовка» мгновенно восстанавливает на 18 энергии больше.');
    expect(tooltip.match(/«Подготовк[аи]»/g)).toHaveLength(1);
  });

  it('rounds countdowns up and keeps the precision of duration modifiers', () => {
    expect(formatSeconds(5.01)).toBe('6');
    expect(formatSeconds(0)).toBe('0');
    expect(describeModifier({ stat: 'prep.cooldown', kind: 'flat', value: -8 })).toContain('-8');
    expect(describeModifier({ stat: 'stand.duration', kind: 'flat', value: 1.5 })).toContain(
      '+1.5',
    );
    expect(describeModifier({ stat: 'blockChance', kind: 'flat', value: 0.07 })).toBe(
      'Шанс блока: +7%',
    );
  });
  it('shows armor as a percentage and includes magical armor in intellect contributions', () => {
    const session = game();
    session.state.character.setBase('endurance', 55);
    session.state.character.setBase('intellect', 54);
    session.refreshStats();
    expect(attributeDescription(session.state, 'armor')).toBe(
      '<p class="tooltip__effect">Снижает урон от пауков на 43.3%</p>',
    );
    session.talents.loadFromSave([{ id: 'magicArmor', rank: 5 }]);
    session.refreshStats();
    expect(attributeDescription(session.state, 'intellect')).toContain(
      'Благодаря таланту «Магическая броня»: Увеличивает броню на 3240 единиц.',
    );
    session.state.character.setModifiers('test:no-armor', [
      { stat: 'armor', kind: 'percent', value: -100 },
    ]);
    session.refreshStats();
    expect(attributeDescription(session.state, 'armor')).toBe(
      '<p class="tooltip__effect">Снижает урон от пауков на 0%</p>',
    );
  });
  it.each(ABILITY_ORDER)('shows live values for %s', (id) => {
    const session = game(50);
    session.talents.loadFromSave([{ id: 'quickInstinct', rank: 3 }]);
    session.refreshStats();
    const html = abilityDescription(session.state, id);
    for (const field of ['cooldown', 'cost'] as const) {
      if (session.state.stats[`${id}.${field}`] > 0)
        expect(html).toContain(String(session.state.stats[`${id}.${field}`]));
    }
  });
  it('shows fractional timings and the free action while time is frozen', () => {
    const session = game(30);
    session.state.character.setBase('agility', 175);
    session.refreshStats();
    const { state } = session;
    expect(state.stats.shootCooldown % 1).not.toBe(0);
    expect(shootDescription(state, 1)).toContain(
      `Перезарядка выстрела — ${state.stats.shootCooldown} с.`,
    );
    expect(abilityDescription(state, 'armageddon')).toContain('Через 2.5 с');
    state.energy = state.stats['freeze.cost'];
    expect(session.activateAbility('freeze')).toBe('activated');
    expect(abilityDescription(state, 'freeze')).toContain('Возобновляет игру.');
    expect(abilityDescription(state, 'freeze')).not.toContain('Недостаточно энергии');
    expect(session.activateAbility('freeze')).toBe('deactivated');
  });
  it('describes talent ranks from their definitions', () => {
    const { stats } = game().state;
    expect(talentDescription('tireless', 2, stats)).toContain('дополнительно 2 энергии');
    expect(talentDescription('improvedEndurance', 2, stats)).toContain('выносливость на 10%');
    expect(talentDescription('magicArmor', 5, stats)).toContain(
      'Каждая единица интеллекта даёт 60 брони',
    );
    expect(talentDescription('blizzardMastery', 1, stats)).toContain('Добавляет 4% к замедлению');
    expect(escapeHtml('<script>"&\'')).toBe('&lt;script&gt;&quot;&amp;&#39;');
  });
});
