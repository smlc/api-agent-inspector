import { vi } from "vitest";

export interface CapturedRunStep {
  message: string;
  [field: string]: unknown;
}

export function captureRunSteps() {
  const lines: unknown[][] = [];
  const spies = [
    vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
      lines.push(args);
    }),
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      lines.push(args);
    }),
  ];

  return {
    restore: () => spies.forEach((spy) => spy.mockRestore()),
    steps: (): CapturedRunStep[] =>
      lines
        .map((args) => args.slice(1))
        .filter(
          (parts) =>
            typeof parts[0] === "string" && parts[0].startsWith("run."),
        )
        .map(([message, fields]) => ({
          message: message as string,
          ...(fields as Record<string, unknown>),
        })),
  };
}
