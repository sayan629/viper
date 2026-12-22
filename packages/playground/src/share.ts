import { MAX_SOURCE_LENGTH } from './protocol';

const MAX_SHARE_BYTES = 12_000;

export function encodeShare(source: string): string {
  if (source.length > MAX_SHARE_BYTES || source.length > MAX_SOURCE_LENGTH) {
    throw new RangeError('Program is too large to share by URL.');
  }
  const bytes = new TextEncoder().encode(source);
  if (bytes.length > MAX_SHARE_BYTES) {
    throw new RangeError('Program is too large to share by URL.');
  }
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return (
    '#code=' +
    btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  );
}

export function decodeShare(hash: string): string | null {
  if (!hash.startsWith('#code=')) return null;
  const encoded = hash.slice(6);
  if (
    encoded.length > Math.ceil((MAX_SHARE_BYTES * 4) / 3) ||
    !/^[A-Za-z0-9_-]*$/.test(encoded)
  ) {
    throw new Error('Invalid or oversized shared program.');
  }
  try {
    const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
    if (binary.length > MAX_SHARE_BYTES) throw new Error('Too large');
    const bytes = Uint8Array.from(binary, (character) =>
      character.charCodeAt(0),
    );
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('Invalid shared program.');
  }
}
