import type { EgressRecord } from "@api-agent-inspector/execution";
import { SandboxEgressGateway } from "./sandbox_egress_gateway.js";
import type { SandboxEgressGatewayProps } from "./sandbox_egress_gateway.js";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({
  WorkerEntrypoint: class {
    ctx: unknown;
    env: unknown;

    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

function createRecorder() {
  const calls: EgressRecord[] = [];
  const pending: Promise<unknown>[] = [];
  const stub = {
    recordEgressInteraction: async (record: EgressRecord) => {
      calls.push(record);
      return "recorded" as const;
    },
  };
  const env = {
    RUN_SANDBOXES: {
      get: () => stub,
      idFromString: () => "do-id",
    },
  };
  return { calls, pending, env };
}

type Recorder = ReturnType<typeof createRecorder>;

function createGateway(
  overrides: Partial<SandboxEgressGatewayProps>,
  recorder: Recorder,
) {
  return new SandboxEgressGateway(
    {
      props: {
        allowInternet: true,
        allowedHosts: [],
        credentials: [],
        recordedTargetHosts: [],
        sandboxId: "sandbox-do-id",
        recordingScope: {
          evaluationId: "eval_perf",
          runId: "run_perf",
          attempt: 1,
        },
        ...overrides,
      },
      waitUntil: (task: Promise<unknown>) => {
        recorder.pending.push(task);
      },
    } as never,
    recorder.env as never,
  );
}

const targetCredential = {
  host: "api.example.test",
  header: "authorization",
  prefix: "Bearer ",
  value: "perf-secret",
};

function stubFetch(responseBody: string, contentType: string): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(responseBody, {
          headers: { "content-type": contentType },
        }),
    ),
  );
}

async function flush(recorder: Recorder): Promise<void> {
  await Promise.allSettled(recorder.pending.splice(0));
}

interface PerfCase {
  name: string;
  setup: () => {
    recorder: Recorder;
    run: () => Promise<void>;
  };
  drain: boolean;
}

function jsonRequest(body: string): Request {
  return new Request("https://api.example.test/v1/items", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

const cases: PerfCase[] = [
  {
    name: "model-provider passthrough (no recording)",
    drain: false,
    setup: () => {
      const recorder = createRecorder();
      stubFetch("ok", "text/plain");
      const gateway = createGateway(
        { credentials: [targetCredential] },
        recorder,
      );
      return {
        recorder,
        run: async () => {
          await gateway.fetch(new Request("https://api.example.test/v1/items"));
        },
      };
    },
  },
  {
    name: "target-api recorded (agent-visible)",
    drain: false,
    setup: () => {
      const recorder = createRecorder();
      stubFetch(JSON.stringify({ id: 1 }), "application/json");
      const gateway = createGateway(
        {
          credentials: [targetCredential],
          recordedTargetHosts: ["api.example.test"],
        },
        recorder,
      );
      return {
        recorder,
        run: async () => {
          await gateway.fetch(jsonRequest(JSON.stringify({ name: "widget" })));
        },
      };
    },
  },
  {
    name: "target-api recorded and drained",
    drain: true,
    setup: () => {
      const recorder = createRecorder();
      stubFetch(JSON.stringify({ id: 1 }), "application/json");
      const gateway = createGateway(
        {
          credentials: [targetCredential],
          recordedTargetHosts: ["api.example.test"],
        },
        recorder,
      );
      return {
        recorder,
        run: async () => {
          await gateway.fetch(jsonRequest(JSON.stringify({ name: "widget" })));
        },
      };
    },
  },
  {
    name: "external metadata recorded and drained",
    drain: true,
    setup: () => {
      const recorder = createRecorder();
      stubFetch("<html>guide</html>", "text/html");
      const gateway = createGateway({}, recorder);
      return {
        recorder,
        run: async () => {
          await gateway.fetch(
            new Request("https://docs.example.test/guide?topic=widgets"),
          );
        },
      };
    },
  },
  {
    name: "known registry ignored",
    drain: false,
    setup: () => {
      const recorder = createRecorder();
      stubFetch("{}", "application/json");
      const gateway = createGateway({}, recorder);
      return {
        recorder,
        run: async () => {
          await gateway.fetch(new Request("https://registry.npmjs.org/react"));
        },
      };
    },
  },
  {
    name: "target-api large bodies truncated and drained",
    drain: true,
    setup: () => {
      const recorder = createRecorder();
      stubFetch("y".repeat(5000), "application/json");
      const gateway = createGateway(
        {
          credentials: [targetCredential],
          recordedTargetHosts: ["api.example.test"],
        },
        recorder,
      );
      return {
        recorder,
        run: async () => {
          await gateway.fetch(jsonRequest("x".repeat(5000)));
        },
      };
    },
  },
];

describe("SandboxEgressGateway recording overhead (perf)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("measures per-request overhead of each egress path", async () => {
    const iterations = 200;
    const warmup = 20;
    const results = new Map<string, number>();

    for (const perfCase of cases) {
      const { recorder, run } = perfCase.setup();
      for (let index = 0; index < warmup; index += 1) {
        await run();
        if (perfCase.drain) {
          await flush(recorder);
        }
      }
      recorder.calls.length = 0;
      const startedAt = performance.now();
      for (let index = 0; index < iterations; index += 1) {
        await run();
        if (perfCase.drain) {
          await flush(recorder);
        }
      }
      if (!perfCase.drain) {
        await flush(recorder);
      }
      const avgMs = (performance.now() - startedAt) / iterations;
      results.set(perfCase.name, avgMs);
      console.log(
        `[egress-perf] ${perfCase.name}: ${avgMs.toFixed(3)} ms/op (n=${iterations})`,
      );
      if (perfCase.drain || perfCase.name.includes("recorded")) {
        expect(recorder.calls.length).toBeGreaterThan(0);
      }
    }

    const passthrough = results.get(
      "model-provider passthrough (no recording)",
    );
    const agentVisible = results.get("target-api recorded (agent-visible)");
    const drained = results.get("target-api recorded and drained");
    expect(passthrough).toBeDefined();
    expect(agentVisible).toBeDefined();
    expect(drained).toBeDefined();
    // Loose bounds: these guard against pathological regressions, the
    // printed table is the measurement. Agent-visible latency must stay
    // close to plain passthrough because recording runs in waitUntil.
    expect(agentVisible).toBeLessThan((passthrough ?? 0) + 10);
    for (const avgMs of results.values()) {
      expect(avgMs).toBeLessThan(100);
    }
  }, 30000);
});
