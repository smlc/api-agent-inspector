import type { ApiConnectionReference } from "@api-agent-inspector/shared";
import {
  ApiConnectionResolutionError,
  type ApiConnectionFailureReason,
  type ResolvedApiConnection,
} from "../api_connection/api_connection_resolver.js";

export const fakeApiConnection: ResolvedApiConnection = {
  sandboxUrl: "https://api.example.test",
  headers: [
    { name: "Authorization", value: "Bearer synthetic-connection-token" },
    { name: "X-Workspace-Id", value: "synthetic-workspace" },
  ],
};

export class FakeApiConnectionResolver {
  readonly calls: Array<{ tenantId: string; credentialRef: string }> = [];

  constructor(
    private readonly outcome:
      | ApiConnectionFailureReason
      | ApiConnectionResolutionError
      | ResolvedApiConnection = fakeApiConnection,
  ) {}

  async resolve(
    tenantId: string,
    reference: ApiConnectionReference,
  ): Promise<ResolvedApiConnection> {
    this.calls.push({ tenantId, credentialRef: reference.credentialRef });
    if (typeof this.outcome === "string") {
      throw new ApiConnectionResolutionError(this.outcome);
    }
    if (this.outcome instanceof ApiConnectionResolutionError) {
      throw this.outcome;
    }
    return this.outcome;
  }
}
