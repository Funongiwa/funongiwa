import type { Config } from 'tailwindcss';
import uiPreset from '@funongiwa/ui/tailwind-preset';

const config: Config = {
  presets: [uiPreset as Config],
  content: ['./src/**/*.{ts,tsx}', '../../packages/ui/src/**/*.{ts,tsx}'],
  plugins: [],
};

export default config;
