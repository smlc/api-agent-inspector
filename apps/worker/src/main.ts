import { createCloudflareWorkerAdapters } from "./adapters/cloudflare/worker_adapters.js";
import type { CloudflareEvaluationWorkerEnvironment } from "./adapters/cloudflare/cloudflare_environment.js";
import type { RunExecutor } from "./run/index.js";

type EvaluationRunQueueDelivery = Pick<Message<unknown>, "body">;

type EvaluationRunBatch = {
  messages: readonly EvaluationRunQueueDelivery[];
};

export const handleBatch = (
  executor: RunExecutor,
  batch: EvaluationRunBatch,
) => executor.consume(batch.messages.map(({ body }) => body));

export const recoverRuns = (executor: RunExecutor) => executor.recover();

const runQueueBatch = async (
  batch: MessageBatch<unknown>,
  env: CloudflareEvaluationWorkerEnvironment,
) => {
  const { executor } = createCloudflareWorkerAdapters(env);

  try {
    await handleBatch(executor, batch);
  } finally {
    await executor.close();
  }
};

const runRecovery = async (env: CloudflareEvaluationWorkerEnvironment) => {
  const { executor } = createCloudflareWorkerAdapters(env);

  try {
    await recoverRuns(executor);
  } finally {
    await executor.close();
  }
};

export default {
  queue: runQueueBatch,
  scheduled: async (
    _controller: ScheduledController,
    env: CloudflareEvaluationWorkerEnvironment,
  ) => runRecovery(env),
};
