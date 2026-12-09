export function summarize(channels) {
  const loaded = channels.filter((channel) => !channel.error);
  const revenueByCurrency = {};
  loaded.forEach((channel) => {
    revenueByCurrency[channel.currency] =
      (revenueByCurrency[channel.currency] ?? 0) + channel.revenue;
  });
  return {
    totalOrders: loaded.reduce((sum, channel) => sum + channel.orderCount, 0),
    revenueByCurrency,
    failed: channels.filter((channel) => channel.error),
  };
}

// The best sales day is the one with the most orders; on a tie, the higher
// revenue, then the earlier day. Each day is { day, orderCount, revenue }.
// Returns null when no day had an order.
export function pickBestDay(days) {
  let best = null;
  for (const entry of days) {
    if (!entry || !entry.orderCount) continue;
    const better =
      !best ||
      entry.orderCount > best.orderCount ||
      (entry.orderCount === best.orderCount &&
        ((entry.revenue || 0) > (best.revenue || 0) ||
          ((entry.revenue || 0) === (best.revenue || 0) &&
            entry.day < best.day)));
    if (better) best = entry;
  }
  return best;
}
