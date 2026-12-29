import {
  copyEvent,
  copyNextInput,
  copyOutput,
  type NextInput,
  type Output,
} from "../model/domain.js";
import type { SecondStage, ThirdStage } from "./event-compilation.js";

function copyStage(stage: SecondStage): SecondStage;
function copyStage(stage: ThirdStage): ThirdStage;
function copyStage(stage: ThirdStage): ThirdStage {
  switch (stage.kind) {
    case "invalid-input":
    case "ignored-demon-step":
      return { kind: stage.kind };
    case "events":
      return { kind: stage.kind, events: stage.events.map(copyEvent) };
    case "pending":
      return {
        kind: stage.kind,
        events: stage.events.map(copyEvent),
        options: stage.options.map(copyNextInput),
      };
  }
}

function setBounded<T>(
  cache: Map<number, T>,
  key: number,
  value: T,
  capacity: number,
): void {
  if (cache.size >= capacity && !cache.has(key)) cache.clear();
  cache.set(key, value);
}

export class RulesQueryCache {
  #start: Output | undefined;
  #completionViability: Map<number, boolean> | undefined;
  #secondInputOptions: Map<number, readonly NextInput[]> | undefined;
  #secondStage: Map<number, SecondStage> | undefined;
  #thirdStage: Map<number, ThirdStage> | undefined;

  public invalidate(): void {
    this.#start = undefined;
    this.#completionViability = undefined;
    this.#secondInputOptions = undefined;
    this.#secondStage = undefined;
    this.#thirdStage = undefined;
  }

  public getStartSuggestion(): Output | undefined {
    return this.#start && copyOutput(this.#start);
  }

  public setStartSuggestion(output: Output): void {
    this.#start = copyOutput(output);
  }

  public getCompletionViability(key: number): boolean | undefined {
    return this.#completionViability?.get(key);
  }

  public setCompletionViability(key: number, applicable: boolean): void {
    setBounded(
      (this.#completionViability ??= new Map<number, boolean>()),
      key,
      applicable,
      16_384,
    );
  }

  public getSecondInputOptions(key: number): NextInput[] | undefined {
    return this.#secondInputOptions?.get(key)?.map(copyNextInput);
  }

  public setSecondInputOptions(key: number, options: readonly NextInput[]): void {
    (this.#secondInputOptions ??= new Map<number, readonly NextInput[]>()).set(
      key,
      options.map(copyNextInput),
    );
  }

  public lookupSecondStage(key: number): SecondStage | undefined {
    const result = this.#secondStage?.get(key);
    return result && copyStage(result);
  }

  public setSecondStage(key: number, result: SecondStage): void {
    setBounded(
      (this.#secondStage ??= new Map<number, SecondStage>()),
      key,
      copyStage(result),
      8_192,
    );
  }

  public lookupThirdStage(key: number): ThirdStage | undefined {
    const result = this.#thirdStage?.get(key);
    return result && copyStage(result);
  }

  public setThirdStage(key: number, result: ThirdStage): void {
    setBounded(
      (this.#thirdStage ??= new Map<number, ThirdStage>()),
      key,
      copyStage(result),
      8_192,
    );
  }
}
