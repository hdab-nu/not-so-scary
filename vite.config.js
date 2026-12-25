import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// Allt bakas in i en enda dist/index.html som går att dubbelklicka på.
export default defineConfig({ base: './', plugins: [viteSingleFile()], build: { chunkSizeWarningLimit: 2000 } });
