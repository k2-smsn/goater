import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const files = readdirSync('src/audio/recordings');
const credits = readFileSync('CREDITS.md', 'utf8');
const list = readFileSync('src/audio/recordings.ts', 'utf8');

describe('the recordings', () => {
  it.each(files)('%s is used, and its source and licence are listed', (file) => {
    const line = credits.split('\n').find((row) => row.includes(`\`${file.replace('.mp3', '')}\``));
    expect(line).toMatch(/creativecommons\.org\/(publicdomain\/zero|licenses\/by)\//);
    expect(list).toContain(`./recordings/${file}`);
  });
});
