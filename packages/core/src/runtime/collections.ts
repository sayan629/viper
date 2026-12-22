import type { SourceLocation } from '../parser/ast.js';
import { ViperRuntimeError } from './errors.js';
import type { Resources } from './resources.js';
import { numberValue, stringValue, type RuntimeValue } from './values.js';

type Collection = Extract<RuntimeValue, { type: 'list' | 'map' }>;

export function collectionKey(
  object: RuntimeValue,
  key: RuntimeValue,
  location: SourceLocation,
): number | string {
  if (object.type === 'list') {
    if (key.type !== 'number' || !Number.isSafeInteger(key.value))
      throw new ViperRuntimeError(
        'TypeError',
        'List index must be a finite integer',
        location,
      );
    if (key.value < 0 || key.value >= object.length)
      throw new ViperRuntimeError(
        'RuntimeError',
        'List index out of bounds',
        location,
      );
    return key.value;
  }
  if (object.type === 'map') {
    if (key.type !== 'string')
      throw new ViperRuntimeError(
        'TypeError',
        'Map key must be a string',
        location,
      );
    return key.value;
  }
  throw new ViperRuntimeError(
    'TypeError',
    'Value is not a collection',
    location,
  );
}

export function readCollection(
  object: RuntimeValue,
  key: number | string,
): RuntimeValue {
  if (object.type === 'list' && typeof key === 'number') return object.get(key);
  if (object.type === 'map' && typeof key === 'string') return object.get(key);
  throw new Error('Invalid validated collection key');
}

export function writeCollection(
  object: RuntimeValue,
  key: number | string,
  value: RuntimeValue,
  resources: Resources,
  location: SourceLocation,
): void {
  collectionKey(
    object,
    typeof key === 'number' ? numberValue(key) : stringValue(key),
    location,
  );
  const collection = object as Collection;
  if (collection.type === 'list' && typeof key === 'number') {
    const old = collection.get(key);
    collection.set(key, value);
    try {
      resources.validateCollection(collection, location);
    } catch (error) {
      collection.set(key, old);
      throw error;
    }
  } else if (collection.type === 'map' && typeof key === 'string') {
    const exists = collection.has(key);
    const old = collection.get(key);
    resources.checkSize(collection.size + (exists ? 0 : 1), location);
    collection.set(key, value);
    try {
      resources.validateCollection(collection, location);
    } catch (error) {
      if (exists) collection.set(key, old);
      else collection.delete(key);
      throw error;
    }
  } else throw new Error('Invalid validated collection key');
}
