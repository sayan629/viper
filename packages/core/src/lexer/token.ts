export enum TokenType {
  LeftParen = 'LeftParen',
  RightParen = 'RightParen',
  LeftBrace = 'LeftBrace',
  RightBrace = 'RightBrace',
  LeftBracket = 'LeftBracket',
  RightBracket = 'RightBracket',
  Comma = 'Comma',
  Dot = 'Dot',
  Colon = 'Colon',
  Semicolon = 'Semicolon',
  Plus = 'Plus',
  Minus = 'Minus',
  Star = 'Star',
  Slash = 'Slash',
  Percent = 'Percent',
  Bang = 'Bang',
  Less = 'Less',
  Greater = 'Greater',
  Equal = 'Equal',
  EqualEqual = 'EqualEqual',
  BangEqual = 'BangEqual',
  LessEqual = 'LessEqual',
  GreaterEqual = 'GreaterEqual',
  PlusEqual = 'PlusEqual',
  MinusEqual = 'MinusEqual',
  StarEqual = 'StarEqual',
  SlashEqual = 'SlashEqual',
  Power = 'Power',
  Pipe = 'Pipe',
  Number = 'Number',
  String = 'String',
  Identifier = 'Identifier',
  Let = 'Let',
  Const = 'Const',
  Fn = 'Fn',
  Return = 'Return',
  If = 'If',
  Else = 'Else',
  While = 'While',
  For = 'For',
  True = 'True',
  False = 'False',
  Nil = 'Nil',
  And = 'And',
  Or = 'Or',
  Not = 'Not',
  Break = 'Break',
  Continue = 'Continue',
  EOF = 'EOF',
}

/** One-based line and column, with a zero-based UTF-16 offset. */
export interface SourcePosition {
  readonly offset: number;
  readonly line: number;
  readonly column: number;
}

/** The end position is exclusive. */
export interface Token {
  readonly type: TokenType;
  readonly lexeme: string;
  readonly literal?: string | number | boolean | null;
  readonly start: SourcePosition;
  readonly end: SourcePosition;
}
