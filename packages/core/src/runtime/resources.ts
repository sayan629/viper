import type { SourceLocation } from '../parser/ast.js';
import { ExecutionBudget } from './budget.js';
import { ViperRuntimeError } from './errors.js';
import type { RuntimeValue } from './values.js';

export interface ResourceOptions {
  readonly maxCollectionSize?: number;
  readonly maxRangeSize?: number;
  readonly maxOutputSize?: number;
  readonly maxNestingDepth?: number;
  readonly maxStringSize?: number;
}

type Collection = Extract<RuntimeValue, { type: 'list' | 'map' }>;

export class Resources {
  private readonly parents = new WeakMap<Collection, Set<Collection>>();
  private readonly children = new WeakMap<Collection, Set<Collection>>();
  readonly collection: number;
  readonly range: number;
  readonly outputLimit: number;
  readonly nesting: number;
  readonly stringLimit: number;
  readonly output: string[] = [];
  private outputSize = 0;

  constructor(
    options: ResourceOptions,
    readonly budget: ExecutionBudget,
  ) {
    const limit = (
      name: string,
      value: number | undefined,
      fallback: number,
    ) => {
      const n = value ?? fallback;
      if (!Number.isSafeInteger(n) || n < 0)
        throw new RangeError(name + ' must be a nonnegative safe integer');
      return n;
    };
    this.collection = limit(
      'maxCollectionSize',
      options.maxCollectionSize,
      10_000,
    );
    this.range = limit('maxRangeSize', options.maxRangeSize, 10_000);
    this.outputLimit = limit('maxOutputSize', options.maxOutputSize, 100_000);
    this.stringLimit = limit('maxStringSize', options.maxStringSize, 1_000_000);
    this.nesting = limit('maxNestingDepth', options.maxNestingDepth, 128);
    if (this.nesting > 256)
      throw new RangeError('maxNestingDepth cannot exceed 256');
  }

  fail(message: string, location: SourceLocation): never {
    throw new ViperRuntimeError('ExecutionLimitError', message, location);
  }

  checkString(size: number, location: SourceLocation): void {
    if (size > this.stringLimit)
      this.fail('String size limit exceeded', location);
  }

  checkSize(size: number, location: SourceLocation): void {
    if (size > this.collection)
      this.fail('Collection size limit exceeded', location);
  }

  checkDepth(
    value: RuntimeValue,
    location: SourceLocation,
    parentDepth = 0,
  ): void {
    const path = new Set<RuntimeValue>();
    const visit = (item: RuntimeValue, depth: number): void => {
      if (item.type !== 'list' && item.type !== 'map') return;
      if (path.has(item)) return;
      if (depth > this.nesting)
        this.fail('Collection nesting limit exceeded', location);
      this.budget.tick(location);
      path.add(item);
      const children =
        item.type === 'list'
          ? item.snapshot()
          : item.entries().map((entry) => entry[1]);
      for (const child of children) {
        this.budget.tick(location);
        visit(child, depth + 1);
      }
      path.delete(item);
    };
    visit(value, parentDepth + 1);
  }

  resetOutput(): void {
    this.output.length = 0;
    this.outputSize = 0;
  }

  get remainingOutput(): number {
    return this.outputLimit - this.outputSize;
  }

  /** Track reverse references so mutation also checks enclosing collections. */
  refresh(collection: Collection): void {
    for (const child of this.children.get(collection) ?? [])
      this.parents.get(child)?.delete(collection);
    const children = new Set<Collection>();
    const values =
      collection.type === 'list'
        ? collection.snapshot()
        : collection.entries().map((entry) => entry[1]);
    for (const value of values) {
      if (value.type !== 'list' && value.type !== 'map') continue;
      children.add(value);
      let parents = this.parents.get(value);
      if (!parents) {
        parents = new Set();
        this.parents.set(value, parents);
      }
      parents.add(collection);
    }
    this.children.set(collection, children);
  }

  validateCollection(collection: Collection, location: SourceLocation): void {
    const seen = new Set<Collection>();
    const pending = [collection];
    while (pending.length > 0) {
      const current = pending.pop()!;
      if (seen.has(current)) continue;
      seen.add(current);
      this.checkDepth(current, location);
      for (const parent of this.parents.get(current) ?? [])
        pending.push(parent);
    }
    this.refresh(collection);
  }

  write(line: string, location: SourceLocation): void {
    if (line.length > this.outputLimit - this.outputSize)
      this.fail('Output size limit exceeded', location);
    this.outputSize += line.length;
    this.output.push(line);
  }
}
