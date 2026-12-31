import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  // Промпты и примеры читаются с диска во время работы, а не импортируются.
  outputFileTracingIncludes: { '/**': ['./prompts/**', './data/demo/**'] },
};
export default config;
