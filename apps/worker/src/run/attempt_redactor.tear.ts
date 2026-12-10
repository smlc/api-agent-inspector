import { assert, choice, expect, host, test, type Choice } from "@anomaly/tear/mbt";
import { AttemptRedactor, freeText } from "./attempt_redactor.js";

type Act =
  | { op: "register"; secret: string }
  | { op: "redact"; text: string };

interface Snap {
  outputs: string[];
}

interface State {
  secrets: string[];
  redacts: number;
}

class RedactorApp {
  private readonly redactor = new AttemptRedactor();
  readonly outputs: string[] = [];

  register(secret: string): void {
    this.redactor.register(secret);
  }

  redact(text: string): string {
    const output = this.redactor.text(freeText(text));
    this.outputs.push(output);
    return output;
  }
}

const redactorHost = host<RedactorApp, Act, string | null, Snap>({
  open: () => new RedactorApp(),
  act: (app, action) => {
    if (action.op === "register") {
      app.register(action.secret);
      return null;
    }
    return app.redact(action.text);
  },
  observe: async (app) => ({ outputs: [...app.outputs] }),
});

export default test<Act, State, { redactor: typeof redactorHost }>({
  id: "attempt-redactor-secrets",
  maxSteps: 12,
  hosts: { redactor: redactorHost },
  state: () => ({ secrets: [], redacts: 0 }),
  choices(): Choice<Act>[] {
    return [
      choice<Act>({ op: "register", secret: "s3cret" }),
      choice<Act>({ op: "register", secret: "token-abc" }),
      choice<Act>({ op: "register", secret: "hunter2" }),
      choice<Act>({ op: "redact", text: "auth s3cret ok" }, 2),
      choice<Act>({ op: "redact", text: "token-abc" }, 2),
      choice<Act>({ op: "redact", text: "benign text" }),
      choice<Act>({ op: "redact", text: "hunter2 and s3cret" }, 2),
    ];
  },
  act(w, action) {
    if (action.op === "register" && !w.state.secrets.includes(action.secret)) {
      w.state.secrets.push(action.secret);
    }
    if (action.op === "redact") {
      w.state.redacts += 1;
    }
    w.hosts.redactor.send(action);
  },
  reply(w, sent, replyValue) {
    if (sent.action.op !== "redact" || typeof replyValue !== "string") {
      return;
    }
    for (const secret of w.state.secrets) {
      assert(
        !replyValue.includes(secret),
        "secret-never-in-output",
        `output ${JSON.stringify(replyValue)} contains registered secret ${JSON.stringify(secret)}`,
      );
    }
  },
  check(w) {
    expect(w.snapshots.redactor.outputs.length, "output-count").toEqual(
      w.state.redacts,
    );
  },
});
