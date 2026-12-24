// PARTS OF A SCREEN
// Text always goes in as text and never as HTML, so nothing that is shown can turn into code.

type Child = HTMLElement | string;

export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className !== '') element.className = className;
  element.append(...children);

  return element;
}

export function button(label: string, onClick: () => void): HTMLButtonElement {
  const element = make('button', '', label);
  element.type = 'button';
  element.addEventListener('click', onClick);

  return element;
}
