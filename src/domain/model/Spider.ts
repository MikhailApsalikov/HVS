import type { SpiderType } from '../types.js';
import { SPIDER_DURABILITY, WORLD, spiderDurability } from '../rules/world.js';
import { calculate } from '../rules/numbers.js';
import { STATS } from '../rules/stats.js';
import { SPIDERS } from '../../content/spiders.js';

export class Spider {
  y = 0;
  previousY = 0;
  slowFactor = 1;
  slowTimer = 0;
  rootTimer = 0;
  dying = false;
  dyingTimer = 0;
  reachedCastle = false;
  killedByArrow = false;
  jumpsMade = 0;
  constructor(
    readonly id: string,
    public type: SpiderType,
    public lane: number,
    readonly speed: number,
    readonly damage: number,
    public hits: number,
    readonly jumpThreshold: number,
    readonly jumpLimit = 0,
    readonly originalType = type,
  ) {}
  get nextJumpThreshold(): number {
    return this.jumpThreshold + ((1 - this.jumpThreshold) * this.jumpsMade) / this.jumpLimit;
  }
  effectiveSpeed(passiveSlow = 0, itemSlow = 0): number {
    const passiveFactor = calculate(
      1,
      [
        { source: 'talent:permafrost', kind: 'percent', value: -passiveSlow * 100 },
        { source: 'item:globalSlow', kind: 'percent', value: -itemSlow * 100 },
      ],
      STATS.spiderSpeed.policy,
    ).value;
    return calculate(
      this.speed,
      [
        { source: 'blizzard', kind: 'percent', value: (this.slowFactor - 1) * 100 },
        { source: 'spider:passiveSlow', kind: 'percent', value: (passiveFactor - 1) * 100 },
      ],
      STATS.spiderSpeed.policy,
    ).value;
  }
  move(dt: number, passiveSlow: number, itemSlow: number): void {
    this.previousY = this.y;
    const movingTime = Math.max(0, dt - this.rootTimer);
    const rootRemaining = this.rootTimer - dt;
    this.rootTimer = rootRemaining > 1e-9 ? rootRemaining : 0;
    this.y += this.effectiveSpeed(passiveSlow, itemSlow) * movingTime;
  }
  applySlow(factor: number, duration: number): void {
    this.slowFactor = factor;
    this.slowTimer = duration;
  }
  tickSlow(dt: number): void {
    this.slowTimer = Math.max(0, this.slowTimer - dt);
    if (this.slowTimer === 0) this.slowFactor = 1;
  }
  takeHit(power: number, level: number): number {
    const damage = Math.min(this.hits, power);
    this.hits -= damage;
    if (this.hits <= 0) this.startDying();
    else if (level < SPIDER_DURABILITY[0].level && (this.type === 'megaFat' || this.type === 'fat'))
      this.type = this.hits === SPIDERS.fat.hits ? 'fat' : 'normal';
    return damage;
  }
  reinforce(previousLevel: number, level: number): void {
    if (this.dying) return;
    this.hits +=
      spiderDurability(this.originalType, level) -
      spiderDurability(this.originalType, previousLevel);
    this.type = this.originalType;
  }
  startDying(): void {
    if (!this.dying) {
      this.dying = true;
      this.dyingTimer = WORLD.deathDuration;
    }
  }
}
