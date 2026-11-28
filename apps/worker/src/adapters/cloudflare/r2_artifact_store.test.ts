import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { R2ArtifactStore } from "./r2_artifact_store.js";

const scope = {
  tenantId: "tenant-id",
  evaluationId: "eval_123456789012345",
  runId: "run_123456789012345",
  attempt: 2,
};

describe("R2ArtifactStore", () => {
  it("stores artifacts under tenant and run-scoped keys", async () => {
    const bucket = { put: vi.fn(async () => ({})) } as unknown as R2Bucket;
    const store = new R2ArtifactStore(bucket);
    const content = new Uint8Array([1, 2, 3]);

    await expect(
      store.store(scope, {
        path: "reports/result file.json",
        content,
        contentType: "application/json",
        redaction: "text_redacted",
      }),
    ).resolves.toEqual({
      storage: "r2",
      key: "tenant-id/eval_123456789012345/run_123456789012345/attempt-2/reports/result%20file.json",
      contentType: "application/json",
      size: 3,
      sha256: createHash("sha256").update(content).digest("hex"),
      redaction: "text_redacted",
    });

    expect(bucket.put).toHaveBeenCalledWith(
      "tenant-id/eval_123456789012345/run_123456789012345/attempt-2/reports/result%20file.json",
      content,
      { httpMetadata: { contentType: "application/json" } },
    );
  });

  it.each(["", "../secrets", "reports/../../secrets", "bad\0path"])(
    "rejects unsafe artifact path %s",
    async (path) => {
      const bucket = { put: vi.fn(async () => ({})) } as unknown as R2Bucket;
      const store = new R2ArtifactStore(bucket);

      await expect(
        store.store(scope, {
          path,
          content: new Uint8Array(),
          contentType: "application/octet-stream",
          redaction: "none",
        }),
      ).rejects.toThrow("Invalid artifact path");

      expect(bucket.put).not.toHaveBeenCalled();
    },
  );
});
