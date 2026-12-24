import { readdirSync, readFileSync } from 'node:fs';
import { dirname, posix } from 'node:path';
import { describe, expect, it } from 'vitest';

// Which parts of the game may use which others. The rules of the game stand alone, so they can be
// tested and played without a browser. Picture and sound only read them and do not know each other.
const MAY_USE: Record<string, string[]> = {
  sim: ['sim', 'config.ts'],
  audio: ['audio', 'sim', 'config.ts'],
  render: ['render', 'sim', 'config.ts', 'wind.ts'],
  ui: ['ui', 'render', 'sim', 'config.ts', 'save.ts'],
};

const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.ts'));

const importsOf = (file: string) =>
  [
    ...readFileSync(`src/${file}`, 'utf8').matchAll(/^(?:import|export)[^;]*? from '([^']+)';/gm),
  ].map((match) => match[1]!);

describe('the layers', () => {
  it.each(Object.entries(MAY_USE))('%s only uses what it may', (layer, allowed) => {
    const inside = files.filter((file) => file.startsWith(`${layer}/`));
    expect(inside.length).toBeGreaterThan(3);

    const wrong = inside.flatMap((file) =>
      importsOf(file)
        .filter((from) => from.startsWith('.'))
        .map((from) => posix.join(dirname(file), from))
        .filter((target) => !allowed.includes(target.split('/')[0]!))
        .map((target) => `${file} uses ${target}`),
    );

    expect(wrong).toEqual([]);
  });

  it('only the picture knows the drawing library', () => {
    const users = files.filter((file) => importsOf(file).some((from) => from.startsWith('three')));
    expect(users.filter((file) => !file.startsWith('render/'))).toEqual([]);
  });

  it('the rules have no luck of their own and never look at the clock', () => {
    const wrong = files.filter(
      (file) =>
        file.startsWith('sim/') &&
        /Math\.random|Date\.now|performance\.now|\bwindow\b|\bdocument\b/.test(
          readFileSync(`src/${file}`, 'utf8'),
        ),
    );

    expect(wrong).toEqual([]);
  });
});
