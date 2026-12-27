import {defineConfig} from "vitest/config";
// Tests assert against the demo fixture, so they opt in explicitly. The running
// application does not, and therefore starts with no seeded records.
export default defineConfig({test:{include:["tests/**/*.test.ts"],testTimeout:30000,env:{SEED_DEMO_DATA:"true"}}});
