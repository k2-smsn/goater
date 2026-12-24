// Stands in for every part of the browser's sound system that a test does not look at. It can be
// called, read and written like all of them.
export function anything(): object {
  return new Proxy(() => {}, {
    get: (_, key) =>
      key === 'then' ? undefined : key === Symbol.toPrimitive ? () => 1 : anything(),
    set: () => true,
    apply: () => anything(),
  });
}
