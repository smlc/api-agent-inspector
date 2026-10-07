import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { networkInterfaces } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";

const root = dirname(fileURLToPath(import.meta.url));
const dockerDesktopPath = "/Applications/Docker.app/Contents/Resources/bin";
const dockerDesktopCli = join(dockerDesktopPath, "docker");
const dockerCli =
  process.env.WRANGLER_DOCKER_BIN ??
  (existsSync(dockerDesktopCli) ? dockerDesktopCli : "docker");
const dockerCliPath = isAbsolute(dockerCli) ? dirname(dockerCli) : null;
const commandPath = [dockerCliPath, process.env.PATH]
  .filter((part) => typeof part === "string" && part.length > 0)
  .join(delimiter);
const inheritedEnv = Object.fromEntries(
  [
    "CI",
    "COREPACK_HOME",
    "HOME",
    "LANG",
    "LC_ALL",
    "NODE_OPTIONS",
    "NO_COLOR",
    "PNPM_HOME",
    "TEMP",
    "TMPDIR",
  ]
    .filter((name) => process.env[name] !== undefined)
    .map((name) => [name, process.env[name]]),
);

const database = {
  user: process.env.LOCAL_PG_USER ?? "local",
  password: process.env.LOCAL_PG_PASSWORD ?? "local-only",
  name: process.env.LOCAL_PG_DATABASE ?? "api_agent_inspector",
  port: Number(process.env.LOCAL_PG_PORT ?? "5432"),
};
const apiPort = Number(process.env.LOCAL_API_PORT ?? "3333");
const apiHost = "localhost";

if (
  !Number.isInteger(database.port) ||
  database.port < 1 ||
  database.port > 65535
) {
  throw new Error("LOCAL_PG_PORT must be an integer from 1 to 65535");
}
if (!Number.isInteger(apiPort) || apiPort < 1 || apiPort > 65535) {
  throw new Error("LOCAL_API_PORT must be an integer from 1 to 65535");
}

const collectProbeHosts = () => {
  const hosts = new Set([undefined, "0.0.0.0"]);
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses ?? []) {
      hosts.add(address.address);
    }
  }
  return hosts;
};

const canListenOn = (host) =>
  new Promise((resolve) => {
    const server = createServer();
    server.unref();
    server.once("error", (error) => {
      resolve(error.code);
    });
    server.once("listening", () => {
      server.close(() => {
        resolve(null);
      });
    });
    server.listen({ port: apiPort, host });
  });

const describeApiPortHolders = () => {
  try {
    const output = execFileSync(
      "lsof",
      ["-nP", `-iTCP:${apiPort}`, "-sTCP:LISTEN", "-F", "pc"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    const holders = [];
    for (const field of output.split("\n")) {
      if (field.startsWith("p")) {
        const pid = Number(field.slice(1));
        if (pid > 0) {
          holders.push({ command: null, pid });
        }
      } else if (field.startsWith("c")) {
        const holder = holders.at(-1);
        if (holder) {
          holder.command = field.slice(1);
        }
      }
    }
    return holders;
  } catch {
    return [];
  }
};

const assertApiPortAvailable = async () => {
  const ignoredProbeCodes = new Set(["EADDRNOTAVAIL", "EINVAL"]);
  const busyHosts = [];

  for (const host of collectProbeHosts()) {
    const code = await canListenOn(host);
    if (code === null || ignoredProbeCodes.has(code)) {
      continue;
    }
    if (code !== "EADDRINUSE") {
      throw new Error(
        `Could not verify port ${apiPort} on ${host ?? "default host"}: ${code}`,
      );
    }
    busyHosts.push(host ?? "default host");
  }

  if (busyHosts.length === 0) {
    return;
  }

  const holders = describeApiPortHolders();
  const holderList =
    holders.length === 0
      ? "an unidentified process"
      : holders
          .map((holder) => `${holder.command ?? "unknown"} (pid ${holder.pid})`)
          .join(", ");

  throw new Error(
    [
      `Port ${apiPort} is already in use on ${busyHosts.join(", ")}, so the API dev server would silently start on a random port instead of ${apiPort}.`,
      `Held by: ${holderList}`,
      `Free it with \`kill <pid>\`, or list holders with \`lsof -nP -iTCP:${apiPort} -sTCP:LISTEN\`. Set LOCAL_API_PORT to use a different port.`,
    ].join("\n"),
  );
};

const localDatabaseUrl = `postgresql://${encodeURIComponent(database.user)}:${encodeURIComponent(database.password)}@127.0.0.1:${database.port}/${encodeURIComponent(database.name)}`;
const dispatchVarsPath = join(root, "apps/dispatch-worker/.dev.vars");
const dispatchVarsExamplePath = join(
  root,
  "apps/dispatch-worker/.dev.vars.example",
);

if (!existsSync(dispatchVarsPath)) {
  copyFileSync(dispatchVarsExamplePath, dispatchVarsPath);
}

const dispatchTokenLine = readFileSync(dispatchVarsPath, "utf8")
  .split(/\r?\n/)
  .find((line) => /^\s*DISPATCH_SERVICE_TOKEN\s*=/.test(line));
const dispatchToken = dispatchTokenLine
  ?.slice(dispatchTokenLine.indexOf("=") + 1)
  .trim()
  .replace(
    /^(?:"(.*)"|'(.*)')$/,
    (_match, doubleQuoted, singleQuoted) => doubleQuoted ?? singleQuoted,
  );

if (!dispatchToken) {
  throw new Error(
    "apps/dispatch-worker/.dev.vars must define DISPATCH_SERVICE_TOKEN",
  );
}

const dockerEnv = {
  ...inheritedEnv,
  PATH: commandPath,
  WRANGLER_DOCKER_BIN: dockerCli,
  LOCAL_PG_USER: database.user,
  LOCAL_PG_PASSWORD: database.password,
  LOCAL_PG_DATABASE: database.name,
  LOCAL_PG_PORT: String(database.port),
};

const apiEnv = {
  ...inheritedEnv,
  PATH: commandPath,
  NODE_ENV: "development",
  TZ: "UTC",
  HOST: apiHost,
  LOG_LEVEL: process.env.LOCAL_LOG_LEVEL ?? "info",
  APP_KEY:
    process.env.LOCAL_APP_KEY ??
    "api-agent-inspector-local-dev-key-not-for-production",
  APP_URL: process.env.LOCAL_APP_URL ?? `http://${apiHost}:${apiPort}`,
  SESSION_DRIVER: "cookie",
  DB_CONNECTION: "pg",
  DB_HOST: "127.0.0.1",
  DB_PORT: String(database.port),
  DB_USER: database.user,
  DB_PASSWORD: database.password,
  DB_DATABASE: database.name,
  DISPATCH_WORKER_URL: "http://localhost:8787",
  DISPATCH_SERVICE_TOKEN: dispatchToken,
};

const migrationEnv = { ...apiEnv, PORT: String(apiPort) };

const turboEnv = {
  ...inheritedEnv,
  PATH: commandPath,
  LOCAL_PG_USER: database.user,
  LOCAL_PG_PASSWORD: database.password,
  LOCAL_PG_DATABASE: database.name,
  LOCAL_PG_PORT: String(database.port),
  NODE_ENV: "development",
  TZ: "UTC",
  HOST: apiHost,
  LOG_LEVEL: process.env.LOCAL_LOG_LEVEL ?? "info",
  APP_KEY: apiEnv.APP_KEY,
  APP_URL: apiEnv.APP_URL,
  PORT: String(apiPort),
  SESSION_DRIVER: "cookie",
  DB_CONNECTION: "pg",
  DB_HOST: "127.0.0.1",
  DB_PORT: String(database.port),
  DB_USER: database.user,
  DB_PASSWORD: database.password,
  DB_DATABASE: database.name,
  DISPATCH_WORKER_URL: "http://localhost:8787",
  DISPATCH_SERVICE_TOKEN: dispatchToken,
  WRANGLER_DOCKER_BIN: dockerCli,
  CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: localDatabaseUrl,
};

const runCommand = (command, args, env = dockerEnv) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env,
      stdio: "inherit",
    });

    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(
            `${command} exited with ${signal === null ? `code ${code}` : `signal ${signal}`}`,
          ),
        );
      }
    });
  });

let databaseStarted = false;

const stopDatabase = async () => {
  if (!databaseStarted) {
    return;
  }
  await runCommand(dockerCli, ["compose", "stop", "postgres"]).catch(
    (error) => {
      console.error(`Could not stop local PostgreSQL: ${error.message}`);
    },
  );
};

const startLocalServices = async () => {
  const child = spawn(
    "pnpm",
    [
      "exec",
      "turbo",
      "run",
      "dev",
      "--filter=api",
      "--filter=@api-agent-inspector/worker",
      "--filter=@api-agent-inspector/local-postgres",
    ],
    {
      cwd: root,
      env: turboEnv,
      stdio: "inherit",
      detached: process.platform !== "win32",
    },
  );

  let receivedSignal = false;
  const terminateTurbo = (signal) => {
    if (child.pid) {
      try {
        process.kill(
          process.platform === "win32" ? child.pid : -child.pid,
          signal,
        );
      } catch {
        child.kill(signal);
      }
    }
  };
  const handleSignal = (signal) => {
    receivedSignal = true;
    terminateTurbo(signal);
  };

  const onSigint = () => handleSignal("SIGINT");
  const onSigterm = () => handleSignal("SIGTERM");
  process.once("SIGINT", onSigint);
  process.once("SIGTERM", onSigterm);

  const result = await new Promise((resolve) => {
    child.once("error", (error) => resolve({ code: 1, error }));
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
  process.removeListener("SIGINT", onSigint);
  process.removeListener("SIGTERM", onSigterm);
  if ("error" in result) {
    console.error(result.error.message);
    process.exitCode = 1;
  } else {
    process.exitCode = receivedSignal ? 0 : (result.code ?? 1);
  }
  await stopDatabase();
};

try {
  await assertApiPortAvailable();
  await runCommand(dockerCli, [
    "compose",
    "up",
    "--detach",
    "--wait",
    "postgres",
  ]);
  databaseStarted = true;
  console.info("Local PostgreSQL is ready; applying API migrations.");
  await runCommand(
    "pnpm",
    ["--filter", "api", "exec", "node", "ace", "migration:run"],
    migrationEnv,
  );
  await runCommand(
    "pnpm",
    ["exec", "prettier", "--write", "apps/api/database/schema.ts"],
    migrationEnv,
  );
  console.info("Starting the local services in the Turbo multiplex view.");
  await startLocalServices();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  await stopDatabase();
  process.exitCode = 1;
}
