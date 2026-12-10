import { CRITICAL_SHOT_POWER, IMPROVED_CRITICAL_SHOT_POWER, STATS } from '../rules/stats.js';

export interface KillEnergyBudget {
  remaining: number;
}

export class Arrow {
  y = 1;
  previousY = 1;
  killEnergyBudget?: KillEnergyBudget;
  constructor(
    readonly id: string,
    readonly lane: number,
    readonly speed: number,
    readonly fromVolley = false,
    readonly critical = false,
    public power = critical ? CRITICAL_SHOT_POWER : 1,
    readonly fiery = false,
    public lightningJumps = 0,
    public lightningDelay: number = STATS['lightningArrows.delay'].base,
    readonly triple = power === IMPROVED_CRITICAL_SHOT_POWER,
  ) {}
  move(dt: number): void {
    this.previousY = this.y;
    this.y -= this.speed * dt;
  }
}
