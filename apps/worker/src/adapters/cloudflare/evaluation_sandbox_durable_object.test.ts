import { SandboxResourceLimitsError } from "@api-agent-inspector/execution";
import { maxAttemptBudgetMs } from "../../run/execution_budget.js";
import { EvaluationSandboxDurableObject } from "./evaluation_sandbox_durable_object.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

vi.mock("@cloudflare/sandbox", () => ({
  Files: class {
    async mkdir(): Promise<void> {}
    async writeFile(): Promise<void> {}
    async readFile(): Promise<{ arrayBuffer(): Promise<ArrayBuffer> }> {
      return { arrayBuffer: async () => new ArrayBuffer(0) };
    }
  },
}));

const execCalls: Array<{ command: Array<string>; options: unknown }> = [];

const gatewayTarget = {
  kind: "outbound_header" as const,
  host: "api.example.test",
  header: "authorization",
  prefix: "Bearer ",
};

function outboundCredentialKey(host: string, header: string): string {
  return `outbound-credential:${JSON.stringify([host, header])}`;
}

interface StorageMock {
  entries: Map<string, unknown>;
  alarms: number[];
  deleteAlarmCalls: number;
  setAlarm(time: number): Promise<void>;
  deleteAlarm(): Promise<void>;
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string | string[]): Promise<void>;
  list(options?: { prefix?: string }): Promise<Map<string, unknown>>;
  transaction<T>(callback: (tx: StorageMock) => Promise<T>): Promise<T>;
}

function createStorage(): StorageMock {
  const entries = new Map<string, unknown>();
  const storage: StorageMock = {
    entries,
    alarms: [] as number[],
    deleteAlarmCalls: 0,
    async setAlarm(time: number) {
      this.alarms.push(time);
    },
    async deleteAlarm() {
      this.deleteAlarmCalls += 1;
      this.alarms.length = 0;
    },
    async get<T>(key: string): Promise<T | undefined> {
      return entries.get(key) as T | undefined;
    },
    async put(key: string, value: unknown) {
      entries.set(key, value);
    },
    async delete(key: string | string[]) {
      for (const entry of Array.isArray(key) ? key : [key]) {
        entries.delete(entry);
      }
    },
    async transaction<T>(callback: (tx: typeof storage) => Promise<T>) {
      return callback(storage);
    },
    async list(options?: { prefix?: string }) {
      const prefix = options?.prefix ?? "";
      return new Map(
        [...entries.entries()].filter(([key]) => key.startsWith(prefix)),
      );
    },
  };
  return storage;
}

function createContainer(running = true) {
  return {
    running,
    images: { workspace: "workspace-image" },
    start: vi.fn(),
    exec: vi.fn(async (command: Array<string>, options?: unknown) => {
      execCalls.push({ command, options });
      return {
        output: async () => ({
          exitCode: 0,
          stdout: new Uint8Array(),
          stderr: new Uint8Array(),
        }),
      };
    }),
    interceptOutboundHttps: vi.fn(async () => undefined),
    setInactivityTimeout: vi.fn(async () => undefined),
    destroy: vi.fn(async () => undefined),
  };
}

function createContext(
  container: ReturnType<typeof createContainer>,
  storage = createStorage(),
) {
  const gateway = { fetch: vi.fn(async () => new Response(null)) };
  return {
    ctx: {
      container,
      storage,
      id: { toString: () => "sandbox-do-id" },
      blockConcurrencyWhile: vi.fn(),
      exports: {
        SandboxEgressGateway: vi.fn(() => gateway),
      },
    },
    storage,
    gateway,
  };
}

function createObject(running = true) {
  const container = createContainer(running);
  const { ctx, storage, gateway } = createContext(container);
  const object = new EvaluationSandboxDurableObject(ctx as never, {} as never);
  return { object, storage, container, ctx, gateway };
}

describe("EvaluationSandboxDurableObject", () => {
  beforeEach(() => {
    execCalls.length = 0;
  });

  it("rejects environment credentials, which must not reach the sandbox", async () => {
    const { object, storage } = createObject();

    await expect(
      object.injectSecret(
        { kind: "environment", name: "API_TOKEN" } as never,
        "secret-value",
      ),
    ).rejects.toThrow("Unsupported credential injection target");
    expect(storage.entries.size).toBe(0);
  });

  it("never merges injected credentials into exec environment", async () => {
    const { object, storage } = createObject();
    await object.injectSecret(gatewayTarget, "secret-value");

    // Simulate Durable Object eviction: instance state is gone, storage is not.
    const container = createContainer();
    const revived = new EvaluationSandboxDurableObject(
      createContext(container, storage).ctx as never,
      {} as never,
    );

    await revived.exec("npm test", { env: { LOG_LEVEL: "debug" } });

    expect(execCalls.at(-1)?.options).toEqual({
      cwd: "/workspace",
      env: { LOG_LEVEL: "debug" },
    });
    expect(JSON.stringify(execCalls.at(-1))).not.toContain("secret-value");
  });

  it("starts the sandbox with the instance resolved from resource limits", async () => {
    const container = createContainer(false);
    const object = new EvaluationSandboxDurableObject(
      createContext(container).ctx as never,
      {} as never,
    );

    await object.create({
      allowInternet: false,
      resourceLimits: { cpuCores: 0.5, memoryMb: 4096, diskMb: 8192 },
    } as never);

    expect(container.start).toHaveBeenCalledWith({
      image: "workspace-image",
      instance: "standard-1",
      enableInternet: false,
    });
  });

  it("refuses resource limits above the largest instance before starting", async () => {
    const container = createContainer(false);
    const object = new EvaluationSandboxDurableObject(
      createContext(container).ctx as never,
      {} as never,
    );

    await expect(
      object.create({
        allowInternet: false,
        resourceLimits: { cpuCores: 8, memoryMb: 1024, diskMb: 1024 },
      } as never),
    ).rejects.toThrow(SandboxResourceLimitsError);
    expect(container.start).not.toHaveBeenCalled();
  });

  it("registers an interception for every allowed host and keeps internet disabled", async () => {
    const container = createContainer(false);
    const { ctx, gateway } = createContext(container);
    const object = new EvaluationSandboxDurableObject(
      ctx as never,
      {} as never,
    );

    await object.create({
      evaluationId: "eval_test",
      runId: "run_test",
      attempt: 1,
      allowInternet: false,
      allowedHosts: ["api.example.test", "docs.example.test"],
      recordedTargetHosts: ["API.EXAMPLE.TEST"],
      resourceLimits: { cpuCores: 1, memoryMb: 6144, diskMb: 12288 },
    } as never);

    expect(ctx.exports.SandboxEgressGateway).toHaveBeenCalledWith({
      props: {
        allowInternet: false,
        allowedHosts: ["api.example.test", "docs.example.test"],
        credentials: [],
        recordedTargetHosts: ["api.example.test"],
        sandboxId: "sandbox-do-id",
        recordingScope: {
          evaluationId: "eval_test",
          runId: "run_test",
          attempt: 1,
        },
      },
    });
    expect(container.interceptOutboundHttps.mock.calls).toEqual([
      ["api.example.test", gateway],
      ["docs.example.test", gateway],
    ]);
    expect(container.start).toHaveBeenCalledWith({
      image: "workspace-image",
      instance: "standard-2",
      enableInternet: false,
    });
  });

  it("registers only the catch-all intercept when internet is allowed and no hosts are declared", async () => {
    const { object, container, gateway } = createObject(false);

    await object.create({ allowInternet: true, allowedHosts: [] } as never);

    expect(container.interceptOutboundHttps.mock.calls).toEqual([
      ["*", gateway],
    ]);
    expect(container.start).toHaveBeenCalledWith({
      image: "workspace-image",
      instance: "standard-1",
      enableInternet: true,
    });
  });

  it("continues without the catch-all intercept when registration fails in internet mode", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { object, container, gateway } = createObject(false);
    container.interceptOutboundHttps.mockImplementation((async (
      host: string,
    ) => {
      if (host === "*") {
        throw new Error("catch-all unsupported");
      }
    }) as never);

    await object.create({
      evaluationId: "eval_test",
      runId: "run_test",
      attempt: 1,
      allowInternet: true,
      allowedHosts: ["api.example.test"],
    } as never);

    expect(container.interceptOutboundHttps).toHaveBeenCalledWith(
      "api.example.test",
      gateway,
    );
    expect(warn).toHaveBeenCalledWith(
      "egress.catch_all_registration_failed",
      expect.objectContaining({
        evaluationId: "eval_test",
        runId: "run_test",
        attempt: 1,
      }),
    );
    expect(container.start).toHaveBeenCalled();
  });

  it("continues when CA trust fails for catch-all-only internet mode", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { object, container } = createObject(false);
    container.exec.mockImplementation(async () => ({
      output: async () => ({
        exitCode: 1,
        stdout: new Uint8Array(),
        stderr: new Uint8Array(),
      }),
    }));

    await object.create({
      evaluationId: "eval_test",
      runId: "run_test",
      attempt: 1,
      allowInternet: true,
      allowedHosts: [],
    } as never);

    expect(container.start).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      "egress.ca_trust_failed",
      expect.objectContaining({ evaluationId: "eval_test" }),
    );
  });

  it("trusts the egress CA certificate only when intercepting HTTPS", async () => {
    const { object: plain } = createObject(false);
    await plain.create({ allowInternet: false, allowedHosts: [] } as never);
    expect(execCalls).toHaveLength(0);

    const { object: intercepting } = createObject(false);
    await intercepting.create({
      allowInternet: false,
      allowedHosts: ["api.example.test"],
    } as never);

    const trustCommand = execCalls.at(-1);
    expect(trustCommand?.command.join(" ")).toContain("update-ca-certificates");
    expect(trustCommand?.command.join(" ")).toContain(
      "/etc/cloudflare/certs/cloudflare-containers-ca.crt",
    );

    execCalls.length = 0;
    const { object: internet } = createObject(false);
    await internet.create({
      allowInternet: true,
      allowedHosts: [],
    } as never);
    expect(execCalls.at(-1)?.command.join(" ")).toContain(
      "update-ca-certificates",
    );
  });

  it("re-applies the persisted startup policy when the container restarts", async () => {
    const first = createObject(false);
    await first.object.create({
      allowInternet: false,
      allowedHosts: ["api.example.test"],
      resourceLimits: { cpuCores: 2, memoryMb: 8192, diskMb: 16384 },
    } as never);

    // Simulate eviction: a new instance with the same storage and a stopped
    // container must reload the policy before starting again.
    const restartContainer = createContainer(false);
    const revivedCtx = createContext(restartContainer, first.storage);
    const revived = new EvaluationSandboxDurableObject(
      revivedCtx.ctx as never,
      {} as never,
    );

    await revived.exec("npm test");

    expect(restartContainer.interceptOutboundHttps).toHaveBeenCalledWith(
      "api.example.test",
      revivedCtx.gateway,
    );
    expect(restartContainer.start).toHaveBeenCalledWith({
      image: "workspace-image",
      instance: "standard-3",
      enableInternet: false,
    });
  });

  it("declares credential hosts at create so the CA exists before the agent runs", async () => {
    const { object, container, ctx, gateway } = createObject(false);

    await object.create({
      evaluationId: "eval_test",
      runId: "run_test",
      attempt: 1,
      allowInternet: true,
      allowedHosts: [],
      resourceLimits: { cpuCores: 0.5, memoryMb: 4096, diskMb: 8192 },
      outboundCredentials: [
        {
          host: "api.example.test",
          header: "authorization",
          prefix: "Bearer ",
        },
      ],
    } as never);

    expect(container.interceptOutboundHttps.mock.calls).toEqual([
      ["api.example.test", gateway],
      ["*", gateway],
    ]);
    expect(ctx.exports.SandboxEgressGateway).toHaveBeenCalledWith({
      props: {
        allowInternet: true,
        allowedHosts: [],
        credentials: [],
        recordedTargetHosts: [],
        sandboxId: "sandbox-do-id",
        recordingScope: {
          evaluationId: "eval_test",
          runId: "run_test",
          attempt: 1,
        },
      },
    });
    expect(execCalls.at(-1)?.command.join(" ")).toContain(
      "update-ca-certificates",
    );
  });

  it("injects outbound credentials without writing the secret into the sandbox", async () => {
    const { object, storage, container, ctx, gateway } = createObject(false);
    await object.create({
      evaluationId: "eval_test",
      runId: "run_test",
      attempt: 1,
      allowInternet: true,
      allowedHosts: [],
    } as never);
    execCalls.length = 0;

    await object.injectSecret(
      {
        kind: "outbound_header",
        host: "api.example.test",
        header: "authorization",
        prefix: "Bearer ",
      },
      "synthetic-secret",
    );

    expect(
      storage.entries.has(
        outboundCredentialKey("api.example.test", "authorization"),
      ),
    ).toBe(true);
    expect(container.interceptOutboundHttps).toHaveBeenCalledWith(
      "api.example.test",
      gateway,
    );
    expect(ctx.exports.SandboxEgressGateway).toHaveBeenLastCalledWith({
      props: {
        allowInternet: true,
        allowedHosts: [],
        credentials: [
          {
            host: "api.example.test",
            header: "authorization",
            prefix: "Bearer ",
            value: "synthetic-secret",
          },
        ],
        recordedTargetHosts: [],
        sandboxId: "sandbox-do-id",
        recordingScope: {
          evaluationId: "eval_test",
          runId: "run_test",
          attempt: 1,
        },
      },
    });
    expect(
      execCalls.some((call) =>
        call.command.join(" ").includes("synthetic-secret"),
      ),
    ).toBe(false);
  });

  it("revokes an outbound credential by re-registering the handler without it", async () => {
    const { object, ctx } = createObject(false);
    await object.create({
      evaluationId: "eval_test",
      runId: "run_test",
      attempt: 1,
      allowInternet: true,
      allowedHosts: [],
    } as never);
    const target = {
      kind: "outbound_header" as const,
      host: "api.example.test",
      header: "authorization",
    };
    await object.injectSecret(target, "synthetic-secret");

    await object.clearSecret(target);

    expect(ctx.exports.SandboxEgressGateway).toHaveBeenLastCalledWith({
      props: {
        allowInternet: true,
        allowedHosts: [],
        credentials: [],
        recordedTargetHosts: [],
        sandboxId: "sandbox-do-id",
        recordingScope: {
          evaluationId: "eval_test",
          runId: "run_test",
          attempt: 1,
        },
      },
    });
  });

  it("keeps one rule per header when a host carries several credentials", async () => {
    const { object, storage } = createObject(false);
    await object.create({ allowInternet: true, allowedHosts: [] } as never);

    await object.injectSecret(gatewayTarget, "bearer-value");
    await object.injectSecret(
      {
        kind: "outbound_header",
        host: "api.example.test",
        header: "x-workspace-id",
      },
      "workspace-value",
    );

    expect(
      [...storage.entries.keys()].filter((key) =>
        key.startsWith("outbound-credential:"),
      ),
    ).toEqual([
      outboundCredentialKey("api.example.test", "authorization"),
      outboundCredentialKey("api.example.test", "x-workspace-id"),
    ]);
  });

  it("schedules a cleanup alarm at create and cancels it on destroy", async () => {
    const { object, storage } = createObject(false);
    const before = Date.now();

    await object.create({ allowInternet: false } as never);

    expect(storage.alarms).toHaveLength(1);
    expect(storage.alarms[0]).toBeGreaterThanOrEqual(
      before + maxAttemptBudgetMs,
    );
    await object.destroy();
    expect(storage.alarms).toEqual([]);
    expect(storage.deleteAlarmCalls).toBe(1);
  });

  it("clears rules and destroys the container when the alarm fires", async () => {
    const { object, storage, container } = createObject();
    await object.injectSecret(gatewayTarget, "secret-value");

    await object.alarm();

    expect(
      [...storage.entries.keys()].filter((key) =>
        key.startsWith("outbound-credential:"),
      ),
    ).toEqual([]);
    expect(container.destroy).toHaveBeenCalledTimes(1);
  });

  it("removes credentials and startup policy from storage on clear and destroy", async () => {
    const { object, storage } = createObject();
    await object.injectSecret(gatewayTarget, "secret-value");

    await object.clearSecret(gatewayTarget);
    expect(
      [...storage.entries.keys()].filter((key) =>
        key.startsWith("outbound-credential:"),
      ),
    ).toEqual([]);

    await object.injectSecret(
      { ...gatewayTarget, host: "other.example.test" },
      "other-secret",
    );
    await object.create({ allowInternet: false } as never);
    await object.destroy();
    expect(storage.entries.size).toBe(0);
  });

  it("records and drains egress interactions in capture order, clearing on drain", async () => {
    const { object, storage } = createObject();

    await expect(
      object.recordEgressInteraction({
        category: "external",
        interaction: {
          method: "GET",
          path: "/guide?token=***",
          statusCode: 200,
          host: "docs.example.test",
          durationMs: 12,
        },
      }),
    ).resolves.toBe("recorded");
    await expect(
      object.recordEgressInteraction({
        category: "target_api",
        interaction: {
          method: "POST",
          path: "/v1/items",
          statusCode: 201,
          host: "api.example.test",
          requestBody: "{}",
          responseBody: '{"id":1}',
          durationMs: 30,
        },
      }),
    ).resolves.toBe("recorded");

    const drained = await object.drainEgressRecords();

    expect(drained.records.map((record) => record.category)).toEqual([
      "external",
      "target_api",
    ]);
    expect(drained.droppedTargetApi).toBe(0);
    expect(drained.droppedExternal).toBe(0);
    expect(
      [...storage.entries.keys()].filter((key) =>
        key.startsWith("egress-record"),
      ),
    ).toEqual([]);
  });

  it("clears egress records on destroy", async () => {
    const { object, storage } = createObject();
    await object.recordEgressInteraction({
      category: "external",
      interaction: {
        method: "GET",
        path: "/guide",
        statusCode: 200,
        host: "docs.example.test",
      },
    });

    await object.destroy();

    expect(storage.entries.size).toBe(0);
  });
});
