import { copyEvent, type Color, type Event } from "../model/domain.js";

export type VerboseTrackingEntity = {
  readonly fen: string;
  readonly color: Color;
  readonly events: readonly Event[];
};

type CompletedEventApplication = {
  readonly snapshotFen: () => string;
  readonly color: Color;
  readonly events: readonly Event[];
  readonly turnAdvanced: boolean;
  readonly winner: Color | undefined;
};

export type HistoryReplacement = {
  readonly takebackFens?: readonly string[];
  readonly trackingEntries?: readonly VerboseTrackingEntity[];
  readonly movesVerified?: boolean;
};

type Cursor<T> = {
  readonly value: T;
  readonly previous: Cursor<T> | undefined;
  readonly length: number;
};

function push<T>(previous: Cursor<T> | undefined, value: T): Cursor<T> {
  return { value, previous, length: (previous?.length ?? 0) + 1 };
}

function snapshot<T>(cursor: Cursor<T> | undefined, copy: (value: T) => T): T[] {
  const result = new Array<T>(cursor?.length ?? 0);
  for (let node = cursor; node; node = node.previous) {
    result[node.length - 1] = copy(node.value);
  }
  return result;
}

function copyEntry({
  fen,
  color,
  events,
}: VerboseTrackingEntity): VerboseTrackingEntity {
  return { fen, color, events: events.map(copyEvent) };
}

export class GameHistory {
  #takebacks: Cursor<string> | undefined;
  #tracking: Cursor<VerboseTrackingEntity> | undefined;
  #movesVerified = true;
  readonly #verboseTrackingEnabled: boolean;
  #takebackTrackingEnabled = true;

  public constructor(verboseTrackingEnabled = false) {
    this.#verboseTrackingEnabled = verboseTrackingEnabled;
  }

  public get takebackFens(): readonly string[] {
    return snapshot(this.#takebacks, (fen) => fen);
  }

  public get trackingEntries(): readonly VerboseTrackingEntity[] {
    return snapshot(this.#tracking, copyEntry);
  }

  public get movesVerified(): boolean {
    return this.#movesVerified;
  }

  public get verboseTrackingEnabled(): boolean {
    return this.#verboseTrackingEnabled;
  }

  public get eventApplicationTrackingEnabled(): boolean {
    return this.#takebackTrackingEnabled || this.#verboseTrackingEnabled;
  }

  public copy(): GameHistory {
    const history = new GameHistory(this.#verboseTrackingEnabled);
    history.#takebacks = this.#takebacks;
    history.#tracking = this.#tracking;
    history.#movesVerified = this.#movesVerified;
    history.#takebackTrackingEnabled = this.#takebackTrackingEnabled;
    return history;
  }

  public fork(): GameHistory {
    const history = new GameHistory(false);
    history.#movesVerified = this.#movesVerified;
    history.#takebackTrackingEnabled = false;
    return history;
  }

  public resetForLoadedFen(): void {
    this.#takebacks = undefined;
    this.#tracking = undefined;
    this.#movesVerified = false;
  }

  public replace(replacement: HistoryReplacement): void {
    if (replacement.takebackFens !== undefined) {
      this.#takebacks = undefined;
      for (const fen of replacement.takebackFens)
        this.#takebacks = push(this.#takebacks, fen);
    }
    if (replacement.trackingEntries !== undefined) {
      this.#tracking = undefined;
      for (const entry of replacement.trackingEntries)
        this.#tracking = push(this.#tracking, copyEntry(entry));
    }
    if (replacement.movesVerified !== undefined)
      this.#movesVerified = replacement.movesVerified;
  }

  public canTakeback(activeColor: Color, requestedColor: Color): boolean {
    return (
      this.#takebackTrackingEnabled &&
      !!this.#takebacks?.previous &&
      activeColor === requestedColor
    );
  }

  public takebackFen(activeColor: Color, requestedColor: Color): string | undefined {
    if (!this.canTakeback(activeColor, requestedColor)) return undefined;
    return this.#takebacks?.previous?.value;
  }

  public prepareTakeback(
    activeColor: Color,
    requestedColor: Color,
  ): GameHistory | undefined {
    if (!this.canTakeback(activeColor, requestedColor)) return undefined;
    const history = this.copy();
    history.#takebacks = this.#takebacks?.previous;
    history.#tracking = this.#tracking?.previous;
    return history;
  }

  public previousTracked(): { fen: string; history: GameHistory } | undefined {
    const previous = this.#tracking?.previous;
    if (!previous) return undefined;
    const history = new GameHistory(true);
    history.#tracking = previous;
    history.#movesVerified = this.#movesVerified;
    return { fen: previous.value.fen, history };
  }

  public restoreTakebacks(fens: readonly string[]): boolean {
    let entry = this.#tracking;
    for (let i = fens.length - 1; i >= 0; i--) {
      if (!entry) {
        // A game loaded from FEN may have saved snapshots before its first entry.
        if (this.#movesVerified) return false;
        break;
      }
      if (entry.value.fen !== fens[i]) return false;
      entry = entry.previous;
    }
    this.replace({ takebackFens: fens });
    return true;
  }

  public beginEventApplication(snapshotFen: () => string, color: Color): void {
    if (!this.#takebackTrackingEnabled) return;
    this.#takebacks ??= push(undefined, snapshotFen());
    if (this.#verboseTrackingEnabled && !this.#tracking) {
      this.#tracking = push(undefined, {
        fen: this.#takebacks.value,
        color,
        events: [],
      });
    }
  }

  public completeEventApplication(completed: CompletedEventApplication): void {
    const { color, events, winner, turnAdvanced } = completed;
    if (winner !== undefined) this.#takebacks = undefined;
    const takeback = this.#takebackTrackingEnabled && winner === undefined;
    if (!takeback && !this.#verboseTrackingEnabled) return;
    const fen = completed.snapshotFen();
    if (takeback)
      this.#takebacks = push(turnAdvanced ? undefined : this.#takebacks, fen);
    if (this.#verboseTrackingEnabled) {
      this.#tracking = push(this.#tracking, {
        fen,
        color,
        events: events.map(copyEvent),
      });
    }
  }
}
