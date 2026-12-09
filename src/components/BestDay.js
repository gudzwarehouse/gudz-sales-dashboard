import * as React from "react";
import { BestKpi } from "./BestSellers";
import Notice from "./Notice";
import { count, todayIso } from "../utils/format";

// "2026-11-23" -> "Mon 23 Nov 2026". Noon UTC keeps the date the same in any
// time zone.
export const formatDay = (day) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

const placeholder = (state) => {
  if (state.loading) return "Loading...";
  if (state.error) return "Unavailable";
  return "No sales yet";
};

// The best sales day since the records began, from the useRecord hook, and
// the best selling SKU on that day. `describe(record)` is the line under the
// date. A day that is still being counted (today or the two before) says so.
const BestDay = ({ state, describe }) => {
  const { data, error } = state;
  if (data?.pending) {
    return (
      <Notice>
        The best sales day since {formatDay(data.from)} appears once its history
        has been loaded.
      </Notice>
    );
  }
  const record = data?.record;
  const status = record?.live
    ? record.day === todayIso()
      ? " · Today, still counting"
      : " · Still counting"
    : "";
  return (
    <>
      {error && <Notice error>Failed to load: {error}</Notice>}
      <div className="kpis kpis-best channel-best-kpis">
        <div className="card kpi-best">
          <div className="kpi-label">
            ★ Best sales day
            {data?.from && ` since ${formatDay(data.from)}`}
          </div>
          <div className="kpi-value kpi-text">
            {record ? formatDay(record.day) : placeholder(state)}
          </div>
          {record && (
            <div className="kpi-sub">
              {describe(record)}
              {status}
            </div>
          )}
        </div>
        <BestKpi
          label="Best selling SKU that day"
          item={record?.bestSku}
          detail={(item) =>
            `${count(item.quantity)} sold · ${count(item.orders)} orders`
          }
          status={state}
          best={record ? {} : null}
        />
      </div>
    </>
  );
};

export default BestDay;
