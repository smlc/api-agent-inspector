import { Effect, Exit, Layer, ManagedRuntime } from "effect";
import type {
  DispatchEvaluationRequest,
  EvaluationRunQueueMessage,
} from "@api-agent-inspector/shared";
import { dispatchRequestPath } from "@api-agent-inspector/shared";
import { makeCloudflareQueueLayer } from "./cloudflare_queue.js";
import { Dispatcher } from "./dispatcher.js";

export interface Env {
  DISPATCH_SERVICE_TOKEN: string;
  EVALUATION_RUNS_QUEUE: Queue<EvaluationRunQueueMessage>;
}

const makeRuntime = (env: Env) =>
  ManagedRuntime.make(
    Dispatcher.layer.pipe(
      Layer.provide(makeCloudflareQueueLayer(env.EVALUATION_RUNS_QUEUE)),
    ),
  );

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function timingSafeEqual(a: string, b: string) {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const length = Math.max(aBytes.length, bBytes.length);

  let diff = aBytes.length === bBytes.length ? 0 : 1;
  for (let index = 0; index < length; index += 1) {
    diff |= (aBytes[index] ?? 0) ^ (bBytes[index] ?? 0);
  }

  return diff === 0;
}

function isAuthorized(request: Request, env: Env) {
  const authorization = request.headers.get("authorization") ?? "";
  return timingSafeEqual(authorization, `Bearer ${env.DISPATCH_SERVICE_TOKEN}`);
}

function parseDispatchRequest(body: unknown): DispatchEvaluationRequest | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }

  const { evaluationId, tenantId, runs } = body as Record<string, unknown>;

  if (typeof evaluationId !== "string" || evaluationId.length === 0) {
    return null;
  }

  if (typeof tenantId !== "string" || !uuidPattern.test(tenantId)) {
    return null;
  }

  if (!Array.isArray(runs) || runs.length === 0) {
    return null;
  }

  const parsedRuns: DispatchEvaluationRequest["runs"] = [];

  for (const run of runs) {
    if (typeof run !== "object" || run === null) {
      return null;
    }

    const { runId, runInternalId, attempt } = run as Record<string, unknown>;

    if (typeof runId !== "string" || runId.length === 0) {
      return null;
    }

    if (!Number.isSafeInteger(runInternalId) || (runInternalId as number) < 1) {
      return null;
    }

    if (!Number.isSafeInteger(attempt) || (attempt as number) < 1) {
      return null;
    }

    parsedRuns.push({
      runId,
      runInternalId: runInternalId as number,
      attempt: attempt as number,
    });
  }

  return { evaluationId, tenantId, runs: parsedRuns };
}

const handleRequest = Effect.fn("handleRequest")(function* (
  request: Request,
  env: Env,
) {
  const url = new URL(request.url);

  if (url.pathname === "/" && request.method === "GET") {
    return json({ worker: "api-agent-inspector-dispatch-worker" }, 200);
  }

  if (url.pathname !== dispatchRequestPath) {
    return new Response("not found", { status: 404 });
  }

  if (request.method !== "POST") {
    return new Response("method not allowed", {
      status: 405,
      headers: { allow: "POST" },
    });
  }

  if (!isAuthorized(request, env)) {
    return new Response("unauthorized", { status: 401 });
  }

  const bodyExit = yield* Effect.exit(
    Effect.tryPromise({
      try: () => request.json() as Promise<unknown>,
      catch: () => new Error("invalid json body"),
    }),
  );

  if (Exit.isFailure(bodyExit)) {
    return new Response("invalid json body", { status: 400 });
  }

  const dispatchRequest = parseDispatchRequest(bodyExit.value);

  if (!dispatchRequest) {
    return json(
      {
        error:
          "invalid dispatch request: expected { evaluationId, tenantId, runs: [{ runId, runInternalId, attempt }] }",
      },
      400,
    );
  }

  const { evaluationId } = dispatchRequest;
  const runCount = dispatchRequest.runs.length;

  yield* Effect.logInfo("dispatch.received", { evaluationId, runCount });

  const dispatcher = yield* Dispatcher;
  const dispatchExit = yield* Effect.exit(dispatcher.dispatch(dispatchRequest));

  if (Exit.isFailure(dispatchExit)) {
    yield* Effect.logError("dispatch.publish_failed", {
      evaluationId,
      runCount,
    });
    return json({ error: "failed to publish dispatch request" }, 500);
  }

  return json(
    {
      accepted: true,
      evaluationId: dispatchRequest.evaluationId,
      runCount: dispatchRequest.runs.length,
    },
    202,
  );
});

export default {
  fetch: async (request: Request, env: Env): Promise<Response> => {
    const runtime = makeRuntime(env);

    try {
      return await runtime.runPromise(handleRequest(request, env));
    } catch {
      return new Response("internal server error", { status: 500 });
    } finally {
      await runtime.dispose();
    }
  },
};
