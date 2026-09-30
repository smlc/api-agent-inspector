import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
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

if (
  !Number.isInteger(database.port) ||
  database.port < 1 ||
  database.port > 65535
) {
  throw new Error("LOCAL_PG_PORT must be an integer from 1 to 65535");
}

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
  HOST: "localhost",
  LOG_LEVEL: process.env.LOCAL_LOG_LEVEL ?? "info",
  APP_KEY:
    process.env.LOCAL_APP_KEY ??
    "api-agent-inspector-local-dev-key-not-for-production",
  APP_URL: process.env.LOCAL_APP_URL ?? "https://api.localhost:1355",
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

const migrationEnv = { ...apiEnv, PORT: "3333" };
const apiServerEnv = { ...apiEnv };
delete apiServerEnv.PORT;

const wranglerEnv = {
  ...inheritedEnv,
  PATH: commandPath,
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

const stopDatabase = async () => {
  await runCommand(dockerCli, ["compose", "stop", "postgres"]).catch(
    (error) => {
      console.error(`Could not stop local PostgreSQL: ${error.message}`);
    },
  );
};

const startLocalServices = async () => {
  const commands = [
    [
      "pnpm",
      [
        "--filter",
        "@api-agent-inspector/worker",
        "exec",
        "wrangler",
        "dev",
        "--local",
        "--config",
        "../dispatch-worker/wrangler.jsonc",
        "--config",
        "wrangler.jsonc",
      ],
      wranglerEnv,
    ],
    ["pnpm", ["--filter", "api", "dev:portless"], apiServerEnv],
  ];

  const children = commands.map(([command, args, env]) =>
    spawn(command, args, {
      cwd: root,
      env,
      stdio: "inherit",
      detached: process.platform !== "win32",
    }),
  );

  const exits = children.map(
    (child) =>
      new Promise((resolve) => {
        child.once("error", (error) => {
          console.error(error.message);
          resolve({ code: 1, signal: null });
        });
        child.once("exit", (code, signal) => resolve({ code, signal }));
      }),
  );

  let stopping = false;
  let receivedSignal = false;
  let exitCode = 0;
  const terminateChildren = (signal) => {
    if (stopping) {
      return;
    }
    stopping = true;
    for (const child of children) {
      if (!child.pid) {
        continue;
      }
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
    terminateChildren(signal);
  };

  const onSigint = () => handleSignal("SIGINT");
  const onSigterm = () => handleSignal("SIGTERM");
  process.once("SIGINT", onSigint);
  process.once("SIGTERM", onSigterm);

  const firstExit = await Promise.race(exits);
  if (!stopping) {
    exitCode = firstExit.code ?? 1;
    terminateChildren("SIGTERM");
  }
  await Promise.all(exits);
  process.removeListener("SIGINT", onSigint);
  process.removeListener("SIGTERM", onSigterm);
  await stopDatabase();
  process.exitCode = receivedSignal ? 0 : exitCode;
};

try {
  await runCommand(dockerCli, [
    "compose",
    "up",
    "--detach",
    "--wait",
    "postgres",
  ]);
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
  console.info(
    "Starting the API, Dispatch Worker, and Evaluation Worker with local Queue, R2, and Sandbox bindings.",
  );
  await startLocalServices();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  await stopDatabase();
  process.exitCode = 1;
}
