import type {
  EvaluationAgentId,
  EvaluationAreaId,
  EvaluationAuthMethod,
  WebhookTrigger,
} from "../common/ids.js";

export interface EvaluationConfigurationSnapshot {
  apiId: string;
  apiVersion: string;
  agentIds: EvaluationAgentId[];
  areaIds: EvaluationAreaId[];
  taskKeys: string[];
  sdk: {
    name: string;
    version: string;
  };
  authentication: {
    method: EvaluationAuthMethod;
  };
  sandbox: {
    url: string;
  };
  webhook: {
    event: string;
    trigger: WebhookTrigger;
  } | null;
  scenario: string | null;
}
