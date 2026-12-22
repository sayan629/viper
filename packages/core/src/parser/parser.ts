import {
  TokenType as T,
  type SourcePosition,
  type Token,
} from '../lexer/token.js';
import { ParserError } from './parser-errors.js';
import type {
  Declaration,
  Expression,
  Program,
  SourceLocation,
  Statement,
  BlockStatement,
  VariableDeclaration,
  FunctionDeclaration,
  MapEntry,
} from './ast.js';

export interface ParseResult {
  readonly program: Program;
  readonly errors: ParserError[];
}

const assignmentOperators = [
  T.Equal,
  T.PlusEqual,
  T.MinusEqual,
  T.StarEqual,
  T.SlashEqual,
];
const recoveryStarts = new Set<T>([
  T.Let,
  T.Const,
  T.Fn,
  T.If,
  T.While,
  T.For,
  T.Return,
  T.Break,
  T.Continue,
]);

class Parser {
  private current = 0;
  private depth = 0;
  private readonly errors: ParserError[] = [];

  constructor(private readonly tokens: readonly Token[]) {}

  parse(): ParseResult {
    const start = { offset: 0, line: 1, column: 1 };
    const body = this.declarations(false);
    return {
      program: {
        type: 'Program',
        body,
        location: { start, end: this.peek().end },
      },
      errors: this.errors,
    };
  }

  private declarations(inBlock: boolean): Declaration[] {
    const body: Declaration[] = [];
    while (!this.check(T.EOF) && !(inBlock && this.check(T.RightBrace))) {
      const start = this.current;
      try {
        body.push(this.declaration());
      } catch (error) {
        if (!(error instanceof ParserError)) throw error;
        this.errors.push(error);
        this.synchronize(start, inBlock);
      }
    }
    return body;
  }

  private declaration(): Declaration {
    if (this.match(T.Let, T.Const)) return this.variable(this.previous(), true);
    if (this.check(T.Fn) && this.peekNext().type === T.Identifier) {
      const start = this.advance().start;
      return this.functionDeclaration(start);
    }
    return this.statement();
  }

  private variable(keyword: Token, terminated: boolean): VariableDeclaration {
    const name = this.consume(T.Identifier, 'Expected variable name').lexeme;
    const initializer = this.match(T.Equal) ? this.expression() : null;
    if (terminated) this.terminator();
    return {
      type: 'VariableDeclaration',
      kind: keyword.type === T.Let ? 'let' : 'const',
      name,
      initializer,
      location: this.location(keyword.start),
    };
  }

  private functionDeclaration(start: SourcePosition): FunctionDeclaration {
    const name = this.consume(T.Identifier, 'Expected function name').lexeme;
    const { parameters, body } = this.functionParts();
    return {
      type: 'FunctionDeclaration',
      name,
      parameters,
      body,
      location: this.location(start),
    };
  }

  private functionParts(): { parameters: string[]; body: BlockStatement } {
    this.consume(T.LeftParen, "Expected '(' before parameters");
    const parameters: string[] = [];
    if (!this.check(T.RightParen)) {
      do {
        parameters.push(
          this.consume(T.Identifier, 'Expected parameter name').lexeme,
        );
      } while (this.match(T.Comma));
    }
    this.consume(T.RightParen, "Expected ')' after parameters");
    const brace = this.consume(
      T.LeftBrace,
      "Expected '{' before function body",
    );
    return { parameters, body: this.block(brace.start) };
  }

  private statement(): Statement {
    return this.nested(() => {
      if (this.match(T.LeftBrace)) return this.block(this.previous().start);
      if (this.match(T.If)) return this.ifStatement(this.previous().start);
      if (this.match(T.While))
        return this.whileStatement(this.previous().start);
      if (this.match(T.For)) return this.forStatement(this.previous().start);
      if (this.match(T.Return))
        return this.returnStatement(this.previous().start);
      if (this.match(T.Break, T.Continue)) {
        const keyword = this.previous();
        this.terminator();
        return {
          type:
            keyword.type === T.Break ? 'BreakStatement' : 'ContinueStatement',
          location: this.location(keyword.start),
        };
      }
      const start = this.peek().start;
      const expression = this.expression();
      this.terminator();
      return {
        type: 'ExpressionStatement',
        expression,
        location: this.location(start),
      };
    });
  }

  private block(start: SourcePosition): BlockStatement {
    return this.nested(() => {
      const body = this.declarations(true);
      this.consume(T.RightBrace, "Expected '}' after block");
      return { type: 'BlockStatement', body, location: this.location(start) };
    });
  }

  private condition(): Expression {
    this.consume(T.LeftParen, "Expected '(' before condition");
    const condition = this.expression();
    this.consume(T.RightParen, "Expected ')' after condition");
    return condition;
  }

  private ifStatement(start: SourcePosition): Statement {
    const condition = this.condition();
    const consequent = this.statement();
    const alternate = this.match(T.Else) ? this.statement() : null;
    return {
      type: 'IfStatement',
      condition,
      consequent,
      alternate,
      location: this.location(start),
    };
  }

  private whileStatement(start: SourcePosition): Statement {
    const condition = this.condition();
    const body = this.statement();
    return {
      type: 'WhileStatement',
      condition,
      body,
      location: this.location(start),
    };
  }

  private forStatement(start: SourcePosition): Statement {
    this.consume(T.LeftParen, "Expected '(' after 'for'");
    let initializer: VariableDeclaration | Expression | null = null;
    if (!this.check(T.Semicolon)) {
      initializer = this.match(T.Let, T.Const)
        ? this.variable(this.previous(), false)
        : this.expression();
    }
    this.consume(T.Semicolon, "Expected ';' after for initializer");
    const condition = this.check(T.Semicolon) ? null : this.expression();
    this.consume(T.Semicolon, "Expected ';' after for condition");
    const increment = this.check(T.RightParen) ? null : this.expression();
    this.consume(T.RightParen, "Expected ')' after for clauses");
    const body = this.statement();
    return {
      type: 'ForStatement',
      initializer,
      condition,
      increment,
      body,
      location: this.location(start),
    };
  }

  private returnStatement(start: SourcePosition): Statement {
    const next = this.peek();
    if (next.start.line > this.previous().end.line) {
      return {
        type: 'ReturnStatement',
        value: null,
        location: this.location(start),
      };
    }
    const value =
      this.check(T.Semicolon) || this.check(T.RightBrace) || this.check(T.EOF)
        ? null
        : this.expression();
    this.terminator();
    return { type: 'ReturnStatement', value, location: this.location(start) };
  }

  private terminator(): void {
    if (this.match(T.Semicolon)) return;
    if (
      this.check(T.EOF) ||
      this.check(T.RightBrace) ||
      this.peek().start.line > this.previous().end.line
    )
      return;
    this.fail(this.peek(), "Expected ';' or a line break after statement");
  }

  private expression(): Expression {
    return this.nested(() => this.assignment());
  }

  private assignment(): Expression {
    const target = this.pipe();
    if (!this.match(...assignmentOperators)) return target;
    const operator = this.previous();
    if (
      target.type !== 'IdentifierExpression' &&
      target.type !== 'PropertyAccessExpression' &&
      target.type !== 'IndexExpression'
    ) {
      this.fail(operator, 'Invalid assignment target');
    }
    const value = this.nested(() => this.assignment());
    return {
      type: 'AssignmentExpression',
      target,
      operator: operator.type,
      value,
      location: { start: target.location.start, end: value.location.end },
    };
  }

  private pipe(): Expression {
    let left = this.logicalOr();
    while (this.match(T.Pipe)) {
      const right = this.logicalOr();
      left = {
        type: 'PipeExpression',
        left,
        right,
        location: { start: left.location.start, end: right.location.end },
      };
    }
    return left;
  }

  private logicalOr(): Expression {
    return this.binary(() => this.logicalAnd(), T.Or);
  }

  private logicalAnd(): Expression {
    return this.binary(() => this.equality(), T.And);
  }

  private equality(): Expression {
    return this.binary(() => this.comparison(), T.EqualEqual, T.BangEqual);
  }

  private comparison(): Expression {
    return this.binary(
      () => this.term(),
      T.Less,
      T.Greater,
      T.LessEqual,
      T.GreaterEqual,
    );
  }

  private term(): Expression {
    return this.binary(() => this.factor(), T.Plus, T.Minus);
  }

  private factor(): Expression {
    return this.binary(() => this.unary(), T.Star, T.Slash, T.Percent);
  }

  private binary(operand: () => Expression, ...operators: T[]): Expression {
    let left = operand();
    while (this.match(...operators)) {
      const operator = this.previous().type;
      const right = operand();
      left = {
        type: 'BinaryExpression',
        operator,
        left,
        right,
        location: { start: left.location.start, end: right.location.end },
      };
    }
    return left;
  }

  private unary(): Expression {
    if (this.match(T.Bang, T.Minus, T.Not)) {
      const operator = this.previous();
      const operand = this.nested(() => this.unary());
      return {
        type: 'UnaryExpression',
        operator: operator.type,
        operand,
        location: { start: operator.start, end: operand.location.end },
      };
    }
    return this.power();
  }

  private power(): Expression {
    const left = this.call();
    if (!this.match(T.Power)) return left;
    const right = this.nested(() => this.unary());
    return {
      type: 'BinaryExpression',
      operator: T.Power,
      left,
      right,
      location: { start: left.location.start, end: right.location.end },
    };
  }

  private call(): Expression {
    let expression = this.primary();
    while (true) {
      const start = expression.location.start;
      if (this.match(T.LeftParen)) {
        const args: Expression[] = [];
        if (!this.check(T.RightParen)) {
          do {
            args.push(this.expression());
          } while (this.match(T.Comma));
        }
        this.consume(T.RightParen, "Expected ')' after arguments");
        expression = {
          type: 'CallExpression',
          callee: expression,
          arguments: args,
          location: this.location(start),
        };
      } else if (this.match(T.Dot)) {
        const property = this.consume(
          T.Identifier,
          'Expected property name after dot',
        ).lexeme;
        expression = {
          type: 'PropertyAccessExpression',
          object: expression,
          property,
          location: this.location(start),
        };
      } else if (this.match(T.LeftBracket)) {
        const index = this.expression();
        this.consume(T.RightBracket, "Expected ']' after index");
        expression = {
          type: 'IndexExpression',
          object: expression,
          index,
          location: this.location(start),
        };
      } else {
        return expression;
      }
    }
  }

  private primary(): Expression {
    if (this.match(T.Number, T.String, T.True, T.False, T.Nil)) {
      const token = this.previous();
      if (token.literal === undefined)
        this.fail(token, 'Literal token has no value');
      return {
        type: 'LiteralExpression',
        value: token.literal,
        location: this.location(token.start),
      };
    }
    if (this.match(T.Identifier)) {
      const token = this.previous();
      return {
        type: 'IdentifierExpression',
        name: token.lexeme,
        location: this.location(token.start),
      };
    }
    if (this.match(T.LeftParen)) {
      const start = this.previous().start;
      const expression = this.expression();
      this.consume(T.RightParen, "Expected ')' after expression");
      return {
        type: 'GroupingExpression',
        expression,
        location: this.location(start),
      };
    }
    if (this.match(T.LeftBracket)) {
      const start = this.previous().start;
      const elements: Expression[] = [];
      if (!this.check(T.RightBracket)) {
        do {
          elements.push(this.expression());
        } while (this.match(T.Comma));
      }
      this.consume(T.RightBracket, "Expected ']' after list");
      return {
        type: 'ListExpression',
        elements,
        location: this.location(start),
      };
    }
    if (this.match(T.LeftBrace)) {
      const start = this.previous().start;
      const entries: MapEntry[] = [];
      if (!this.check(T.RightBrace)) {
        do {
          const key = this.consumeAny(
            [T.Identifier, T.String],
            'Expected map key',
          );
          this.consume(T.Colon, "Expected ':' after map key");
          const value = this.expression();
          entries.push({
            type: 'MapEntry',
            key: key.type === T.String ? String(key.literal) : key.lexeme,
            value,
            location: { start: key.start, end: value.location.end },
          });
        } while (this.match(T.Comma));
      }
      this.consume(T.RightBrace, "Expected '}' after map");
      return { type: 'MapExpression', entries, location: this.location(start) };
    }
    if (this.match(T.Fn)) {
      const start = this.previous().start;
      const { parameters, body } = this.functionParts();
      return {
        type: 'FunctionExpression',
        parameters,
        body,
        location: this.location(start),
      };
    }
    return this.fail(this.peek(), 'Expected expression');
  }

  private synchronize(start: number, inBlock: boolean): void {
    if (this.check(T.EOF) || (inBlock && this.check(T.RightBrace))) return;
    if (this.current === start) this.advance();
    while (!this.check(T.EOF)) {
      if (inBlock && this.check(T.RightBrace)) return;
      if (
        this.previous().type === T.Semicolon ||
        recoveryStarts.has(this.peek().type)
      )
        return;
      if (this.peek().start.line > this.previous().end.line) return;
      this.advance();
    }
  }

  // Bound recursive nesting so malformed or deeply nested input cannot overflow the host stack.
  private nested<R>(parse: () => R): R {
    if (this.depth >= 128)
      this.fail(this.peek(), 'Maximum parser nesting exceeded');
    this.depth++;
    try {
      return parse();
    } finally {
      this.depth--;
    }
  }

  private location(start: SourcePosition): SourceLocation {
    return { start, end: this.previous().end };
  }

  private peek(): Token {
    return this.tokens[this.current]!;
  }
  private peekNext(): Token {
    return this.tokens[this.current + 1] ?? this.peek();
  }
  private previous(): Token {
    return this.tokens[this.current - 1]!;
  }
  private check(type: T): boolean {
    return this.peek().type === type;
  }
  private advance(): Token {
    const token = this.peek();
    if (token.type !== T.EOF) this.current++;
    return token;
  }

  private match(...types: T[]): boolean {
    if (!types.includes(this.peek().type)) return false;
    this.advance();
    return true;
  }

  private consume(type: T, message: string): Token {
    return this.consumeAny([type], message);
  }

  private consumeAny(types: T[], message: string): Token {
    if (types.includes(this.peek().type)) return this.advance();
    return this.fail(this.peek(), message);
  }

  private fail(token: Token, message: string): never {
    throw new ParserError(message, token);
  }
}

/** Parse a complete lexer token stream, including its final EOF token. */
export function parse(tokens: readonly Token[]): ParseResult {
  if (
    tokens.at(-1)?.type !== T.EOF ||
    tokens.some(
      (token, index) => token.type === T.EOF && index !== tokens.length - 1,
    )
  ) {
    throw new TypeError(
      'Expected a token stream with exactly one final EOF token',
    );
  }
  return new Parser(tokens).parse();
}
