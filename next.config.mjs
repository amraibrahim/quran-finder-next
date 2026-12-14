import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {
    root,
  },
  // lib/search.ts reads these at runtime, so bundle them with the API route on deploy.
  outputFileTracingIncludes: {
    "/api/search": ["./data/**/*.json"],
  },
};

export default nextConfig;
