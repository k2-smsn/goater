// THE WINDOW WITH THE CREDITS
// Opens over the menu. The browser keeps the keyboard inside it, closes it with Escape and then
// goes back to the entry that opened it.

import { type Credit, type CreditGroup, LIBRARIES, LICENCES, RECORDINGS } from './credits.ts';
import { button, link, make } from './elements.ts';

export function openCredits(parent: HTMLElement): void {
  const heading = make('h2', '', 'Credits');
  heading.id = 'credits-heading';

  const close = button('Close', () => box.close());
  const box = make(
    'dialog',
    'credits',
    make(
      'div',
      'credits-text',
      heading,
      make(
        'p',
        '',
        'The sounds come from these recordings on Freesound. They were cut, filtered and mixed for the game.',
      ),
      ...[...RECORDINGS, LIBRARIES].flatMap(group),
    ),
    make('nav', 'choices', close),
  );

  box.setAttribute('aria-labelledby', heading.id);
  box.addEventListener('close', () => box.remove());

  // The text and the button cover the whole window, so a press on the window itself was beside it.
  box.addEventListener('click', (event) => {
    if (event.target === box) box.close();
  });

  parent.append(box);
  box.showModal();

  // From the button, the arrow keys scroll the text.
  close.focus({ preventScroll: true });
}

function group({ heading, credits }: CreditGroup): HTMLElement[] {
  return [make('h3', '', heading), make('ul', '', ...credits.map(entry))];
}

function entry({ title, url, author, recordedBy, licence }: Credit): HTMLElement {
  const people = recordedBy === undefined ? author : `${author}, recorded by ${recordedBy}`;

  return make(
    'li',
    '',
    link(title, url),
    make('span', '', `${people}, `, link(licence, LICENCES[licence])),
  );
}
