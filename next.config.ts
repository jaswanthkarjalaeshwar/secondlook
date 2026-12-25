import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The end-to-end suite runs its own dev server beside yours, so it needs its own build directory.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The development badge sits over the bottom-left corner, where the small-screen workbench has a tab.
  devIndicators: false,
  // Keeps `next dev` from writing its own instruction file into the repository.
  agentRules: false,
  // PGlite ships WASM and pg ships native-optional bindings; both must load from node_modules.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
