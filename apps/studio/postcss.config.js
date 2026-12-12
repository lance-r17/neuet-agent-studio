import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));

export default {
  plugins: {
    tailwindcss: { config: path.join(APP_DIR, 'tailwind.config.js') },
    autoprefixer: {},
  },
};
