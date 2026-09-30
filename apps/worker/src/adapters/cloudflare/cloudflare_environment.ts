import type { EvaluationSandboxDurableObject } from "./evaluation_sandbox_durable_object.js";

export interface CloudflareEvaluationWorkerEnvironment {
  HYPERDRIVE: Hyperdrive;
  RUN_SANDBOXES: DurableObjectNamespace<EvaluationSandboxDurableObject>;
  EVIDENCE_BUCKET: R2Bucket;
}
