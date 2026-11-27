import type { NextConfig } from "next";

// Cache Components are off on purpose: every page in this app is per-user
// (Supabase session cookie), so pages render dynamically. See HANDOVER.md.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
