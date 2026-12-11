import type { ItemDefinition } from '../itemTypes.js';
import type { StatModifier } from './stats.js';
import { ABILITIES } from '../../content/abilities.js';

export function itemModifiers(
  item: ItemDefinition,
  source: string,
  includeAbility = true,
): StatModifier[] {
  const modifiers: StatModifier[] = item.stats.map((stat) => ({
    source,
    stat: stat.type,
    kind: stat.kind ?? 'flat',
    value: stat.value,
  }));
  if (includeAbility && item.special)
    modifiers.push(...item.special.effects.map((effect) => ({ ...effect, source })));
  const mod = item.abilityMod;
  if (!mod || !includeAbility) return modifiers;
  if (mod.effects) return [...modifiers, ...mod.effects.map((effect) => ({ ...effect, source }))];
  if (mod.abilityId === 'killingStreak') {
    modifiers.push({ source, stat: 'killingStreak.maxStacks', kind: 'flat', value: mod.value });
  } else if (mod.abilityId === 'improvedCriticalShot') {
    modifiers.push({ source, stat: 'improvedCriticalShotChance', kind: 'flat', value: mod.value });
  } else if (mod.modType === 'costReduction' || mod.modType === 'cooldownReduction') {
    modifiers.push({
      source,
      stat:
        mod.abilityId === 'shoot'
          ? 'shootCost'
          : `${mod.abilityId}.${mod.modType === 'costReduction' ? 'cost' : 'cooldown'}`,
      kind: mod.kind ?? 'flat',
      value: -mod.value,
    });
  } else if (mod.abilityId !== 'fireExplosion' && mod.abilityId !== 'permafrost') {
    const ability = ABILITIES[mod.abilityId];
    if (ability.effectStat)
      modifiers.push({
        source,
        stat: ability.effectStat,
        kind: ability.effectKind ?? 'flat',
        value: ability.effectKind === 'percent' ? mod.value * 100 : mod.value,
      });
  }
  return modifiers;
}
