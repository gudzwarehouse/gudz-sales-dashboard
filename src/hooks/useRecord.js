import * as React from "react";
import { REQUEST_TIMEOUT_MS } from "../constants/dashboard";

const TIMEOUT = "timeout";

// The best sales day since the records began for one channel or supplier
// (`param` is "channel" or "supplier"). It doesn't depend on the range shown.
export function useRecord(param, key) {
  const [state, setState] = React.useState({ data: null, error: null });

  React.useEffect(() => {
    if (!key) return undefined;
    setState({ data: null, error: null });
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(TIMEOUT),
      REQUEST_TIMEOUT_MS,
    );
    fetch(`/api/records?${param}=${encodeURIComponent(key)}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await response.json().catch(() => {
          throw new Error(
            `The server returned an unexpected response (${response.status})`,
          );
        });
        if (!response.ok) throw new Error(body.error || response.statusText);
        return body;
      })
      .then((data) => setState({ data, error: null }))
      .catch((err) => {
        const superseded =
          controller.signal.aborted && controller.signal.reason !== TIMEOUT;
        if (superseded) return;
        setState({
          data: null,
          error:
            controller.signal.reason === TIMEOUT
              ? "The request took too long"
              : err.message,
        });
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [param, key]);

  return { ...state, loading: Boolean(key) && !state.data && !state.error };
}
