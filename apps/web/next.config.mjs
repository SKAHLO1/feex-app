const api = process.env.FEEX_RENDER_ORIGIN;
if (
  (process.env.VERCEL || api) &&
  !/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(api || "")
) {
  throw Error(
    "Set FEEX_RENDER_ORIGIN to the exact HTTPS Render URL without a trailing slash",
  );
}
export default {
  poweredByHeader: false,
  devIndicators: false,
  experimental: { cpus: 2 },
  images: { unoptimized: true },
  productionBrowserSourceMaps: false,
  async rewrites() {
    return api
      ? ["workspace/:path*", "devnet/lookup"].map((path) => ({
          source: "/api/v1/" + path,
          destination: api + "/api/v1/" + path,
        }))
      : [];
  },
};
