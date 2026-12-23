import { buildCommand } from "@stricli/core";

interface AuthLoginFlags {
  url?: string;
  token?: string;
  stdin?: boolean;
  configToken?: boolean;
}

const authLoginCommand = buildCommand({
  func: (flags: AuthLoginFlags) =>
    import("./impl/auth.js").then((m) => m.authLogin(flags)),
  parameters: {
    flags: {
      url: {
        kind: "parsed",
        parse: String,
        brief: "Bitbucket base URL (required with --token or --stdin)",
        optional: true,
      },
      token: {
        kind: "parsed",
        parse: String,
        brief: "Personal access token (not recommended for shared shells)",
        optional: true,
      },
      stdin: {
        kind: "boolean",
        brief:
          "Read the token from stdin, e.g. bbs auth login --stdin < token.txt",
        optional: true,
      },
      configToken: {
        kind: "boolean",
        brief:
          "Store the token in hosts.yml (0600) instead of the OS keyring, for machines without a keyring",
        optional: true,
      },
    },
  },
  docs: {
    brief: "Log in to a Bitbucket Server instance with a personal access token",
  },
});

const authStatusCommand = buildCommand({
  func: () => import("./impl/auth.js").then((m) => m.authStatus()),
  parameters: {},
  docs: {
    brief: "Show the active host, user and token source",
  },
});

const authLogoutCommand = buildCommand({
  func: () => import("./impl/auth.js").then((m) => m.authLogout()),
  parameters: {},
  docs: {
    brief: "Remove the stored token for the active host",
  },
});

export const authCommands = {
  login: authLoginCommand,
  status: authStatusCommand,
  logout: authLogoutCommand,
};
