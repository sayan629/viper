import { TokenType as T } from '../lexer/token.js';
import type {
  BinaryExpression,
  Expression,
  SourceLocation,
  UnaryExpression,
} from '../parser/ast.js';
import type { Evaluation } from './calls.js';
import { ViperRuntimeError } from './errors.js';
import { ExecutionBudget } from './budget.js';
import type { Environment } from './environment.js';
import {
  booleanValue,
  functionValue,
  isTruthy,
  literalValue,
  NIL,
  numberValue,
  stringValue,
  valuesEqual,
  type RuntimeValue,
} from './values.js';

export interface EvaluationOptions {
  /** Maximum number of expression nodes visited. Defaults to 100,000. */
  readonly maxInstructions?: number;
}

type Frame =
  | {
      readonly kind: 'pipe';
      readonly expression: Extract<Expression, { type: 'PipeExpression' }>;
    }
  | {
      readonly kind: 'callee';
      readonly expression: Expression;
      readonly args: readonly Expression[];
      readonly prefix: readonly RuntimeValue[];
    }
  | {
      readonly kind: 'argument';
      readonly expression: Expression;
      readonly callee: Extract<RuntimeValue, { type: 'function' }>;
      readonly args: readonly Expression[];
      readonly values: RuntimeValue[];
      readonly index: number;
    }
  | {
      readonly kind: 'assign';
      readonly expression: Extract<
        Expression,
        { type: 'AssignmentExpression' }
      >;
      readonly environment: Environment;
      readonly name: string;
      readonly previous: RuntimeValue | null;
    }
  | { readonly kind: 'visit'; readonly expression: Expression }
  | { readonly kind: 'unary'; readonly expression: UnaryExpression }
  | { readonly kind: 'left'; readonly expression: BinaryExpression }
  | {
      readonly kind: 'right';
      readonly expression: BinaryExpression;
      readonly left: RuntimeValue;
    };

function operandError(location: SourceLocation, message: string): never {
  throw new ViperRuntimeError('TypeError', message, location);
}

function unary(expression: UnaryExpression, value: RuntimeValue): RuntimeValue {
  switch (expression.operator) {
    case T.Bang:
    case T.Not:
      return booleanValue(!isTruthy(value));
    case T.Minus:
      if (value.type !== 'number') {
        return operandError(
          expression.location,
          'Unary minus requires a number',
        );
      }
      return numberValue(-value.value);
    default:
      throw new ViperRuntimeError(
        'RuntimeError',
        'Unsupported unary operator',
        expression.location,
      );
  }
}

function binary(
  expression: Pick<BinaryExpression, 'operator' | 'location'>,
  left: RuntimeValue,
  right: RuntimeValue,
): RuntimeValue {
  const location = expression.location;
  switch (expression.operator) {
    case T.EqualEqual:
      return booleanValue(valuesEqual(left, right));
    case T.BangEqual:
      return booleanValue(!valuesEqual(left, right));
    case T.Plus:
      if (left.type === 'string' && right.type === 'string') {
        return stringValue(left.value + right.value);
      }
      if (left.type === 'number' && right.type === 'number') {
        return numberValue(left.value + right.value);
      }
      return operandError(
        location,
        'Addition requires two numbers or two strings',
      );
  }
  if (left.type !== 'number' || right.type !== 'number') {
    return operandError(location, 'Operator requires two numbers');
  }
  switch (expression.operator) {
    case T.Minus:
      return numberValue(left.value - right.value);
    case T.Star:
      return numberValue(left.value * right.value);
    case T.Slash:
      return numberValue(left.value / right.value);
    case T.Percent:
      return numberValue(left.value % right.value);
    case T.Power:
      return numberValue(left.value ** right.value);
    case T.Less:
      return booleanValue(left.value < right.value);
    case T.Greater:
      return booleanValue(left.value > right.value);
    case T.LessEqual:
      return booleanValue(left.value <= right.value);
    case T.GreaterEqual:
      return booleanValue(left.value >= right.value);
    default:
      throw new ViperRuntimeError(
        'RuntimeError',
        'Unsupported binary operator',
        location,
      );
  }
}

/** Evaluate primitive expressions. Unsupported AST forms fail explicitly. */
export function evaluateExpression(
  expression: Expression,
  options: EvaluationOptions = {},
): RuntimeValue {
  const result = evaluateInEnvironment(
    expression,
    undefined,
    new ExecutionBudget(options.maxInstructions),
  ).next();
  if (!result.done) throw new Error('Function call requires an interpreter');
  return result.value;
}

/** Internal entry point sharing a program's lexical scope and instruction budget. */
export function* evaluateInEnvironment(
  expression: Expression,
  environment: Environment | undefined,
  budget: ExecutionBudget,
): Evaluation<RuntimeValue> {
  const frames: Frame[] = [{ kind: 'visit', expression }];
  let value: RuntimeValue = NIL;
  while (frames.length > 0) {
    const frame = frames.pop()!;
    const node = frame.expression;
    switch (frame.kind) {
      case 'visit':
        budget.tick(node.location);
        switch (node.type) {
          case 'LiteralExpression':
            value = literalValue(node.value);
            break;
          case 'GroupingExpression':
            frames.push({ kind: 'visit', expression: node.expression });
            break;
          case 'UnaryExpression':
            frames.push(
              { kind: 'unary', expression: node },
              { kind: 'visit', expression: node.operand },
            );
            break;
          case 'BinaryExpression':
            frames.push(
              { kind: 'left', expression: node },
              { kind: 'visit', expression: node.left },
            );
            break;
          case 'IdentifierExpression':
            if (!environment) {
              throw new ViperRuntimeError(
                'RuntimeError',
                'Identifier requires an environment',
                node.location,
              );
            }
            value = environment.get(node.name, node.location);
            break;
          case 'AssignmentExpression': {
            if (!environment || node.target.type !== 'IdentifierExpression') {
              throw new ViperRuntimeError(
                'RuntimeError',
                'Assignment target is not supported in this context',
                node.location,
              );
            }
            const name = node.target.name;
            environment.ensureWritable(name, node.target.location);
            const previous =
              node.operator === T.Equal
                ? null
                : environment.get(name, node.target.location);
            frames.push(
              { kind: 'assign', expression: node, environment, name, previous },
              { kind: 'visit', expression: node.value },
            );
            break;
          }
          case 'CallExpression':
            frames.push(
              {
                kind: 'callee',
                expression: node,
                args: node.arguments,
                prefix: [],
              },
              { kind: 'visit', expression: node.callee },
            );
            break;
          case 'PipeExpression':
            frames.push(
              { kind: 'pipe', expression: node },
              { kind: 'visit', expression: node.left },
            );
            break;
          case 'FunctionExpression':
            if (!environment) {
              throw new ViperRuntimeError(
                'RuntimeError',
                'FunctionExpression is not supported in this context',
                node.location,
              );
            }
            value = functionValue(
              null,
              node.parameters,
              node.body,
              environment,
            );
            break;
          case 'PropertyAccessExpression':
          case 'IndexExpression':
          case 'ListExpression':
          case 'MapExpression':
            throw new ViperRuntimeError(
              'RuntimeError',
              node.type + ' is not supported in this phase',
              node.location,
            );
          default:
            return unreachable(node);
        }
        break;
      case 'pipe': {
        const right = frame.expression.right;
        const callee = right.type === 'CallExpression' ? right.callee : right;
        const args = right.type === 'CallExpression' ? right.arguments : [];
        frames.push(
          { kind: 'callee', expression: right, args, prefix: [value] },
          { kind: 'visit', expression: callee },
        );
        break;
      }
      case 'callee': {
        if (value.type !== 'function') {
          throw new ViperRuntimeError(
            'TypeError',
            'Value of type ' + value.type + ' is not callable',
            frame.expression.location,
          );
        }
        if (frame.args.length === 0) {
          value = yield {
            callee: value,
            arguments: frame.prefix,
            location: frame.expression.location,
          };
        } else {
          frames.push(
            {
              kind: 'argument',
              expression: frame.expression,
              callee: value,
              args: frame.args,
              values: [...frame.prefix],
              index: 0,
            },
            { kind: 'visit', expression: frame.args[0]! },
          );
        }
        break;
      }
      case 'argument': {
        frame.values.push(value);
        const index = frame.index + 1;
        if (index < frame.args.length) {
          frames.push(
            { ...frame, index },
            { kind: 'visit', expression: frame.args[index]! },
          );
        } else {
          value = yield {
            callee: frame.callee,
            arguments: frame.values,
            location: frame.expression.location,
          };
        }
        break;
      }
      case 'unary':
        value = unary(frame.expression, value);
        break;
      case 'left': {
        const operator = frame.expression.operator;
        if (
          (operator === T.And && !isTruthy(value)) ||
          (operator === T.Or && isTruthy(value))
        )
          break;
        if (operator !== T.And && operator !== T.Or) {
          frames.push({
            kind: 'right',
            expression: frame.expression,
            left: value,
          });
        }
        frames.push({ kind: 'visit', expression: frame.expression.right });
        break;
      }
      case 'right':
        value = binary(frame.expression, frame.left, value);
        break;
      case 'assign': {
        if (frame.previous !== null) {
          const operator = compoundOperator(
            frame.expression.operator,
            frame.expression.location,
          );
          value = binary(
            { operator, location: frame.expression.location },
            frame.previous,
            value,
          );
        }
        frame.environment.assign(
          frame.name,
          value,
          frame.expression.target.location,
        );
        break;
      }
    }
  }
  return value;
}

function unreachable(value: never): never {
  throw new Error('Unknown expression: ' + String(value));
}

function compoundOperator(operator: T, location: SourceLocation): T {
  switch (operator) {
    case T.PlusEqual:
      return T.Plus;
    case T.MinusEqual:
      return T.Minus;
    case T.StarEqual:
      return T.Star;
    case T.SlashEqual:
      return T.Slash;
    default:
      throw new ViperRuntimeError(
        'RuntimeError',
        'Unsupported assignment operator',
        location,
      );
  }
}
