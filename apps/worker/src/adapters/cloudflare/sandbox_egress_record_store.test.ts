import type { EgressRecord } from "@api-agent-inspector/execution";
import { maxTargetApiEgressRecords } from "../../run/egress_recorder.js";
import { SandboxEgressRecordStore } from "./sandbox_egress_record_store.js";
import { describe, expect, it } from "vitest";

interface StorageMock {
  entries: Map<string, unknown>;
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

function record(path: string): EgressRecord {
  return {
    category: "target_api",
    interaction: { method: "GET", path, statusCode: 200 },
  };
}

describe("SandboxEgressRecordStore", () => {
  it("appends in order and lists in capture order", async () => {
    const store = new SandboxEgressRecordStore(createStorage() as never);

    await store.append(record("/first"));
    await store.append(record("/second"));

    expect((await store.list()).map((entry) => entry.interaction.path)).toEqual(
      ["/first", "/second"],
    );
  });

  it("caps target-API records and reports capped without storing", async () => {
    const store = new SandboxEgressRecordStore(createStorage() as never);
    for (let index = 0; index < maxTargetApiEgressRecords; index += 1) {
      expect(await store.append(record(`/items/${index}`))).toBe("recorded");
    }

    expect(await store.append(record("/overflow"))).toBe("capped");
    expect(
      await store.append({
        category: "external",
        interaction: {
          method: "GET",
          path: "/guide",
          statusCode: 200,
          host: "docs.example.test",
        },
      }),
    ).toBe("recorded");
    expect((await store.list()).at(-1)?.interaction.path).toBe("/guide");

    const drained = await store.drain();
    expect(drained.droppedTargetApi).toBe(1);
    expect(drained.droppedExternal).toBe(0);
    expect(drained.records).toHaveLength(maxTargetApiEgressRecords + 1);
    expect(await store.drain()).toEqual({
      records: [],
      droppedTargetApi: 0,
      droppedExternal: 0,
    });
  });

  it("clears records and counters", async () => {
    const storage = createStorage();
    const store = new SandboxEgressRecordStore(storage as never);
    await store.append(record("/first"));

    await store.clear();

    expect(storage.entries.size).toBe(0);
    expect(await store.list()).toEqual([]);
    expect(await store.append(record("/after-clear"))).toBe("recorded");
  });
});
