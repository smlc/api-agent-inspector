import { SandboxResourceLimitsError } from "@api-agent-inspector/execution";
import { describe, expect, it, vi } from "vitest";
import { CloudflareExecutionEnvironment } from "./cloudflare_execution_environment.js";
import type { EvaluationSandboxDurableObject } from "./evaluation_sandbox_durable_object.js";

describe("CloudflareExecutionEnvironment", () => {
  it("accepts resource limits within the largest Container instance and rejects the rest", () => {
    const execution = new CloudflareExecutionEnvironment(
      {} as DurableObjectNamespace<EvaluationSandboxDurableObject>,
    );

    expect(() =>
      execution.assertResourceLimitsSupported({
        cpuCores: 4,
        memoryMb: 12288,
        diskMb: 20480,
      }),
    ).not.toThrow();
    expect(() =>
      execution.assertResourceLimitsSupported({
        cpuCores: 8,
        memoryMb: 1024,
        diskMb: 1024,
      }),
    ).toThrow(SandboxResourceLimitsError);
  });

  it("maps the execution contract to a uniquely named Durable Object", async () => {
    const stub = {
      create: vi.fn(async () => undefined),
      writeFile: vi.fn(async () => undefined),
      readFile: vi.fn(async () => new Uint8Array([1])),
      exec: vi.fn(async () => ({
        exitCode: 0,
        stdout: "ok",
        stderr: "",
        durationMs: 10,
      })),
      collectArtifacts: vi.fn(async () => []),
      destroy: vi.fn(async () => undefined),
      injectSecret: vi.fn(async () => undefined),
      clearSecret: vi.fn(async () => undefined),
    };
    const id = { toString: () => "sandbox-id" };
    const namespace = {
      newUniqueId: vi.fn(() => id),
      idFromString: vi.fn((value: string) => ({ value })),
      get: vi.fn(() => stub),
    } as unknown as DurableObjectNamespace<EvaluationSandboxDurableObject>;
    const execution = new CloudflareExecutionEnvironment(namespace);
    const input = {
      evaluationId: "eval_123456789012345",
      runId: "run_123456789012345",
      attempt: 1,
    };

    await expect(execution.create(input)).resolves.toEqual({
      id: "sandbox-id",
    });
    expect(namespace.newUniqueId).toHaveBeenCalledOnce();
    expect(namespace.get).toHaveBeenCalledWith(id);
    expect(stub.create).toHaveBeenCalledWith(input);

    const handle = { id: "sandbox-id" };
    const content = new Uint8Array([2, 3]);
    await execution.writeFile(handle, "result.txt", content);
    await expect(execution.readFile(handle, "result.txt")).resolves.toEqual(
      new Uint8Array([1]),
    );
    await expect(
      execution.exec(handle, "npm test", {
        cwd: "/workspace",
        timeoutMs: 1000,
      }),
    ).resolves.toEqual({
      exitCode: 0,
      stdout: "ok",
      stderr: "",
      durationMs: 10,
    });
    await expect(
      execution.collectArtifacts(handle, ["result.txt"]),
    ).resolves.toEqual([]);
    await execution.destroy(handle);
    await execution.injectSecret(
      handle,
      { kind: "environment", name: "API_TOKEN" },
      "secret-value",
    );
    await execution.clearSecret(handle, {
      kind: "environment",
      name: "API_TOKEN",
    });

    expect(namespace.idFromString).toHaveBeenCalledWith("sandbox-id");
    expect(stub.writeFile).toHaveBeenCalledWith("result.txt", content);
    expect(stub.exec).toHaveBeenCalledWith("npm test", {
      cwd: "/workspace",
      timeoutMs: 1000,
    });
    expect(stub.destroy).toHaveBeenCalledOnce();
    expect(stub.injectSecret).toHaveBeenCalledWith(
      { kind: "environment", name: "API_TOKEN" },
      "secret-value",
    );
    expect(stub.clearSecret).toHaveBeenCalledWith({
      kind: "environment",
      name: "API_TOKEN",
    });
  });
});
