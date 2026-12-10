import type { SandboxCredentialStore } from "./sandbox_credential_store.js";
import type { SandboxEgressGatewayProps } from "./sandbox_egress_gateway.js";
import {
  needsTrustedEgressCertificate,
  type SandboxStartupPolicy,
} from "./sandbox_startup_policy.js";

type EgressGateway = Parameters<Container["interceptOutboundHttps"]>[1];

const EGRESS_CA_PATH = "/etc/cloudflare/certs/cloudflare-containers-ca.crt";
const EGRESS_CA_TRUST_TIMEOUT_SECONDS = 120;
const EGRESS_CA_WAIT_ATTEMPTS = 20;
const EGRESS_CA_WAIT_INTERVAL_SECONDS = 0.5;

function hasStrictEgressPolicy(policy: SandboxStartupPolicy): boolean {
  return (
    policy.allowedHosts.length > 0 || policy.outboundCredentials.length > 0
  );
}

function causeName(cause: unknown): string {
  return cause instanceof Error ? cause.name : "unknown";
}

export class SandboxEgress {
  private trustedCertificate = false;
  private catchAllRegistered = false;

  constructor(
    private readonly container: Container,
    private readonly credentials: SandboxCredentialStore,
    private readonly openGateway: (
      props: SandboxEgressGatewayProps,
    ) => EgressGateway,
    private readonly sandboxId: string,
  ) {}

  forgetCertificate(): void {
    this.trustedCertificate = false;
    this.catchAllRegistered = false;
  }

  async register(policy: SandboxStartupPolicy): Promise<void> {
    const credentials = await this.credentials.outboundRules();
    const hosts = new Set<string>([
      ...policy.allowedHosts,
      ...policy.outboundCredentials.map((target) => target.host),
      ...credentials.map((credential) => credential.host),
    ]);
    if (hosts.size === 0 && !policy.allowInternet) {
      return;
    }

    const gateway = this.openGateway({
      allowInternet: policy.allowInternet,
      allowedHosts: policy.allowedHosts,
      credentials,
      recordedTargetHosts: policy.recordedTargetHosts,
      sandboxId: this.sandboxId,
      recordingScope: {
        evaluationId: policy.evaluationId,
        runId: policy.runId,
        attempt: policy.attempt,
      },
    });
    for (const host of hosts) {
      await this.container.interceptOutboundHttps(host, gateway);
    }
    if (policy.allowInternet) {
      try {
        await this.container.interceptOutboundHttps("*", gateway);
        this.catchAllRegistered = true;
      } catch (cause) {
        this.catchAllRegistered = false;
        console.warn("egress.catch_all_registration_failed", {
          evaluationId: policy.evaluationId,
          runId: policy.runId,
          attempt: policy.attempt,
          causeName: causeName(cause),
        });
      }
    }
  }

  async ensureTrusted(policy: SandboxStartupPolicy): Promise<void> {
    if (!needsTrustedEgressCertificate(policy) || this.trustedCertificate) {
      return;
    }
    const strict = hasStrictEgressPolicy(policy);
    if (!strict && !this.catchAllRegistered) {
      return;
    }

    try {
      // The runtime CA appears once an HTTPS intercept is registered; wait for it
      // instead of racing the sidecar.
      const process = await this.container.exec([
        "sh",
        "-c",
        `for i in $(seq 1 ${EGRESS_CA_WAIT_ATTEMPTS}); do [ -f ${EGRESS_CA_PATH} ] && break; sleep ${EGRESS_CA_WAIT_INTERVAL_SECONDS}; done; timeout ${EGRESS_CA_TRUST_TIMEOUT_SECONDS} sh -c "cp ${EGRESS_CA_PATH} /usr/local/share/ca-certificates/cloudflare-containers-ca.crt && update-ca-certificates"`,
      ]);
      const output = await process.output();
      if (output.exitCode !== 0) {
        throw new Error("Failed to trust the sandbox egress CA certificate");
      }
    } catch (cause) {
      if (strict) {
        throw cause;
      }
      console.warn("egress.ca_trust_failed", {
        evaluationId: policy.evaluationId,
        runId: policy.runId,
        attempt: policy.attempt,
        causeName: causeName(cause),
      });
    }
    this.trustedCertificate = true;
  }
}
