/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    // The only image is a local logo. Turning the optimizer off disables the
    // /_next/image endpoint, which has open security advisories in Next 14.
    unoptimized: true,
  },
};

module.exports = nextConfig;
