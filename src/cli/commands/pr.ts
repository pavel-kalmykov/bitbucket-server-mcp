import { buildCommand } from "@stricli/core";

interface PrListFlags {
  repo?: string;
  project?: string;
  state?: "OPEN" | "ALL" | "MERGED" | "DECLINED";
  limit?: number;
  json?: boolean;
}

const prListCommand = buildCommand({
  func: (flags: PrListFlags) =>
    import("./impl/pr.js").then((m) => m.listPullRequests(flags)),
  parameters: {
    flags: {
      repo: {
        kind: "parsed",
        parse: String,
        brief: "Repository as project/slug",
        optional: true,
      },
      project: {
        kind: "parsed",
        parse: String,
        brief: "Project key (alternative to --repo)",
        optional: true,
      },
      state: {
        kind: "enum",
        values: ["OPEN", "ALL", "MERGED", "DECLINED"],
        brief: "Pull request state filter",
        optional: true,
        default: "OPEN",
      },
      limit: {
        kind: "parsed",
        parse: Number,
        brief: "Stop after this many pull requests",
        optional: true,
      },
      json: {
        kind: "boolean",
        brief: "Emit raw JSON instead of a formatted table",
        optional: true,
      },
    },
  },
  docs: {
    brief: "List pull requests of a repository",
  },
});

interface PrViewFlags {
  repo?: string;
  json?: boolean;
}

const prViewCommand = buildCommand({
  func: (flags: PrViewFlags, id: number) =>
    import("./impl/pr.js").then((m) => m.viewPullRequest({ ...flags, id })),
  parameters: {
    positional: {
      kind: "tuple",
      parameters: [{ parse: Number, brief: "Pull request id" }],
    },
    flags: {
      repo: {
        kind: "parsed",
        parse: String,
        brief: "Repository as project/slug",
        optional: true,
      },
      json: {
        kind: "boolean",
        brief: "Emit raw JSON",
        optional: true,
      },
    },
  },
  docs: {
    brief: "Show one pull request in detail",
  },
});

export const prCommands = {
  list: prListCommand,
  view: prViewCommand,
};
