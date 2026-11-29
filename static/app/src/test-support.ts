// Imported first by every UI test. Atlaskit's token code reads matchMedia when it loads, so it is pinned here.
// The stub answers "reduced motion: yes, dark mode: no", so numbers show their final value at once and the light
// accent is used. It replaces happy-dom's own matchMedia so every test sees the same answers.
// Tests run with `// @vitest-environment happy-dom` (jsdom 27+ does not support this Mac's Node 23).
// This file does nothing in other environments.
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query, onchange: null,
      addEventListener: () => undefined, removeEventListener: () => undefined,
      addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
    }),
  });
}
