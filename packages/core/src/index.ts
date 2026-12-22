/** Language version targeted by this Viper foundation. */
export const VIPER_LANGUAGE_VERSION = '1.0' as const;

export { tokenize, LexicalError, type LexerResult } from './lexer/lexer.js';
export { TokenType, type Token, type SourcePosition } from './lexer/token.js';

export * from './parser/index.js';

export * from './runtime/index.js';
