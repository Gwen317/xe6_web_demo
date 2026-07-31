import type { NextConfig } from "next";

const voiceApiBase =
  process.env.VOICE_API_BASE_URL?.replace(/\/$/, "") ??
  "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  devIndicators: false,
  async rewrites() {
    return [
      {
        source: "/health",
        destination: `${voiceApiBase}/health`,
      },
      {
        source: "/api/:path*",
        destination: `${voiceApiBase}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
