import { buildCommand } from "@stricli/core";

interface RepoListFlags {
  project?: string;
  limit?: number;
  json?: boolean;
}

const repoListCommand = buildCommand({
  func: (flags: RepoListFlags) =>
    import("./impl/repo.js").then((m) => m.listRepositories(flags)),
  parameters: {
    flags: {
      project: {
        kind: "parsed",
        parse: String,
        brief: "Project key (defaults to the configured default project)",
        optional: true,
      },
      limit: {
        kind: "parsed",
        parse: Number,
        brief: "Stop after this many repositories",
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
    brief: "List repositories of a project",
  },
});

interface RepoViewFlags {
  json?: boolean;
}

const repoViewCommand = buildCommand({
  func: (flags: RepoViewFlags, repo: string) =>
    import("./impl/repo.js").then((m) => m.viewRepository({ ...flags, repo })),
  parameters: {
    flags: {
      json: {
        kind: "boolean",
        brief: "Emit raw JSON",
        optional: true,
      },
    },
    positional: {
      kind: "tuple",
      parameters: [{ parse: String, brief: "Repository as project/slug" }],
    },
  },
  docs: {
    brief: "Show one repository in detail",
  },
});

interface BranchListFlags {
  repo?: string;
  filter?: string;
  limit?: number;
  json?: boolean;
}

const branchListCommand = buildCommand({
  func: (flags: BranchListFlags) =>
    import("./impl/branch.js").then((m) => m.listBranches(flags)),
  parameters: {
    flags: {
      repo: {
        kind: "parsed",
        parse: String,
        brief: "Repository as project/slug",
        optional: true,
      },
      filter: {
        kind: "parsed",
        parse: String,
        brief: "Filter branches by text",
        optional: true,
      },
      limit: {
        kind: "parsed",
        parse: Number,
        brief: "Stop after this many branches",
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
    brief: "List branches of a repository",
  },
});

export const repoCommands = {
  list: repoListCommand,
  view: repoViewCommand,
};

export const branchCommands = {
  list: branchListCommand,
};
