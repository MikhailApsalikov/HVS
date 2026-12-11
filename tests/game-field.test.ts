import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameField } from '../src/ui/components/GameField.js';
import type { SpriteRegistry } from '../src/ui/SpriteRegistry.js';
import { StandShieldOverlay } from '../src/ui/overlays/StandShieldOverlay.js';
import { addSpider, game } from './helpers.js';
import { GameSession } from '../src/domain/GameSession.js';
import { parseSave, restore, snapshot } from '../src/domain/save.js';
import { GameOverScreen } from '../src/ui/screens/GameOverScreen.js';

class ElementDouble {
  className = '';
  innerHTML = '';
  textContent = '';
  disabled = false;
  offsetWidth = 260;
  offsetHeight = 120;
  dataset: Record<string, string> = {};
  style = { top: '', setProperty: vi.fn() };
  children: ElementDouble[] = [];
  private parent: ElementDouble | null = null;
  private listeners = new Map<string, ((event: { target: ElementDouble }) => void)[]>();
  classList = {
    contains: (name: string) => this.className.split(' ').includes(name),
    toggle: (name: string, active: boolean) => {
      const names = new Set(this.className.split(' ').filter(Boolean));
      if (active) names.add(name);
      else names.delete(name);
      this.className = [...names].join(' ');
    },
    remove: (name: string) => this.classList.toggle(name, false),
    add: (name: string) => this.classList.toggle(name, true),
  };
  setAttribute(): void {}
  appendChild(child: ElementDouble): void {
    child.remove();
    child.parent = this;
    this.children.push(child);
  }
  append(...children: ElementDouble[]): void {
    children.forEach((child) => this.appendChild(child));
  }
  replaceChildren(): void {
    [...this.children].forEach((child) => child.remove());
  }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this);
    this.parent = null;
  }
  addEventListener(name: string, listener: (event: { target: ElementDouble }) => void): void {
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
  }
  getBoundingClientRect() {
    return { left: 400, right: 440, top: 100 };
  }
  fire(name: string, target: ElementDouble = this): void {
    this.listeners.get(name)?.forEach((listener) => listener({ target }));
  }
  finishAnimation(target: ElementDouble = this): void {
    this.fire('animationend', target);
  }
}

let field: GameField;
let container: ElementDouble;
beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal('document', {
    createElement: () => new ElementDouble(),
    body: new ElementDouble(),
  });
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
  const { GameField } = await import('../src/ui/components/GameField.js');
  container = new ElementDouble();
  field = new GameField(
    container as unknown as HTMLElement,
    {
      get: () => '<svg></svg>',
    } as unknown as SpriteRegistry,
  );
});
afterEach(() => vi.unstubAllGlobals());

function lane(index = 0): ElementDouble {
  return container.children[0].children[index];
}

describe('end-of-game screen through session outcomes', () => {
  it.each([
    ['normal', 'Обычный паук'],
    ['golden', 'Золотой паук'],
  ] as const)('names a lethal %s as %s without quoted species', (type, name) => {
    const session = game(40);
    session.state.hp = 1;
    addSpider(session, type, 0, 1, 10000);
    session.tick(0.001);
    const result = new ElementDouble();
    new GameOverScreen(result as unknown as HTMLElement, vi.fn()).render(session.state);
    expect(result.children[2].textContent).toBe(
      `Вас убил ${name}, нанеся ${session.state.fatalHit!.damage} урона.`,
    );
  });

  it('shows a defeat, the lethal spider and its damage even on a record level', () => {
    const session = game(20);
    session.state.record = 20;
    session.state.hp = 1;
    addSpider(session, 'tank', 0, 1, 10000);
    session.tick(0.001);
    expect(session.state.phase).toBe('gameOver');
    const result = new ElementDouble();
    const screen = new GameOverScreen(result as unknown as HTMLElement, vi.fn());
    screen.render(session.state);
    expect(result.children[0].textContent).toBe('ПОРАЖЕНИЕ');
    expect(result.children[2].textContent).toBe(
      `Вас убил Паук-танк, нанеся ${session.state.fatalHit!.damage} урона.`,
    );
    expect(result.children[3].textContent).toBe('Рекорд: 20');
  });

  it('shows victory at level 120 and clears any prior cause of defeat', () => {
    const result = new ElementDouble();
    const screen = new GameOverScreen(result as unknown as HTMLElement, vi.fn());
    const defeated = game(20);
    defeated.state.hp = 1;
    addSpider(defeated, 'fast', 0, 1, 10000);
    defeated.tick(0.001);
    screen.render(defeated.state);
    const session = new GameSession('normal', undefined, { level: 120 });
    screen.render(session.state);
    expect(result.children[0].textContent).toBe('ПОБЕДА!');
    expect(result.children[1].textContent).toBe('Вы достигли уровня 120');
    expect(result.children[2].textContent).toBe('');
    expect(result.children[0].classList.contains('game-over__title--victory')).toBe(true);
  });
});

describe('combat feedback without a browser', () => {
  it('opens a live spider tooltip and updates the size and durability marks after a shot', async () => {
    const { TooltipManager } = await import('../src/ui/components/TooltipManager.js');
    const session = game(100);
    const spider = addSpider(session, 'diseased', 0, 0.95, 420, 0.24);
    field.render(session.state);
    const element = lane().children[0];
    const tip = (document.body as unknown as ElementDouble).children[0];
    element.fire('mouseenter');
    expect(tip.innerHTML).toContain('Болезнетворный паук');
    expect(tip.innerHTML).toContain('Базовый урон — 420');
    expect(tip.innerHTML).toContain('Скорость — 240');
    expect(tip.innerHTML).toContain('Болезнь');
    expect(tip.innerHTML).toContain('Пробивающий удар');
    spider.applySlow(0.5, 1);
    TooltipManager.getInstance().refresh();
    expect(tip.innerHTML).toContain('Скорость — 120');
    expect(tip.innerHTML).not.toMatch(/Замедлен|поля\/с|базовая/);
    expect(tip.innerHTML.match(/tooltip__spider-hit--remaining/g)).toHaveLength(2);
    expect(session.shootLane(0)).toBe('shot');
    session.tick(0.001);
    field.render(session.state);
    TooltipManager.getInstance().refresh();
    expect(element.classList.contains('spider--wounded')).toBe(true);
    expect(tip.innerHTML.match(/tooltip__spider-hit--remaining/g)).toHaveLength(1);
    expect(element.dataset.spiderType).toBe('diseased');
    session.state.spiders.delete(spider.id);
    field.render(session.state);
    expect(tip.classList.contains('game-tooltip--visible')).toBe(false);
  });

  it('shows stun on the field and freezes its animation with the game', () => {
    const session = new GameSession('normal', () => 0, { level: 61 });
    session.state.character.setModifiers('test:quiet', [
      { stat: 'spawnProbability', kind: 'percent', value: -100 },
      { stat: 'dodgeChance', kind: 'percent', value: -100 },
    ]);
    session.refreshStats();
    session.state.phase = 'playing';
    field.render(session.state);
    expect(container.classList.contains('game-field--stunned')).toBe(false);
    addSpider(session, 'normal', 0, 1, 100);
    session.tick(0.001);
    field.render(session.state);
    expect(container.classList.contains('game-field--stunned')).toBe(true);
    const indicator = container.children[0].children.find(
      (element) => element.className === 'stun-indicator',
    )!;
    expect(indicator.children[1].textContent).toBe('Оглушение');
    expect(indicator.children[2].textContent).toBe('1 с');
    session.tick(0.6);
    field.render(session.state);
    expect(indicator.children[2].textContent).toBe('0,4 с');
    expect(session.activateAbility('freeze')).toBe('activated');
    session.tick(10);
    field.render(session.state);
    expect(container.classList.contains('game-field--stunned')).toBe(true);
    expect(container.classList.contains('game-field--paused')).toBe(true);
    expect(indicator.children[2].textContent).toBe('0,4 с');
    expect(session.activateAbility('freeze')).toBe('deactivated');
    session.tick(1);
    field.render(session.state);
    expect(container.classList.contains('game-field--stunned')).toBe(false);
    expect(container.classList.contains('game-field--paused')).toBe(false);
    expect(indicator.children[2].textContent).toBe('');
  });

  it.each(['diseased', 'cursing'] as const)(
    'shrinks a wounded %s after its first arrow while preserving the species sprite',
    (type) => {
      const session = game(55);
      session.state.character.setModifiers('instantShots', [
        { stat: 'shootCooldown', kind: 'percent', value: -100 },
      ]);
      session.refreshStats();
      const spider = addSpider(session, type, 0, 0.95);
      field.render(session.state);
      const element = lane().children[0];
      const sprite = element.innerHTML;
      expect(element.classList.contains('spider--wounded')).toBe(false);
      expect(session.shootLane(0)).toBe('shot');
      session.tick(0.001);
      field.render(session.state);
      expect(spider.hits).toBe(1);
      expect(element.classList.contains('spider--wounded')).toBe(true);
      expect(element.dataset.spiderType).toBe(type);
      expect(element.innerHTML).toBe(sprite);
      expect(session.shootLane(0)).toBe('shot');
      session.tick(0.001);
      field.render(session.state);
      expect(element.classList.contains('spider--dying')).toBe(true);
    },
  );

  it('shows the Lightning Shield timer in the buff panel and absorption on the field', async () => {
    const { PlayerEffectPanel } = await import('../src/ui/components/PlayerEffectPanel.js');
    const sprites = { get: () => '<svg></svg>' } as unknown as SpriteRegistry;
    const panel = new PlayerEffectPanel(sprites);
    const session = game(60);
    session.talents.loadFromSave([{ id: 'lightningShield', rank: 1 }]);
    session.refreshStats();
    expect(session.activateAbility('lightningShield')).toBe('activated');
    panel.render(session.state);
    const panelContainer = panel.container as unknown as ElementDouble;
    const badge = panelContainer.children[0].children[0].children[0].children[0];
    expect(badge.children[1].textContent).toBe('300с');
    const capacity = session.state.lightningShieldAbsorption;
    addSpider(session, 'normal', 0, 1, 100);
    session.tick(1.25);
    panel.render(session.state);
    expect(badge.children[1].textContent).toBe('299с');
    expect(session.state.lightningShieldAbsorption).toBeLessThan(capacity);
    const overlay = new StandShieldOverlay(field.getEffectsContainer(), sprites, 'lightningShield');
    overlay.updateTimer(session.state.lightningShieldAbsorption);
    const effects = field.getEffectsContainer() as unknown as ElementDouble;
    expect(effects.children[0].children[0].children[1].textContent).toBe(
      String(Math.ceil(session.state.lightningShieldAbsorption)),
    );
  });

  it('shows electric feedback for complete and partial absorption', () => {
    const session = game(60);
    session.talents.loadFromSave([{ id: 'lightningShield', rank: 1 }]);
    session.state.character.setModifiers('test:shield', [
      { stat: 'armor', kind: 'percent', value: -100 },
      { stat: 'maxHp', kind: 'flat', value: 10000 },
    ]);
    session.refreshStats();
    session.activateAbility('lightningShield');
    const capacity = session.state.lightningShieldAbsorption;
    for (const damage of [100, capacity]) {
      const spider = addSpider(session, 'normal', 0, 1, damage);
      field.render(session.state);
      session.tick(0.001);
      const hit = session
        .drainEvents()
        .find((event) => event.type === 'damage' && event.spiderId === spider.id);
      expect(hit?.type).toBe('damage');
      if (hit?.type !== 'damage') return;
      field.showDamagePop(
        hit.spiderId,
        hit.hp,
        hit.energy,
        hit.blockedDamage,
        hit.dodged,
        hit.piercing,
        hit.absorbedDamage,
      );
    }
    const pops = lane().children.filter((element) =>
      element.classList.contains('damage-pop--electric'),
    );
    expect(pops).toHaveLength(2);
    expect(pops[0].textContent).toBe('Поглощено');
    expect(pops[1].textContent).toBe('-100');
    expect(pops[1].children[0].textContent).toBe(` (${capacity - 100} поглощено)`);
    field.showMagicEffect({ type: 'shieldAbsorption', hp: 0, absorbed: 10 });
    const effects = field.getEffectsContainer() as unknown as ElementDouble;
    expect(effects.children[0].textContent).toBe('Поглощено');
    field.reset();
    expect(effects.children).toHaveLength(0);
  });

  it('displays shield durability instead of seconds and follows its visibility', async () => {
    const { StandShieldOverlay } = await import('../src/ui/overlays/StandShieldOverlay.js');
    const effects = field.getEffectsContainer() as unknown as ElementDouble;
    const overlay = new StandShieldOverlay(
      effects as unknown as HTMLElement,
      { get: () => '<svg></svg>' } as unknown as SpriteRegistry,
      'lightningShield',
    );
    overlay.show();
    overlay.updateTimer(1500);
    expect(overlay.isVisible()).toBe(true);
    expect(effects.children[0].classList.contains('lightning-shield-overlay')).toBe(true);
    const discharges = effects.children[0].children[1];
    expect(discharges.className).toBe('lightning-shield-overlay__discharges');
    expect(discharges.children).toHaveLength(48);
    expect(discharges.children.every((arc) => arc.innerHTML.includes('<svg'))).toBe(true);
    expect(effects.children[0].children[0].children[1].textContent).toBe('1500');
    overlay.updateTimer(1234);
    expect(effects.children[0].children[0].children[1].textContent).toBe('1234');
    overlay.hide();
    expect(overlay.isVisible()).toBe(false);
  });

  it('shows ice on rooted spiders and removes it exactly when they can move again', () => {
    const session = new GameSession('normal', () => 0.02, { level: 60 });
    session.talents.loadFromSave([{ id: 'iceArrows', rank: 5 }]);
    session.refreshStats();
    session.state.phase = 'playing';
    const target = addSpider(session, 'normal', 0, 0.1);
    addSpider(session, 'normal', 0, 0.95);
    session.shootLane(0);
    session.tick(0.001);
    field.render(session.state);
    const element = lane().children.find((child) => child.dataset.spiderId === target.id)!;
    expect(element.classList.contains('spider--rooted')).toBe(true);
    session.tick(4);
    field.render(session.state);
    expect(element.classList.contains('spider--rooted')).toBe(false);
  });
  it('shows charged archers, electric arrows and the chain from semantic combat events', () => {
    const session = game(60);
    session.talents.loadFromSave([{ id: 'lightningArrows', rank: 1 }]);
    session.state.character.setModifiers('test:energy', [
      { stat: 'maxEnergy', kind: 'flat', value: 100 },
    ]);
    session.refreshStats();
    session.state.energy = session.state.maxEnergy;
    expect(session.activateAbility('lightningArrows')).toBe('activated');
    field.render(session.state);
    const archers = field.getArchersRow() as unknown as ElementDouble;
    expect(
      archers.children.every(({ children }) =>
        children[0].classList.contains('archer-btn--lightning'),
      ),
    ).toBe(true);
    addSpider(session, 'normal', 0, 0.94);
    addSpider(session, 'normal', 1, 0.1);
    session.shootLane(0);
    field.render(session.state);
    expect(lane().children.some((element) => element.classList.contains('arrow--lightning'))).toBe(
      true,
    );
    expect(archers.children[0].children[0].classList.contains('archer-btn--lightning')).toBe(false);
    session.tick(0.04);
    session.tick(0.65);
    for (const event of session.drainEvents())
      if (event.type === 'lightning') field.showMagicEffect(event);
    const effects = field.getEffectsContainer() as unknown as ElementDouble;
    expect(effects.children).toHaveLength(2);
    expect(effects.children[1].innerHTML).toContain('lightning-chain__core');
    expect(effects.children[1].innerHTML).toContain('lightning-impact');
    expect(effects.children[1].style.setProperty).toHaveBeenCalledWith('--target-y', '10%');
    effects.children[0].finishAnimation(new ElementDouble());
    expect(effects.children).toHaveLength(2);
    effects.children[0].finishAnimation();
    expect(effects.children).toHaveLength(1);
    field.reset();
    expect(effects.children).toHaveLength(0);
  });
  it.each([false, true])('renders lightning with the arrow fire roll set to %s', (fiery) => {
    const session = new GameSession('normal', () => (fiery ? 0 : 0.999999), { level: 60 });
    session.talents.loadFromSave([
      { id: 'fireExplosion', rank: 1 },
      { id: 'lightningArrows', rank: 1 },
    ]);
    session.refreshStats();
    session.state.phase = 'playing';
    session.state.initialTalentPick = false;
    session.state.energy = session.state.maxEnergy;
    expect(session.activateAbility('lightningArrows')).toBe('activated');
    session.state.energy = session.state.maxEnergy;
    expect(session.shootLane(0)).toBe('shot');
    const loaded = restore(parseSave(snapshot(session))!);
    field.render(loaded.state);
    const arrow = lane().children.find((element) => element.classList.contains('arrow'))!;
    expect(arrow.classList.contains('arrow--fiery')).toBe(fiery);
    expect(arrow.classList.contains('arrow--lightning')).toBe(true);
    expect(arrow.innerHTML).toContain('electric-arcs--arrow');
  });

  it('sizes the fire burst from the actual explosion radius and removes it after the animation', () => {
    const session = game(60);
    session.talents.loadFromSave([{ id: 'fireExplosion', rank: 6 }]);
    session.refreshStats();
    // Trigger a deterministic roll through a saved public session.
    const loaded = new GameSession('normal', () => 0, { level: 60 });
    loaded.talents.loadFromSave(session.talents.toSaveData());
    loaded.refreshStats();
    loaded.state.phase = 'playing';
    loaded.state.energy = loaded.state.maxEnergy;
    const source = addSpider(loaded, 'normal', 0, 0.94);
    loaded.state.character.setModifiers('test:free', [
      { stat: 'shootCost', kind: 'percent', value: -100 },
    ]);
    loaded.refreshStats();
    loaded.shootLane(0);
    loaded.tick(0.04);
    expect(source.dying).toBe(true);
    const event = loaded.drainEvents().find((event) => event.type === 'fireExplosion');
    expect(event?.type).toBe('fireExplosion');
    if (event?.type !== 'fireExplosion') return;
    field.showMagicEffect(event);
    const effects = field.getEffectsContainer() as unknown as ElementDouble;
    expect(effects.children[0].innerHTML).toContain('fire-explosion');
    expect(effects.children[0].style.setProperty).toHaveBeenCalledWith(
      '--blast-diameter',
      `${((1.37 * 2) / 9) * 100}%`,
    );
    expect(effects.children[0].style.setProperty).toHaveBeenCalledWith(
      '--blast-height',
      `${((1.37 * 1.3 * 2) / 9) * 100}%`,
    );
    expect(effects.children[0].innerHTML).toContain('fire-explosion__flame');
    expect(effects.children[0].innerHTML).toContain('fire-explosion__ember');
    effects.children[0].finishAnimation();
    expect(effects.children).toHaveLength(0);
  });
  it('disables all archer buttons while stunned and restores them when stun expires', () => {
    const session = game(260);
    session.state.character.setModifiers('stun:arena', [
      { stat: 'spawnProbability', kind: 'percent', value: -100 },
      { stat: 'maxHp', kind: 'flat', value: 1000000 },
      { stat: 'dodgeChance', kind: 'percent', value: -100 },
    ]);
    session.refreshStats();
    session.state.levelTimer = session.state.levelTimerMax = 1000;
    addSpider(session, 'normal', 0, 1, 100);
    session.tick(0.001);
    field.render(session.state);
    const archers = field.getArchersRow() as unknown as ElementDouble;
    expect(archers.children.every(({ children }) => children[0].disabled)).toBe(true);
    session.tick(session.state.stunTimer);
    field.render(session.state);
    expect(archers.children.every(({ children }) => !children[0].disabled)).toBe(true);
  });
  it('distinguishes a triple critical arrow from an ordinary critical as its power is spent', () => {
    const session = game();
    session.state.character.setModifiers('test:critical', [
      { stat: 'criticalShotChance', kind: 'flat', value: 1 },
      { stat: 'improvedCriticalShotChance', kind: 'flat', value: 1 },
    ]);
    session.refreshStats();
    session.shootLane(0);
    field.render(session.state);
    const arrow = lane().children.find((element) => element.classList.contains('arrow'))!;
    expect(arrow.classList.contains('arrow--triple')).toBe(true);
    expect(arrow.textContent).not.toContain('×3');
    expect(arrow.children).toHaveLength(0);
    addSpider(session, 'normal', 0, 0.94);
    session.tick(0.1);
    field.render(session.state);
    expect(arrow.classList.contains('arrow--triple')).toBe(false);
    expect(arrow.classList.contains('arrow--critical')).toBe(true);
  });
  it('keeps simultaneous defensive effects inside a separate layer above the lanes', () => {
    const effects = field.getEffectsContainer() as unknown as ElementDouble;
    const lanesArea = container.children[0];
    const archersRow = field.getArchersRow() as unknown as ElementDouble;
    const fieldChildren = [...container.children];
    const laneChildren = [...lanesArea.children];
    const laneElements = laneChildren.filter((element) => element.className === 'lane');
    const sprites = { get: () => '<svg></svg>' } as unknown as SpriteRegistry;
    const shield = new StandShieldOverlay(effects as unknown as HTMLElement, sprites);
    const block = new StandShieldOverlay(effects as unknown as HTMLElement, sprites, 'lastHope');

    shield.show();
    block.show();
    shield.updateTimer(5);
    block.updateTimer(12);
    expect(shield.isVisible()).toBe(true);
    expect(block.isVisible()).toBe(true);
    expect(effects.children.map((effect) => effect.className)).toEqual([
      'shield-overlay stand-shield-overlay active',
      'shield-overlay last-hope-overlay active',
    ]);
    expect(effects.children.map((effect) => effect.children[0].className)).toEqual([
      'shield-overlay__readout',
      'shield-overlay__readout',
    ]);
    expect(effects.children.map((effect) => effect.children[0].children[1].textContent)).toEqual([
      '5 с',
      '12 с',
    ]);

    block.hide();
    shield.hide();
    block.show();
    expect(lanesArea.children).toEqual(laneChildren);
    expect(container.children).toEqual(fieldChildren);
    expect(container.children).toEqual([lanesArea, archersRow]);
    field.reset();
    expect(effects.children).toHaveLength(2);
    expect(laneElements.every((element) => element.children.length === 0)).toBe(true);
  });

  it.each([
    ['normal', false, false],
    ['normal', true, false],
    ['tank', false, true],
    ['tank', true, true],
  ] as const)('combines %s damage and piercing=%s in one number', (type, piercing, heavy) => {
    const session = game(61);
    const spider = addSpider(session, type);
    field.render(session.state);
    field.showDamagePop(spider.id, 80, 0, undefined, false, piercing);
    const pop = lane().children.find((element) => element.classList.contains('damage-pop'))!;
    expect(pop.textContent).toBe('-80');
    expect(pop.classList.contains('damage-pop--piercing')).toBe(piercing);
    expect(pop.classList.contains('damage-pop--heavy')).toBe(heavy);
    expect(
      lane().children.filter((element) => element.classList.contains('damage-pop')),
    ).toHaveLength(1);
    pop.finishAnimation();
    expect(lane().children).not.toContain(pop);
  });

  it('keeps evasion and fully blocked hits at their ordinary size', () => {
    const session = game(61);
    const spider = addSpider(session, 'tank');
    field.render(session.state);
    field.showDamagePop(spider.id, 0, 0, undefined, true, true);
    field.showDamagePop(spider.id, 0, 0, 80, false, true);
    const pops = lane().children.filter((element) => element.classList.contains('damage-pop'));
    expect(pops.map((pop) => pop.textContent)).toEqual(['Уклонение', 'Блок']);
    pops.forEach((pop) => {
      expect(pop.classList.contains('damage-pop--piercing')).toBe(false);
      expect(pop.classList.contains('damage-pop--heavy')).toBe(false);
    });
  });

  it('places both actual kill gains below coins even when the coin event arrives first', () => {
    const session = game();
    const spider = addSpider(session);
    field.render(session.state);
    field.showCoinDrop(spider.id, 5);
    field.showResourceGain(spider.id, 25, 4.3, 'kill');
    const coin = lane().children.find((element) => element.classList.contains('coin-drop'))!;
    const gain = lane().children.find((element) => element.classList.contains('resource-pop'))!;
    expect(gain.style.top).toBe('calc(0.5 * 100% + 36px)');
    expect(gain.children.map((element) => [element.className, element.textContent])).toEqual([
      ['resource-pop__hp', '+25'],
      ['resource-pop__energy', '+4.3'],
    ]);
    gain.finishAnimation();
    expect(lane().children).not.toContain(gain);
    expect(lane().children).toContain(coin);
    session.state.spiders.delete(spider.id);
    field.render(session.state);
    field.showResourceGain(spider.id, 25, 0, 'kill');
    expect(lane().children).toEqual([coin]);
  });

  it('places only positive breach energy above damage and energy burn', () => {
    const session = game();
    const spider = addSpider(session, 'burner', 0, 0.99);
    field.render(session.state);
    field.showDamagePop(spider.id, 20, 5);
    field.showResourceGain(spider.id, 0, 3, 'breach');
    field.showResourceGain(spider.id, 0, 0, 'breach');
    const gains = lane().children.filter((element) => element.classList.contains('resource-pop'));
    expect(gains).toHaveLength(1);
    expect(gains[0].style.top).toBe('calc(0.99 * 100% - 56px)');
    expect(gains[0].children.map((element) => [element.className, element.textContent])).toEqual([
      ['resource-pop__energy', '+3'],
    ]);
  });

  it('pauses feedback with the game and resets all feedback between runs', () => {
    const session = game();
    const spider = addSpider(session);
    field.render(session.state);
    field.showCoinDrop(spider.id, 5);
    field.showResourceGain(spider.id, 5, 1, 'kill');
    session.state.phase = 'levelUp';
    field.render(session.state);
    expect(container.classList.contains('game-field--paused')).toBe(true);
    session.state.phase = 'playing';
    field.render(session.state);
    expect(container.classList.contains('game-field--paused')).toBe(false);
    field.reset();
    field.showDamagePop(spider.id, 20, 0);
    field.showCoinDrop(spider.id, 5);
    field.showResourceGain(spider.id, 5, 1, 'kill');
    expect(lane().children).toEqual([]);
  });
});
