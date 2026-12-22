import type { SourceLocation } from '../parser/ast.js';
import { ViperRuntimeError } from './errors.js';
import type { RuntimeValue } from './values.js';

interface Binding {
  readonly mutable: boolean;
  value: RuntimeValue;
}

/** Lexical bindings owned by one scope. */
export class Environment {
  private readonly bindings = new Map<string, Binding>();

  constructor(private readonly parent: Environment | null = null) {}

  child(): Environment {
    return new Environment(this);
  }

  ensureAvailable(name: string, location: SourceLocation): void {
    if (this.bindings.has(name)) {
      throw new ViperRuntimeError(
        'RuntimeError',
        "Duplicate declaration '" + name + "'",
        location,
      );
    }
  }

  declare(
    name: string,
    value: RuntimeValue,
    mutable: boolean,
    location: SourceLocation,
  ): void {
    this.ensureAvailable(name, location);
    this.bindings.set(name, { value, mutable });
  }

  private resolve(name: string, location: SourceLocation): Binding {
    const local = this.bindings.get(name);
    if (local !== undefined) return local;
    let scope: Environment | null = this.parent;
    while (scope !== null) {
      const binding = scope.bindings.get(name);
      if (binding !== undefined) return binding;
      scope = scope.parent;
    }
    throw new ViperRuntimeError(
      'ReferenceError',
      "Undefined variable '" + name + "'",
      location,
    );
  }

  get(name: string, location: SourceLocation): RuntimeValue {
    return this.resolve(name, location).value;
  }

  ensureWritable(name: string, location: SourceLocation): void {
    if (!this.resolve(name, location).mutable) {
      throw new ViperRuntimeError(
        'RuntimeError',
        "Cannot assign to const '" + name + "'",
        location,
      );
    }
  }

  assign(name: string, value: RuntimeValue, location: SourceLocation): void {
    const binding = this.resolve(name, location);
    if (!binding.mutable) {
      throw new ViperRuntimeError(
        'RuntimeError',
        "Cannot assign to const '" + name + "'",
        location,
      );
    }
    binding.value = value;
  }

  snapshot(): ReadonlyMap<string, RuntimeValue> {
    return new Map(
      Array.from(this.bindings, ([name, binding]) => [name, binding.value]),
    );
  }
}
