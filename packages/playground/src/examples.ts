const files = import.meta.glob('../../../docs/examples/*.vpr', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

export const examples = Object.entries(files)
  .map(([path, source]) => ({
    id: path
      .split('/')
      .pop()!
      .replace(/\.vpr$/, ''),
    source,
  }))
  .sort((a, b) => a.id.localeCompare(b.id));

export const INITIAL_SOURCE = 'print("Hello, Viper!")\n';
