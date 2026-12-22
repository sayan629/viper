import {
  HighlightStyle,
  StreamLanguage,
  syntaxHighlighting,
} from '@codemirror/language';
import { tags } from '@lezer/highlight';

const keywords = new Set([
  'let',
  'const',
  'fn',
  'return',
  'if',
  'else',
  'while',
  'for',
  'true',
  'false',
  'nil',
  'and',
  'or',
  'not',
  'break',
  'continue',
]);
const builtins = new Set([
  'print',
  'len',
  'type',
  'str',
  'number',
  'push',
  'pop',
  'range',
  'map',
  'filter',
  'reduce',
]);

const language = StreamLanguage.define({
  startState: () => ({ comment: false }),
  token(stream, state) {
    if (state.comment) {
      while (!stream.eol()) {
        if (stream.match('*/')) {
          state.comment = false;
          break;
        }
        stream.next();
      }
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('//')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match('/*')) {
      state.comment = true;
      while (!stream.eol()) {
        if (stream.match('*/')) {
          state.comment = false;
          break;
        }
        stream.next();
      }
      return 'comment';
    }
    const quote = stream.peek();
    if (quote === '"' || quote === "'") {
      stream.next();
      while (!stream.eol()) {
        const next = stream.next();
        if (next === '\\') stream.next();
        else if (next === quote) break;
      }
      return 'string';
    }
    if (stream.match(/^\d+(\.\d+)?/)) return 'number';
    const word = stream.match(/^[a-zA-Z_][a-zA-Z_0-9]*/);
    if (word && typeof word !== 'boolean') {
      if (keywords.has(word[0])) return 'keyword';
      if (builtins.has(word[0])) return 'builtin';
      return 'variableName';
    }
    if (stream.match(/^[+\-*/%!=<>|]+/)) return 'operator';
    stream.next();
    return null;
  },
});

const highlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#c4b5fd' },
  { tag: tags.string, color: '#86efac' },
  { tag: tags.number, color: '#fdba74' },
  { tag: tags.comment, color: '#94a3b8', fontStyle: 'italic' },
  { tag: tags.operator, color: '#67e8f9' },
  { tag: tags.standard(tags.name), color: '#7dd3fc' },
]);

export const viperLanguage = [language, syntaxHighlighting(highlight)];
