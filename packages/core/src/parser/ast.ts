import type { SourcePosition, TokenType } from '../lexer/token.js';

/** Start is inclusive and end is exclusive, using lexer positions. */
export interface SourceLocation {
  readonly start: SourcePosition;
  readonly end: SourcePosition;
}

interface Node<T extends string> {
  readonly type: T;
  readonly location: SourceLocation;
}

export interface Program extends Node<'Program'> {
  readonly body: Declaration[];
}

export interface VariableDeclaration extends Node<'VariableDeclaration'> {
  readonly kind: 'let' | 'const';
  readonly name: string;
  readonly initializer: Expression | null;
}

export interface FunctionDeclaration extends Node<'FunctionDeclaration'> {
  readonly name: string;
  readonly parameters: string[];
  readonly body: BlockStatement;
}

export interface ExpressionStatement extends Node<'ExpressionStatement'> {
  readonly expression: Expression;
}

export interface BlockStatement extends Node<'BlockStatement'> {
  readonly body: Declaration[];
}

export interface IfStatement extends Node<'IfStatement'> {
  readonly condition: Expression;
  readonly consequent: Statement;
  readonly alternate: Statement | null;
}

export interface WhileStatement extends Node<'WhileStatement'> {
  readonly condition: Expression;
  readonly body: Statement;
}

export interface ForStatement extends Node<'ForStatement'> {
  readonly initializer: VariableDeclaration | Expression | null;
  readonly condition: Expression | null;
  readonly increment: Expression | null;
  readonly body: Statement;
}

export interface ReturnStatement extends Node<'ReturnStatement'> {
  readonly value: Expression | null;
}

export type BreakStatement = Node<'BreakStatement'>;
export type ContinueStatement = Node<'ContinueStatement'>;

export type Statement =
  | ExpressionStatement
  | BlockStatement
  | IfStatement
  | WhileStatement
  | ForStatement
  | ReturnStatement
  | BreakStatement
  | ContinueStatement;

export type Declaration = VariableDeclaration | FunctionDeclaration | Statement;

export interface LiteralExpression extends Node<'LiteralExpression'> {
  readonly value: string | number | boolean | null;
}

export interface IdentifierExpression extends Node<'IdentifierExpression'> {
  readonly name: string;
}

export interface GroupingExpression extends Node<'GroupingExpression'> {
  readonly expression: Expression;
}

export interface BinaryExpression extends Node<'BinaryExpression'> {
  readonly operator: TokenType;
  readonly left: Expression;
  readonly right: Expression;
}

export interface UnaryExpression extends Node<'UnaryExpression'> {
  readonly operator: TokenType;
  readonly operand: Expression;
}

export type AssignmentTarget =
  IdentifierExpression | PropertyAccessExpression | IndexExpression;

export interface AssignmentExpression extends Node<'AssignmentExpression'> {
  readonly operator: TokenType;
  readonly target: AssignmentTarget;
  readonly value: Expression;
}

export interface CallExpression extends Node<'CallExpression'> {
  readonly callee: Expression;
  readonly arguments: Expression[];
}

export interface PropertyAccessExpression extends Node<'PropertyAccessExpression'> {
  readonly object: Expression;
  readonly property: string;
}

export interface IndexExpression extends Node<'IndexExpression'> {
  readonly object: Expression;
  readonly index: Expression;
}

export interface ListExpression extends Node<'ListExpression'> {
  readonly elements: Expression[];
}

export interface MapEntry extends Node<'MapEntry'> {
  readonly key: string;
  readonly value: Expression;
}

export interface MapExpression extends Node<'MapExpression'> {
  readonly entries: MapEntry[];
}

export interface FunctionExpression extends Node<'FunctionExpression'> {
  readonly parameters: string[];
  readonly body: BlockStatement;
}

export interface PipeExpression extends Node<'PipeExpression'> {
  readonly left: Expression;
  readonly right: Expression;
}

export type Expression =
  | LiteralExpression
  | IdentifierExpression
  | GroupingExpression
  | BinaryExpression
  | UnaryExpression
  | AssignmentExpression
  | CallExpression
  | PropertyAccessExpression
  | IndexExpression
  | ListExpression
  | MapExpression
  | FunctionExpression
  | PipeExpression;
