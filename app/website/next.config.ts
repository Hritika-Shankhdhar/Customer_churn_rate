import type { NextConfig } from "next";

// The site is exported as plain files (the "out" folder), so it opens on any host without a server.
const nextConfig: NextConfig = { output: "export", trailingSlash: true, devIndicators: false, turbopack: { root: __dirname }, basePath: process.env.BASE_PATH,
  env: { NEXT_PUBLIC_BASE_PATH: process.env.BASE_PATH ?? "" } };

export default nextConfig;
