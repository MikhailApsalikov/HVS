import { DEBUFFS } from '../content/debuffs.js';
import { PLAYER_EFFECTS } from '../content/playerEffects.js';
import { SPIDERS, spiderName } from '../content/spiders.js';
import type { GameState } from '../domain/model/GameState.js';
import type { Spider } from '../domain/model/Spider.js';
import type { SpiderType } from '../domain/types.js';
import {
  disorientationDuration,
  disorientationPercent,
  goldIncomePercent,
  healingReductionDuration,
  healingReductionPercent,
  lateSpiderDebuffDuration,
  poisonDuration,
} from '../domain/rules/debuffs.js';
import {
  BREACH_ATTACK_INTERVAL,
  PIERCING_STRIKE,
  piercingStrikeChance,
} from '../domain/rules/world.js';
import { curseDescription, descriptionParagraphs, escapeHtml, formatStat } from './presenters.js';

const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
export function breachSeriesDescription(type: SpiderType): string {
  return `При прорыве атакует ${SPIDERS[type].attacksPerBreach} раза. Первый удар — сразу, интервал между ударами — ${decimal.format(BREACH_ATTACK_INTERVAL)} с.`;
}

export const cleanserBuffNames = Object.values(PLAYER_EFFECTS)
  .filter((effect) => effect.kind === 'buff' && effect.removableByCleanser)
  .map((effect) => `«${effect.name}»`)
  .join(', ');

function spiderEffects(spider: Spider, { level, rules, stats }: GameState): string[] {
  const seconds = (duration: number) => `${decimal.format(duration)} с`;
  switch (spider.originalType) {
    case 'golden':
      return [
        `За убийство даёт дополнительно ${rules.goldenReward} золота. Тройная награда умножает и эту прибавку.`,
        `При прорыве «${DEBUFFS.goldLock.name}» снижает пассивный доход на ${goldIncomePercent(level)}% на ${seconds(DEBUFFS.goldLock.duration)}.`,
      ];
    case 'fast':
      return [
        `При прорыве «${DEBUFFS.healingReduction.name}» снижает всё получаемое лечение на ${healingReductionPercent(level)}% на ${seconds(healingReductionDuration(level))}.`,
      ];
    case 'twoHeadedFast':
    case 'threeHeaded':
      return [breachSeriesDescription(spider.originalType)];
    case 'antimagic':
      return spider.hasAntimagicShell
        ? ['Панцирь защищает от магии. Сбейте его стрелой.']
        : ['Панцирь сбит. Паук уязвим для магии.'];
    case 'poisonous':
      return [
        `При прорыве накладывает «${DEBUFFS.poison.name}» на ${seconds(poisonDuration(level))}. Яд отнимает ${DEBUFFS.poison.damagePercent}% базового урона отравивших пауков каждые ${seconds(DEBUFFS.poison.interval)} и ослабляет броню. Повторное отравление обновляет время и добавляет стак до предела ${DEBUFFS.poison.maxStacks}.`,
      ];
    case 'cleanser':
      return [
        `При прорыве снимает ${cleanserBuffNames}. Эффект срабатывает и при полном блоке или поглощении урона. Уклонение и неуязвимость защищают.`,
      ];
    case 'ninja':
      return [
        `Прыгает на соседние линии. Осталось прыжков — ${spider.jumpLimit - spider.jumpsMade}.`,
        ...(level >= DEBUFFS.disorientation.unlockLevel
          ? [
              `При прорыве «${DEBUFFS.disorientation.name}» снижает шанс блока на ${decimal.format(disorientationPercent(level, 'block'))}% и вклад ловкости в уклонение на ${decimal.format(disorientationPercent(level, 'agilityDodge'))}% на ${seconds(disorientationDuration(level))}.`,
            ]
          : []),
      ];
    case 'burner':
      return [
        `При прорыве сжигает до ${formatStat('burnerEnergy', stats.burnerEnergy)} энергии. Уклонение и неуязвимость защищают от сжигания.`,
      ];
    case 'diseased':
      return [
        `При прорыве накладывает «${DEBUFFS.disease.name}» на ${seconds(lateSpiderDebuffDuration('disease', level))}. Штраф −${DEBUFFS.disease.energyPenalty} к восстановлению энергии в секунду, энергии за убийство и за прорыв.`,
      ];
    case 'cursing':
      return [
        `При прорыве накладывает «${DEBUFFS.curse.name}» на ${seconds(lateSpiderDebuffDuration('curse', level))}. ${curseDescription(DEBUFFS.curse.failureChance)}`,
      ];
    case 'tank':
      return ['Медленный паук с особенно сильным ударом.'];
    default:
      return [];
  }
}

export function spiderTooltip(spider: Spider, state: GameState): string {
  const speed =
    spider.rootTimer > 0
      ? 0
      : spider.effectiveSpeed(state.stats.permafrostSlow, state.stats.globalSpiderSlow);
  const name = escapeHtml(spiderName(spider.originalType));
  const baseDamage = formatStat('spiderDamage', spider.damage);
  const durability = Array.from(
    { length: SPIDERS[spider.originalType].hits },
    (_, index) =>
      `<span class="tooltip__spider-hit${index < spider.hits ? ' tooltip__spider-hit--remaining' : ''}"></span>`,
  ).join('');
  const effects = spiderEffects(spider, state);
  const piercing = piercingStrikeChance(state.level);
  if (piercing > 0 && spider.damage > 0)
    effects.push(
      `Пробивающий удар — шанс ${decimal.format(piercing * 100)}%, урон ×${decimal.format(PIERCING_STRIKE.damageMultiplier)}.${SPIDERS[spider.originalType].noDebuffs ? '' : ' Может оглушить при нанесении урона.'}`,
    );
  if (spider.rootTimer > 0) effects.unshift('Приморожен.');
  return [
    `<div class="tooltip__title">${name}</div>`,
    `<div class="tooltip__stat">${SPIDERS[spider.originalType].attacksPerBreach ? 'Урон за удар' : 'Базовый урон'} — ${baseDamage}</div>`,
    `<div class="tooltip__stat">Скорость — ${formatStat('spiderSpeed', speed)}</div>`,
    `<div class="tooltip__spider-durability"><span>Прочность</span><span class="tooltip__spider-hits" aria-hidden="true">${durability}</span></div>`,
    descriptionParagraphs(effects.join('\n')),
  ].join('');
}
