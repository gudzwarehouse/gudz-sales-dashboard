import * as React from "react";
import "../styles/dashboard.css";
import logo from "../images/gudz-logo.webp";
import DatePicker from "../components/DatePicker";
import Header from "../components/Header";
import Notice from "../components/Notice";
import RangeForm from "../components/RangeForm";
import SalesReport from "../components/SalesReport";
import SectionHead from "../components/SectionHead";
import SkeletonGrid from "../components/SkeletonGrid";
import { RANGES } from "../constants/dashboard";
import { useSales } from "../hooks/useSales";
import { eachDay } from "../server/dates";

// Today's figures are loaded again every two minutes while the page is open.
const TODAY_REFRESH_MS = 2 * 60 * 1000;

const buildQuery = (range, custom, date) => {
  if (range === "date") return date ? `from=${date}&to=${date}` : null;
  if (range !== "custom") return `range=${range}`;
  return custom ? `from=${custom.from}&to=${custom.to}` : null;
};

const IndexPage = () => {
  const [range, setRange] = React.useState("today");
  const [custom, setCustom] = React.useState(null);
  const [date, setDate] = React.useState("");
  const query = buildQuery(range, custom, date);
  const { data, error, loading, refreshing, retry, updatedAt } = useSales(
    query,
    { autoRefreshMs: range === "today" ? TODAY_REFRESH_MS : undefined },
  );

  return (
    <main className="dash">
      <Header range={range} onChange={setRange} />
      {range === "date" && <DatePicker value={date} onPick={setDate} />}
      {range === "custom" && <RangeForm onApply={setCustom} />}
      <SectionHead
        title={RANGES[range].title}
        from={data?.from}
        to={data?.to}
        updatedAt={updatedAt}
        onRefresh={range === "today" ? retry : undefined}
        refreshing={refreshing}
      />

      {error && (
        <Notice error onRetry={retry}>
          Failed to load: {error}
        </Notice>
      )}
      {range === "date" && !date && (
        <Notice>Click a date in the calendar to see that day's sales.</Notice>
      )}
      {range === "custom" && !custom && (
        <Notice>Pick a start and end date, then press Apply.</Notice>
      )}
      {loading && <SkeletonGrid />}
      {data && (
        <SalesReport
          channels={data.channels}
          days={eachDay(data.from, data.to).length}
          query={query}
          onRetry={retry}
        />
      )}
    </main>
  );
};

export default IndexPage;

export const Head = () => (
  <>
    <title>Gudz Sales Dashboard</title>
    <link rel="icon" href={logo} type="image/webp" />
  </>
);
