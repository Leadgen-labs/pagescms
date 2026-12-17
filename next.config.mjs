/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Managed 8 MiB image uploads reach the file route as Base64 JSON.
    proxyClientMaxBodySize: 12 * 1024 * 1024,
  },
};

export default nextConfig;
