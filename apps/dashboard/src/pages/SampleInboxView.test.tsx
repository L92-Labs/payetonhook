import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialSampleInbox, simulateSampleReplay } from "../lib/sampleInbox";
import { HeroToolbar } from "./dashboard/ChromeSections";
import LandingView from "./LandingView";
import { SampleInboxView } from "./SampleInboxView";

const FIXED_NOW = Date.UTC(2026, 11, 13, 12, 0, 0);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SampleInboxView", () => {
  it("renders clear local demo state, sample inbox, and inspector without network calls", () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("Network calls are forbidden in /demo");
    });
    vi.stubGlobal("fetch", fetchSpy);

    const html = renderToStaticMarkup(<SampleInboxView initialState={createInitialSampleInbox(FIXED_NOW)} />);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(html).toContain("Local Demo · Offline");
    expect(html).toContain("Sample Webhook Inbox");
    expect(html).toContain('href="#main-workspace"');
    expect(html).toMatch(/<section[^>]*id="main-workspace"[^>]*tabindex="-1"/i);
    expect(html).toContain("Simulated State");
    expect(html).toContain("Disabled (0 sends)");
    expect(html).toContain("evt_sample_01");
    expect(html).toContain("evt_sample_02");
    expect(html).toContain("payment_intent.succeeded");
    expect(html).toContain("Simulate replay");
    expect(html).toContain("Reset demo");
    expect(html).toContain('href="/"');
    expect(html).toContain("Exit demo");
  });

  it("renders URL params when inspecting a GET sample event", () => {
    const base = createInitialSampleInbox(FIXED_NOW);
    const getSelected = { ...base, selectedEventId: "evt_sample_06" };
    const html = renderToStaticMarkup(<SampleInboxView initialState={getSelected} />);

    expect(html).toContain("URL Params");
    expect(html).toContain("hub.challenge");
    expect(html).toContain("sample_verify_9481");
  });

  it("renders simulated replay lineage and local-only callout after replay", () => {
    const base = createInitialSampleInbox(FIXED_NOW);
    const replayed = simulateSampleReplay(base, "evt_sample_02", { outcome: "delivered", now: FIXED_NOW + 1000 });
    const html = renderToStaticMarkup(<SampleInboxView initialState={replayed} />);

    expect(html).toContain("evt_sample_replay_01");
    expect(html).toContain("Simulated replay of");
    expect(html).toContain("evt_sample_02");
    expect(html).toContain("No outbound HTTP request was sent.");
    expect(html).toContain("Delivered (local)");
  });
});

describe("/demo discoverability", () => {
  it("exposes /demo links in the unauthenticated landing view", () => {
    const html = renderToStaticMarkup(<LandingView loginUrl="/auth/google/start" />);
    expect(html).toContain('href="/demo"');
    expect(html).toContain("Try sample inbox");
  });

  it("exposes a /demo link in the authenticated dashboard toolbar", () => {
    const html = renderToStaticMarkup(
      <HeroToolbar
        activeView="events"
        isPending={false}
        meName="Sample Operator"
        onActiveViewChange={() => {}}
        onLogout={() => {}}
        onProjectSelect={() => {}}
        projects={[{ id: "prj-1", slug: "checkout", name: "Checkout", retention_days: 7, plan_tier: "free" }]}
        selectedProjectSlug="checkout"
      />
    );
    expect(html).toContain('href="/demo"');
    expect(html).toContain("Local demo");
  });
});
