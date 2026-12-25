import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LICENCES, RECORDINGS } from '../../src/ui/credits.ts';

// One line of the table in `CREDITS.md`: files, recording, author, licence and date.
const ROW =
  /^\| `.+?\| \[(.+?)\]\((.+?)\)(?:, recorded by (.+?))? +\| (.+?) +\| \[(.+?)\]\((.+?)\)/gm;

const byUrl = (a: { url: string }, b: { url: string }) => a.url.localeCompare(b.url);

describe('the credits in the game', () => {
  it('are the same as in the public list', () => {
    const listed = [...readFileSync('CREDITS.md', 'utf8').matchAll(ROW)].map(
      ([, title, url, recordedBy, author, licence, address]) => ({
        title,
        url: url!,
        recordedBy,
        author,
        licence,
        address,
      }),
    );

    const shown = RECORDINGS.flatMap((group) => group.credits).map((credit) => ({
      ...credit,
      recordedBy: credit.recordedBy,
      address: LICENCES[credit.licence],
    }));

    expect(listed.length).toBeGreaterThan(15);
    expect(shown.sort(byUrl)).toEqual(listed.sort(byUrl));
  });
});
