import type { SpiderType } from './types.js';

export type GameEvent =
  | { readonly type: 'aimedFireVolley'; readonly arrows: number }
  | { readonly type: 'levelComplete'; readonly level: number }
  | { readonly type: 'spiderKilled'; readonly spiderId: string; readonly spiderType: SpiderType }
  | { readonly type: 'shieldAbsorption'; readonly hp: number; readonly absorbed: number }
  | {
      readonly type: 'lightning';
      readonly from: { readonly lane: number; readonly y: number };
      readonly to: { readonly lane: number; readonly y: number };
    }
  | {
      readonly type: 'fireExplosion';
      readonly lane: number;
      readonly y: number;
      readonly radius: number;
      readonly verticalRadius: number;
    }
  | {
      readonly type: 'coinDrop';
      readonly spiderId: string;
      readonly coins: number;
      readonly jackpot: boolean;
    }
  | {
      readonly type: 'damage';
      readonly spiderId: string;
      readonly hp: number;
      readonly energy: number;
      readonly breachLane?: number;
      readonly blockedDamage?: number;
      readonly absorbedDamage?: number;
      readonly dodged?: boolean;
      readonly piercing?: boolean;
      readonly rawDamageMultiplier?: number;
    }
  | {
      readonly type: 'resourceGain';
      readonly spiderId: string;
      readonly hp: number;
      readonly energy: number;
      readonly reason: 'kill' | 'breach';
    }
  | { readonly type: 'absorb' };
export type EmitEvent = (event: GameEvent) => void;
