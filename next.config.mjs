/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  // pdfkit loads its AFM font metrics from disk at runtime; keep it external
  // so those files survive serverless bundling.
  serverExternalPackages: ["pdfkit"],
};
export default nextConfig;
