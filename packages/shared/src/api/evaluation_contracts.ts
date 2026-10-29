import type {
  EvaluationAgentId,
  EvaluationAreaId,
  EvaluationAuthMethod,
  WebhookTrigger,
} from "../common/ids.js";
import type { EvaluationSharedPins } from "../evaluation/configuration_snapshot.js";
import type {
  EvaluationRunStatus,
  EvaluationStatus,
  StatusPeriod,
} from "../status/evaluation_status.js";

export interface CreateEvaluationRequest {
  apiId: string;
  agentIds: EvaluationAgentId[];
  agentProfileIds?: string[];
  areaIds: EvaluationAreaId[];
  shared: EvaluationSharedPins;
  authentication: {
    method: EvaluationAuthMethod;
  };
  sandbox: {
    url: string;
  };
  webhook?: {
    event: string;
    trigger: WebhookTrigger;
  };
  scenario?: string;
}

export interface EvaluationRunSummary {
  id: string;
  agentId: EvaluationAgentId;
  taskKey: string;
  status: EvaluationRunStatus;
  createdAt: string;
  updatedAt: string;
  statusHistory: StatusPeriod<EvaluationRunStatus>[];
}
export interface CreateEvaluationResponse {
  id: string;
  status: EvaluationStatus;
  createdAt: string;
  updatedAt: string;
  statusHistory: StatusPeriod<EvaluationStatus>[];
  runCount: number;
  runs: EvaluationRunSummary[];
}
