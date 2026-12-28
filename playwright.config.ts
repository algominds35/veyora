import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // Showrooms are generated for real, which keeps the processor busy.
  workers: process.env.CI ? 2 : undefined,
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // Draws 3D models and panoramas without a graphics card.
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  },
  webServer: {
    command: `npm run start -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    // A dedicated server and data directory keep test projects out of real workspaces.
    reuseExistingServer: false,
    env: {
      VEYORA_DATA_DIR: path.join(os.tmpdir(), `veyora-e2e-${process.pid}`),
      // The tests describe their own pictures, and must not depend on a download.
      VEYORA_PICTURE_RECOGNITION: "off",
    },
    timeout: 120000,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 1024 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
