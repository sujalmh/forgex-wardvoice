/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  // Allow the local preview host used by the UI gate/automation.
  allowedDevOrigins: ["127.0.0.1"],
  // pdfkit loads its AFM font metrics from disk at runtime; keep it external
  // so those files survive serverless bundling.
  serverExternalPackages: ["pdfkit"],
};
export default nextConfig;
