export {
  NIL,
  TRUE,
  FALSE,
  numberValue,
  stringValue,
  booleanValue,
  literalValue,
  runtimeType,
  isTruthy,
  valuesEqual,
  type RuntimeValue,
  type RuntimeType,
  type NumberValue,
  type StringValue,
  type BooleanValue,
  type NilValue,
} from './values.js';
export { ViperRuntimeError, type RuntimeErrorCategory } from './errors.js';
export { evaluateExpression, type EvaluationOptions } from './evaluator.js';

export {
  executeProgram,
  type ExecutionOptions,
  type ExecutionResult,
} from './interpreter.js';
