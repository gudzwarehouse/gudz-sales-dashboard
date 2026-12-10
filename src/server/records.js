import {
  CACHE_MIN_AGE_DAYS,
  clearRecords,
  loadRecords,
  saveRecords,
} from "./cache";
import { TILE_KEYS } from "./channels";
import { readCredentials } from "./credentials";
import { addDays, londonToday } from "./dates";
import { loadSalesRange } from "./salesRange";
import { buildBestSellers } from "./supplierSales";
import { pickBestDay } from "../utils/sales";

// Each channel's and supplier's best sales day (most orders) since this day.
export const RECORDS_FROM = "2026-01-01";

// Days are worked out a few at a time, so each step finishes within the
// host's function time limit.
export const RECORD_STEP_DAYS = 5;

// The days still live (today and the two before, which are not cached yet)
// are checked again once this old: today often, the two before less so.
const LIVE_TTL_MS = 2 * 60 * 1000;
const RECENT_TTL_MS = 30 * 60 * 1000;

const META = "meta";
const LIVE_TODAY = "live-today";
const LIVE_RECENT = "live-recent";
const channelField = (key) => `channel:${key}`;
const supplierField = (key) => `supplier:${key}`;

// The best day of each channel and supplier within a range:
// { channels: { [key]: record }, suppliers: { [key]: record } }. A channel
// that fails to load throws, so a range is never counted with one missing.
export async function rangeRecords(from, to) {
  const cacheableUpTo = addDays(londonToday(), -CACHE_MIN_AGE_DAYS);
  const [{ channels: tiles }, best] = await Promise.all([
    loadSalesRange({ from, to }),
    buildBestSellers(TILE_KEYS, readCredentials(), { from, to }, cacheableUpTo),
  ]);
  const failed =
    tiles.find((tile) => tile.error) ||
    TILE_KEYS.map((key) => ({ key, ...best.channels[key] })).find(
      (channel) => channel.error,
    );
  if (failed) throw new Error(`${failed.label || failed.key}: ${failed.error}`);

  const channels = {};
  for (const tile of tiles) {
    if (!tile.bestDay) continue;
    channels[tile.key] = {
      ...tile.bestDay,
      currency: tile.currency,
      bestSku: best.channels[tile.key]?.days?.[tile.bestDay.day] || null,
    };
  }
  const suppliers = {};
  for (const supplier of best.suppliers) {
    if (supplier.bestDay) {
      suppliers[supplier.key] = { ...supplier.bestDay, name: supplier.name };
    }
  }
  return { channels, suppliers };
}

// Ties go to the higher revenue (channels only), then the earlier day.
const better = (current, candidate) =>
  pickBestDay([current, candidate]) || current || null;

// Folds a range's best days into the stored records and returns the fields
// that changed.
function foldInto(stored, { channels, suppliers }) {
  const changed = {};
  const fold = (field, candidate) => {
    const winner = better(stored[field], candidate);
    if (winner && winner !== stored[field]) changed[field] = winner;
  };
  for (const [key, record] of Object.entries(channels)) {
    fold(channelField(key), record);
  }
  for (const [key, record] of Object.entries(suppliers)) {
    fold(supplierField(key), record);
  }
  return changed;
}

// Works out the records from RECORDS_FROM up to the last cacheable day, a
// step at a time, saving after each step so a stopped run carries on where it
// left off. Used by scripts/backfill-records.mjs.
// With `reset`, the stored records are removed first and worked out again from
// RECORDS_FROM; the pages show none until the run ends.
export async function backfillRecords({
  onStep = () => {},
  reset = false,
} = {}) {
  if (reset) await clearRecords();
  const cacheableUpTo = addDays(londonToday(), -CACHE_MIN_AGE_DAYS);
  const [meta] = Object.values(await loadRecords([META]));
  let next = meta?.from === RECORDS_FROM ? addDays(meta.upTo, 1) : RECORDS_FROM;
  while (next <= cacheableUpTo) {
    const to = [addDays(next, RECORD_STEP_DAYS - 1), cacheableUpTo].sort()[0];
    await advance(next, to);
    onStep({ from: next, to, until: cacheableUpTo });
    next = addDays(to, 1);
  }
  // The pages only use the records once the whole history is in, so a visit
  // during the run never folds days in alongside it.
  const { meta: done } = await readStored();
  if (done && !done.ready)
    await saveRecords({ [META]: { ...done, ready: true } });
}

async function readStored() {
  const all = await loadRecords([META, LIVE_TODAY, LIVE_RECENT]);
  return { meta: all[META], live: all };
}

// Reads every stored channel and supplier record. Fields are named, so the
// keys are read from the meta entry, which lists them.
async function readAllRecords(meta) {
  const fields = [
    ...(meta.channels || []).map(channelField),
    ...(meta.suppliers || []).map(supplierField),
  ];
  return loadRecords(fields);
}

// Folds the days from..to into the stored records and moves `upTo` on.
async function advance(from, to) {
  const { meta } = await readStored();
  const base =
    meta?.from === RECORDS_FROM
      ? meta
      : {
          from: RECORDS_FROM,
          upTo: addDays(RECORDS_FROM, -1),
          channels: [],
          suppliers: [],
        };
  const stored = await readAllRecords(base);
  const candidates = await rangeRecords(from, to);
  const changed = foldInto(stored, candidates);
  changed[META] = {
    ...base,
    from: RECORDS_FROM,
    upTo: to,
    channels: [
      ...new Set([...base.channels, ...Object.keys(candidates.channels)]),
    ],
    suppliers: [
      ...new Set([...base.suppliers, ...Object.keys(candidates.suppliers)]),
    ],
  };
  await saveRecords(changed);
}

// The records for the pages: { from, channels, suppliers } where each record
// is { day, orderCount, ..., bestSku, live }, `live` being true when the day
// is today or one of the two before (still being counted). Returns
// { pending: true } until the history has been worked out once.
export async function getRecords() {
  const today = londonToday();
  const cacheableUpTo = addDays(today, -CACHE_MIN_AGE_DAYS);
  let { meta, live } = await readStored();
  if (meta?.from !== RECORDS_FROM || !meta.ready) {
    return { pending: true, from: RECORDS_FROM };
  }

  // Days that have become cacheable since the last visit are folded in, a
  // step at a time; a long gap is closed over several visits.
  if (meta.upTo < cacheableUpTo) {
    const from = addDays(meta.upTo, 1);
    const to = [addDays(from, RECORD_STEP_DAYS - 1), cacheableUpTo].sort()[0];
    await advance(from, to);
    ({ meta } = await readStored());
  }
  const stored = await readAllRecords(meta);

  // The days after the stored ones are still live, so they are checked again
  // now and then and never stored for good: today every couple of minutes,
  // the days before it less often, as they change less. Only once caught up,
  // so the live ranges stay short.
  const caughtUp = meta.upTo >= cacheableUpTo;
  const yesterday = addDays(today, -1);
  const ranges = caughtUp
    ? [
        {
          field: LIVE_RECENT,
          from: addDays(meta.upTo, 1),
          to: yesterday,
          ttl: RECENT_TTL_MS,
        },
        { field: LIVE_TODAY, from: today, to: today, ttl: LIVE_TTL_MS },
      ].filter((range) => range.from <= range.to)
    : [];
  const liveParts = await Promise.all(
    ranges.map(async ({ field, from, to, ttl }) => {
      const saved = live[field];
      if (
        saved &&
        saved.from === from &&
        saved.to === to &&
        Date.now() - saved.at < ttl
      ) {
        return saved;
      }
      const part = {
        at: Date.now(),
        from,
        to,
        ...(await rangeRecords(from, to)),
      };
      await saveRecords({ [field]: part });
      return part;
    }),
  );

  const combine = (keys, field, kind) => {
    const candidates = liveParts.map((part) => part[kind]);
    const allKeys = new Set([...keys, ...candidates.flatMap(Object.keys)]);
    return Object.fromEntries(
      [...allKeys].map((key) => {
        const saved = stored[field(key)];
        const winner = pickBestDay([saved, ...candidates.map((c) => c[key])]);
        return [key, winner && { ...winner, live: winner !== saved }];
      }),
    );
  };
  return {
    from: RECORDS_FROM,
    upTo: meta.upTo,
    channels: combine(meta.channels, channelField, "channels"),
    suppliers: combine(meta.suppliers, supplierField, "suppliers"),
  };
}

// The stored records as they are, without checking the live days:
// { meta, channels: { [key]: record }, suppliers: { [key]: record } }.
export async function readStoredRecords() {
  const { meta } = await readStored();
  if (!meta) return { meta: null, channels: {}, suppliers: {} };
  const all = await readAllRecords(meta);
  const pick = (keys, field) =>
    Object.fromEntries(keys.map((key) => [key, all[field(key)] || null]));
  return {
    meta,
    channels: pick(meta.channels, channelField),
    suppliers: pick(meta.suppliers, supplierField),
  };
}
