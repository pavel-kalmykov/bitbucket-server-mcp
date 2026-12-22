import { describe, test, expect } from "vitest";
import { Writable } from "node:stream";
import { runCli } from "../../../cli/app.js";

function fakeProcess() {
  const out = { stdout: "", stderr: "" };
  const stdout = new Writable({
    write(chunk, _encoding, callback) {
      out.stdout += String(chunk);
      callback();
    },
  });
  const stderr = new Writable({
    write(chunk, _encoding, callback) {
      out.stderr += String(chunk);
      callback();
    },
  });
  return {
    proc: {
      stdout,
      stderr,
      env: {},
      exitCode: undefined,
    } as unknown as NodeJS.Process,
    out,
  };
}

async function help(args: string[]): Promise<string> {
  const { proc, out } = fakeProcess();
  await runCli(args, proc);
  return out.stdout;
}

describe("command help", () => {
  test("prints the root help with route briefs", async () => {
    const out = await help(["--help"]);
    expect(out).toContain("USAGE");
    expect(out).toContain("bbs pr list|view ...");
    expect(out).toContain("bbs repo list|view ...");
    expect(out).toContain("bbs branch list ...");
    expect(out).toContain("bbs auth login|status|logout ...");
    expect(out).toContain("Bitbucket Server from the terminal");
    expect(out).toContain("Work with pull requests");
    expect(out).toContain("Work with repositories");
    expect(out).toContain("Work with branches");
    expect(out).toContain("Manage login and credentials");
  });

  test("prints repo list help", async () => {
    const out = await help(["repo", "list", "--help"]);
    expect(out).toContain("List repositories of a project");
    expect(out).toContain(
      "Project key (defaults to the configured default project)",
    );
    expect(out).toContain("Stop after this many repositories");
    expect(out).toContain("Emit raw JSON instead of a formatted table");
  });

  test("prints repo view help", async () => {
    const out = await help(["repo", "view", "--help"]);
    expect(out).toContain("Show one repository in detail");
    expect(out).toContain("Emit raw JSON");
    expect(out).toContain("Repository as project/slug");
  });

  test("prints pr list help", async () => {
    const out = await help(["pr", "list", "--help"]);
    expect(out).toContain("List pull requests of a repository");
    expect(out).toContain("Repository as project/slug");
    expect(out).toContain("Project key (alternative to --repo)");
    expect(out).toContain("Pull request state filter");
    expect(out).toContain("[OPEN|ALL|MERGED|DECLINED, default = OPEN]");
    expect(out).toContain("Stop after this many pull requests");
    expect(out).toContain("Emit raw JSON instead of a formatted table");
  });

  test("prints pr view help", async () => {
    const out = await help(["pr", "view", "--help"]);
    expect(out).toContain("Show one pull request in detail");
    expect(out).toContain("Pull request id");
    expect(out).toContain("Repository as project/slug");
  });

  test("prints branch list help", async () => {
    const out = await help(["branch", "list", "--help"]);
    expect(out).toContain("List branches of a repository");
    expect(out).toContain("Filter branches by text");
    expect(out).toContain("Stop after this many branches");
  });

  test("prints auth login help", async () => {
    const out = await help(["auth", "login", "--help"]);
    expect(out).toContain(
      "Log in to a Bitbucket Server instance with a personal access token",
    );
    expect(out).toContain(
      "Bitbucket base URL (required with --token or --stdin)",
    );
    expect(out).toContain(
      "Personal access token (not recommended for shared shells)",
    );
    expect(out).toContain(
      "Read the token from stdin, e.g. bbs auth login --stdin < token.txt",
    );
    expect(out).toContain(
      "Store the token in hosts.yml (0600) instead of the OS keyring",
    );
  });

  test("prints auth status and logout help", async () => {
    expect(await help(["auth", "status", "--help"])).toContain(
      "Show the active host, user and token source",
    );
    expect(await help(["auth", "logout", "--help"])).toContain(
      "Remove the stored token for the active host",
    );
  });
});
