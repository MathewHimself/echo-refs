import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  // Нативная библиотека встроенной модели, в сборку её складывать нельзя.
  serverExternalPackages: ['onnxruntime-node'],
  // Промпты читаются с диска во время работы, а не импортируются.
  outputFileTracingIncludes: { '/**': ['./prompts/**'] },
};
export default config;
