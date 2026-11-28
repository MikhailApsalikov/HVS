import type { AbilityId, TalentId } from '../domain/types.js';
import type { GameState } from '../domain/model/GameState.js';
import type { PlayerEffect } from '../domain/model/PlayerEffect.js';
import type { ResolvedStats, StatId, StatModifier, PrimaryStatId } from '../domain/rules/stats.js';
import {
  ANTI_AFK,
  ATTRIBUTE_RULES,
  STATS,
  MASOCHISM,
  INITIAL_ASSISTANCE,
  masochismHealthPerEnergy,
  masochismMinHpFraction,
  LEARNING_FROM_MISTAKES,
  learningDamageThreshold,
  learningFatalShieldDuration,
  tripleArrowStackChance,
} from '../domain/rules/stats.js';
import { ABILITIES, ABILITY_ORDER } from '../content/abilities.js';
import { TALENTS, TALENT_ORDER } from '../content/talents.js';
import { talentRankEffects, talentEffectValue } from '../domain/model/TalentSystem.js';

export function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  );
}
export function formatSeconds(value: number): string {
  return String(Math.ceil(Math.max(0, value)));
}
function formatPercent(value: number): string {
  return `${Number(value.toFixed(4))}%`;
}
export function formatStat(id: StatId, value: number): string {
  if (id === 'damageFactor' || id === 'armorReduction')
    return `${Number((value * 100).toFixed(1))}%`;
  if (
    id === 'blockChance' ||
    id === 'dodgeChance' ||
    id === 'enthusiasmChance' ||
    id === 'eagleEye.improvedCriticalShotChance' ||
    id === 'criticalShotChance' ||
    id === 'improvedCriticalShotChance' ||
    id === 'blockVolleyChance' ||
    id === 'lastHope.blockChance' ||
    id === 'blizzard.slow' ||
    id === 'permafrostSlow' ||
    id === 'globalSpiderSlow' ||
    id === 'fireExplosion.chance' ||
    id === 'iceArrows.chance' ||
    id === 'iceArrows.adjacentChance' ||
    id === 'spiderDebuffResistance' ||
    id === 'healingReceived' ||
    id === 'jackpotChance' ||
    id === 'goldenJackpotChance' ||
    id === 'breachRewardFraction' ||
    id === 'spawnProbability'
  )
    return formatPercent(value * 100);
  return String(Number(value.toFixed(STATS[id].policy.digits)));
}
export function describeModifier(modifier: Omit<StatModifier, 'source'>): string {
  const { stat, kind, value } = modifier;
  const sign = value > 0 ? '+' : '';
  const amount = kind === 'percent' ? `${Number(value.toFixed(4))}%` : formatStat(stat, value);
  const points =
    kind === 'flat' &&
    (stat === 'jackpotChance' ||
      stat === 'goldenJackpotChance' ||
      stat === 'blizzard.slow' ||
      stat === 'blockChance' ||
      stat === 'blockVolleyChance')
      ? ' (процентные пункты)'
      : '';
  return `${STATS[stat].label}: ${sign}${amount}${points}`;
}
function fillDescription(template: string, value: (key: string) => string): string {
  return template.replace(/\{([\w.]+)\}/g, (_, key: string) => value(key));
}
function percentagePoints(value: number): string {
  return `${Number((value * 100).toFixed(4))} процентных пунктов`;
}
function formatChanceBonus(value: number): string {
  return `${Number((value * 100).toFixed(4))} п. п.`;
}
export function descriptionParagraphs(text: string): string {
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => `<p class="tooltip__effect">${escapeHtml(line)}</p>`)
    .join('');
}
export function talentDescription(id: TalentId, rank: number, stats: ResolvedStats): string {
  const definition = TALENTS[id];
  const effects = talentRankEffects(id, rank);
  if (definition.description)
    return fillDescription(definition.description, (key) => {
      if (key === 'learningShieldDuration')
        return String(Number((LEARNING_FROM_MISTAKES.shieldDurationPerRank * rank).toFixed(2)));
      if (key === 'learningDamageThreshold')
        return String(Number((learningDamageThreshold(rank) * 100).toFixed(2)));
      if (key === 'learningFatalShieldDuration') return String(learningFatalShieldDuration(rank));
      if (key === 'masochismHealthPerEnergy') return String(masochismHealthPerEnergy(rank));
      if (key === 'masochismAgility') return String(MASOCHISM.agilityPerRank * rank);
      if (key === 'explosionChance') {
        const chance = stats['fireExplosion.chance'];
        return chance > 0
          ? formatStat('fireExplosion.chance', chance)
          : `${formatStat('fireExplosion.chance', talentEffectValue(id, rank, 'fireExplosion.chance'))} до бонусов предметов`;
      }
      if (key === 'masochismMinHpPercent') return String(masochismMinHpFraction(rank) * 100);
      if (key === 'streakInterval')
        return formatSeconds(talentEffectValue(id, rank, 'killingStreak.interval'));
      if (key === 'streakBaseStacks') return String(STATS['killingStreak.maxStacks'].base);
      if (key === 'tripleArrowStackChance') return formatChanceBonus(tripleArrowStackChance(rank));
      if (key === 'scaling.step') return String(definition.scaling!.step);
      if (key === 'scaling.percent')
        return String(Number((definition.scaling!.effect.value * rank * 100).toFixed(4)));
      if (key === 'scaling.base')
        return formatStat(definition.scaling!.effect.stat, definition.scaling!.basePerRank! * rank);
      if (key === 'scaling.value')
        return formatStat(definition.scaling!.effect.stat, definition.scaling!.effect.value * rank);
      if (key.startsWith('scaling.')) {
        const effect = definition.scaling!.additionalEffects!.find(
          ({ stat }) => stat === key.slice('scaling.'.length),
        )!;
        return formatStat(effect.stat, effect.value * rank);
      }
      const effect = effects.find(({ stat }) => stat === key)!;
      const amount = Math.abs(effect.value);
      if (effect.kind === 'percent') return `${Number(amount.toFixed(4))}%`;
      if (effect.stat === 'blizzard.slow') return percentagePoints(amount);
      return formatStat(effect.stat, amount);
    });
  const abilityId = ABILITY_ORDER.find((abilityId) => ABILITIES[abilityId].talent === id)!;
  return `Открывает способность «${ABILITIES[abilityId].name}».\n${abilityEffectDescription(abilityId, stats)}\n${abilityUsageDescription(abilityId, stats)}`;
}

const ATTRIBUTE_EFFECT_TEXT: Partial<Record<StatId, string>> = {
  'lightningShield.absorption': 'Увеличивает прочность «Щита молний» на {value} единиц.',
  maxHp: 'Увеличивает максимальное здоровье на {value} единиц.',
  hpRegen: 'Восстанавливает дополнительно {value} здоровья каждую секунду.',
  energyPerBreach: 'Когда паук доходит до вас, вы получаете дополнительно {value} энергии.',
  levelDuration: 'Сокращает длительность уровня на {value} с.',
  coinsPerKill: 'Каждый убитый паук приносит дополнительно {value} монет.',
  coinsPerSec: 'Приносит дополнительно {value} монет каждую секунду.',
  blockPower: 'Увеличивает силу блока на {value} единиц.',
  hpPerKill: 'Каждое убийство восстанавливает {value} здоровья.',
  dodgeChance: 'Даёт {value} вероятности уклониться от удара.',
  'killingStreak.killAdvance':
    'Каждое убийство стрелой приближает следующий эффект «Череды убийств» на {value} с.',
  armor: 'Увеличивает броню на {value} единиц.',
  shootCooldown: 'Сокращает перезарядку выстрела на {value}.',
  'volley.cooldown': 'Сокращает перезарядку «Залпа» и «Прицельного огня» на {value}.',
  energyPerKill: 'Каждый убитый паук восстанавливает дополнительно {value} энергии.',
  criticalShotChance: '+{value} к шансу Критического выстрела',
  improvedCriticalShotChance: '+{value} к шансу тройного критического выстрела.',
  'eagleEye.improvedCriticalShotChance':
    'Во время «Зоркости» дополнительно +{value} к шансу тройного критического выстрела.',
  maxEnergy: 'Увеличивает максимальный запас энергии на {value} единиц.',
  energyRegen: 'Восстанавливает дополнительно {value} энергии каждую секунду.',
  'heal.amount': '«Лечение» восстанавливает на {value} здоровья больше.',
  'prep.restore': '«Подготовка» мгновенно восстанавливает на {value} энергии больше.',
  spiderDebuffResistance: 'Снижает эффективность дебаффов пауков, кроме «Оглушения», на {value}.',
};
function attributeEffectDescription(effect: StatModifier): string {
  const value =
    effect.kind === 'percent'
      ? `${Number(Math.abs(effect.value).toFixed(4))}%`
      : formatStat(effect.stat, Math.abs(effect.value));
  return fillDescription(ATTRIBUTE_EFFECT_TEXT[effect.stat]!, () => value);
}
export function attributeDescription(state: GameState, id: PrimaryStatId | 'armor'): string {
  const title = `<div class="tooltip__title">${STATS[id].label}: ${formatStat(id, state.stats[id])}</div>`;
  if (id === 'armor')
    return descriptionParagraphs(
      `Снижает урон от пауков на ${formatStat('armorReduction', state.stats.armorReduction)}`,
    );
  const contributions = state.rules.attributeEffects[id]
    .filter(
      (effect) =>
        effect.stat !== 'arrowSpeed' && effect.stat !== 'aimedFire.cooldown' && effect.value !== 0,
    )
    .map(attributeEffectDescription);
  if (id === 'intellect') {
    const rules = ATTRIBUTE_RULES.intellect;
    contributions.push(
      `Каждые ${rules.prepStep} полные единицы интеллекта повышают эффективность «Подготовки» на ${rules.prepPerStep}.`,
      `Каждая единица интеллекта сверх ${rules.shieldAbsorptionThreshold} увеличивает прочность «Щита молний» на ${rules.shieldAbsorptionPerPoint}.`,
    );
  }
  for (const talentId of TALENT_ORDER) {
    const { scaling, name } = TALENTS[talentId];
    if (scaling?.attribute !== id) continue;
    for (const effect of [scaling.effect, ...(scaling.additionalEffects ?? [])]) {
      for (const modifier of state.rules.explain(effect.stat).modifiers) {
        if (modifier.source === `talent:${talentId}` && modifier.value !== 0)
          contributions.push(
            `Благодаря таланту «${name}»: ${attributeEffectDescription({ ...modifier, stat: effect.stat, value: effect.stat === 'spiderDebuffResistance' ? state.stats[effect.stat] : modifier.value })}`,
          );
      }
    }
  }
  return `${title}${descriptionParagraphs(contributions.join('\n'))}`;
}
function abilityEffectDescription(id: AbilityId, stats: ResolvedStats): string {
  const description = ABILITIES[id].description
    .split('\n')
    .filter((line) =>
      [...line.matchAll(/\{([\w.]+)\}/g)].every(([, key]) => stats[key as StatId] !== 0),
    )
    .join('\n');
  const result = fillDescription(description, (key) =>
    key === 'lastHope.blockChance'
      ? percentagePoints(stats[key])
      : formatStat(key as StatId, stats[key as StatId]),
  );
  if (
    (id === 'lightningArrows' || id === 'lightningShield') &&
    stats['lightningArrows.sameLane'] > 0
  )
    return (
      result + '\nЕсли на соседних линиях нет целей, молния может выбрать паука текущей линии.'
    );
  return result;
}
function abilityUsageDescription(id: AbilityId, stats: ResolvedStats): string {
  return [
    stats[`${id}.cost`] > 0
      ? `Расходует ${formatStat(`${id}.cost`, stats[`${id}.cost`])} энергии.`
      : '',
    stats[`${id}.cooldown`] > 0
      ? `Перезарядка — ${formatStat(`${id}.cooldown`, stats[`${id}.cooldown`])} с.`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}
function abilityUnlockDescription(id: AbilityId): string {
  const ability = ABILITIES[id];
  return ability.talent
    ? `Требуется талант «${TALENTS[ability.talent].name}»`
    : `Требуется уровень ${ability.unlockLevel}`;
}
export function abilityReferenceDescription(id: AbilityId, stats: ResolvedStats): string {
  return descriptionParagraphs(
    [
      abilityEffectDescription(id, stats),
      abilityUsageDescription(id, stats),
      abilityUnlockDescription(id),
    ].join('\n'),
  );
}
export function abilityDescription(state: GameState, id: AbilityId): string {
  const ability = ABILITIES[id];
  const cooldown = state.getAbility(id);
  const resuming = id === 'freeze' && state.freezeActive;
  const reasons = [
    ...(state.isAbilityBlockedByStun(id) ? ['Недоступно во время «Оглушения».'] : []),
    ...(id === 'stand' && state.exhaustionTimer > 0
      ? ['Нельзя получить эффекты неуязвимости во время «Истощения».']
      : []),
    ...(!state.isAbilityUnlocked(id) ? [abilityUnlockDescription(id)] : []),
    ...(cooldown.isOnCooldown
      ? [`Будет готово через ${formatSeconds(cooldown.remainingCooldown)} с`]
      : []),
    ...(!resuming && !state.canSpendEnergy(state.stats[`${id}.cost`], id)
      ? ['Недостаточно энергии']
      : []),
  ];
  const activeTimer = state.abilityActiveTimer(id);
  const description = resuming
    ? 'Возобновляет игру без расхода энергии.'
    : [abilityEffectDescription(id, state.stats), abilityUsageDescription(id, state.stats)].join(
        '\n',
      );
  return `<div class="tooltip__title">${ability.name} · ${ability.key}</div>${descriptionParagraphs(description)}${activeTimer > 0 ? `<div>Действует ещё ${formatSeconds(activeTimer)} с</div>${id === 'adrenaline' ? `<div>Бесплатных выстрелов: ${state.adrenalineShots}</div>` : id === 'eagleEye' ? `<div>Критических выстрелов: ${state.eagleEyeShots}</div>` : ''}` : ''}${reasons.map((reason) => `<div class="action-unavailable">${reason}</div>`).join('')}`;
}
export function resourceDescription(state: GameState, id: string): string {
  const value = (stat: StatId) => formatStat(stat, state.stats[stat]);
  if (id === 'hp')
    return `<div class="tooltip__title">Здоровье</div>${descriptionParagraphs(
      [
        state.stats.hpRegen > 0 ? `Восстанавливается ${value('hpRegen')} в секунду.` : '',
        state.rules.shieldBlockLearned ? `Общий шанс блока — ${value('blockChance')}.` : '',
        `Получаемое лечение и регенерация: ${value('healingReceived')}.`,
        state.stats.damageFactor < 1
          ? `Общее снижение урона - ${formatStat('damageFactor', 1 - state.stats.damageFactor)}.`
          : state.stats.damageFactor > 1
            ? `Общее увеличение урона - ${formatStat('damageFactor', state.stats.damageFactor - 1)}.`
            : '',
      ].join('\n'),
    )}`;
  if (id === 'energy')
    return `<div class="tooltip__title">Энергия</div>${descriptionParagraphs(
      [
        state.currentEnergyRegen > 0
          ? `Восстанавливается ${formatStat('energyRegen', state.currentEnergyRegen)} в секунду.`
          : '',
        state.stats.energyPerKill > 0
          ? `Каждый убитый паук возвращает ${value('energyPerKill')} энергии.`
          : '',
        state.stats.energyPerBreach > 0
          ? `Когда паук доходит до вас, вы получаете ${value('energyPerBreach')} энергии.`
          : '',
      ].join('\n'),
    )}`;
  return `<div class="tooltip__title">Время уровня</div>${descriptionParagraphs(`Продержитесь до конца таймера, чтобы пройти уровень.\nЭтот уровень длится ${formatSeconds(state.levelTimerMax)} с.`)}`;
}
export function coinsDescription(state: GameState): string {
  const value = (stat: StatId) => formatStat(stat, state.stats[stat]);
  return `<div class="tooltip__title">Монеты</div>${descriptionParagraphs(
    [
      state.stats.coinsPerSec > 0 ? `${value('coinsPerSec')} монет в секунду.` : '',
      state.goldLockTimer > 0
        ? `Пассивный доход уменьшен на ${formatPercent(Math.abs(state.activeEffects.find((effect) => effect.id === 'goldLock')!.details!.incomePercent!))}: ещё ${formatSeconds(state.goldLockTimer)} с.`
        : '',
      state.stats.coinsPerKill > 0
        ? `За каждого убитого паука награда увеличена на +${value('coinsPerKill')}.`
        : '',
      state.stats.jackpotChance > 0
        ? `Вероятность тройной награды — ${value('jackpotChance')}.`
        : '',
      state.stats.goldenJackpotChance > 0
        ? `Вероятность тройной награды за золотого паука — ${value('goldenJackpotChance')}.`
        : '',
      state.stats.breachRewardFraction > 0
        ? `Дошедший паук приносит ${value('breachRewardFraction')} обычной награды за его убийство. Бонусное золото золотого паука выдаётся только за убийство.`
        : '',
    ].join('\n'),
  )}`;
}
export function curseDescription(chance: number): string {
  return `Каждая попытка выпустить стрелу с вероятностью ${formatPercent(chance * 100)} срывается, включая стрелы способностей и ответного «Залпа». Расход энергии и запуск перезарядки работают как обычно. При обычном выстреле заряды «Зоркости» и «Адреналина» тратятся даже при срыве. Электрический заряд сохраняется, пока стрела не вылетит.`;
}
function playerEffectDetail(effect: PlayerEffect): string {
  switch (effect.id) {
    case 'initialAssistance':
      return `Базовое восстановление здоровья увеличено на ${formatStat('hpRegen', effect.details!.hpRegen!)} в секунду, энергии — на ${Number(effect.details!.energyRegen!.toFixed(4))} в секунду. Бонус уменьшается с каждым уровнем и исчезает на ${INITIAL_ASSISTANCE.endLevel}-м уровне. Нельзя рассеять.`;
    case 'prep':
      return `Восстановление энергии увеличено на ${formatStat('energyRegen', effect.details!.energyRegen!)} в секунду.`;
    case 'lastHope':
      return `Увеличивает шанс блока на ${formatStat('blockChance', effect.details!.blockChance!)} и итоговую силу блока на ${effect.details!.blockPowerPercent}%.`;
    case 'stand':
      return 'Неуязвимость';
    case 'lightningShield':
      return `Поглощает ещё ${effect.details!.absorption} урона.`;
    case 'masochism':
      return `Ловкость увеличена на ${effect.details!.agility}.`;
    case 'learningShield':
    case 'fatalShield':
      return 'Неуязвимость. Фиксированная длительность, нельзя продлить.';
    case 'exhaustion':
      return `Нельзя получить новую неуязвимость или снова спастись с помощью «Обучения на ошибках». Штраф к ловкости — ${effect.details!.agility} ед.`;
    case 'adrenaline':
      return `Обычные выстрелы лучников бесплатны и без времени восстановления. Осталось — ${effect.stacks}.`;
    case 'eagleEye':
      return `Вылетевшие стрелы обычных выстрелов гарантированно критические. Осталось — ${effect.stacks}.`;
    case 'hunterReward':
      return `Пассивный доход увеличен на ${effect.details!.incomePercent}% и броня увеличена на ${effect.details!.armorPercent}%.`;
    case 'agileCriticalShot':
      return `Шанс критического выстрела увеличен на ${formatChanceBonus(effect.details!.criticalShotChance!)} Шанс уклонения увеличен на ${formatChanceBonus(effect.details!.dodgeChance!)}`;
    case 'improvedCriticalShot':
      return `Шанс тройной стрелы увеличен на ${formatChanceBonus(effect.details!.improvedCriticalShotChance!)}`;
    case 'poisonResistance':
      return `Получаемый урон от пауков снижен на ${effect.details!.damageReductionPercent}%. Бафф действует, пока у вас нет дебаффов от пауков.`;
    case 'goldLock':
      return `Пассивный доход уменьшен на ${formatPercent(Math.abs(effect.details!.incomePercent!))}. Награды за пауков сохраняются.`;
    case 'healingReduction':
      return `Регенерация здоровья и получаемое лечение уменьшены на ${formatStat('healingReceived', 1 - effect.details!.healingReceived!)}.`;
    case 'poison':
      return `Броня уменьшена на ${formatPercent(Math.abs(effect.details!.armorPercent!))}. Вы отравлены и получаете ${Math.round(effect.details!.tickDamage!)} урона раз в ${effect.details!.tickInterval} секунды. Яд не может убить.`;
    case 'disease':
      return `Восстановление энергии в секунду, энергия за убийство и за прорыв уменьшены на ${effect.details!.energyPenalty}.`;
    case 'curse':
      return curseDescription(effect.details!.failureChance!);
    case 'disorientation':
      return `Шанс блока уменьшен на ${formatPercent(effect.details!.blockReductionPercent!)}. Шанс уклонения от ловкости уменьшен на ${formatPercent(effect.details!.agilityDodgeReductionPercent!)}.`;
    case 'stun':
      return 'Нельзя делать новые выстрелы, блокировать атаки и получать энергию за убийства и прорывы. Уже выпущенные стрелы и запущенные волны «Прицельного огня» продолжают действовать. Доступны «Заморозка времени» и способности, снимающие дебаффы от пауков. «Магическая броня» не защищает от оглушения.';
    case 'stunResistance': {
      const reduction = effect.details!.stunDurationReductionPercent!;
      return reduction === 100
        ? 'Иммунитет к следующим оглушениям.'
        : `Длительность следующего оглушения сокращается на ${formatPercent(reduction)}.`;
    }
    case 'antiAfk':
      return `Входящий урон увеличен на ${formatStat('incomingDamage', effect.details!.damagePercent!)}%.\nПосле расходования энергии штраф снимается через ${formatSeconds(ANTI_AFK.recoveryDuration)} с, если бездействие не повторится.`;
  }
}

export function playerEffectDescription(effect: PlayerEffect): string {
  return `<div class="tooltip__title">${escapeHtml(effect.name)}</div>${descriptionParagraphs(playerEffectDetail(effect))}`;
}

export function activeDebuffs(state: GameState) {
  return state.activeEffects
    .filter((effect) => effect.kind === 'debuff' && effect.source === 'spider')
    .map((effect) => ({
      id: effect.id,
      name: effect.id === 'poison' ? `${effect.name} ×${effect.stacks}` : effect.name,
      timer: effect.remaining!,
      detail: playerEffectDetail(effect),
    }));
}

export function shootDescription(state: GameState, lane: number): string {
  return `<div class="tooltip__title">Лучник ${lane}</div>${descriptionParagraphs(
    [
      'Выпускает стрелу по этой линии. Критическая стрела может поразить нескольких пауков, пока у неё остаётся сила.',
      ...(state.isStunned ? ['Нельзя стрелять во время «Оглушения».'] : []),
      state.currentShootCost > 0
        ? `Выстрел расходует ${formatStat('shootCost', state.currentShootCost)} энергии.`
        : 'Выстрел не расходует энергию.',
      (state.rules.criticalShotLearned || state.eagleEyeActive) &&
      state.currentCriticalShotChance > 0
        ? `Общий шанс критического выстрела — ${formatStat('criticalShotChance', state.currentCriticalShotChance)}.`
        : '',
      (state.rules.criticalShotLearned || state.eagleEyeActive) &&
      state.currentImprovedCriticalShotChance > 0
        ? `Шанс тройного крита среди критических выстрелов — ${formatStat('improvedCriticalShotChance', state.currentImprovedCriticalShotChance)}.`
        : '',
      state.eagleEyeActive
        ? `«Зоркость»: осталось ${state.eagleEyeShots} критических выстрелов.`
        : '',
      state.adrenalineActive
        ? `«Адреналин»: осталось ${state.adrenalineShots} бесплатных выстрелов.`
        : '',
      state.stats.shootCooldown > 0
        ? `Перезарядка выстрела — ${formatStat('shootCooldown', state.stats.shootCooldown)} с.`
        : '',
    ].join('\n'),
  )}${!state.canSpendEnergy(state.currentShootCost, 'shoot') ? '<div class="action-unavailable">Недостаточно энергии</div>' : ''}${state.archers[lane - 1].isOnCooldown ? '<div class="action-unavailable">Выстрел перезаряжается</div>' : ''}`;
}

export function killingStreakDescription(state: GameState): string {
  const discount = state.stats.shootCost - state.currentShootCost;
  return `<div class="tooltip__title">Череда убийств</div>${descriptionParagraphs(
    [
      state.killingStreakLearned ? 'Эффекты накапливаются без потери здоровья от прорывов.' : '',
      !state.adrenalineActive && discount > 0
        ? `Стоимость выстрела снижена на ${discount} энергии.`
        : '',
      state.killingStreakStacks > 0 && state.stats.enthusiasmChance > 0
        ? `«Увлечённость»: ${formatStat('enthusiasmChance', state.stats.enthusiasmChance)} шанс избежать урона, расходуя один эффект.`
        : '',
      state.stats['killingStreak.killAdvance'] > 0
        ? `Каждое убийство стрелой приближает следующий эффект на ${formatStat('killingStreak.killAdvance', state.stats['killingStreak.killAdvance'])} с.`
        : '',
      state.killingStreakExcess > 0
        ? 'Избыток временных эффектов «Подготовки титана» постепенно исчезает.'
        : '',
      'Потеря здоровья от удара паука снимает один эффект и сбрасывает отсчёт следующего.',
    ].join('\n'),
  )}`;
}
