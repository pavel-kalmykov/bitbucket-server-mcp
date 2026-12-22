import { buildApplication, buildRouteMap, run, text_en } from "@stricli/core";
import type { ApplicationText } from "@stricli/core";
import { prCommands } from "./commands/pr.js";
import { repoCommands, branchCommands } from "./commands/repo.js";
import { authCommands } from "./commands/auth.js";

export function errorMessage(exc: unknown): string {
  return exc instanceof Error ? exc.message : String(exc);
}

export const text: ApplicationText = {
  ...text_en,
  exceptionWhileRunningCommand(exc) {
    return `Error: ${errorMessage(exc)}`;
  },
  exceptionWhileLoadingCommandContext(exc) {
    return `Error: ${errorMessage(exc)}`;
  },
};

export const app = buildApplication(
  buildRouteMap({
    routes: {
      pr: buildRouteMap({
        routes: prCommands,
        docs: { brief: "Work with pull requests" },
      }),
      repo: buildRouteMap({
        routes: repoCommands,
        docs: { brief: "Work with repositories" },
      }),
      branch: buildRouteMap({
        routes: branchCommands,
        docs: { brief: "Work with branches" },
      }),
      auth: buildRouteMap({
        routes: authCommands,
        docs: { brief: "Manage login and credentials" },
      }),
    },
    docs: { brief: "Bitbucket Server from the terminal" },
  }),
  {
    name: "bbs",
    scanner: { caseStyle: "allow-kebab-for-camel" },
    localization: { text },
    determineExitCode: () => 1,
  },
);

export async function runCli(
  argv: readonly string[],
  proc: NodeJS.Process = process,
): Promise<void> {
  await run(app, argv, { process: proc });
  if (typeof proc.exitCode === "number" && proc.exitCode < 0) {
    proc.exitCode = 2;
  }
}
