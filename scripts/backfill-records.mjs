// Works out every channel's and supplier's best sales day since RECORDS_FROM
// (src/server/records.js), with that day's orders, revenue and best selling
// SKU, and stores them in the cache. The channel and supplier pages then only
// compare the stored record with the days still being counted (today and the
// two before). Run it by hand:
//
//   npm run backfill-records              fill in any days not yet stored
//   npm run backfill-records -- --reset   remove the records and start again
//   npm run backfill-records -- --local   use .env.development / .sales-cache
//
// It uses the credentials and cache in .env, so with the Upstash variables
// set it fills the live site's cache. It goes 5 days at a time and saves after
// each step, so a stopped run carries on where it left off. After it has run
// once, the site keeps the records up to date itself.
import { registerHooks } from "node:module";
import dotenv from "dotenv";

const args = process.argv.slice(2);
const local = args.includes("--local");
const reset = args.includes("--reset");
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

const { backfillRecords, readStoredRecords, RECORDS_FROM } =
  await import("../src/server/records.js");

const cache = process.env.GATSBY_UPSTASH_REDIS_REST_URL
  ? "Upstash"
  : ".sales-cache/";
console.log(
  `${reset ? "Working out again" : "Filling in"} the best sales days since ${RECORDS_FROM} (cache: ${cache})`,
);

const ATTEMPTS = 3;
const started = Date.now();
for (let attempt = 1; ; attempt += 1) {
  try {
    await backfillRecords({
      // Only the first attempt starts again; a retry carries on.
      reset: reset && attempt === 1,
      onStep: ({ from, to, until }) => {
        const minutes = ((Date.now() - started) / 60000).toFixed(1);
        console.log(`${from} to ${to} done (up to ${until}) · ${minutes} min`);
      },
    });
    break;
  } catch (error) {
    console.error(`Failed: ${error.message}`);
    if (attempt === ATTEMPTS) process.exit(1);
    console.error("Trying again from where it stopped...");
  }
}

const { meta, channels, suppliers } = await readStoredRecords();
console.log(`\nRecords are ready, from ${meta.from} to ${meta.upTo}.`);
const row = (name, record, figures) =>
  record
    ? `${name}: ${record.day} · ${figures(record)} · ${record.bestSku?.name || "no SKU"}`
    : `${name}: no sales`;
console.log("\nChannels");
for (const [key, record] of Object.entries(channels)) {
  console.log(
    row(
      key,
      record,
      (r) => `${r.orderCount} orders · ${r.revenue} ${r.currency}`,
    ),
  );
}
console.log("\nSuppliers");
for (const record of Object.values(suppliers)) {
  if (record)
    console.log(
      row(
        record.name,
        record,
        (r) => `${r.orderCount} orders · ${r.units} units`,
      ),
    );
}
