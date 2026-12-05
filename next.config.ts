import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [new URL('https://i.ytimg.com/vi/*/mqdefault.jpg')],
    maximumRedirects: 0,
  },
};

export default nextConfig;
