import type { ItemDefinition, StatType } from '../domain/itemTypes.js';
import type { GameState } from '../domain/model/GameState.js';
import { itemModifiers } from '../domain/rules/itemModifiers.js';
import { ABILITIES } from '../content/abilities.js';
import { TALENTS } from '../content/talents.js';
import { escapeHtml, formatStat } from './presenters.js';
import type { StatModifier } from '../domain/rules/stats.js';

export interface ItemFilters {
  readonly name: string;
  readonly stat: StatType | '';
}

const normalize = (text: string): string =>
  text.toLocaleLowerCase('ru').replaceAll('ё', 'е').trim().replace(/\s+/g, ' ');

export function filterAndSortItems(
  items: readonly ItemDefinition[],
  filters: ItemFilters,
): ItemDefinition[] {
  const name = normalize(filters.name);
  return items
    .filter(
      (item) =>
        normalize(item.name).includes(name) &&
        (!filters.stat || item.stats.some((stat) => stat.type === filters.stat)),
    )
    .sort((a, b) => a.price - b.price);
}

function counted(value: number, one: string, few: string, many: string): string {
  if (!Number.isInteger(value)) return few;
  const last = Math.abs(value) % 10;
  const lastTwo = Math.abs(value) % 100;
  return last === 1 && lastTwo !== 11
    ? one
    : last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)
      ? few
      : many;
}

const STAT_NAMES: Record<Exclude<StatType, 'coinsPerKill'>, string> = {
  armor: 'брони',
  endurance: 'выносливости',
  agility: 'ловкости',
  intellect: 'интеллекта',
  hpRegen: 'здоровья в секунду',
  energyRegen: 'энергии в секунду',
  maxEnergy: 'максимальной энергии',
  energyPerKill: 'энергии за убийство',
  criticalShotChance: 'шанса критического выстрела',
  blockChance: 'шанса блока',
};

function formattedItemStats(item: ItemDefinition): { type: StatType; text: string }[] {
  const stats = [...item.stats].sort(
    (a, b) => Number(b.type === 'armor') - Number(a.type === 'armor'),
  );
  return stats.map(({ type, value, kind }) => {
    const amount = (kind === 'percent' ? `${value}%` : formatStat(type, value)).replace('.', ',');
    const sign = type !== 'armor' && value > 0 ? '+' : '';
    const name =
      type === 'coinsPerKill'
        ? `${counted(value, 'монета', 'монеты', 'монет')} за убийство`
        : STAT_NAMES[type];
    return { type, text: `${sign}${amount} ${name}` };
  });
}

export function itemStatLines(item: ItemDefinition): string[] {
  return formattedItemStats(item).map(({ text }) => text);
}

export function itemTooltip(item: ItemDefinition, state: GameState, footer: string): string {
  const stats = formattedItemStats(item).map(({ type, text }) => {
    const inactive = state.rules.isItemModifierActive(type) ? '' : ' tooltip__stat--inactive';
    return `<div class="tooltip__stat${inactive}">${escapeHtml(text)}</div>`;
  });
  const ability = itemAbilityDescription(item);
  return [
    `<div class="tooltip__title">${escapeHtml(item.name)}</div>`,
    state.stats.itemEffectiveness > 1
      ? '<p class="tooltip__effect">Значения до усиления «Рациональностью».</p>'
      : '',
    ...stats,
    ability ? `<p class="tooltip__effect">${escapeHtml(ability)}</p>` : '',
    `<p>${footer}</p>`,
  ].join('');
}

function describeAbilityModifier(effect: StatModifier, name: string): string | null {
  const value = Math.abs(effect.value);
  const amount = (effect.kind === 'percent' ? `${value}%` : formatStat(effect.stat, value)).replace(
    '.',
    ',',
  );
  const seconds = `${amount} ${counted(value, 'секунду', 'секунды', 'секунд')}`;
  if (effect.stat.endsWith('.cooldown'))
    return `Сокращает время восстановления способности ${name} на ${effect.kind === 'percent' ? amount : seconds}.`;
  if (effect.stat.endsWith('.cost'))
    return `Снижает расход энергии способности ${name} на ${amount}.`;
  if (effect.stat === 'shootCost')
    return `Каждый выстрел лучника расходует на ${amount} энергии меньше.`;
  if (effect.stat.endsWith('.duration'))
    return `Увеличивает длительность способности ${name} на ${seconds}.`;
  if (effect.stat === 'volley.lanes')
    return `Увеличивает количество стрел, выпускаемых способностью ${name}, на ${amount}.`;
  if (effect.stat === 'eagleEye.shots')
    return `Увеличивает число зарядов «Зоркости» для обычных выстрелов на ${amount}.`;
  if (effect.stat === 'adrenaline.shots')
    return `Увеличивает число бесплатных обычных выстрелов от «Адреналина» на ${amount}.`;
  if (effect.stat === 'aimedFire.waves')
    return `Увеличивает число выстрелов каждого лучника за одно применение «Прицельного огня» на ${amount}.`;
  if (effect.stat === 'killingStreak.maxStacks')
    return `Увеличивает максимальное количество эффектов «Череды убийств» на ${amount}.`;
  if (effect.stat === 'heal.amount')
    return `Увеличивает количество здоровья, восстанавливаемого способностью ${name}, на ${amount}.`;
  if (effect.stat === 'prep.restore')
    return `Увеличивает количество энергии, восстанавливаемой способностью ${name}, на ${amount}.`;
  if (effect.stat === 'improvedCriticalShotChance')
    return `Увеличивает шанс тройного крита среди критических выстрелов на ${amount}.`;
  if (effect.stat === 'fireExplosion.chance')
    return `Добавляет ${amount} к шансу «Огненного взрыва».`;
  if (effect.stat === 'lightningArrows.charges')
    return `«Стрелы молний» дают каждому лучнику дополнительные заряды. Прибавка — ${amount}.`;
  if (effect.stat === 'lightningArrows.sameLane')
    return 'Если на соседних линиях нет целей, цепная молния может выбрать паука текущей линии.';
  if (effect.stat === 'globalSpiderSlow')
    return `Постоянно замедляет всех пауков на поле на ${amount}.`;
  if (effect.stat === 'lightningArrows.jumps')
    return `Увеличивает число перескоков цепной молнии на ${amount}.`;
  if (effect.stat === 'lightningShield.procCooldown')
    return `Сокращает интервал ответных молний «Щита молний» на ${seconds}.`;
  return null;
}

export function itemAbilityDescription(item: ItemDefinition): string | null {
  if (!item.abilityMod) return null;
  const id = item.abilityMod.abilityId;
  const name =
    id === 'shoot'
      ? 'Выстрел'
      : id === 'killingStreak' ||
          id === 'improvedCriticalShot' ||
          id === 'fireExplosion' ||
          id === 'permafrost'
        ? TALENTS[id].name
        : ABILITIES[id].name;
  return (
    itemModifiers(item, 'preview')
      .slice(item.stats.length)
      .map((effect) => describeAbilityModifier(effect, `«${name}»`))
      .filter(Boolean)
      .join(' ') || item.abilityMod.description
  );
}
