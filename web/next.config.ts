import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

// The dev server refuses foreign origins before any route runs. Let in the
// Companion built from this checkout: Chromium derives an unpacked extension's
// ID from its folder. Production has no such check; the routes do their own.
const companionId = [
  ...createHash("sha256")
    .update(fileURLToPath(new URL("../extension/dist/chrome", import.meta.url)))
    .digest("hex")
    .slice(0, 32),
]
  .map((digit) => String.fromCharCode(97 + parseInt(digit, 16)))
  .join("");

const nextConfig: NextConfig = {
  allowedDevOrigins: [
    companionId,
    ...(process.env.THEMESPACE_DEV_ORIGINS?.split(",") ?? []),
  ],
  ...(process.env.THEMESPACE_RUNTIME === "node"
    ? {
        output: "standalone",
        serverExternalPackages: ["better-sqlite3", "drizzle-orm"],
      }
    : {}),
};

export default nextConfig;
