import { TokenType as T } from '../lexer/token.js';
import type {
  BinaryExpression,
  Expression,
  SourceLocation,
  UnaryExpression,
} from '../parser/ast.js';
import {
  collectionKey,
  readCollection,
  writeCollection,
} from './collections.js';
import { Resources } from './resources.js';
import type { Evaluation } from './calls.js';
import { ViperRuntimeError } from './errors.js';
import { ExecutionBudget } from './budget.js';
import type { Environment } from './environment.js';
import {
  booleanValue,
  functionValue,
  ListValue,
  MapValue,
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

type Access = Extract<
  Expression,
  { type: 'IndexExpression' | 'PropertyAccessExpression' }
>;
type Assignment = Extract<Expression, { type: 'AssignmentExpression' }>;
type CollectionLiteral = Extract<
  Expression,
  { type: 'ListExpression' | 'MapExpression' }
>;
type Frame =
  | {
      readonly kind: 'collect';
      readonly expression: CollectionLiteral;
      readonly values: RuntimeValue[];
      readonly index: number;
    }
  | {
      readonly kind: 'accessObject';
      readonly expression: Access;
      readonly assignment: Assignment | null;
    }
  | {
      readonly kind: 'accessKey';
      readonly expression: Access;
      readonly object: RuntimeValue;
      readonly assignment: Assignment | null;
    }
  | {
      readonly kind: 'collectionWrite';
      readonly expression: Assignment;
      readonly object: RuntimeValue;
      readonly key: number | string;
      readonly previous: RuntimeValue | null;
    }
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
  resources: Resources,
): RuntimeValue {
  const location = expression.location;
  switch (expression.operator) {
    case T.EqualEqual:
      return booleanValue(valuesEqual(left, right));
    case T.BangEqual:
      return booleanValue(!valuesEqual(left, right));
    case T.Plus:
      if (left.type === 'string' && right.type === 'string') {
        resources.checkString(left.value.length + right.value.length, location);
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
  resources = new Resources({}, budget),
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
            if (typeof node.value === 'string')
              resources.checkString(node.value.length, node.location);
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
            if (node.target.type !== 'IdentifierExpression') {
              frames.push(
                {
                  kind: 'accessObject',
                  expression: node.target,
                  assignment: node,
                },
                { kind: 'visit', expression: node.target.object },
              );
              break;
            }
            if (!environment) {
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
            if (!environment)
              throw new ViperRuntimeError(
                'RuntimeError',
                node.type + ' requires an interpreter',
                node.location,
              );
            frames.push(
              { kind: 'accessObject', expression: node, assignment: null },
              { kind: 'visit', expression: node.object },
            );
            break;
          case 'ListExpression':
          case 'MapExpression': {
            if (!environment)
              throw new ViperRuntimeError(
                'RuntimeError',
                node.type + ' requires an interpreter',
                node.location,
              );
            const length =
              node.type === 'ListExpression'
                ? node.elements.length
                : node.entries.length;
            if (node.type === 'ListExpression')
              resources.checkSize(length, node.location);
            else {
              const keys = new Set<string>();
              for (const entry of node.entries) {
                resources.budget.tick(entry.location);
                resources.checkString(entry.key.length, entry.location);
                keys.add(entry.key);
                resources.checkSize(keys.size, node.location);
              }
            }
            if (length === 0) {
              value =
                node.type === 'ListExpression'
                  ? new ListValue([])
                  : new MapValue([]);
              resources.validateCollection(value, node.location);
            } else {
              const first =
                node.type === 'ListExpression'
                  ? node.elements[0]!
                  : node.entries[0]!.value;
              frames.push(
                { kind: 'collect', expression: node, values: [], index: 0 },
                { kind: 'visit', expression: first },
              );
            }
            break;
          }
          default:
            return unreachable(node);
        }
        break;
      case 'collect': {
        frame.values.push(value);
        const node = frame.expression;
        const index = frame.index + 1;
        const length =
          node.type === 'ListExpression'
            ? node.elements.length
            : node.entries.length;
        if (index < length) {
          const next =
            node.type === 'ListExpression'
              ? node.elements[index]!
              : node.entries[index]!.value;
          frames.push({ ...frame, index }, { kind: 'visit', expression: next });
        } else {
          value =
            node.type === 'ListExpression'
              ? new ListValue(frame.values)
              : new MapValue(
                  node.entries.map(
                    (entry, i) => [entry.key, frame.values[i]!] as const,
                  ),
                );
          resources.validateCollection(value, node.location);
        }
        break;
      }
      case 'accessObject': {
        const object = value;
        if (frame.expression.type === 'IndexExpression') {
          frames.push(
            {
              kind: 'accessKey',
              expression: frame.expression,
              object,
              assignment: frame.assignment,
            },
            { kind: 'visit', expression: frame.expression.index },
          );
          break;
        }
        value = stringValue(frame.expression.property);
        const key = collectionKey(object, value, frame.expression.location);
        if (frame.assignment === null) value = readCollection(object, key);
        else {
          const previous =
            frame.assignment.operator === T.Equal
              ? null
              : readCollection(object, key);
          frames.push(
            {
              kind: 'collectionWrite',
              expression: frame.assignment,
              object,
              key,
              previous,
            },
            { kind: 'visit', expression: frame.assignment.value },
          );
        }
        break;
      }
      case 'accessKey': {
        const key = collectionKey(
          frame.object,
          value,
          frame.expression.location,
        );
        if (frame.assignment === null)
          value = readCollection(frame.object, key);
        else {
          const previous =
            frame.assignment.operator === T.Equal
              ? null
              : readCollection(frame.object, key);
          frames.push(
            {
              kind: 'collectionWrite',
              expression: frame.assignment,
              object: frame.object,
              key,
              previous,
            },
            { kind: 'visit', expression: frame.assignment.value },
          );
        }
        break;
      }
      case 'collectionWrite':
        if (frame.previous !== null)
          value = binary(
            {
              operator: compoundOperator(
                frame.expression.operator,
                frame.expression.location,
              ),
              location: frame.expression.location,
            },
            frame.previous,
            value,
            resources,
          );
        writeCollection(
          frame.object,
          frame.key,
          value,
          resources,
          frame.expression.target.location,
        );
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
        value = binary(frame.expression, frame.left, value, resources);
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
            resources,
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
