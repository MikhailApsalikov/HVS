import { GameSession } from '../domain/GameSession.js';
import { WORLD, PIERCING_STRIKE } from '../domain/rules/world.js';
import {
  ANTI_AFK,
  ARMOR_RULES,
  ATTRIBUTE_RULES,
  BURNER_ENERGY_PER_LEVEL,
  DODGE_CAP,
  INITIAL_ASSISTANCE,
  PRIMARY_GROWTH,
  STATS,
  GOLDEN_SPIDER_REWARD,
} from '../domain/rules/stats.js';
import { salePrice } from '../domain/rules/economy.js';
import { poisonDuration } from '../domain/rules/debuffs.js';
import { DIFFICULTIES } from '../content/difficulties.js';
import { ABILITIES, ABILITY_ORDER } from '../content/abilities.js';
import { TALENTS, TALENT_BRANCHES, TALENT_ORDER, TALENT_TIER_RULES } from '../content/talents.js';
import {
  DURABILITY_SPAWN,
  SPIDERS,
  SPIDERS_BY_UNLOCK_LEVEL,
  spiderName,
} from '../content/spiders.js';
import { DEBUFFS, STUN_RESISTANCE } from '../content/debuffs.js';
import { ITEM_CATALOG } from '../content/items.js';
import type { SpiderType } from '../domain/types.js';
import {
  abilityReferenceDescription,
  curseDescription,
  descriptionParagraphs,
  escapeHtml,
  talentDescription,
} from './presenters.js';
import { itemAbilityDescription, itemStatLines } from './itemPresentation.js';
import { spiderImageUrl } from './spiderSprites.js';
import { breachSeriesDescription, cleanserBuffNames } from './spiderPresentation.js';

export const HELP_SECTIONS = [
  ['start', 'Первые шаги'],
  ['controls', 'Управление'],
  ['progress', 'Уровни и таланты'],
  ['resources', 'Ресурсы и характеристики'],
  ['combat', 'Бой и защита'],
  ['spiders', 'Все виды пауков'],
  ['effects', 'Баффы и дебаффы'],
  ['abilities', 'Способности'],
  ['talents', 'Все таланты'],
  ['items', 'Лавка и все предметы'],
  ['saves', 'Сохранение игры'],
] as const;
const percent = (value: number) => `${Number((value * 100).toFixed(4))}%`;
const paragraphs = (...lines: string[]) => descriptionParagraphs(lines.join('\n'));
const entry = (name: string, text: string, image = '') =>
  `<details class="help__entry"><summary>${image}${escapeHtml(name)}</summary>${text}</details>`;
const difficultyNames = { easy: 'Лёгкий', normal: 'Средний', hard: 'Сложный' } as const;

function spiderEffect(type: SpiderType): string {
  switch (type) {
    case 'normal':
      return 'Не имеет особых эффектов.';
    case 'fat':
      return 'После ранения принимает вид обычного, сохраняя скорость и урон.';
    case 'megaFat':
      return 'После ранений выглядит сначала как толстый, затем как обычный.';
    case 'titanium':
      return 'Панцирь трескается от попаданий. После потери панциря паук меняет вид по мере ранений.';
    case 'godArmor':
      return 'Сначала теряет внешний слой брони, затем титановый панцирь.';
    case 'golden':
      return `При убийстве даёт дополнительно ${GOLDEN_SPIDER_REWARD.base} + ${GOLDEN_SPIDER_REWARD.perLevel} × текущий уровень золота. Тройная награда умножает и эту прибавку. При прорыве вместо бонусного золота накладывает «Потерю дохода», если наносит урон. За каждый уровень начиная с ${SPIDERS.golden.unlockLevel} к штрафу на пассивный доход прибавляется ${DEBUFFS.goldLock.incomePercentPerLevel}%, до ${DEBUFFS.goldLock.maxIncomeReductionPercent}%. Базовая длительность — ${DEBUFFS.goldLock.duration} с.`;
    case 'fast':
      return `При прорыве ослабляет все виды лечения на ${DEBUFFS.healingReduction.healingPercentPerLevel}% за каждый уровень начиная с ${SPIDERS.fast.unlockLevel}, максимум ${DEBUFFS.healingReduction.maxHealingReductionPercent}%. Длительность — ${DEBUFFS.healingReduction.duration} с на уровне открытия и ещё по ${DEBUFFS.healingReduction.durationPerLevel} с за каждый следующий уровень.`;
    case 'superFast':
      return 'Бьёт по замку без дебаффов.';
    case 'twoHeadedFast':
    case 'threeHeaded':
      return `${breachSeriesDescription(type)} Защита проверяется для каждого удара отдельно.${SPIDERS[type].noDebuffs ? ' Удары не накладывают дебаффы.' : ''}`;
    case 'antimagic':
      return 'Панцирь защищает от магии, включая замедление и обездвиживание. Сбить его можно стрелой обычного выстрела, «Залпа» или «Прицельного огня». После этого паук становится обычным. Если «Армагеддон» всё ещё действует, он сразу его сжигает. Стрела молний повреждает панцирь как обычная стрела. Панцирь гасит молнию, даже если стрела сбивает его.';
    case 'poisonous':
      return `Яд длится ${poisonDuration(SPIDERS.poisonous.unlockLevel)} с на уровне ${SPIDERS.poisonous.unlockLevel} и ещё по ${DEBUFFS.poison.durationPerLevel} с за каждый следующий уровень. Каждые ${DEBUFFS.poison.interval} с наносит ${DEBUFFS.poison.damagePercent}% исходного урона отравивших пауков. Хранятся до ${DEBUFFS.poison.maxStacks} последних отравлений. Новое отравление обновляет время, сохраняя ритм урона. Каждый стак снижает броню на ${DEBUFFS.poison.armorPercentPerLevel}% за каждый уровень начиная с открытия, суммарно до ${DEBUFFS.poison.maxArmorReductionPercent}%. Щит молний может поглотить урон яда. Яд оставляет хотя бы 1 здоровья.`;
    case 'cleanser':
      return `При прорыве снимает усиления ${cleanserBuffNames}, даже при полном блоке или поглощении урона. Уклонение и неуязвимость защищают от очищения. «Устойчивость к оглушению», заряды «Стрел молний», постоянные эффекты и дебаффы сохраняются.`;
    case 'ninja':
      return `Прыгает на соседние линии. Максимум — один прыжок за каждые полные ${SPIDERS.ninja.jumpLevelStep} уровней. С ${DEBUFFS.disorientation.unlockLevel}-го уровня при прорыве вызывает «Дезориентацию»: шанс блока и вклад ловкости в уклонение уменьшаются относительно своих значений. За каждый уровень начиная с открытия дебаффа к этим штрафам прибавляется соответственно ${DEBUFFS.disorientation.blockPercentPerLevel}% и ${DEBUFFS.disorientation.agilityDodgePercentPerLevel}%, до ${DEBUFFS.disorientation.maxReductionPercent}%. Базовая длительность — ${DEBUFFS.disorientation.duration} с на уровне открытия и ещё по ${DEBUFFS.disorientation.durationPerLevel} с за каждый следующий уровень.`;
    case 'burner':
      return `При прорыве сжигает ${STATS.burnerEnergy.base} + ${BURNER_ENERGY_PER_LEVEL} × текущий уровень энергии, в пределах текущего запаса. Потерянная энергия показана синим числом на поле. Броня и блок уменьшают урон здоровью, а от сжигания защищают уклонение и неуязвимость. Энергия за прорыв начисляется после сжигания.`;
    case 'tank':
      return 'Медленный паук с особенно сильным ударом.';
    case 'diseased':
      return `Накладывает «Болезнь»: −${DEBUFFS.disease.energyPenalty} к восстановлению энергии в секунду, энергии за убийство и за прорыв. Длительность ${DEBUFFS.disease.duration} с на уровне ${SPIDERS.diseased.unlockLevel}, +${DEBUFFS.disease.durationPerLevel} с за каждый следующий уровень. Повторное наложение обновляет время без накопления штрафа.`;
    case 'cursing':
      return `Накладывает «Проклятие». ${curseDescription(DEBUFFS.curse.failureChance)} Длительность ${DEBUFFS.curse.duration} с на уровне ${SPIDERS.cursing.unlockLevel}, +${DEBUFFS.curse.durationPerLevel} с за каждый следующий уровень. Повторное наложение обновляет время без накопления штрафа.`;
  }
}

/** Reference values and descriptions come from the same definitions as the game. */
export function helpContent(): string {
  const session = new GameSession('normal', () => 0.5);
  const { state } = session;
  const content: Record<(typeof HELP_SECTIONS)[number][0], string> = {
    start:
      paragraphs(
        `Защищайте замок от пауков на ${WORLD.lanes} линиях. Уничтожайте их стрелами и способностями. Дошедший паук атакует замок и исчезает. Поражение наступает при нуле здоровья, а победа — сразу при переходе на ${WORLD.maxLevel}-й уровень.`,
        'Выберите сложность в главном меню. Перед началом распределите первое очко талантов, при желании купите предметы, затем нажмите «Продолжить». Следите за линиями, энергией и временем уровня. Начинающему игроку полезны экономия энергии на выстрелах, восстановление ресурсов и защита.',
        'Наводите указатель на параметры, таланты, предметы, способности и значки эффектов, чтобы посмотреть их значения и условия действия.',
        `«Начальная помощь» даёт бонус к базовой регенерации здоровья и энергии. На лёгком режиме бонус выше и броня эффективнее. На сложном режиме пауки быстрее и наносят больше урона. Бонус «Начальной помощи» уменьшается с каждым уровнем и исчезает на ${INITIAL_ASSISTANCE.endLevel}-м.`,
      ) +
      Object.entries(DIFFICULTIES)
        .map(([id, config]) =>
          paragraphs(
            `${difficultyNames[id as keyof typeof difficultyNames]} режим: начальное золото ${config.startingCoins}, базовый доход ${config.coinsPerSec}/с.`,
          ),
        )
        .join(''),
    controls: paragraphs(
      `Клавиши 1–${WORLD.lanes} стреляют по соответствующим линиям слева направо. Можно нажимать на лучников мышью. У каждого лучника собственная перезарядка, запас энергии общий.`,
      `Способности включаются клавишами, указанными на кнопках, или нажатием кнопки. Для способностей учитывается физическая клавиша, поэтому русская раскладка работает. С ${ABILITIES.freeze.unlockLevel}-го уровня ${ABILITIES.freeze.key} ставит игру на паузу и возобновляет её повторным нажатием. На паузе выстрелы и другие способности недоступны.`,
      'На экране развития вкладывайте ранг в талант одним нажатием. Для покупки или продажи предмета нажмите на него дважды.',
    ),
    progress: paragraphs(
      'Чтобы пройти уровень, продержитесь до конца его таймера. После уровня игра останавливается: вы получаете очко талантов, выбираете улучшения и можете посетить лавку. Следующий уровень начинается после подтверждения. Живые пауки и стрелы остаются на поле; старые пауки сохраняют свою скорость и урон, новые получают параметры нового уровня.',
      `У талантов три ветки: Защита, Стрельба и Магия. Каждый ранг стоит одно очко. Каждый следующий тир требует ещё ${TALENT_TIER_RULES.totalPointsPerTier} вложенных очков суммарно во всех ветках и ещё ${TALENT_TIER_RULES.pointsPerTier} очков именно в своей ветке. Очки своей ветки входят в общую сумму; свободные очки не учитываются. Требования к уровню нет. Дополнительно могут требоваться конкретные ранги другого таланта. Свободные очки нужно распределить, пока доступны улучшения.`,
      'Переносы и новые требования не отнимают уже приобретённые таланты в старой партии; следующие покупки подчиняются действующим требованиям.',
    ),
    resources: paragraphs(
      `Здоровье — прочность замка; энергия тратится на выстрелы и способности. Базовые максимумы: ${STATS.maxHp.base} здоровья и ${STATS.maxEnergy.base} энергии. Восстановление идёт во время игры и останавливается на паузе и при выборе талантов. Превысить максимумы нельзя.`,
      `Каждый новый уровень даёт ${PRIMARY_GROWTH.endurance} выносливости, ${PRIMARY_GROWTH.agility} ловкости и ${PRIMARY_GROWTH.intellect} интеллекта. Предметы и таланты меняют итоговые характеристики, затем рассчитываются их вклады.`,
      `Выносливость даёт +${ATTRIBUTE_RULES.endurance.healthPerPoint} к максимальному здоровью за каждую единицу сверх ${ATTRIBUTE_RULES.endurance.healthThreshold}, а также повышает регенерацию здоровья, броню, энергию за прорыв, доход и награду за убийство. Она сокращает уровень и даёт +1 к силе блока за каждые полные ${ATTRIBUTE_RULES.endurance.blockStep} единиц.`,
      `Каждые ${ATTRIBUTE_RULES.agility.cooldownHalfLife} единиц ловкости вдвое сокращают перезарядку выстрела, «Залпа» и «Прицельного огня». Ловкость также повышает энергию за убийство и шанс крита после изучения «Критического выстрела». Каждая единица сверх ${ATTRIBUTE_RULES.agility.dodgeThreshold} повышает шанс уклонения на ${percent(ATTRIBUTE_RULES.agility.dodgePerPoint)}, до ${percent(DODGE_CAP)}.`,
      `Интеллект даёт +${ATTRIBUTE_RULES.intellect.energyPerPoint} к максимальной энергии за каждую единицу сверх ${ATTRIBUTE_RULES.intellect.energyThreshold}. Он также повышает регенерацию энергии, усиливает «Лечение» и «Подготовку», а сверх ${ATTRIBUTE_RULES.intellect.shieldAbsorptionThreshold} увеличивает поглощение «Щита молний».`,
      'Сначала складываются линейные прибавки, затем применяются процентные прибавки и процентные штрафы, потом вычитаются линейные штрафы. Процентные изменения из разных источников перемножаются. Прямые прибавки к шансу складываются. Например, при шансе 20% бонус +5% даёт 25%. Один талант даёт один бонус текущего ранга. Значения округляются в конце. Минимум выносливости, ловкости и интеллекта — 1.',
    ),
    combat: paragraphs(
      'Обычная стрела имеет одну единицу силы. Критическая — две, улучшенная критическая — три. Стрела расходует силу на прочность пауков и продолжает полёт, если сила осталась. Убийства приносят золото и могут восстанавливать здоровье. Выстрел лучника может вернуть энергию за убийство в пределах затрат на этот выстрел.',
      `Броня снижает урон от ударов пауков максимум на ${percent(ARMOR_RULES.cap)}. На высоких уровнях и на более сложном режиме для той же защиты нужно больше брони. Блок вычитает силу блока из урона после процентной защиты. Уклонение и неуязвимость защищают также от сжигания энергии и очищения баффов. Сжигание энергии и урон яда игнорируют броню и блок.`,
      `С ${PIERCING_STRIKE.unlockLevel}-го уровня удар паука с ненулевым уроном может стать пробивающим. Шанс при открытии — ${percent(PIERCING_STRIKE.chancePerLevel)}. За каждый следующий уровень к этому шансу прибавляется ещё ${percent(PIERCING_STRIKE.chancePerLevel)}. Такой удар наносит ${percent(PIERCING_STRIKE.damageMultiplier)} исходного урона до применения обычной защиты. Если он отнимает здоровье или запас поглощения щита, может наложить «Оглушение».`,
      `С ${ANTI_AFK.unlockLevel}-го уровня ${ANTI_AFK.idleDuration} с с полной энергией при наличии живых пауков дают +${ANTI_AFK.damagePerStack}% урона от их ударов. Пока штраф растёт, каждый прорыв добавляет столько же, даже если удар предотвращён. Расход энергии останавливает рост и запускает снятие штрафа через ${ANTI_AFK.recoveryDuration} с. Повторное бездействие во время снятия сохраняет накопленный штраф. Бесплатные действия и сжигание энергии пауком не запускают снятие.`,
      'Отсчёт бездействия приостанавливается, пока на поле нет живых пауков, а также во время «Адреналина», «Блока последней надежды» и неуязвимости от «Божественного щита» или «Обучения на ошибках». «Прицельный огонь» приостанавливает отсчёт с активации до выпуска последней волны. Уже запущенный таймер снятия штрафа продолжает идти в игровое время.',
    ),
    spiders:
      paragraphs(
        'Пауки появляются независимо на каждой линии. С уровнем растут вероятность появления, скорость и урон. Скорость и урон каждого паука получают отдельный случайный разброс. Ниже указаны скорость и урон относительно обычного паука до этого разброса.',
        'Наведите на паука, чтобы увидеть его урон, скорость и эффекты. Каждое заполненное деление прочности означает одно оставшееся обычное попадание.',
        `Сначала проверяются особые виды. Если ни один не выпал, игра выбирает обычного, толстого, мегатолстого или бронированного паука. С ${DURABILITY_SPAWN.growthStartLevel}-го уровня обычные постепенно уступают место прочным, а с ${DURABILITY_SPAWN.normalEndLevel}-го перестают появляться.`,
      ) +
      SPIDERS_BY_UNLOCK_LEVEL.map((type) => {
        const spider = SPIDERS[type];
        const armorChance =
          type === 'titanium' || type === 'godArmor'
            ? ` После проверок особых видов шанс составляет ${percent(state.rules.spiderTypeProbability(type, spider.unlockLevel))} на ${spider.unlockLevel}-м уровне и ${percent(state.rules.spiderTypeProbability(type, spider.unlockLevel + 1))} на следующем. Дальше он растёт с каждым уровнем.`
            : '';
        return entry(
          spiderName(type),
          paragraphs(
            `Появляется с уровня ${spider.unlockLevel}.${armorChance} Прочность — ${spider.hits}. Скорость — ${100 + spider.speedPercent}%, урон за удар — ${100 + spider.damagePercent}% от обычного паука.`,
            spiderEffect(type),
          ),
          `<img class="help__spider" src="${escapeHtml(spiderImageUrl(type))}" alt="" width="64" height="64" loading="lazy">`,
        );
      }).join(''),
    effects: paragraphs(
      'Баффы усиливают игрока, дебаффы ослабляют. В бою они показаны отдельными рядами. Под значком виден таймер, при наличии зарядов или стаков рядом со значком показано их число. Наведите на значок для подробностей, а на «+N» — для списка дополнительных эффектов.',
      'Дебафф паука накладывается, если его удар нанёс урон здоровью или поглощающему щиту. Полный блок, уклонение и неуязвимость защищают от наложения. Повторное наложение обычно обновляет время, а «Яд» дополнительно сохраняет стаки. Длительность рассчитывается по текущему уровню в момент прорыва.',
      '«Божественный щит», «Зоркость» и «Обучение на ошибках» снимают дебаффы согласно описаниям. «Устойчивость к ядам» сокращает их длительность. «Магическая броня» ослабляет эффекты и при полном сопротивлении делает невосприимчивым к ним, кроме «Оглушения». «Истощение» не снимается.',
      `«Оглушение» запрещает новые выстрелы и блокирование, обнуляет энергию за убийства и прорывы. Уже выпущенные стрелы и запущенные волны «Прицельного огня» продолжают действовать. Базовая длительность — ${DEBUFFS.stun.duration} с на ${PIERCING_STRIKE.unlockLevel}-м уровне и ещё по ${DEBUFFS.stun.durationPerLevel} с за каждый следующий уровень. Во время оглушения доступны «Заморозка времени» и способности, снимающие дебаффы от пауков.`,
      `«${STUN_RESISTANCE.name}» сокращает длительность следующих оглушений на ${STUN_RESISTANCE.durationReductionPerStack}% за стак. Стак даётся, когда оглушение накладывается или продлевает оставшееся время. Каждый новый стак обновляет общий таймер до ${STUN_RESISTANCE.duration} с. При ${STUN_RESISTANCE.maxStacks} стаках действует иммунитет к новым оглушениям до конца общего таймера.`,
      'Остальные дебаффы описаны у соответствующих пауков, баффы — у способностей и талантов ниже. Все таймеры останавливаются на паузе и при выборе талантов.',
    ),
    abilities:
      paragraphs(
        'Ниже указаны значения для персонажа первого уровня среднего режима. В вашей партии характеристики, таланты и предметы меняют эти значения. У каждой способности указано, на каком уровне или каким талантом она открывается.',
      ) +
      ABILITY_ORDER.map((id) =>
        entry(
          `${ABILITIES[id].key} · ${ABILITIES[id].name}`,
          abilityReferenceDescription(id, state.stats),
        ),
      ).join(''),
    talents:
      paragraphs(
        'Справочник содержит каждый талант. Для каждого указаны требования и эффекты первого и последнего ранга. Проценты за ранги одного таланта суммируются, бонусы разных талантов — независимые источники.',
      ) +
      TALENT_ORDER.map((id) => {
        const talent = session.talents.getTalent(id);
        const prerequisite = TALENTS[id].prerequisite;
        return entry(
          `${TALENT_BRANCHES[talent.branch]} · ${TALENTS[id].name}`,
          paragraphs(
            `Тир ${talent.tier}, вложено всего ${talent.requiredTotalPoints} очков, из них в свою ветку — минимум ${talent.requiredBranchPoints}. Всего рангов: ${talent.maxRanks}.${prerequisite ? ` Требуется «${TALENTS[prerequisite.id].name}», ранг ${prerequisite.rank}.` : ''}`,
            `Ранг 1: ${talentDescription(id, 1, state.stats)}`,
            ...(talent.maxRanks > 1
              ? [`Ранг ${talent.maxRanks}: ${talentDescription(id, talent.maxRanks, state.stats)}`]
              : []),
          ),
        );
      }).join(''),
    items:
      paragraphs(
        `Лавка доступна перед началом и между уровнями. Предмет покупается и продаётся двойным нажатием. Можно носить по одному экземпляру каждого предмета. Улучшения разных предметов действуют одновременно, в том числе на одну способность. Изначально доступно мест: ${STATS.inventorySlots.base}. «Арсенал охотника» увеличивает их число. Продажа возвращает ${percent(WORLD.saleFactor)} полной цены с округлением вниз, независимо от скидки при покупке.`,
        'Все параметры и модификации купленного предмета активны. «Рациональность» усиливает их, «Воля к победе» уменьшает цену покупки. Бонусы к блоку, критическому выстрелу и огненному взрыву требуют изучения соответствующего таланта. Легендарные предметы с отрицательными бонусами также применяют свои штрафы.',
        'Каталог показывает полные цены до скидок и бонусы до усиления «Рациональностью».',
      ) +
      ITEM_CATALOG.map((item) =>
        entry(
          item.name,
          paragraphs(
            `Покупка: ${item.price} золота. Продажа: ${salePrice(item.price)} золота.`,
            ...itemStatLines(item),
            ...(itemAbilityDescription(item) ? [itemAbilityDescription(item)!] : []),
          ),
        ),
      ).join(''),
    saves: paragraphs(
      'Игра сохраняется автоматически в этом браузере. «Загрузить игру» появляется в главном меню, если есть сохранение. Продолжение восстанавливает прогресс, поле, ресурсы, предметы, таланты и таймеры. Пауза и время вне игры не продвигают бой.',
      'Новая партия заменяет текущую. Сохранения разных браузеров и устройств не синхронизируются; очистка данных сайта удаляет локальное сохранение.',
    ),
  };
  return HELP_SECTIONS.map(
    ([id, title]) =>
      `<section id="help-${id}" class="help__section"><h2>${title}</h2>${content[id]}</section>`,
  ).join('');
}
