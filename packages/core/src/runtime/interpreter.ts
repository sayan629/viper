import type {
  Declaration,
  Expression,
  Program,
  VariableDeclaration,
} from '../parser/ast.js';
import { Resources, type ResourceOptions } from './resources.js';
import { invokeNative, installBuiltins } from './stdlib.js';
import { ExecutionBudget } from './budget.js';
import type { CallRequest, Evaluation } from './calls.js';
import { Environment } from './environment.js';
import { ViperRuntimeError } from './errors.js';
import { evaluateInEnvironment, type EvaluationOptions } from './evaluator.js';
import { functionValue, isTruthy, NIL, type RuntimeValue } from './values.js';

export interface ExecutionOptions extends EvaluationOptions, ResourceOptions {
  /** Maximum simultaneous Viper calls. Defaults to 256. */
  readonly maxCallDepth?: number;
}

export interface ExecutionResult {
  /** A snapshot of bindings declared in the program's outermost scope. */
  readonly globals: ReadonlyMap<string, RuntimeValue>;
  /** Captured output chunks, each including its trailing newline. */
  readonly output: readonly string[];
}

type Flow =
  | 'normal'
  | 'break'
  | 'continue'
  | { readonly type: 'return'; readonly value: RuntimeValue };

class StatementInterpreter {
  constructor(
    private readonly budget: ExecutionBudget,
    private readonly resources: Resources,
  ) {}

  private *evaluate(
    expression: Expression,
    environment: Environment,
  ): Evaluation<RuntimeValue> {
    return yield* evaluateInEnvironment(
      expression,
      environment,
      this.budget,
      this.resources,
    );
  }

  private *variable(
    declaration: VariableDeclaration,
    environment: Environment,
  ): Evaluation<void> {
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
      initializer === null
        ? NIL
        : yield* this.evaluate(initializer, environment);
    environment.declare(name, value, kind === 'let', location);
  }

  private *sequence(
    body: readonly Declaration[],
    environment: Environment,
    loopDepth: number,
    inFunction: boolean,
  ): Evaluation<Flow> {
    for (const declaration of body) {
      const flow = yield* this.execute(
        declaration,
        environment,
        loopDepth,
        inFunction,
      );
      if (flow !== 'normal') return flow;
    }
    return 'normal';
  }

  private *execute(
    node: Declaration,
    environment: Environment,
    loopDepth: number,
    inFunction: boolean,
  ): Evaluation<Flow> {
    this.budget.tick(node.location);
    switch (node.type) {
      case 'VariableDeclaration':
        yield* this.variable(node, environment);
        return 'normal';
      case 'FunctionDeclaration':
        environment.declare(
          node.name,
          functionValue(node.name, node.parameters, node.body, environment),
          false,
          node.location,
        );
        return 'normal';
      case 'ExpressionStatement':
        yield* this.evaluate(node.expression, environment);
        return 'normal';
      case 'BlockStatement':
        return yield* this.sequence(
          node.body,
          environment.child(),
          loopDepth,
          inFunction,
        );
      case 'IfStatement':
        if (isTruthy(yield* this.evaluate(node.condition, environment))) {
          return yield* this.execute(
            node.consequent,
            environment,
            loopDepth,
            inFunction,
          );
        }
        return node.alternate === null
          ? 'normal'
          : yield* this.execute(
              node.alternate,
              environment,
              loopDepth,
              inFunction,
            );
      case 'WhileStatement':
        while (true) {
          this.budget.tick(node.location);
          if (!isTruthy(yield* this.evaluate(node.condition, environment)))
            return 'normal';
          const flow = yield* this.execute(
            node.body,
            environment,
            loopDepth + 1,
            inFunction,
          );
          if (flow === 'break') return 'normal';
          if (typeof flow === 'object') return flow;
        }
      case 'ForStatement': {
        const scope = environment.child();
        if (node.initializer !== null) {
          if (node.initializer.type === 'VariableDeclaration') {
            yield* this.execute(node.initializer, scope, loopDepth, inFunction);
          } else {
            yield* this.evaluate(node.initializer, scope);
          }
        }
        while (true) {
          this.budget.tick(node.location);
          if (
            node.condition !== null &&
            !isTruthy(yield* this.evaluate(node.condition, scope))
          )
            return 'normal';
          const flow = yield* this.execute(
            node.body,
            scope,
            loopDepth + 1,
            inFunction,
          );
          if (flow === 'break') return 'normal';
          if (typeof flow === 'object') return flow;
          if (node.increment !== null)
            yield* this.evaluate(node.increment, scope);
        }
      }
      case 'BreakStatement':
      case 'ContinueStatement':
        if (loopDepth === 0)
          throw new ViperRuntimeError(
            'RuntimeError',
            node.type + ' outside a loop',
            node.location,
          );
        return node.type === 'BreakStatement' ? 'break' : 'continue';
      case 'ReturnStatement':
        if (!inFunction)
          throw new ViperRuntimeError(
            'RuntimeError',
            'Return outside a function',
            node.location,
          );
        return {
          type: 'return',
          value:
            node.value === null
              ? NIL
              : yield* this.evaluate(node.value, environment),
        };
      default:
        return unreachable(node);
    }
  }

  *run(program: Program, environment: Environment): Evaluation<RuntimeValue> {
    yield* this.sequence(program.body, environment, 0, false);
    return NIL;
  }

  *invoke(request: CallRequest): Evaluation<RuntimeValue> {
    const callable = request.callee.value;
    if (callable.kind === 'native') {
      return yield* invokeNative(
        callable.name,
        request.arguments,
        request.location,
        this.resources,
      );
    }
    const { parameters, body, closure, name } = callable;
    if (parameters.length !== request.arguments.length) {
      throw new ViperRuntimeError(
        'TypeError',
        'Expected ' +
          parameters.length +
          ' arguments but got ' +
          request.arguments.length +
          (name === null ? '' : " for '" + name + "'"),
        request.location,
      );
    }
    const scope = closure.child();
    parameters.forEach((parameter, index) =>
      scope.declare(
        parameter,
        request.arguments[index]!,
        true,
        request.location,
      ),
    );
    const flow = yield* this.sequence(body.body, scope, 0, true);
    return typeof flow === 'object' ? flow.value : NIL;
  }
}

function unreachable(value: never): never {
  throw new Error('Unknown statement: ' + String(value));
}

/** A persistent lexical scope for interactive execution. */
export interface ExecutionSession {
  readonly output: readonly string[];
  execute(program: Program): ExecutionResult;
}

export function createExecutionSession(
  options: ExecutionOptions = {},
): ExecutionSession {
  const settings = { ...options };
  const budget = new ExecutionBudget(settings.maxInstructions);
  const resources = new Resources(settings, budget);
  let environment: Environment | undefined;
  return {
    get output() {
      return [...resources.output];
    },
    execute(program) {
      if (!environment) {
        const builtins = new Environment();
        installBuiltins(builtins, program.location);
        environment = builtins.child();
      }
      budget.reset();
      resources.resetOutput();
      return executeInEnvironment(program, environment, settings, resources);
    },
  };
}

/** Execute a parsed program in a fresh lexical environment. */
export function executeProgram(
  program: Program,
  options: ExecutionOptions = {},
): ExecutionResult {
  return createExecutionSession(options).execute(program);
}

function executeInEnvironment(
  program: Program,
  environment: Environment,
  options: ExecutionOptions,
  resources: Resources,
): ExecutionResult {
  const maxDepth = options.maxCallDepth ?? 256;
  if (!Number.isSafeInteger(maxDepth) || maxDepth < 0)
    throw new RangeError('maxCallDepth must be a nonnegative safe integer');
  const interpreter = new StatementInterpreter(resources.budget, resources);
  const stack: Evaluation<RuntimeValue>[] = [
    interpreter.run(program, environment),
  ];
  let value: RuntimeValue = NIL;
  while (stack.length > 0) {
    const result = stack[stack.length - 1]!.next(value);
    if (result.done) {
      stack.pop();
      value = result.value;
    } else {
      if (stack.length - 1 >= maxDepth)
        throw new ViperRuntimeError(
          'StackOverflowError',
          'Maximum call depth exceeded',
          result.value.location,
        );
      stack.push(interpreter.invoke(result.value));
      value = NIL;
    }
  }
  return { globals: environment.snapshot(), output: [...resources.output] };
}
