import { defineConfig } from 'vitest/config';

// Every changed operator runs the tests again, so the slow ones on random and huge texts stay out.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 20_000,
    exclude: ['test/properties.test.ts'],
    testNamePattern:
      /^(?!.*(?:many names|would cost too much|too many steps|the longest query|32,768|official client|counted together|long filter))/,
  },
});
