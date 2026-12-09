// Works out every channel's and supplier's best sales day since RECORDS_FROM
// (src/server/records.js) and stores them, so the channel and supplier pages
// can show them. Run once with `npm run backfill-records`; after that the
// site keeps the records up to date itself.
//
// It uses the credentials and cache in .env, so with the Upstash variables
// set it fills the live site's cache. A stopped run carries on where it left
// off. With --local it uses .sales-cache/ instead, for `gatsby develop`.
import { registerHooks } from "node:module";
import dotenv from "dotenv";

const local = process.argv.includes("--local");
dotenv.config({ path: local ? ".env.development" : ".env", quiet: true });
// The site's server code imports files without their ".js" extension
// (Gatsby's bundler adds it), so Node is told to try it.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith(".") && !/\.[cm]?js$/.test(specifier)) {
        return next(`${specifier}.js`, context);
      }
      throw error;
    }
  },
});

const { backfillRecords } = await import("../src/server/records.js");

const ATTEMPTS = 3;
const started = Date.now();
for (let attempt = 1; ; attempt += 1) {
  try {
    await backfillRecords({
      onStep: ({ from, to, until }) => {
        const minutes = ((Date.now() - started) / 60000).toFixed(1);
        console.log(`${from} to ${to} done (up to ${until}) · ${minutes} min`);
      },
    });
    console.log("Records are ready.");
    break;
  } catch (error) {
    console.error(`Failed: ${error.message}`);
    if (attempt === ATTEMPTS) process.exit(1);
    console.error("Trying again from where it stopped...");
  }
}
