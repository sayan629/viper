import type {
  Declaration,
  Expression,
  Program,
  VariableDeclaration,
} from '../parser/ast.js';
import { ExecutionBudget } from './budget.js';
import { Environment } from './environment.js';
import { ViperRuntimeError } from './errors.js';
import { evaluateInEnvironment, type EvaluationOptions } from './evaluator.js';
import { isTruthy, NIL, type RuntimeValue } from './values.js';

export type ExecutionOptions = EvaluationOptions;

export interface ExecutionResult {
  /** A snapshot of bindings declared in the program's outermost scope. */
  readonly globals: ReadonlyMap<string, RuntimeValue>;
}

type Flow = 'normal' | 'break' | 'continue';

class StatementInterpreter {
  constructor(private readonly budget: ExecutionBudget) {}

  private evaluate(
    expression: Expression,
    environment: Environment,
  ): RuntimeValue {
    return evaluateInEnvironment(expression, environment, this.budget);
  }

  private variable(
    declaration: VariableDeclaration,
    environment: Environment,
  ): void {
    const { name, kind, initializer, location } = declaration;
    environment.ensureAvailable(name, location);
    if (kind === 'const' && initializer === null) {
      throw new ViperRuntimeError(
        'RuntimeError',
        "Const '" + name + "' requires an initializer",
        location,
      );
    }
    const value =
      initializer === null ? NIL : this.evaluate(initializer, environment);
    environment.declare(name, value, kind === 'let', location);
  }

  sequence(
    body: readonly Declaration[],
    environment: Environment,
    loopDepth: number,
  ): Flow {
    for (const declaration of body) {
      const flow = this.execute(declaration, environment, loopDepth);
      if (flow !== 'normal') return flow;
    }
    return 'normal';
  }

  private execute(
    node: Declaration,
    environment: Environment,
    loopDepth: number,
  ): Flow {
    this.budget.tick(node.location);
    switch (node.type) {
      case 'VariableDeclaration':
        this.variable(node, environment);
        return 'normal';
      case 'ExpressionStatement':
        this.evaluate(node.expression, environment);
        return 'normal';
      case 'BlockStatement':
        return this.sequence(node.body, environment.child(), loopDepth);
      case 'IfStatement':
        if (isTruthy(this.evaluate(node.condition, environment))) {
          return this.execute(node.consequent, environment, loopDepth);
        }
        return node.alternate === null
          ? 'normal'
          : this.execute(node.alternate, environment, loopDepth);
      case 'WhileStatement':
        while (true) {
          this.budget.tick(node.location);
          if (!isTruthy(this.evaluate(node.condition, environment)))
            return 'normal';
          const flow = this.execute(node.body, environment, loopDepth + 1);
          if (flow === 'break') return 'normal';
        }
      case 'ForStatement': {
        const scope = environment.child();
        if (node.initializer !== null) {
          if (node.initializer.type === 'VariableDeclaration') {
            this.execute(node.initializer, scope, loopDepth);
          } else {
            this.evaluate(node.initializer, scope);
          }
        }
        while (true) {
          this.budget.tick(node.location);
          if (
            node.condition !== null &&
            !isTruthy(this.evaluate(node.condition, scope))
          )
            return 'normal';
          const flow = this.execute(node.body, scope, loopDepth + 1);
          if (flow === 'break') return 'normal';
          if (node.increment !== null) this.evaluate(node.increment, scope);
        }
      }
      case 'BreakStatement':
      case 'ContinueStatement':
        if (loopDepth === 0) {
          throw new ViperRuntimeError(
            'RuntimeError',
            node.type + ' outside a loop',
            node.location,
          );
        }
        return node.type === 'BreakStatement' ? 'break' : 'continue';
      case 'FunctionDeclaration':
      case 'ReturnStatement':
        throw new ViperRuntimeError(
          'RuntimeError',
          node.type + ' is not supported in Phase 5',
          node.location,
        );
      default:
        return unreachable(node);
    }
  }
}

function unreachable(value: never): never {
  throw new Error('Unknown statement: ' + String(value));
}

/** Execute a parsed program in a fresh lexical environment. */
export function executeProgram(
  program: Program,
  options: ExecutionOptions = {},
): ExecutionResult {
  const environment = new Environment();
  const interpreter = new StatementInterpreter(
    new ExecutionBudget(options.maxInstructions),
  );
  interpreter.sequence(program.body, environment, 0);
  return { globals: environment.snapshot() };
}
