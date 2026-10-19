import {
  EvaluationSandboxDurableObject,
  SANDBOX_CONTAINER_INSTANCE,
} from "./evaluation_sandbox_durable_object.js";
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

function createStorage() {
  const entries = new Map<string, unknown>();
  return {
    entries,
    async put(key: string, value: unknown) {
      entries.set(key, value);
    },
    async delete(key: string) {
      entries.delete(key);
    },
    async list(options?: { prefix?: string }) {
      const prefix = options?.prefix ?? "";
      return new Map(
        [...entries.entries()].filter(([key]) => key.startsWith(prefix)),
      );
    },
  };
}

function createObject() {
  const storage = createStorage();
  const container = {
    running: true,
    images: { workspace: "workspace-image" },
    start: vi.fn(),
    exec: vi.fn(async (command: Array<string>, options?: unknown) => {
      execCalls.push({ command, options });
      return {
        output: async () => ({ exitCode: 0, stdout: new Uint8Array(), stderr: new Uint8Array() }),
      };
    }),
    setInactivityTimeout: vi.fn(async () => undefined),
    destroy: vi.fn(async () => undefined),
  };
  const ctx = { container, storage, blockConcurrencyWhile: vi.fn() };
  const object = new EvaluationSandboxDurableObject(
    ctx as never,
    {} as never,
  );
  return { object, storage, container };
}

describe("EvaluationSandboxDurableObject", () => {
  beforeEach(() => {
    execCalls.length = 0;
  });

  it("persists injected environment credentials in Durable Object storage", async () => {
    const { object, storage } = createObject();

    await object.injectSecret(
      { kind: "environment", name: "API_TOKEN" },
      "secret-value",
    );

    expect([...storage.entries.entries()]).toEqual([
      ["injected-environment-secret:API_TOKEN", "secret-value"],
    ]);
  });

  it("passes persisted credentials to exec, unlike an in-memory-only map", async () => {
    const { object, storage } = createObject();
    await object.injectSecret(
      { kind: "environment", name: "API_TOKEN" },
      "secret-value",
    );

    // Simulate Durable Object eviction: instance state is gone, storage is not.
    const revived = new EvaluationSandboxDurableObject(
      { container: createObject().container, storage, blockConcurrencyWhile: vi.fn() } as never,
      {} as never,
    );

    await revived.exec("npm test");

    expect(execCalls.at(-1)?.options).toMatchObject({
      env: { API_TOKEN: "secret-value" },
    });
  });

  it("starts the sandbox with an instance large enough for the image", async () => {
    const storage = createStorage();
    const container = {
      running: false,
      images: { workspace: "workspace-image" },
      start: vi.fn(),
      exec: vi.fn(async () => ({
        output: async () => ({
          exitCode: 0,
          stdout: new Uint8Array(),
          stderr: new Uint8Array(),
        }),
      })),
      setInactivityTimeout: vi.fn(async () => undefined),
      destroy: vi.fn(async () => undefined),
    };
    const object = new EvaluationSandboxDurableObject(
      { container, storage, blockConcurrencyWhile: vi.fn() } as never,
      {} as never,
    );

    await object.create({ allowInternet: false } as never);

    expect(container.start).toHaveBeenCalledWith({
      image: "workspace-image",
      instance: SANDBOX_CONTAINER_INSTANCE,
      enableInternet: false,
    });
  });

  it("removes credentials from storage on clear and destroy", async () => {
    const { object, storage } = createObject();
    await object.injectSecret(
      { kind: "environment", name: "API_TOKEN" },
      "secret-value",
    );

    await object.clearSecret({ kind: "environment", name: "API_TOKEN" });
    expect(storage.entries.size).toBe(0);

    await object.injectSecret(
      { kind: "environment", name: "OTHER_TOKEN" },
      "other-secret",
    );
    await object.destroy();
    expect(storage.entries.size).toBe(0);
  });
});