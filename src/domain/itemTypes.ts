import type { AbilityId } from './types.js';
import type { PrimaryStatId, StatModifier } from './rules/stats.js';

export type ItemRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'heirloom';
export type StatType =
  | PrimaryStatId
  | 'maxEnergy'
  | 'hpRegen'
  | 'energyRegen'
  | 'armor'
  | 'coinsPerKill'
  | 'energyPerKill'
  | 'criticalShotChance'
  | 'blockChance';
export type AbilityModType = 'cooldownReduction' | 'effectBoost' | 'costReduction';
export interface ItemStat {
  readonly type: StatType;
  readonly value: number;
  readonly kind?: 'flat' | 'percent';
}
export type AbilityMod = {
  readonly value: number;
  readonly description: string;
  readonly kind?: 'flat' | 'percent';
  readonly effects?: readonly Omit<StatModifier, 'source'>[];
} & (
  | { readonly abilityId: AbilityId; readonly modType: AbilityModType }
  | { readonly abilityId: 'shoot'; readonly modType: 'costReduction' }
  | { readonly abilityId: 'killingStreak'; readonly modType: 'effectBoost' }
  | { readonly abilityId: 'improvedCriticalShot'; readonly modType: 'effectBoost' }
  | { readonly abilityId: 'fireExplosion' | 'permafrost'; readonly modType: 'effectBoost' }
);
export interface ItemConfig {
  readonly id: string;
  readonly name: string;
  readonly rarity: ItemRarity;
  readonly stats: readonly ItemStat[];
  readonly abilityMod?: AbilityMod;
  readonly special?: {
    readonly description: string;
    readonly effects: readonly Omit<StatModifier, 'source'>[];
  };
}
export interface ItemDefinition extends ItemConfig {
  readonly price: number;
}
