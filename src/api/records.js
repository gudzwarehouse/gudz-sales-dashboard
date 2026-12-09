import { getRecords } from "../server/records";

// The best sales day since the records began, for one channel
// (?channel=amazon_uk) or supplier (?supplier=clf):
// { from, record } with record null when it had no sales, or
// { pending: true } until the history has been loaded once.
export default async function handler(req, res) {
  if (req.method && req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "no-store");

  try {
    const query = req.query || {};
    const channel = query.channel && String(query.channel);
    const supplier = query.supplier && String(query.supplier).toLowerCase();
    if (!channel === !supplier) {
      return res
        .status(400)
        .json({ error: "Give either a channel or a supplier" });
    }
    const records = await getRecords();
    if (records.pending) return res.status(200).json(records);
    const record = channel
      ? records.channels[channel]
      : records.suppliers[supplier];
    res.status(200).json({ from: records.from, record: record || null });
  } catch (error) {
    res.status(500).json({ error: error.message || "Unexpected server error" });
  }
}
