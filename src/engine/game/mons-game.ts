import { Board, MutableBoard } from "../board/storage.js";
import {
  AvailableMoveKind,
  Color,
  MAX_INPUTS_PER_MOVE,
  otherColor,
  type Event,
  type Input,
  type Output,
} from "../model/domain.js";
import {
  ACTIONS_PER_TURN,
  DEFAULT_GAME_VARIANT,
  GameVariant,
  MANA_MOVES_PER_TURN,
  MONS_MOVES_PER_TURN,
} from "../board/config.js";
import { gameFen, parseGameFen, type GameFenState } from "../codec/game-board.js";
import { applyRulesEvents, canApplyRulesEvents } from "../rules/event-reducer.js";
import type { MutableRulesState } from "../rules/state.js";
import { GameHistory, type VerboseTrackingEntity } from "./history.js";
import {
  currentPlayerPotions,
  isFirstTurnState,
  winnerForState,
} from "../rules/legality.js";
import { InputResolver, type InputIntent } from "./staged-input.js";

export class MonsGame {
  readonly #state: MutableRulesState;
  #history: GameHistory;
  readonly #resolver: InputResolver;

  public constructor(
    withVerboseTracking = false,
    variant: GameVariant = DEFAULT_GAME_VARIANT,
    board?: Board,
  ) {
    const ownedBoard = board === undefined ? new MutableBoard(variant) : board.fork();
    this.#state = {
      board: ownedBoard,
      whiteScore: 0,
      blackScore: 0,
      activeColor: Color.White,
      actionsUsedCount: 0,
      manaMovesCount: 0,
      monsMovesCount: 0,
      whitePotionsCount: 0,
      blackPotionsCount: 0,
      turnNumber: 1,
    };
    this.#history = new GameHistory(withVerboseTracking);
    this.#resolver = new InputResolver(this.#state);
  }

  public get board(): Board {
    return this.#state.board.readonlyView();
  }

  public get whiteScore(): number {
    return this.#state.whiteScore;
  }

  public get blackScore(): number {
    return this.#state.blackScore;
  }

  public get activeColor(): Color {
    return this.#state.activeColor;
  }

  public get actionsUsedCount(): number {
    return this.#state.actionsUsedCount;
  }

  public get manaMovesCount(): number {
    return this.#state.manaMovesCount;
  }

  public get monsMovesCount(): number {
    return this.#state.monsMovesCount;
  }

  public get whitePotionsCount(): number {
    return this.#state.whitePotionsCount;
  }

  public get blackPotionsCount(): number {
    return this.#state.blackPotionsCount;
  }

  public get turnNumber(): number {
    return this.#state.turnNumber;
  }

  public get takebackFens(): readonly string[] {
    return this.#history.takebackFens;
  }

  public get isMovesVerified(): boolean {
    return this.#history.movesVerified;
  }

  public get withVerboseTracking(): boolean {
    return this.#history.verboseTrackingEnabled;
  }

  public get verboseTrackingEntities(): readonly VerboseTrackingEntity[] {
    return this.#history.trackingEntries;
  }

  public adoptVerifiedHistory(replay: MonsGame): boolean {
    if (
      !replay.isMovesVerified ||
      !replay.withVerboseTracking ||
      replay.fen() !== this.fen()
    )
      return false;
    this.#history = replay.#history.copy();
    return true;
  }

  public previousTurn(takebackFens: readonly string[]): MonsGame | undefined {
    const previous = this.#history.previousTracked();
    if (!previous) return undefined;
    const restored = MonsGame.fromFen(previous.fen, true);
    if (!restored) return undefined;
    const index = takebackFens.lastIndexOf(previous.fen);
    if (takebackFens.length && index < 0) return undefined;
    const prefix = takebackFens.slice(0, index + 1);
    for (const fen of prefix) {
      if (typeof fen !== "string") return undefined;
      const state = parseGameFen(fen);
      if (
        state?.board.variant !== restored.variant() ||
        state.turnNumber !== restored.turnNumber ||
        state.activeColor !== restored.activeColor ||
        gameFen(state) !== fen
      ) {
        return undefined;
      }
    }
    if (!previous.history.restoreTakebacks(prefix)) return undefined;
    restored.#history = previous.history;
    return restored;
  }

  /**
   * Copy only the scalar state represented by game FEN. Callers keep board,
   * history, tracking, and cache ownership explicit.
   */
  #copyFenFieldsFrom(state: GameFenState): void {
    this.#state.whiteScore = state.whiteScore;
    this.#state.blackScore = state.blackScore;
    this.#state.activeColor = state.activeColor;
    this.#state.actionsUsedCount = state.actionsUsedCount;
    this.#state.manaMovesCount = state.manaMovesCount;
    this.#state.monsMovesCount = state.monsMovesCount;
    this.#state.whitePotionsCount = state.whitePotionsCount;
    this.#state.blackPotionsCount = state.blackPotionsCount;
    this.#state.turnNumber = state.turnNumber;
  }

  static #fromBoard(withVerboseTracking: boolean, board: Board): MonsGame {
    return new MonsGame(withVerboseTracking, board.variant, board);
  }

  public static fromFen(
    fen: string,
    withVerboseTracking = false,
  ): MonsGame | undefined {
    const state = parseGameFen(fen);
    if (state === undefined) {
      return undefined;
    }
    const game = MonsGame.#fromBoard(withVerboseTracking, state.board);
    game.#copyFenFieldsFrom(state);
    game.#history.resetForLoadedFen();
    return game;
  }

  public static simulationFromFen(fen: string): MonsGame | undefined {
    const game = MonsGame.fromFen(fen);
    if (game !== undefined) game.#history = game.#history.fork();
    return game;
  }

  public static forReplay(variant: GameVariant, withTakebacks = false): MonsGame {
    const game = new MonsGame(false, variant);
    if (!withTakebacks) game.#history = game.#history.fork();
    return game;
  }

  public fen(): string {
    return gameFen(this);
  }

  public copy(): MonsGame {
    const game = MonsGame.#fromBoard(this.withVerboseTracking, this.board);
    game.#copyFenFieldsFrom(this);
    game.#history = this.#history.copy();
    return game;
  }

  public fork(): MonsGame {
    const simulation = MonsGame.#fromBoard(false, this.board);
    simulation.#copyFenFieldsFrom(this);
    simulation.#history = this.#history.fork();
    return simulation;
  }

  public variant(): GameVariant {
    return this.board.variant;
  }

  public invalidateProcessInputCache(): void {
    this.#resolver.invalidate();
  }

  #updateWith(state: GameFenState): void {
    this.#state.board = state.board.fork();
    this.#copyFenFieldsFrom(state);
    this.invalidateProcessInputCache();
  }

  public canTakeback(color: Color): boolean {
    return this.#history.canTakeback(this.activeColor, color);
  }

  public processInput(input: readonly Input[], intent: InputIntent = "play"): Output {
    if (input.length > MAX_INPUTS_PER_MOVE || this.winnerColor() !== undefined) {
      return { kind: "invalid-input" };
    }
    if (input.length === 1 && input[0]?.kind === "takeback") {
      const color = this.activeColor;
      const fen = this.#history.takebackFen(color, color);
      if (fen === undefined) return { kind: "invalid-input" };
      const previous = parseGameFen(fen);
      if (previous === undefined) return { kind: "invalid-input" };
      if (intent === "play") {
        const prepared = this.#history.prepareTakeback(color, color);
        if (prepared === undefined) return { kind: "invalid-input" };
        this.#updateWith(previous);
        this.#history = prepared;
      }
      return { kind: "events", events: [{ kind: "takeback" }] };
    }

    const output = this.#resolver.resolve(input, intent);
    if (intent !== "play" || output.kind !== "events") return output;
    const events = this.applyAndAddResultingEvents(output.events);
    return events ? { kind: "events", events } : { kind: "invalid-input" };
  }

  public applyAndAddResultingEvents(events: readonly Event[]): Event[] | undefined {
    if (!canApplyRulesEvents(this.#state, events)) {
      return undefined;
    }
    this.invalidateProcessInputCache();
    if (!this.#history.eventApplicationTrackingEnabled) {
      return applyRulesEvents(this.#state, events).events;
    }
    const snapshotFen = (): string => this.fen();
    this.#history.beginEventApplication(snapshotFen, this.activeColor);
    const reduction = applyRulesEvents(this.#state, events);
    this.#history.completeEventApplication({
      snapshotFen,
      color: this.activeColor,
      events: reduction.events,
      turnAdvanced: reduction.turnAdvanced,
      winner: reduction.winner,
    });
    return reduction.events;
  }

  public availableMoveKinds(): Map<AvailableMoveKind, number> {
    const moves = new Map<AvailableMoveKind, number>();
    moves.set(AvailableMoveKind.MonMove, MONS_MOVES_PER_TURN - this.monsMovesCount);
    moves.set(AvailableMoveKind.Action, 0);
    moves.set(AvailableMoveKind.Potion, 0);
    moves.set(AvailableMoveKind.ManaMove, 0);
    if (this.turnNumber === 1) {
      return moves;
    }
    moves.set(AvailableMoveKind.Action, ACTIONS_PER_TURN - this.actionsUsedCount);
    moves.set(AvailableMoveKind.Potion, this.playerPotionsCount());
    moves.set(AvailableMoveKind.ManaMove, MANA_MOVES_PER_TURN - this.manaMovesCount);
    return moves;
  }

  public winnerColor(): Color | undefined {
    return winnerForState(this);
  }

  public isLaterThan(game: MonsGame): boolean {
    if (this.variant() !== game.variant()) {
      return false;
    }
    if (this.turnNumber > game.turnNumber) {
      return true;
    }
    if (this.turnNumber !== game.turnNumber) {
      return false;
    }
    return (
      this.playerPotionsCount() < game.playerPotionsCount() ||
      this.actionsUsedCount > game.actionsUsedCount ||
      this.manaMovesCount > game.manaMovesCount ||
      this.monsMovesCount > game.monsMovesCount ||
      this.board.faintedMonsLocations(otherColor(this.activeColor)).length >
        game.board.faintedMonsLocations(otherColor(game.activeColor)).length
    );
  }

  public isFirstTurn(): boolean {
    return isFirstTurnState(this);
  }

  public playerPotionsCount(): number {
    return currentPlayerPotions(this);
  }
}
