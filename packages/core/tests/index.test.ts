import { describe, expect, it } from 'vitest';
import { VIPER_LANGUAGE_VERSION } from '../src/index.js';

describe('core public entry point', () => {
  it('exports the targeted language specification version', () => {
    expect(VIPER_LANGUAGE_VERSION).toBe('1.0');
  });
});
