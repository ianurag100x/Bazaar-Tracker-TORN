import type { NextConfig } from "next";

// Cache Components are off on purpose: every page in this app is per-user
// (Supabase session cookie), so pages render dynamically. See HANDOVER.md.
const nextConfig: NextConfig = {
  // Old-tracker backups can exceed the 1 MB default; Vercel caps request bodies at 4.5 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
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
