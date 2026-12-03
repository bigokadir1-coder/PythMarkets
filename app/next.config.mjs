/** @type {import('next').NextConfig} */
const nextConfig = {
  // @solana/web3.js + @anchor-lang/core are CJS; Next handles them, but the
  // wallet-adapter UI pulls in node polyfills that need explicit fallbacks
  // only under webpack 4 — Next 14 ships webpack 5, which is fine.
  // Buffer is available in Next.js by default (no extra polyfill needed).
  reactStrictMode: true,
  // @anchor-lang/core's browser bundle references node builtins (fs) that
  // webpack must stub out for the client build, or the home page 500s.
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = { ...config.resolve.fallback, fs: false };
    }
    return config;
  },
};

export default nextConfig;
