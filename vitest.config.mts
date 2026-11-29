import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

// Las pruebas cubren solo lógica pura (src/domain y src/db); nada de React Native.
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Máquina de 8 GB: nunca más de dos procesos de prueba.
    maxWorkers: 2,
  },
});
