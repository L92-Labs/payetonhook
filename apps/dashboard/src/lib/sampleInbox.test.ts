import { afterEach, describe, expect, it, vi } from "vitest";
import {
  countSampleStats,
  createInitialSampleInbox,
  filterSampleEvents,
  formatSamplePayload,
  SAMPLE_INGRESS_URL,
  simulateSampleReplay
} from "./sampleInbox";

const FIXED_NOW = Date.UTC(2026, 11, 13, 12, 0, 0);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sampleInbox fixtures and safety", () => {
  it("seeds synthetic webhook events with no credentials, network calls, or production data", () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("Network send forbidden in local /demo");
    });
    vi.stubGlobal("fetch", fetchSpy);

    const state = createInitialSampleInbox(FIXED_NOW);
    expect(state.events.length).toBeGreaterThanOrEqual(5);
    expect(state.selectedEventId).toBe(state.events[0].id);
    expect(state.replayCounter).toBe(0);
    expect(state.lastReplayNotice).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    const serialized = JSON.stringify({ SAMPLE_INGRESS_URL, events: state.events });
    expect(serialized).not.toContain("l92-labs.com");
    expect(serialized).not.toContain("gmail.com");
    expect(serialized).not.toContain("lucasruelle.fr");
    expect(serialized).not.toMatch(/\b(pk_|sk_|whsec_|Bearer )/i);
    expect(serialized).not.toMatch(/"authorization"/i);

    expect(SAMPLE_INGRESS_URL).toContain(".invalid/");
    for (const event of state.events) {
      for (const attempt of event.attempts) {
        expect(attempt.targetUrl).toContain(".invalid/");
      }
    }
  });

  it("includes delivered, retried, failed, POST JSON, and GET challenge examples", () => {
    const state = createInitialSampleInbox(FIXED_NOW);
    const statuses = new Set(state.events.map((event) => event.status));
    expect(statuses).toEqual(new Set(["delivered", "retried", "failed"]));

    const postEvents = state.events.filter((event) => event.method === "POST");
    const getEvents = state.events.filter((event) => event.method === "GET");
    expect(postEvents.length).toBeGreaterThan(0);
    expect(getEvents.length).toBeGreaterThan(0);
    expect(() => JSON.parse(postEvents[0].payload)).not.toThrow();
    expect(Object.keys(getEvents[0].queryParams).length).toBeGreaterThan(0);
  });
});

describe("filterSampleEvents", () => {
  it("filters by status bucket and search text", () => {
    const state = createInitialSampleInbox(FIXED_NOW);
    const failed = filterSampleEvents(state.events, { filter: "failed", query: "" });
    expect(failed.length).toBeGreaterThanOrEqual(2);
    expect(failed.every((event) => event.status === "failed")).toBe(true);

    const delivered = filterSampleEvents(state.events, { filter: "delivered", query: "" });
    expect(delivered.every((event) => event.status !== "failed")).toBe(true);

    const replaysBefore = filterSampleEvents(state.events, { filter: "replays", query: "" });
    expect(replaysBefore).toHaveLength(0);

    const searchMatches = filterSampleEvents(state.events, { filter: "all", query: "invoice.payment_failed" });
    expect(searchMatches.map((event) => event.id)).toEqual(["evt_sample_02"]);
  });
});

describe("simulateSampleReplay", () => {
  it("creates an in-memory delivered replay without network sends or mutating prior state", () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("Network send forbidden in local /demo");
    });
    vi.stubGlobal("fetch", fetchSpy);

    const initial = createInitialSampleInbox(FIXED_NOW);
    const failedEvent = initial.events.find((event) => event.status === "failed")!;
    const replayed = simulateSampleReplay(initial, failedEvent.id, {
      outcome: "delivered",
      now: FIXED_NOW + 5000
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(initial.events).toHaveLength(6);
    expect(replayed.events).toHaveLength(7);
    expect(replayed.replayCounter).toBe(1);
    expect(replayed.selectedEventId).toBe("evt_sample_replay_01");

    const newest = replayed.events[0];
    expect(newest.id).toBe("evt_sample_replay_01");
    expect(newest.replay).toBe(true);
    expect(newest.replayOfEventId).toBe(failedEvent.id);
    expect(newest.status).toBe("delivered");
    expect(newest.headers["x-demo-replay"]).toBe("true");
    expect(newest.headers["x-demo-replay-of"]).toBe(failedEvent.id);
    expect(newest.attempts).toHaveLength(1);
    expect(newest.attempts[0]).toMatchObject({
      attemptNo: 1,
      statusCode: 200,
      success: true,
      simulated: true
    });
    expect(replayed.lastReplayNotice).toEqual({
      replayEventId: "evt_sample_replay_01",
      sourceEventId: failedEvent.id,
      outcome: "delivered",
      simulatedAt: FIXED_NOW + 5000
    });
  });

  it("supports simulating a failed replay and sequential replay ids", () => {
    const initial = createInitialSampleInbox(FIXED_NOW);
    const first = simulateSampleReplay(initial, "evt_sample_01", { outcome: "delivered", now: FIXED_NOW + 1000 });
    const second = simulateSampleReplay(first, "evt_sample_02", { outcome: "failed", now: FIXED_NOW + 2000 });

    expect(second.replayCounter).toBe(2);
    expect(second.events[0].id).toBe("evt_sample_replay_02");
    expect(second.events[0].status).toBe("failed");
    expect(second.events[0].attempts[0]).toMatchObject({
      statusCode: 503,
      success: false,
      simulated: true
    });

    const stats = countSampleStats(second.events);
    expect(stats.total).toBe(8);
    expect(stats.replays).toBe(2);
    expect(stats.failed).toBe(3);
  });

  it("returns unchanged state when source event does not exist", () => {
    const initial = createInitialSampleInbox(FIXED_NOW);
    const unchanged = simulateSampleReplay(initial, "evt_missing");
    expect(unchanged).toBe(initial);
  });
});

describe("formatSamplePayload", () => {
  it("formats valid JSON and preserves non-JSON text", () => {
    expect(formatSamplePayload('{"ok":true}')).toBe('{\n  "ok": true\n}');
    expect(formatSamplePayload("plain text")).toBe("plain text");
    expect(formatSamplePayload("   ")).toBe("");
  });
});
