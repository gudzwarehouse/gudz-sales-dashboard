import { ALL_CHANNELS } from "./channels";
import {
  CACHE_MIN_AGE_DAYS,
  isChannelEntry,
  loadDayCache,
  saveDayCache,
} from "./cache";
import { addDays, eachDay, londonToday } from "./dates";
import { readCredentials } from "./credentials";
import { buildChannels, fetchDays, findConfigErrors } from "./sales";

function findNeededDays({ wanted, cache, cacheableUpTo, refresh }) {
  const needed = {};
  for (const channel of ALL_CHANNELS) {
    needed[channel.key] = wanted.filter(
      (day) =>
        refresh ||
        day > cacheableUpTo ||
        !isChannelEntry(channel, cache[day]?.[channel.key]),
    );
  }
  return needed;
}

// The per-channel sales tiles for a range, from the day cache where it can
// and fetched otherwise. With `probe`, returns only { missing }: the days that
// still need fetching, without fetching anything.
export async function loadSalesRange({ from, to, refresh, probe }) {
  const { accounts, helm, mirakl } = readCredentials();
  const errors = findConfigErrors(accounts, mirakl, helm);

  const cache = await loadDayCache();
  const cacheableUpTo = addDays(londonToday(), -CACHE_MIN_AGE_DAYS);
  const wanted = eachDay(from, to);
  const needed = findNeededDays({ wanted, cache, cacheableUpTo, refresh });
  if (probe) {
    return { missing: [...new Set(Object.values(needed).flat())].sort() };
  }
  const keys = new Set(
    ALL_CHANNELS.map((c) => c.key).filter(
      (key) => needed[key].length && !errors[key],
    ),
  );

  const fresh = {};
  if (keys.size) {
    const neededDays = [...keys].flatMap((key) => needed[key]).sort();
    const fetched = await fetchDays(
      neededDays[0],
      neededDays[neededDays.length - 1],
      { accounts, helm, mirakl, keys },
    );
    Object.assign(errors, fetched.errors);

    let cacheChanged = false;
    for (const key of keys) {
      if (errors[key]) continue;
      for (const [day, entries] of Object.entries(fetched.days)) {
        (fresh[day] ||= {})[key] = entries[key];
        if (day <= cacheableUpTo) {
          cache[day] = { ...cache[day], [key]: entries[key] };
          cacheChanged = true;
        }
      }
    }
    if (cacheChanged) await saveDayCache();
  }

  return { channels: buildChannels({ wanted, fresh, cache, errors }) };
}
