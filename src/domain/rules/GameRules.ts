import type { DifficultyConfig, AbilityId, SpiderType } from '../types.js';
import {
  STATS,
  FIRE_VOLLEY,
  aimedFireDuration,
  BURNER_ENERGY_PER_LEVEL,
  GOLDEN_SPIDER_REWARD,
  initialAssistance,
  PRIMARY_STATS,
  PRIMARY_GROWTH,
  SPIDER_SPAWN,
  SPIDER_SPEED,
  type PrimaryStatId,
  type StatId,
  type StatModifier,
  type StatBases,
  type ResolvedStats,
} from './stats.js';
import { calculate, clamp, type Calculation, type Modifier } from './numbers.js';
import { DURABILITY_SPAWN, SPECIAL_SPIDER_ORDER, SPIDERS } from '../../content/spiders.js';
import { WORLD } from './world.js';
import { armorReduction, attributeModifiers } from './attributes.js';

/** Single query API shared by simulation and presentation. */
export class GameRules {
  private readonly modifiers = new Map<StatId, readonly StatModifier[]>();
  readonly attributeEffects: Readonly<Record<PrimaryStatId, readonly StatModifier[]>>;
  readonly criticalShotLearned: boolean;
  readonly shieldBlockLearned: boolean;
  private readonly fireExplosionLearned: boolean;
  private readonly prepRegenBonus: Modifier;
  readonly initialAssistance: ReturnType<typeof initialAssistance>;
  constructor(
    readonly config: DifficultyConfig,
    effects: readonly StatModifier[] = [],
    private readonly bases: StatBases = {},
    readonly level = 1,
    agilityDodgeModifiers: readonly Modifier[] = [],
  ) {
    this.initialAssistance = initialAssistance(level, config.initialAssistanceMultiplier);
    this.criticalShotLearned = effects.some(
      (effect) => effect.source === 'talent:criticalShot' && effect.value > 0,
    );
    this.shieldBlockLearned = effects.some(
      (effect) => effect.source === 'talent:shieldBlock' && effect.value > 0,
    );
    this.fireExplosionLearned = effects.some((effect) => effect.source === 'talent:fireExplosion');
    const itemEffectiveness = calculate(
      STATS.itemEffectiveness.base,
      effects.filter((effect) => effect.stat === 'itemEffectiveness'),
      STATS.itemEffectiveness.policy,
    ).value;
    const allEffects: StatModifier[] = [
      ...effects
        .filter(
          (effect) => !effect.source.startsWith('item:') || this.isItemModifierActive(effect.stat),
        )
        .map((effect) => {
          if (!effect.source.startsWith('item:')) return effect;
          const value = calculate(
            effect.value,
            [
              {
                source: 'itemEffectiveness',
                kind: 'percent',
                value: (itemEffectiveness - 1) * 100,
              },
            ],
            STATS.itemEffectiveness.policy,
          ).afterFlatPenalties;
          return { ...effect, value: effect.kind === 'percent' ? Math.max(-100, value) : value };
        }),
      ...PRIMARY_STATS.map((stat): StatModifier => ({
        source: 'character:level',
        stat,
        kind: 'flat',
        value: Math.max(0, level - 1) * PRIMARY_GROWTH[stat],
      })),
    ];
    for (const stat of Object.keys(STATS) as StatId[])
      this.modifiers.set(
        stat,
        allEffects.filter((effect) => effect.stat === stat),
      );
    this.attributeEffects = attributeModifiers(
      {
        endurance: this.value('endurance'),
        agility: this.value('agility'),
        intellect: this.value('intellect'),
      },
      this.criticalShotLearned,
      agilityDodgeModifiers,
      this.value('enduranceBonusHealthPerPoint'),
      this.value('agilityArmorPerPoint'),
    );
    for (const modifier of Object.values(this.attributeEffects).flat())
      this.modifiers.set(modifier.stat, [...this.modifiers.get(modifier.stat)!, modifier]);
    this.prepRegenBonus = {
      source: 'talent:improvedPrep',
      kind: 'percent',
      value: (this.value('prep.regenMultiplier') - 1) * 100,
    };
    this.modifiers.set('prep.energyRegen', [
      ...this.modifiers.get('prep.energyRegen')!,
      { ...this.prepRegenBonus, stat: 'prep.energyRegen' },
    ]);
    for (const stat of ['hpRegen', 'heal.amount', 'hpPerKill'] as const)
      this.modifiers.set(stat, [
        ...this.modifiers.get(stat)!,
        {
          source: 'healingReceived',
          stat,
          kind: 'percent',
          value: (this.value('healingReceived') - 1) * 100,
        },
      ]);
    this.modifiers.set('incomingDamage', [
      ...this.modifiers.get('incomingDamage')!,
      {
        source: 'armor',
        stat: 'incomingDamage',
        kind: 'percent',
        value: -armorReduction(this.value('armor'), level, config.armorEffectiveness) * 100,
      },
    ]);
  }
  get prepRegenPercent(): number {
    return this.prepRegenBonus.value;
  }
  isItemModifierActive(stat: StatId): boolean {
    if (stat === 'blockChance') return this.shieldBlockLearned;
    if (stat === 'criticalShotChance' || stat === 'improvedCriticalShotChance')
      return this.criticalShotLearned;
    if (stat === 'fireExplosion.chance') return this.fireExplosionLearned;
    return true;
  }
  private base(id: StatId): number {
    if (this.bases[id] !== undefined) return this.bases[id];
    if (id === 'hpRegen' || id === 'energyRegen')
      return this.config[id] + this.initialAssistance[id];
    if (id === 'aimedFire.duration') return aimedFireDuration(this.value('aimedFire.waves'));
    if (id === 'prep.totalEnergyRegen')
      return (
        this.value('energyRegen', undefined, [this.prepRegenBonus]) + this.value('prep.energyRegen')
      );
    if (id === 'prep.overTime') return this.value('prep.energyRegen') * this.value('prep.duration');
    if (id === 'prep.instant')
      return (
        this.value('prep.restore') - STATS['prep.energyRegen'].base * STATS['prep.duration'].base
      );
    if (id === 'armorReduction')
      return armorReduction(this.value('armor'), this.level, this.config.armorEffectiveness);
    const aliases = {
      maxHp: 'baseHp',
      maxEnergy: 'baseEnergy',
      spawnInterval: 'spawnTickInterval',
    } as const;
    if (id in aliases) return this.config[aliases[id as keyof typeof aliases]];
    if (id === 'arrowSpeed') return 1 / this.config.arrowTravelTime;
    if (id === 'burnerEnergy')
      return STATS.burnerEnergy.base + BURNER_ENERGY_PER_LEVEL * this.level;
    if (id.endsWith('.cost') || id.endsWith('.cooldown')) {
      const [ability, field] = id.split('.') as [AbilityId, 'cost' | 'cooldown'];
      return this.config.abilities[ability][field];
    }
    const configValue = this.config[id as keyof DifficultyConfig];
    return typeof configValue === 'number' ? configValue : STATS[id].base;
  }
  explain(id: StatId, base = this.base(id), additional: readonly Modifier[] = []): Calculation {
    const source = id === 'damageFactor' ? 'incomingDamage' : id;
    return calculate(
      base,
      id === 'arrowSpeed' ? [] : [...(this.modifiers.get(source) ?? []), ...additional],
      STATS[id].policy,
    );
  }
  value(id: StatId, base?: number, additional: readonly Modifier[] = []): number {
    return this.explain(id, base, additional).value;
  }
  fireVolleyCostIncrease(): number {
    const id = 'fireVolley.cost';
    const { base, modifiers, value } = this.explain(id);
    const withoutDebuff = calculate(
      base,
      modifiers.filter((modifier) => modifier.source !== FIRE_VOLLEY.costSource),
      STATS[id].policy,
    ).value;
    return value - withoutDebuff;
  }
  criticalShotChance(eagleEyeActive = false): number {
    return eagleEyeActive ? 1 : this.value('criticalShotChance');
  }
  energyForBreach(blockedOrDodged: boolean): number {
    const stat = 'energyPerBreach';
    const modifiers = this.modifiers.get(stat)!;
    return calculate(
      this.base(stat),
      blockedOrDodged
        ? modifiers.map((modifier) =>
            modifier.source === 'talent:endurance'
              ? { ...modifier, value: modifier.value * 2 }
              : modifier,
          )
        : modifiers,
      STATS[stat].policy,
    ).value;
  }
  improvedCriticalShotChance(eagleEyeActive = false): number {
    return this.value(
      'improvedCriticalShotChance',
      undefined,
      eagleEyeActive
        ? [
            {
              source: 'ability:eagleEye',
              kind: 'flat',
              value: this.value('eagleEye.improvedCriticalShotChance'),
            },
          ]
        : [],
    );
  }
  snapshot(): ResolvedStats {
    return Object.fromEntries(
      (Object.keys(STATS) as StatId[]).map((id) => [id, this.value(id)]),
    ) as Record<StatId, number>;
  }
  levelDuration(level: number): number {
    return this.value(
      'levelDuration',
      this.config.levelTimerBase + this.config.levelTimerStep * level,
    );
  }
  spawnProbability(level: number): number {
    const { minimumLevel, levelScale, minimumMultiplier, denominatorOffset, curveBase } =
      SPIDER_SPAWN;
    const distance = (level - minimumLevel) / levelScale;
    const distanceSquared = distance ** 2;
    const curve = curveBase + this.config.spawnCurveGrowth * (distance - 1);
    const multiplier =
      minimumMultiplier + (distanceSquared / (denominatorOffset + distanceSquared)) * curve ** 2;
    const linearProbability = this.config.spawnP0 + this.config.spawnDP * (level - 1);
    return this.value('spawnProbability', linearProbability * multiplier);
  }
  spiderTypeProbability(type: SpiderType, level: number): number {
    const definition = SPIDERS[type];
    if (level < definition.unlockLevel) return 0;
    const growth = definition.chanceGrowth;
    const chance =
      definition.chance ?? (definition.chanceKey ? this.config[definition.chanceKey] : 0);
    return this.value('spiderTypeProbability', chance, [
      {
        source: `species:${type}:level`,
        kind: 'flat',
        value: growth
          ? (Math.floor((level - definition.unlockLevel) / growth.levels) * growth.percent) / 100
          : 0,
      },
    ]);
  }
  private baseSpiderShares(level: number): Record<SpiderType, number> {
    const shares = Object.fromEntries(Object.keys(SPIDERS).map((type) => [type, 0])) as Record<
      SpiderType,
      number
    >;
    let remaining = 1;
    const allocate = (type: SpiderType) => {
      shares[type] = remaining * this.spiderTypeProbability(type, level);
      remaining -= shares[type];
    };
    for (const type of SPECIAL_SPIDER_ORDER) {
      // Calibrate the early shares of the fast spider and later checks to the original odds.
      if (type === 'fast') {
        allocate('megaFat');
        allocate('fat');
      }
      allocate(type);
    }
    shares.normal = remaining;
    return shares;
  }
  spiderSpawnShares(level: number): Readonly<Record<SpiderType, number>> {
    const shares = this.baseSpiderShares(level);
    const { growthStartLevel, normalEndLevel, finalFatToHeavierRatio } = DURABILITY_SPAWN;
    const group = shares.normal + shares.fat + shares.megaFat;
    if (level < growthStartLevel || group === 0) return shares;

    const titanium = Math.min(shares.normal, group * this.spiderTypeProbability('titanium', level));
    const godArmor = Math.min(
      shares.normal - titanium,
      group * this.spiderTypeProbability('godArmor', level),
    );
    const ordinary = shares.normal - titanium - godArmor;
    const firstLevel = growthStartLevel - 1;
    const growth = clamp((level - firstLevel) / (normalEndLevel - firstLevel), 0, 1);
    const normal = ordinary * (1 - growth);
    let fat = shares.fat + (ordinary * growth) / 2;
    if (level > normalEndLevel) {
      const start = this.spiderSpawnShares(normalEndLevel);
      const startGroup = start.fat + start.megaFat + start.titanium + start.godArmor;
      const startShare = startGroup > 0 ? start.fat / startGroup : 0;
      const finalShare = finalFatToHeavierRatio / (1 + finalFatToHeavierRatio);
      const shift = clamp((level - normalEndLevel) / (WORLD.maxLevel - 1 - normalEndLevel), 0, 1);
      fat = Math.min(
        group - titanium - godArmor,
        group * (startShare + (finalShare - startShare) * shift),
      );
    }
    return {
      ...shares,
      normal,
      fat,
      titanium,
      godArmor,
      megaFat: group - normal - fat - titanium - godArmor,
    };
  }
  spiderJumpLimit(type: SpiderType, level: number): number {
    const step = SPIDERS[type].jumpLevelStep;
    return step ? Math.floor(level / step) : 0;
  }
  spiderStats(
    type: SpiderType,
    level: number,
    speedRoll: number,
    damageRoll: number,
  ): { speed: number; damage: number } {
    const definition = SPIDERS[type];
    const variance = (roll: number): Modifier => ({
      source: 'spawn:variance',
      kind: 'percent',
      value: (2 * roll - 1) * this.config.spiderVariance * 100,
    });
    const { spiderSpeedBase, spiderSpeedStep } = this.config;
    const { startLevel, targetLevel, targetIncrease, exponent } = SPIDER_SPEED.acceleration;
    const linearSpeed = spiderSpeedBase + spiderSpeedStep * (level - 1);
    const targetLinearSpeed = spiderSpeedBase + spiderSpeedStep * (targetLevel - 1);
    const progress = Math.max(0, level - startLevel) / (targetLevel - startLevel);
    const speedBeforeModifiers =
      linearSpeed + targetIncrease * targetLinearSpeed * progress ** exponent;
    return {
      speed: this.value('spiderSpeed', speedBeforeModifiers, [
        variance(speedRoll),
        { source: `species:${type}`, kind: 'percent', value: definition.speedPercent },
      ]),
      damage: this.value(
        'spiderDamage',
        this.config.spiderDamageBase * (1 + this.config.spiderDamageGrowth * level) ** 2,
        [
          variance(damageRoll),
          { source: `species:${type}`, kind: 'percent', value: definition.damagePercent },
        ],
      ),
    };
  }
  killReward(base: number, jackpot: boolean, share = 1, golden = false): number {
    const jackpotModifiers: readonly Modifier[] = jackpot
      ? [
          {
            source: 'jackpot',
            kind: 'percent',
            value: (WORLD.jackpotMultiplier - 1) * 100,
          },
        ]
      : [];
    const reward = this.value('coinsPerKill', base, [
      ...jackpotModifiers,
      { source: 'reward:share', kind: 'percent', value: (share - 1) * 100 },
    ]);
    // Only the jackpot multiplies the golden bonus; ordinary reward modifiers do not apply.
    return golden
      ? reward + calculate(this.goldenReward, jackpotModifiers, STATS.coinsPerKill.policy).value
      : reward;
  }
  get goldenReward(): number {
    return GOLDEN_SPIDER_REWARD.base + GOLDEN_SPIDER_REWARD.perLevel * this.level;
  }
}
