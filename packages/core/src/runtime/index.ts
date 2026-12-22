export {
  NIL,
  TRUE,
  FALSE,
  numberValue,
  functionValue,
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
  type FunctionValue,
} from './values.js';
export { type ResourceOptions } from './resources.js';
export { ViperRuntimeError, type RuntimeErrorCategory } from './errors.js';
export { evaluateExpression, type EvaluationOptions } from './evaluator.js';

export {
  executeProgram,
  createExecutionSession,
  type ExecutionSession,
  type ExecutionOptions,
  type ExecutionResult,
} from './interpreter.js';
