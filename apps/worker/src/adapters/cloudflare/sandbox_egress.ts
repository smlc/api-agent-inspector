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

export class SandboxEgress {
  private trustedCertificate = false;

  constructor(
    private readonly container: Container,
    private readonly credentials: SandboxCredentialStore,
    private readonly openGateway: (
      props: SandboxEgressGatewayProps,
    ) => EgressGateway,
  ) {}

  forgetCertificate(): void {
    this.trustedCertificate = false;
  }

  async register(policy: SandboxStartupPolicy): Promise<void> {
    const credentials = await this.credentials.outboundRules();
    const hosts = new Set<string>([
      ...policy.allowedHosts,
      ...policy.outboundCredentials.map((target) => target.host),
      ...credentials.map((credential) => credential.host),
    ]);
    if (hosts.size === 0) {
      return;
    }

    const gateway = this.openGateway({
      allowInternet: policy.allowInternet,
      allowedHosts: policy.allowedHosts,
      credentials,
    });
    for (const host of hosts) {
      await this.container.interceptOutboundHttps(host, gateway);
    }
  }

  async ensureTrusted(policy: SandboxStartupPolicy): Promise<void> {
    if (!needsTrustedEgressCertificate(policy) || this.trustedCertificate) {
      return;
    }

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
    this.trustedCertificate = true;
  }
}
