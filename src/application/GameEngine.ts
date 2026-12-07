import type {
  AbilityId,
  AbilityResult,
  Difficulty,
  GamePhase,
  ShootResult,
  TalentId,
} from '../domain/types.js';
import type { GameState } from '../domain/model/GameState.js';
import { GameSession, type NewGameOptions } from '../domain/GameSession.js';
import { restore } from '../domain/save.js';
import { FrameLoop } from '../infrastructure/browser/FrameLoop.js';
import { SaveSystem } from '../infrastructure/storage/SaveSystem.js';
import type { GameEvent } from '../domain/events.js';

export type MagicEffectEvent = Extract<
  GameEvent,
  { type: 'lightning' | 'fireExplosion' | 'shieldAbsorption' }
>;

/** Coordinates a session, persistence and rendering; contains no game formulas. */
export class GameEngine {
  private session: GameSession | null = null;
  private previousPhase: GamePhase = 'menu';
  private phaseChanged: ((phase: GamePhase, state: GameState) => void) | null = null;
  private coinDrop: ((id: string, coins: number, jackpot: boolean) => void) | null = null;
  private damage:
    | ((
        id: string,
        hp: number,
        energy: number,
        blockedDamage?: number,
        dodged?: boolean,
        piercing?: boolean,
        absorbedDamage?: number,
        breachLane?: number,
      ) => void)
    | null = null;
  private resourceGain:
    ((id: string, hp: number, energy: number, reason: 'kill' | 'breach') => void) | null = null;
  private absorb: (() => void) | null = null;
  private magicEffect: ((event: MagicEffectEvent) => void) | null = null;
  private eventCallback: ((event: GameEvent) => void) | null = null;
  constructor(
    private readonly render: (state: GameState) => void,
    private readonly saves: SaveSystem,
    private readonly loop = new FrameLoop(),
    private readonly newGameOptions: NewGameOptions = {},
  ) {}

  setPhaseChangeCallback(callback: NonNullable<GameEngine['phaseChanged']>): void {
    this.phaseChanged = callback;
  }
  setEventCallback(callback: (event: GameEvent) => void): void {
    this.eventCallback = callback;
  }
  setCoinDropCallback(callback: NonNullable<GameEngine['coinDrop']>): void {
    this.coinDrop = callback;
  }
  setDamagePopCallback(callback: NonNullable<GameEngine['damage']>): void {
    this.damage = callback;
  }
  setResourceGainCallback(callback: NonNullable<GameEngine['resourceGain']>): void {
    this.resourceGain = callback;
  }
  setAbsorbCallback(callback: () => void): void {
    this.absorb = callback;
  }
  setMagicEffectCallback(callback: NonNullable<GameEngine['magicEffect']>): void {
    this.magicEffect = callback;
  }
  getState(): GameState | null {
    return this.session?.state ?? null;
  }
  getTalentSystem() {
    return this.session?.talents ?? null;
  }
  getItemSystem() {
    return this.session?.items ?? null;
  }
  getSaveSystem(): SaveSystem {
    return this.saves;
  }
  get isInitialTalentPick(): boolean {
    return this.session?.state.initialTalentPick ?? false;
  }
  startNewGame(difficulty: Difficulty): void {
    this.stopLoop();
    const record = this.saves.getRecord();
    this.saves.clear();
    this.session = new GameSession(difficulty, Math.random, this.newGameOptions);
    this.session.state.record = Math.max(record, this.session.state.level);
    this.persist();
    this.startLoop();
  }
  loadGame(): boolean {
    const save = this.saves.load();
    if (!save) return false;
    this.stopLoop();
    this.session = restore(save);
    this.startLoop();
    return true;
  }
  shootLane(lane: number): ShootResult {
    return this.session?.shootLane(lane) ?? 'blocked';
  }
  activateAbility(id: AbilityId): AbilityResult {
    return this.session?.activateAbility(id) ?? 'level_locked';
  }
  upgradeTalent(id: TalentId): boolean {
    return this.afterCommand(this.session?.upgradeTalent(id) ?? false);
  }
  buyItem(id: string): boolean {
    return this.afterCommand(this.session?.buyItem(id) ?? false);
  }
  sellItem(index: number): boolean {
    return this.afterCommand(this.session?.sellItem(index) ?? false);
  }
  confirmLevelUp(): boolean {
    return this.afterCommand(this.session?.confirmLevelUp() ?? false);
  }
  private afterCommand(success: boolean): boolean {
    if (success) this.persist();
    return success;
  }
  persist(): void {
    if (this.session) this.saves.save(this.session);
  }
  stopLoop(): void {
    this.loop.stop();
  }
  private startLoop(): void {
    this.previousPhase = 'menu';
    this.loop.start(
      (dt) => this.session?.tick(dt),
      () => {
        const session = this.session;
        if (!session) return false;
        const state = session.state;
        // Event locations still exist in the last rendered frame.
        for (const event of session.drainEvents()) {
          this.eventCallback?.(event);
          if (event.type === 'coinDrop')
            this.coinDrop?.(event.spiderId, event.coins, event.jackpot);
          else if (event.type === 'damage')
            this.damage?.(
              event.spiderId,
              event.hp,
              event.energy,
              event.blockedDamage,
              event.dodged,
              event.piercing,
              ...(event.breachLane !== undefined
                ? ([event.absorbedDamage, event.breachLane] as const)
                : event.absorbedDamage === undefined
                  ? []
                  : [event.absorbedDamage]),
            );
          else if (event.type === 'resourceGain')
            this.resourceGain?.(event.spiderId, event.hp, event.energy, event.reason);
          else if (
            event.type === 'lightning' ||
            event.type === 'fireExplosion' ||
            event.type === 'shieldAbsorption'
          )
            this.magicEffect?.(event);
          else if (event.type === 'absorb') this.absorb?.();
        }
        this.render(state);
        if (state.phase !== this.previousPhase) {
          this.previousPhase = state.phase;
          this.persist();
          this.phaseChanged?.(state.phase, state);
        }
        return state.phase !== 'gameOver';
      },
    );
  }
}
