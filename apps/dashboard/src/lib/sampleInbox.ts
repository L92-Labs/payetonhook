// Local, offline sample webhook inbox for the /demo route.
// Pure in-memory fixtures and state transitions: zero network calls, zero credentials,
// zero production endpoints or user data.

export type SampleDeliveryStatus = "delivered" | "retried" | "failed";

export type SampleReplayOutcome = "delivered" | "failed";

export type SampleInboxFilter = "all" | "failed" | "delivered" | "replays";

export type SampleAttempt = {
  id: string;
  attemptNo: number;
  targetUrl: string;
  statusCode: number | null;
  success: boolean;
  durationMs: number;
  errorMessage: string | null;
  attemptedAt: number;
  simulated?: boolean;
};

export type SampleWebhookEvent = {
  id: string;
  source: string;
  eventType: string;
  method: "POST" | "GET";
  endpointPath: string;
  summary: string;
  receivedAt: number;
  replay: boolean;
  replayOfEventId: string | null;
  status: SampleDeliveryStatus;
  headers: Record<string, string>;
  queryParams: Record<string, string | string[]>;
  payload: string;
  attempts: SampleAttempt[];
};

export type SampleReplayNotice = {
  replayEventId: string;
  sourceEventId: string;
  outcome: SampleReplayOutcome;
  simulatedAt: number;
};

export type SampleInboxState = {
  events: SampleWebhookEvent[];
  selectedEventId: string | null;
  replayCounter: number;
  lastReplayNotice: SampleReplayNotice | null;
};

export type SampleInboxStats = {
  total: number;
  failed: number;
  delivered: number;
  retried: number;
  replays: number;
};

export const SAMPLE_WORKSPACE_SLUG = "sample-checkout";
export const SAMPLE_INGRESS_URL = `https://demo.payetonhook.invalid/in/${SAMPLE_WORKSPACE_SLUG}`;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export function createInitialSampleInbox(now: number = Date.now()): SampleInboxState {
  const t1 = now - 4 * MINUTE;
  const t2 = now - 18 * MINUTE;
  const t3 = now - 42 * MINUTE;
  const t4 = now - 95 * MINUTE;
  const t5 = now - 3 * HOUR - 10 * MINUTE;
  const t6 = now - 5 * HOUR - 20 * MINUTE;

  const events: SampleWebhookEvent[] = [
    {
      id: "evt_sample_01",
      source: "payments-sample",
      eventType: "payment_intent.succeeded",
      method: "POST",
      endpointPath: `${SAMPLE_WORKSPACE_SLUG}/payments`,
      summary: "Card charge EUR 49.00 settled for order ord_sample_1042",
      receivedAt: t1,
      replay: false,
      replayOfEventId: null,
      status: "delivered",
      headers: {
        "content-type": "application/json",
        "x-sample-provider": "payments-sample",
        "x-demo-signature": "unsigned-local-sample",
        "x-sample-delivery-id": "dlv_sample_901"
      },
      queryParams: {},
      payload: JSON.stringify(
        {
          id: "evt_sample_01",
          type: "payment_intent.succeeded",
          created: Math.floor(t1 / 1000),
          data: {
            order_id: "ord_sample_1042",
            amount_cents: 4900,
            currency: "EUR",
            customer_email: "buyer@example.invalid",
            status: "succeeded"
          }
        },
        null,
        2
      ),
      attempts: [
        {
          id: "att_sample_01_1",
          attemptNo: 1,
          targetUrl: "https://billing.example.invalid/hooks/payments",
          statusCode: 200,
          success: true,
          durationMs: 118,
          errorMessage: null,
          attemptedAt: t1 + 320
        }
      ]
    },
    {
      id: "evt_sample_02",
      source: "billing-sample",
      eventType: "invoice.payment_failed",
      method: "POST",
      endpointPath: `${SAMPLE_WORKSPACE_SLUG}/billing`,
      summary: "Upstream billing handler failed three attempts (dead-lettered)",
      receivedAt: t2,
      replay: false,
      replayOfEventId: null,
      status: "failed",
      headers: {
        "content-type": "application/json",
        "x-sample-provider": "billing-sample",
        "x-demo-signature": "unsigned-local-sample",
        "x-sample-delivery-id": "dlv_sample_884"
      },
      queryParams: {},
      payload: JSON.stringify(
        {
          id: "evt_sample_02",
          type: "invoice.payment_failed",
          created: Math.floor(t2 / 1000),
          data: {
            invoice_id: "inv_sample_778",
            account_id: "acct_sample_31",
            amount_due_cents: 12900,
            currency: "EUR",
            attempt_count: 3,
            next_action: "notify_billing_ops"
          }
        },
        null,
        2
      ),
      attempts: [
        {
          id: "att_sample_02_1",
          attemptNo: 1,
          targetUrl: "https://billing.example.invalid/hooks/invoices",
          statusCode: 500,
          success: false,
          durationMs: 412,
          errorMessage: "non-2xx: 500 Internal Server Error",
          attemptedAt: t2 + 450
        },
        {
          id: "att_sample_02_2",
          attemptNo: 2,
          targetUrl: "https://billing.example.invalid/hooks/invoices",
          statusCode: 503,
          success: false,
          durationMs: 890,
          errorMessage: "non-2xx: 503 Service Unavailable",
          attemptedAt: t2 + 6450
        },
        {
          id: "att_sample_02_3",
          attemptNo: 3,
          targetUrl: "https://billing.example.invalid/hooks/invoices",
          statusCode: null,
          success: false,
          durationMs: 5000,
          errorMessage: "upstream timeout · retries exhausted",
          attemptedAt: t2 + 18_450
        }
      ]
    },
    {
      id: "evt_sample_03",
      source: "fulfillment-sample",
      eventType: "order.fulfilled",
      method: "POST",
      endpointPath: `${SAMPLE_WORKSPACE_SLUG}/fulfillment`,
      summary: "Recovered on the first retry after transient 502 from warehouse hook",
      receivedAt: t3,
      replay: false,
      replayOfEventId: null,
      status: "retried",
      headers: {
        "content-type": "application/json",
        "x-sample-provider": "fulfillment-sample",
        "x-demo-signature": "unsigned-local-sample",
        "x-sample-delivery-id": "dlv_sample_861"
      },
      queryParams: {},
      payload: JSON.stringify(
        {
          id: "evt_sample_03",
          type: "order.fulfilled",
          created: Math.floor(t3 / 1000),
          data: {
            order_id: "ord_sample_1039",
            carrier: "sample-post",
            tracking_code: "TRK-SAMPLE-4810",
            items: 2
          }
        },
        null,
        2
      ),
      attempts: [
        {
          id: "att_sample_03_1",
          attemptNo: 1,
          targetUrl: "https://fulfillment.example.invalid/hooks/orders",
          statusCode: 502,
          success: false,
          durationMs: 630,
          errorMessage: "non-2xx: 502 Bad Gateway",
          attemptedAt: t3 + 500
        },
        {
          id: "att_sample_03_2",
          attemptNo: 2,
          targetUrl: "https://fulfillment.example.invalid/hooks/orders",
          statusCode: 200,
          success: true,
          durationMs: 142,
          errorMessage: null,
          attemptedAt: t3 + 6700
        }
      ]
    },
    {
      id: "evt_sample_04",
      source: "git-sample",
      eventType: "repository.push",
      method: "POST",
      endpointPath: `${SAMPLE_WORKSPACE_SLUG}/ci`,
      summary: "2 commits pushed to refs/heads/main on example-org/demo-service",
      receivedAt: t4,
      replay: false,
      replayOfEventId: null,
      status: "delivered",
      headers: {
        "content-type": "application/json",
        "x-sample-provider": "git-sample",
        "x-demo-signature": "unsigned-local-sample",
        "x-sample-delivery-id": "dlv_sample_812"
      },
      queryParams: {},
      payload: JSON.stringify(
        {
          ref: "refs/heads/main",
          repository: {
            full_name: "example-org/demo-service",
            default_branch: "main"
          },
          pusher: {
            name: "sample-bot",
            email: "ops@example.invalid"
          },
          commits: [
            { id: "a1b2c3d", message: "fix: guard idempotency window on replay" },
            { id: "d4e5f6a", message: "docs: add sample webhook fixtures" }
          ]
        },
        null,
        2
      ),
      attempts: [
        {
          id: "att_sample_04_1",
          attemptNo: 1,
          targetUrl: "https://ci.example.invalid/hooks/builds",
          statusCode: 202,
          success: true,
          durationMs: 89,
          errorMessage: null,
          attemptedAt: t4 + 290
        }
      ]
    },
    {
      id: "evt_sample_05",
      source: "billing-sample",
      eventType: "subscription.canceled",
      method: "POST",
      endpointPath: `${SAMPLE_WORKSPACE_SLUG}/billing`,
      summary: "Rejected with 429 then 500 while billing worker restarted",
      receivedAt: t5,
      replay: false,
      replayOfEventId: null,
      status: "failed",
      headers: {
        "content-type": "application/json",
        "x-sample-provider": "billing-sample",
        "x-demo-signature": "unsigned-local-sample",
        "x-sample-delivery-id": "dlv_sample_745"
      },
      queryParams: {},
      payload: JSON.stringify(
        {
          id: "evt_sample_05",
          type: "subscription.canceled",
          created: Math.floor(t5 / 1000),
          data: {
            subscription_id: "sub_sample_509",
            plan: "starter-sample",
            cancel_reason: "customer_requested"
          }
        },
        null,
        2
      ),
      attempts: [
        {
          id: "att_sample_05_1",
          attemptNo: 1,
          targetUrl: "https://billing.example.invalid/hooks/subscriptions",
          statusCode: 429,
          success: false,
          durationMs: 74,
          errorMessage: "non-2xx: 429 Too Many Requests",
          attemptedAt: t5 + 310
        },
        {
          id: "att_sample_05_2",
          attemptNo: 2,
          targetUrl: "https://billing.example.invalid/hooks/subscriptions",
          statusCode: 500,
          success: false,
          durationMs: 518,
          errorMessage: "non-2xx: 500 Internal Server Error",
          attemptedAt: t5 + 6310
        }
      ]
    },
    {
      id: "evt_sample_06",
      source: "verify-sample",
      eventType: "endpoint.challenge",
      method: "GET",
      endpointPath: `${SAMPLE_WORKSPACE_SLUG}/verify`,
      summary: "GET challenge verification with URL query parameters",
      receivedAt: t6,
      replay: false,
      replayOfEventId: null,
      status: "delivered",
      headers: {
        accept: "text/plain",
        "x-sample-provider": "verify-sample",
        "x-demo-signature": "unsigned-local-sample"
      },
      queryParams: {
        "hub.mode": "subscribe",
        "hub.topic": "orders",
        "hub.challenge": "sample_verify_9481"
      },
      payload: "",
      attempts: [
        {
          id: "att_sample_06_1",
          attemptNo: 1,
          targetUrl: "https://verify.example.invalid/hooks/challenge",
          statusCode: 200,
          success: true,
          durationMs: 62,
          errorMessage: null,
          attemptedAt: t6 + 210
        }
      ]
    }
  ];

  return {
    events,
    selectedEventId: events[0]?.id ?? null,
    replayCounter: 0,
    lastReplayNotice: null
  };
}

export function filterSampleEvents(
  events: readonly SampleWebhookEvent[],
  options: { filter: SampleInboxFilter; query: string }
): SampleWebhookEvent[] {
  const normalizedQuery = options.query.trim().toLowerCase();
  return events.filter((event) => {
    if (options.filter === "failed" && event.status !== "failed") return false;
    if (options.filter === "delivered" && event.status === "failed") return false;
    if (options.filter === "replays" && !event.replay) return false;
    if (!normalizedQuery) return true;
    const haystack = [
      event.id,
      event.eventType,
      event.source,
      event.endpointPath,
      event.method,
      event.summary,
      event.payload
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });
}

export function simulateSampleReplay(
  state: SampleInboxState,
  sourceEventId: string,
  options?: { outcome?: SampleReplayOutcome; now?: number }
): SampleInboxState {
  const source = state.events.find((event) => event.id === sourceEventId);
  if (!source) return state;

  const outcome: SampleReplayOutcome = options?.outcome ?? "delivered";
  const now = options?.now ?? Date.now();
  const nextCounter = state.replayCounter + 1;
  const suffix = String(nextCounter).padStart(2, "0");
  const replayId = `evt_sample_replay_${suffix}`;
  const targetUrl = source.attempts[0]?.targetUrl ?? "https://handler.example.invalid/webhook";

  const simulatedAttempt: SampleAttempt =
    outcome === "delivered"
      ? {
          id: `att_sample_replay_${suffix}_1`,
          attemptNo: 1,
          targetUrl,
          statusCode: 200,
          success: true,
          durationMs: 94,
          errorMessage: null,
          attemptedAt: now + 94,
          simulated: true
        }
      : {
          id: `att_sample_replay_${suffix}_1`,
          attemptNo: 1,
          targetUrl,
          statusCode: 503,
          success: false,
          durationMs: 312,
          errorMessage: "Simulated 503 Service Unavailable (local demo · no HTTP request sent)",
          attemptedAt: now + 312,
          simulated: true
        };

  const replayEvent: SampleWebhookEvent = {
    id: replayId,
    source: source.source,
    eventType: source.eventType,
    method: source.method,
    endpointPath: source.endpointPath,
    summary:
      outcome === "delivered"
        ? `Simulated local replay of ${source.id} (200 OK · no network send)`
        : `Simulated local replay of ${source.id} (503 failed · no network send)`,
    receivedAt: now,
    replay: true,
    replayOfEventId: source.id,
    status: outcome === "delivered" ? "delivered" : "failed",
    headers: {
      ...source.headers,
      "x-demo-replay": "true",
      "x-demo-replay-of": source.id
    },
    queryParams: { ...source.queryParams },
    payload: source.payload,
    attempts: [simulatedAttempt]
  };

  return {
    events: [replayEvent, ...state.events],
    selectedEventId: replayId,
    replayCounter: nextCounter,
    lastReplayNotice: {
      replayEventId: replayId,
      sourceEventId: source.id,
      outcome,
      simulatedAt: now
    }
  };
}

export function countSampleStats(events: readonly SampleWebhookEvent[]): SampleInboxStats {
  let failed = 0;
  let delivered = 0;
  let retried = 0;
  let replays = 0;
  for (const event of events) {
    if (event.status === "failed") failed += 1;
    else if (event.status === "retried") retried += 1;
    else delivered += 1;
    if (event.replay) replays += 1;
  }
  return {
    total: events.length,
    failed,
    delivered,
    retried,
    replays
  };
}

export function formatSamplePayload(payload: string): string {
  if (!payload.trim()) return "";
  try {
    return JSON.stringify(JSON.parse(payload), null, 2);
  } catch {
    return payload;
  }
}
