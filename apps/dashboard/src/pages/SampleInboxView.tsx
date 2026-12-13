import { type MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Copy, RotateCcw } from "lucide-react";
import { formatDemoEventHash, parseDemoEventHash, readDemoRoute } from "../lib/router";
import {
  countSampleStats,
  createInitialSampleInbox,
  filterSampleEvents,
  formatSamplePayload,
  SAMPLE_INGRESS_URL,
  SAMPLE_WORKSPACE_SLUG,
  simulateSampleReplay,
  type SampleDeliveryStatus,
  type SampleInboxFilter,
  type SampleInboxState,
  type SampleReplayOutcome,
  type SampleWebhookEvent
} from "../lib/sampleInbox";

type SampleInboxViewProps = {
  initialState?: SampleInboxState;
  onExitDemo?: () => void;
};

function statusLabel(status: SampleDeliveryStatus): string {
  if (status === "failed") return "Failed";
  if (status === "retried") return "Retried";
  return "Delivered";
}

function statusChipClass(status: SampleDeliveryStatus): string {
  if (status === "failed") return "chip failed";
  if (status === "retried") return "chip replay";
  return "chip live";
}

function relativeTime(ts: number, referenceNow: number): string {
  const delta = Math.max(0, Math.floor((referenceNow - ts) / 1000));
  if (delta < 5) return "just now";
  if (delta < 60) return `${delta}s ago`;
  if (delta < 3600) return `${Math.floor(delta / 60)}m ago`;
  if (delta < 86400) return `${Math.floor(delta / 3600)}h ago`;
  return `${Math.floor(delta / 86400)}d ago`;
}

function resolveInitialState(provided?: SampleInboxState): SampleInboxState {
  const base = provided ?? createInitialSampleInbox();
  if (typeof window === "undefined") return base;
  const hashEventId = parseDemoEventHash(window.location.hash);
  if (hashEventId && base.events.some((event) => event.id === hashEventId)) {
    return { ...base, selectedEventId: hashEventId };
  }
  return base;
}

export function SampleInboxView({ initialState, onExitDemo }: SampleInboxViewProps) {
  const [state, setState] = useState<SampleInboxState>(() => resolveInitialState(initialState));
  const [filter, setFilter] = useState<SampleInboxFilter>("all");
  const [query, setQuery] = useState("");
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [timeZoneMode, setTimeZoneMode] = useState<"local" | "utc">("local");
  const [replayOutcome, setReplayOutcome] = useState<SampleReplayOutcome>("delivered");
  const [toast, setToast] = useState<string | null>(null);
  const [referenceNow, setReferenceNow] = useState<number>(() => Date.now());

  const workspaceRef = useRef<HTMLElement>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const stats = useMemo(() => countSampleStats(state.events), [state.events]);
  const filteredEvents = useMemo(
    () => filterSampleEvents(state.events, { filter, query }),
    [state.events, filter, query]
  );

  const selectedEvent: SampleWebhookEvent | null = useMemo(
    () => filteredEvents.find((event) => event.id === state.selectedEventId) ?? filteredEvents[0] ?? null,
    [state.selectedEventId, filteredEvents]
  );

  const selectedEventIndex = useMemo(
    () => (selectedEvent ? filteredEvents.findIndex((event) => event.id === selectedEvent.id) : -1),
    [filteredEvents, selectedEvent]
  );

  const prettyPayload = useMemo(
    () => (selectedEvent ? formatSamplePayload(selectedEvent.payload) : ""),
    [selectedEvent]
  );

  const eventDateTimeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, {
        dateStyle: "short",
        timeStyle: "medium",
        ...(timeZoneMode === "utc" ? { timeZone: "UTC" } : {})
      }),
    [timeZoneMode]
  );

  function formatTimestamp(ts: number): string {
    return `${eventDateTimeFormatter.format(new Date(ts))}${timeZoneMode === "utc" ? " UTC" : ""}`;
  }

  function showToast(message: string) {
    setToast(message);
    if (typeof window === "undefined") return;
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2400);
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null && typeof window !== "undefined") {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    function followHash() {
      if (!readDemoRoute() || !window.location.hash.startsWith("#/events/")) return;
      const id = parseDemoEventHash(window.location.hash);
      const target = state.events.find((event) => event.id === id) ?? state.events[0];
      if (!target) return;
      // A direct link must reveal its event even when the current filter hides it.
      setFilter("all");
      setQuery("");
      setState((prev) => ({ ...prev, selectedEventId: target.id }));
      if (id !== target.id) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search + formatDemoEventHash(target.id));
      }
    }
    window.addEventListener("hashchange", followHash);
    return () => window.removeEventListener("hashchange", followHash);
  }, [state.events]);

  useEffect(() => {
    const hash = selectedEvent ? formatDemoEventHash(selectedEvent.id) : "";
    if (window.location.hash !== hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search + hash);
    }
  }, [selectedEvent?.id]);

  function selectEvent(eventId: string) {
    if (!filteredEvents.some((event) => event.id === eventId)) {
      setFilter("all");
      setQuery("");
    }
    setState((prev) => ({ ...prev, selectedEventId: eventId }));
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied`);
    } catch {
      showToast("Copy failed. Select and copy the text manually.");
    }
  }

  function handleSimulateReplay(sourceId: string) {
    const now = Date.now();
    setReferenceNow(now);
    setState((prev) => simulateSampleReplay(prev, sourceId, { outcome: replayOutcome, now }));
    setFilter("all");
    setQuery("");
    showToast(
      replayOutcome === "delivered"
        ? "Simulated replay delivered locally (200 OK · no network send)"
        : "Simulated replay failed locally (503 · no network send)"
    );
  }

  function handleResetDemo() {
    const now = Date.now();
    setReferenceNow(now);
    const fresh = createInitialSampleInbox(now);
    setState(fresh);
    setFilter("all");
    setQuery("");
    setDensity("comfortable");
    setTimeZoneMode("local");
    setReplayOutcome("delivered");
    showToast("Sample inbox reset to initial fixtures");
  }

  function handleExitClick(event: MouseEvent<HTMLAnchorElement>) {
    if (!onExitDemo) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    onExitDemo();
  }

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (event.key === "/" && !isTyping) {
        event.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (isTyping) return;
      if (event.key.toLowerCase() === "j" && filteredEvents.length > 0) {
        event.preventDefault();
        const nextIndex = Math.min(filteredEvents.length - 1, Math.max(0, selectedEventIndex + 1));
        selectEvent(filteredEvents[nextIndex].id);
      } else if (event.key.toLowerCase() === "k" && filteredEvents.length > 0) {
        event.preventDefault();
        const prevIndex = Math.max(0, selectedEventIndex <= 0 ? 0 : selectedEventIndex - 1);
        selectEvent(filteredEvents[prevIndex].id);
      } else if (event.key.toLowerCase() === "r" && selectedEvent) {
        event.preventDefault();
        handleSimulateReplay(selectedEvent.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filteredEvents, selectedEvent, selectedEventIndex, replayOutcome, filter]);

  const failedAttemptsCount = selectedEvent
    ? selectedEvent.attempts.filter((attempt) => !attempt.success).length
    : 0;
  const hasActiveFilters = filter !== "all" || query.trim() !== "" || density === "compact" || timeZoneMode === "utc";

  return (
    <main className="layout">
      <a
        className="skip-link"
        href="#main-workspace"
        onClick={(event) => {
          if (!workspaceRef.current) return;
          event.preventDefault();
          workspaceRef.current.focus({ preventScroll: true });
          workspaceRef.current.scrollIntoView();
        }}
      >
        Skip to sample inbox
      </a>

      <section className="workspace-toolbar reveal-1">
        <div className="workspace-toolbar-main compact demo-toolbar-main">
          <div className="top-navbar-brand">
            <p className="eyebrow">Local Demo</p>
            <strong>Payetonhook</strong>
          </div>

          <div className="toolbar-group toolbar-group-project">
            <span className="demo-status-badge" role="status">
              <span className="demo-status-dot" aria-hidden="true" />
              Local Demo · Offline
            </span>
          </div>

          <div className="nav-tabs demo-nav-tabs" role="tablist" aria-label="Filter sample inbox">
            <button
              className={`nav-tab ${filter === "all" ? "active" : ""}`}
              onClick={() => setFilter("all")}
              type="button"
              role="tab"
              aria-selected={filter === "all"}
            >
              All ({stats.total})
            </button>
            <button
              className={`nav-tab ${filter === "failed" ? "active" : ""}`}
              onClick={() => setFilter("failed")}
              type="button"
              role="tab"
              aria-selected={filter === "failed"}
            >
              Failed ({stats.failed})
            </button>
            <button
              className={`nav-tab ${filter === "delivered" ? "active" : ""}`}
              onClick={() => setFilter("delivered")}
              type="button"
              role="tab"
              aria-selected={filter === "delivered"}
            >
              Delivered ({stats.delivered + stats.retried})
            </button>
            <button
              className={`nav-tab ${filter === "replays" ? "active" : ""}`}
              onClick={() => setFilter("replays")}
              type="button"
              role="tab"
              aria-selected={filter === "replays"}
            >
              Replays ({stats.replays})
            </button>
          </div>

          <div className="toolbar-group toolbar-group-end compact">
            <button
              className="ghost-btn ghost-btn-small"
              onClick={handleResetDemo}
              type="button"
            >
              <RotateCcw size={14} aria-hidden="true" />
              Reset demo
            </button>
            <a
              className="ghost-btn ghost-btn-small"
              href="/"
              onClick={handleExitClick}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              Exit demo
            </a>
          </div>
        </div>

        <div className="workspace-toolbar-note">
          <span className="muted">
            Offline sample inbox. No credentials, no network sends, no production data. Shortcuts: `/`, `J/K`, `R` to simulate replay.
          </span>
        </div>
      </section>

      <section className="project-summary demo-banner reveal-2 compact" aria-label="Local demo status">
        <div className="project-summary-main compact">
          <div className="project-summary-head compact">
            <div className="project-name-block compact">
              <div className="project-title-row">
                <strong>Sample Webhook Inbox</strong>
                <span className="chip demo">Simulated State</span>
              </div>
              <p className="demo-banner-copy">
                Inspect sample webhooks and run simulated replays entirely inside browser memory. No outbound HTTP requests or sign-in required.
              </p>
              <div className="project-meta-pills compact">
                <span className="project-pill">Workspace <code>{SAMPLE_WORKSPACE_SLUG}</code></span>
                <span className="project-pill">Network <strong>Disabled (0 sends)</strong></span>
                <span className="project-pill">Credentials <strong>None</strong></span>
                <span className="project-pill">Simulated replays <strong>{state.replayCounter}</strong></span>
              </div>
            </div>

            <div className="demo-ingress-stack">
              <div className="project-ingress-row compact">
                <span className="project-ingress-label">Sample URL</span>
                <code className="endpoint-url" title={SAMPLE_INGRESS_URL}>{SAMPLE_INGRESS_URL}</code>
                <button
                  className="ghost-btn icon-btn icon-action"
                  onClick={() => copyText(SAMPLE_INGRESS_URL, "Sample URL")}
                  title="Copy synthetic sample URL"
                  aria-label="Copy synthetic sample URL"
                  type="button"
                >
                  <Copy aria-hidden="true" />
                </button>
              </div>
              <small className="demo-ingress-hint">
                Synthetic RFC 2606 `.invalid` address — display only, never sends traffic.
              </small>
            </div>
          </div>
        </div>
      </section>

      <div className="view-toolbar reveal-3">
        <div className="view-toolbar-main">
          <label className="field-label field-label-search">
            <span>Search sample inbox</span>
            <input
              ref={searchInputRef}
              className="search-input"
              placeholder="Event id, type, endpoint, or payload"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search sample events"
              name="sample-event-search"
              autoComplete="off"
            />
          </label>
        </div>

        <div className="view-toolbar-actions">
          <label className="toggle toggle-pill">
            <input
              className="toggle-input"
              type="checkbox"
              checked={density === "compact"}
              onChange={(event) => setDensity(event.target.checked ? "compact" : "comfortable")}
            />
            <span>Compact density</span>
          </label>
          <label className="field-label field-label-inline">
            <span>TZ</span>
            <select
              className="window-select"
              value={timeZoneMode}
              onChange={(event) => setTimeZoneMode(event.target.value as "local" | "utc")}
              aria-label="Timezone mode"
            >
              <option value="local">Local</option>
              <option value="utc">UTC</option>
            </select>
          </label>
        </div>

        <div className="filter-meta">
          <p className="keyboard-hint">
            {filteredEvents.length} of {state.events.length} sample events
          </p>
          {hasActiveFilters ? (
            <button
              className="ghost-btn"
              onClick={() => {
                setFilter("all");
                setQuery("");
                setDensity("comfortable");
                setTimeZoneMode("local");
              }}
              type="button"
            >
              Reset filters
            </button>
          ) : null}
        </div>
      </div>

      <section className="triage-layout" id="main-workspace" ref={workspaceRef} tabIndex={-1}>
        <aside className="events-panel reveal-4">
          <div className="panel-header">
            <div>
              <h2>Sample Inbox</h2>
              <p className="panel-subtitle">Synthetic deliveries stored in browser memory.</p>
            </div>
            <span className="stream-count-chip">{filteredEvents.length} visible</span>
          </div>

          {state.lastReplayNotice ? (
            <div className="stream-highlight demo-replay-highlight compact" aria-live="polite">
              <div>
                <p>Latest simulated replay</p>
                <strong>{state.lastReplayNotice.replayEventId}</strong>
              </div>
              <small>
                of {state.lastReplayNotice.sourceEventId} · {state.lastReplayNotice.outcome === "delivered" ? "200 OK" : "503 fail"} · local only
              </small>
            </div>
          ) : null}

          <ul className={`event-list ${density}`}>
            {filteredEvents.length === 0 ? (
              <li>
                <div className="empty-state subtle">
                  <h3>No matching sample events</h3>
                  <p className="muted">Reset the filter or search query to inspect the full sample inbox.</p>
                </div>
              </li>
            ) : (
              filteredEvents.map((event) => (
                <li key={event.id}>
                  <button
                    className={`event-item ${density} ${selectedEvent?.id === event.id ? "active" : ""}`}
                    onClick={() => selectEvent(event.id)}
                    type="button"
                    title={event.id}
                  >
                    <div className="event-title-row">
                      <strong className="event-id">{event.id}</strong>
                      <div className="event-badges">
                        {event.replay ? (
                          <span className="chip replay">Simulated replay</span>
                        ) : (
                          <span className="chip">Sample</span>
                        )}
                        <span className={statusChipClass(event.status)}>{statusLabel(event.status)}</span>
                        <span className="chip">{event.method}</span>
                      </div>
                    </div>
                    <div className="event-meta-row">
                      <span className="event-slug">{event.eventType}</span>
                      <span className="event-time" title={formatTimestamp(event.receivedAt)}>
                        {relativeTime(event.receivedAt, referenceNow)}
                      </span>
                      <span className="event-endpoint" title={`/in/${event.endpointPath}`}>
                        /in/{event.endpointPath}
                      </span>
                    </div>
                  </button>
                </li>
              ))
            )}
          </ul>

          <div className="event-list-footer">
            <span className="muted" style={{ fontSize: "0.78rem" }}>
              End of sample inbox · local state only
            </span>
          </div>
        </aside>

        <section className="detail-panel reveal-5">
          <div className="panel-header demo-detail-header">
            <div>
              <h2>Sample Event Inspector</h2>
              <p className="panel-subtitle">Inspect headers, payload, attempts, and simulate replay locally.</p>
            </div>
            {selectedEvent ? (
              <div className="demo-replay-controls">
                <select
                  className="demo-outcome-select"
                  value={replayOutcome}
                  onChange={(event) => setReplayOutcome(event.target.value as SampleReplayOutcome)}
                  aria-label="Simulated replay outcome"
                >
                  <option value="delivered">200 OK (Delivered)</option>
                  <option value="failed">503 (Simulated failure)</option>
                </select>
                <button
                  className="primary-btn"
                  onClick={() => handleSimulateReplay(selectedEvent.id)}
                  type="button"
                >
                  Simulate replay
                </button>
              </div>
            ) : null}
          </div>

          {selectedEvent ? (
            <>
              {selectedEvent.replay && selectedEvent.replayOfEventId ? (
                <div className="demo-replay-callout" role="status">
                  <span>
                    Simulated replay of{" "}
                    <button
                      className="inline-copy inline-copy-code"
                      onClick={() => selectEvent(selectedEvent.replayOfEventId!)}
                      type="button"
                    >
                      {selectedEvent.replayOfEventId}
                    </button>
                    {" · "}No outbound HTTP request was sent.
                  </span>
                </div>
              ) : null}

              <div className="detail-hero">
                <div className="detail-id-row">
                  <span>Selected sample event</span>
                  <button
                    className="inline-copy"
                    onClick={() => copyText(selectedEvent.id, "Event ID")}
                    title="Copy sample event ID"
                    type="button"
                  >
                    {selectedEvent.id}
                  </button>
                </div>
                <div className="detail-chip-row">
                  <span className={`chip ${selectedEvent.replay ? "replay" : "demo"}`}>
                    {selectedEvent.replay ? "Simulated replay" : "Sample fixture"}
                  </span>
                  <span className={statusChipClass(selectedEvent.status)}>{statusLabel(selectedEvent.status)}</span>
                  <span className="chip">{selectedEvent.method}</span>
                  <span className="detail-chip subtle">{formatTimestamp(selectedEvent.receivedAt)}</span>
                </div>
                <p className="demo-event-summary">{selectedEvent.summary}</p>
              </div>

              <div className="detail-meta">
                <p className="detail-meta-card">
                  <span>Event Type</span>
                  <strong>{selectedEvent.eventType}</strong>
                </p>
                <p className="detail-meta-card detail-meta-card-wide">
                  <span>Endpoint</span>
                  <strong>/in/{selectedEvent.endpointPath}</strong>
                </p>
                <p className="detail-meta-card">
                  <span>Source</span>
                  <strong>{selectedEvent.source}</strong>
                </p>
                <p className="detail-meta-card">
                  <span>Delivery State</span>
                  <strong>
                    {selectedEvent.status === "failed"
                      ? "Dead-lettered (failed)"
                      : selectedEvent.status === "retried"
                        ? "Recovered on retry"
                        : selectedEvent.replay
                          ? "Delivered (simulated)"
                          : "Delivered"}
                  </strong>
                </p>
              </div>

              <section className="detail-section">
                <div className="detail-section-head">
                  <h3>Sample Headers</h3>
                  <span className="detail-chip subtle">Synthetic · no secrets</span>
                </div>
                <ul className="demo-headers-list">
                  {Object.entries(selectedEvent.headers).map(([headerKey, headerValue]) => (
                    <li key={headerKey}>
                      <strong>{headerKey}</strong>
                      <code>{headerValue}</code>
                    </li>
                  ))}
                </ul>
              </section>

              {selectedEvent.method === "GET" ? (
                <section className="detail-section">
                  <div className="detail-section-head">
                    <h3>URL Params</h3>
                  </div>
                  <ul className="attempt-list">
                    {Object.keys(selectedEvent.queryParams).length > 0 ? (
                      Object.entries(selectedEvent.queryParams).map(([paramKey, paramValue]) => (
                        <li key={paramKey}>
                          <span className="attempt-dot ok" />
                          <strong>{paramKey}</strong>
                          <span style={{ gridColumn: "3 / -1" }}>
                            {Array.isArray(paramValue) ? paramValue.join(", ") : paramValue}
                          </span>
                        </li>
                      ))
                    ) : (
                      <li>
                        <span className="attempt-dot" />
                        <strong>–</strong>
                        <span style={{ gridColumn: "3 / -1" }}>No URL params.</span>
                      </li>
                    )}
                  </ul>
                </section>
              ) : (
                <section className="detail-section">
                  <div className="detail-section-head">
                    <h3>Payload</h3>
                    <button
                      className="ghost-btn ghost-btn-small"
                      onClick={() => copyText(prettyPayload, "Payload JSON")}
                      type="button"
                    >
                      <Copy size={13} aria-hidden="true" />
                      Copy JSON
                    </button>
                  </div>
                  <pre className="payload-box">{prettyPayload || "{}"}</pre>
                </section>
              )}

              <section className="detail-section">
                <div className="detail-section-head">
                  <h3>Delivery Attempts</h3>
                  {failedAttemptsCount > 0 ? (
                    <span className="section-status danger">
                      {failedAttemptsCount} failed · ready to simulate replay
                    </span>
                  ) : null}
                </div>
                <ul className="attempt-list">
                  {selectedEvent.attempts.map((attempt) => (
                    <li key={attempt.id}>
                      <span className={`attempt-dot ${attempt.success ? "ok" : "ko"}`} />
                      <strong>#{attempt.attemptNo}</strong>
                      <span>
                        {attempt.success ? "Delivered" : "Failed"}
                        {attempt.simulated ? " (local)" : ""}
                      </span>
                      <span style={{ fontVariantNumeric: "tabular-nums" }}>
                        {attempt.statusCode ?? "timeout"} · {attempt.durationMs}ms
                      </span>
                      <small>
                        {[attempt.errorMessage, attempt.targetUrl].filter(Boolean).join(" · ")}
                      </small>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ) : (
            <div className="empty-state">
              <h3>Nothing selected</h3>
              <p className="muted">
                Choose a sample webhook on the left to inspect its headers, payload, and delivery attempts.
              </p>
            </div>
          )}
        </section>
      </section>

      {toast ? <div className="toast" role="status" aria-live="polite">{toast}</div> : null}
    </main>
  );
}
