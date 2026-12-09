import {
  addDays,
  londonDayStartUtc,
  londonToday,
  resolveRange,
} from "../server/dates";
import { loadSalesRange } from "../server/salesRange";

export default async function handler(req, res) {
  if (req.method && req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "no-store");

  try {
    const query = req.query || {};
    const range = resolveRange(query, londonToday());
    if (range.error) return res.status(400).json({ error: range.error });
    const { from, to } = range;

    const result = await loadSalesRange({
      from,
      to,
      refresh: query.refresh,
      probe: query.probe,
    });
    if (query.probe) return res.status(200).json(result);

    const { channels } = result;
    if (channels.every((c) => c.error)) {
      return res.status(502).json({
        error: `Could not load any channel. ${channels[0].label}: ${channels[0].error}`,
        channels,
      });
    }

    res.status(200).json({
      from,
      to,
      since: londonDayStartUtc(from),
      until: londonDayStartUtc(addDays(to, 1)),
      channels,
    });
  } catch (error) {
    res.status(500).json({ error: error.message || "Unexpected server error" });
  }
}
