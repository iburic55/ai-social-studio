/** CLI: create the GymBeam demo project in the local data directory.  npm run seed:demo */
import { createLocalContext } from "../src/lib/context";
import { seedGymBeamDemo } from "../src/lib/demo/seed";
import { serverEnv } from "../src/lib/util/env";

async function main() {
  const env = serverEnv();
  if (env.dataBackend !== "local") throw new Error("seed:demo radi s DATA_BACKEND=local. Za Supabase koristi gumb „Učitaj GymBeam demo” u aplikaciji.");
  const ctx = createLocalContext(env.dataDir);
  const t = Date.now();
  const r = await seedGymBeamDemo(ctx);
  console.log(`Demo kampanja: ${r.campaignId} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  r.warnings.forEach((w) => console.log(`  ⚠ ${w}`));
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
