import { TokenType as T } from '../lexer/token.js';
import type {
  BinaryExpression,
  Expression,
  SourceLocation,
  UnaryExpression,
} from '../parser/ast.js';
import { ViperRuntimeError } from './errors.js';
import {
  booleanValue,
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
  expression: BinaryExpression,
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
  const limit = options.maxInstructions ?? 100_000;
  if (!Number.isSafeInteger(limit) || limit < 0) {
    throw new RangeError('maxInstructions must be a nonnegative safe integer');
  }
  const frames: Frame[] = [{ kind: 'visit', expression }];
  let value: RuntimeValue = NIL;
  let instructions = 0;
  while (frames.length > 0) {
    const frame = frames.pop()!;
    const node = frame.expression;
    switch (frame.kind) {
      case 'visit':
        if (instructions >= limit) {
          throw new ViperRuntimeError(
            'ExecutionLimitError',
            'Expression instruction limit exceeded',
            node.location,
          );
        }
        instructions++;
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
          case 'AssignmentExpression':
          case 'CallExpression':
          case 'PropertyAccessExpression':
          case 'IndexExpression':
          case 'ListExpression':
          case 'MapExpression':
          case 'FunctionExpression':
          case 'PipeExpression':
            throw new ViperRuntimeError(
              'RuntimeError',
              node.type + ' is outside Phase 4',
              node.location,
            );
          default:
            return unreachable(node);
        }
        break;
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
    }
  }
  return value;
}

function unreachable(value: never): never {
  throw new Error('Unknown expression: ' + String(value));
}
