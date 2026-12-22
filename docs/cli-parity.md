# CLI parity reference: bbs vs gh and glab

**Status:** living document. Update it as new comparisons are gathered or
when bbs changes behaviour.
**Last updated:** 2026-12-21.

Scope: `auth login`, `auth status`, `auth logout`, `repo list`, `repo view`,
`branch list`, `pr list`, `pr view`.

## Evidence

- **gh 2.103.3** on macOS, against `github.com`.
- **glab 1.139.0** on macOS, against a local GitLab CE 19.7.0
  (`http://localhost:8929`), project `demo/website` with merge request `!1`.
- **bbs** from `feat/bbs-cli` after the formatting pass, against a local
  Bitbucket DC 10.2 (`http://localhost:7990`), project `DEMO` with
  repository `website` and pull request `#1`.
- glab output templates also read from `gitlab-org/cli` at `3bb9958`.

Outputs marked `(tty)` were captured through a pseudo-terminal
(`script -q /dev/null`); `(pipe)` means stdout was not a terminal.

## Cross-cutting

### Repository selection

|                          | gh                                                                                   | glab                                              | bbs                                                           |
| ------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------- | ------------------------------------------------------------- |
| Implicit repository      | Yes: from the current directory's git remote                                         | Yes: from the current directory's git remote      | No                                                            |
| Explicit flag            | `-R, --repo [HOST/]OWNER/REPO` on `pr` commands; `repo view` takes a positional      | `-R, --repo` or positional; accepts full git URLs | `--repo project/slug` (or `--project` on `repo list`)         |
| Outside a git repository | `repo view` and `pr list` fail with `failed to run git: fatal: not a git repository` | falls back to configured host                     | error: `--repo expects project/slug, for example org/website` |

bbs currently requires the repository on every command and never reads the
git remote. Both reference CLIs make the current checkout the default and
only ask for a flag when the user is somewhere else.

### Output modes

|         | gh                                                                                  | glab                                                           | bbs                                                                                                                         |
| ------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Default | TTY table with truncated cells and relative times; tab-separated lines when piped   | `tableprinter` with `SetIsTTY`; tab-separated lines when piped | Table and headings in TTY; TSV or key/value in pipe (`auth status` stays human text)                                        |
| JSON    | `--json field,field` requires the field list; `--jq` and `--template` operate on it | `-F, --output text\|json`; `--jq`; JSON is the raw API object  | `--json` writes JSON; `repo list` writes the curated row, `pr list` writes the raw response rows; no field selection, no jq |
| Web     | `--web`                                                                             | `-w, --web`                                                    | Not implemented                                                                                                             |

`gh` forces the caller to name JSON fields (`--json nope` replies
`Unknown JSON field: "nope"` with the available list). `glab` returns the
API object whole. bbs sits in between and does it differently per command.

### Limits and pagination

- **gh**: `-L, --limit` (default 30) is a maximum number of items; the
  command pages internally until it reaches it.
- **glab**: `-p/--page`, `-P/--per-page` (default 30) and `--paginate`;
  without `--paginate` it fetches one page. The header says
  `(Page 1 of N)`.
- **bbs**: `--limit` stops after N rows but the underlying page size is
  hardcoded to 100 and there is no way to ask for the next page.

### Errors and exit codes

- **gh** documents: `0` success, `1` failure, `2` cancelled, `4`
  authentication required. Invalid enum values print the valid set and the
  command help:
  `invalid argument "bogus" for "-s, --state" flag: valid values are {open|closed|merged|all}`.
  Unknown commands print `unknown command "branch" for "gh"`. A missing PR
  is `GraphQL: Could not resolve to a PullRequest with the number of
999999.` and exit 1.
- **glab** prints a bordered `ERROR` block with one line of cause and exits
  1:
  `failed to get merge request 999: 404 Not Found.`
  `Failed to retrieve project information.` / `404 Not Found.`
- **bbs** prints one line on a command failure and exits 1, for example
  `Error: com.atlassian.bitbucket.pull.NoSuchPullRequestException: Pull
request 999 does not exist in DEMO/website.` or `Error: --repo expects
project/slug, for example org/website`. An invalid enum prints
  `Expected "BOGUS" to be one of (OPEN|ALL|MERGED|DECLINED)` and exits 2;
  a missing positional argument prints `Expected argument for arg1` and
  also exits 2.

### Help text

- **gh** groups commands by area, documents inherited flags and lists the
  JSON fields and examples.
- **glab** uses a framed layout with description, usage, examples and
  flags.
- **bbs** (stricli) prints compact blocks; the root usage renders as
  `bbs pr list|view ...`, `bbs repo list|view ...` and so on, and flags
  have only short briefs.

## auth status

### gh

```
github.com
  ✓ Logged in to github.com account <user> (keyring)
  - Active account: true
  - Git operations protocol: https
  - Token: <masked>
  - Token scopes: 'admin:gpg_key', 'gist', 'read:org', 'read:project', 'repo', 'workflow'
```

With `GH_TOKEN` set it adds a block for the environment token ahead of the
stored one and exits 1 if it is invalid:

```
github.com
  X Failed to log in to github.com using token (GH_TOKEN)
  - Active account: true
  - The token in GH_TOKEN is invalid.
```

### glab

```
localhost:8929
  ✓ Logged in to localhost:8929 as root (<config path>)
  ✓ Git operations for localhost:8929 configured to use http protocol.
  ✓ API calls for localhost:8929 are made over http protocol.
  ✓ REST API Endpoint: http://localhost:8929/api/v4/
  ✓ GraphQL Endpoint: http://localhost:8929/api/graphql/
  ✓ Token found in configuration file (plaintext): <masked>
  ! To store this token more securely, run glab auth login --hostname localhost:8929 to move it into the operating system keyring.
```

`glab auth status` checks all configured instances by default, including
an unauthenticated `gitlab.com`, and exits 1 when any host fails.
`--hostname` checks one; `--all` states the default explicitly;
`--output json` returns a `hosts` array with `state`, `user`,
`token_source`, protocols and endpoints. `--show-token` prints the token.

### bbs

```
! BITBUCKET_URL and BITBUCKET_TOKEN are set; stored logins are ignored.
  Run `unset BITBUCKET_URL BITBUCKET_TOKEN` to use the stored login.

https://bitbucket.example.com
  + Logged in as <user> (keyring)
```

Without environment variables:

```
https://bitbucket.example.com
  + Logged in as <user> (keyring)
```

A file-stored token reads `(hosts.yml, 0600)`; a missing token reads
`x No token stored for <user>. Run "bbs auth login" again.`; no active
host reads `- Not logged in. Run "bbs auth login".`. Markers are ASCII
(`!`, `+`, `x`, `-`) because source files stay ASCII-only.

bbs has one active host plus optional env override, shown as a separate
notice above the host block. It has no JSON output and no `--show-token`.

## auth login

|                       | gh                                                                       | glab                                                                                               | bbs                                                                |
| --------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Token from stdin      | `--with-token` (stdin only)                                              | `--stdin`                                                                                          | `--stdin`                                                          |
| Token in argument     | Not supported                                                            | `--token`                                                                                          | `--token`                                                          |
| Host                  | `--hostname` (default `github.com`)                                      | `--hostname`, `--api-host`, `--api-protocol`                                                       | `--url` (required with `--token`/`--stdin`)                        |
| Storage               | Keychain with plaintext fallback (`--insecure-storage` forces plaintext) | Keyring when available, else plaintext config with warning (`--insecure-storage` forces plaintext) | Keychain by default; `hosts.yml` (0600) only with `--config-token` |
| Default host          | `github.com`                                                             | Git remote, `GITLAB_HOST`, config `host`, then `gitlab.com`                                        | None; interactive prompt                                           |
| Credential validation | Token exchange / API check                                               | API check                                                                                          | `GET projects?limit=1` before saving                               |
| Git protocol setup    | `--git-protocol ssh\|https`                                              | `--git-protocol`                                                                                   | Not implemented                                                    |
| OAuth                 | Browser/device flow by default                                           | Browser flow (`--web`, `--device` for GitLab 17.9+)                                                | Roadmap (`--oauth`), PAT only                                      |

`gh auth login --with-token` stores the token and prints nothing on
success. glab prints two check lines:

```
✓ Logged in as root
✓ Stored your credentials in the configuration file.
```

bbs prints `Validating the token...`, `Logged in as <user> on <url>`, and
when `--config-token` is used a warning that the file is readable by
anyone with access to it.

A per-version token-creation quirk observed while setting up Bitbucket
10.2 (not a CLI command, but relevant to any future `auth token` command):
`PUT /rest/access-tokens/1.0/users/{user}` creates the token (POST returns
405), the field is `permissions` (not `scopes`), `PR_READ`/`PR_WRITE` are
not valid there, and the response carries both `id` and `token`; the secret
is `token`.

## auth logout

- **gh**: `--hostname` and `--user`; without flags it prompts which host
  and account to remove. It removes local configuration only and prints a
  warning that tokens are not revoked.
- **glab**: `--hostname`; prints `Successfully logged out of <host>`.
- **bbs**: no flags; removes the active host, deletes its keyring entry
  unless the token was in `hosts.yml`, clears `active`, and prints
  `Logged out <user> from <url>.` or `Not logged in.`

bbs cannot log out a named host, does not list or select among multiple
hosts, and does not mention that the PAT remains valid on the server.

## repo list

### gh

`gh repo list [<owner>]` defaults to the authenticated user when no owner
is given and is not tied to the current directory. Piped output is one
repository per line, tab-separated:

```
<owner>/<repo-a>	<repository description>	public, fork	2026-12-21T18:37:10Z
<owner>/<repo-b>	<repository description>	public	2026-12-09T22:24:31Z
```

TTY output has a header and truncates columns:

```
Showing 5 of 42 repositories in @<owner>

NAME                    DESCRIPTION           INFO          UPDATED
<owner>/<repo-a>  <description>  public, fork  about 20 minutes ago
<owner>/<repo-b>  <description>  public        about 11 days ago
```

An empty result prints nothing and exits 0.

### glab

`glab repo list` defaults to projects you own; `--group`, `--user`,
`--all`, `--member`, `--starred`, `--archived`, sort and pagination flags
cover the rest. Pipe and TTY share a header; piped uses tabs:

```
Showing 2 of 2 projects (Page 1 of 1).

Project path	Git URL	Description
demo/api	ssh://git@localhost:2222/demo/api.git
demo/website	ssh://git@localhost:2222/demo/website.git	Demo website repo
```

### bbs

`bbs repo list` requires `--project` (or a `default_project` in
`hosts.yml`, which nothing in the CLI can set):

```
$ bbs repo list --project DEMO
Showing 2 repositories in DEMO

KEY   SLUG     NAME     DESCRIPTION
DEMO  api      api
DEMO  website  website
```

When stdout is not a TTY the heading and padding are dropped and each
repository is one tab-separated line with the same four fields:

```
$ bbs repo list --project DEMO | cat
DEMO\tapi\tapi\t
DEMO\twebsite\twebsite\t
```

Without `--project` it fails with `Error: Project is required. Pass
project or configure defaultProject on the client.`

Differences: no instance-wide listing (Bitbucket has
`GET /rest/api/1.0/repos` in the spec, not yet exposed by our client), no
project-name column, no updated date, no owner/user filter and no
pagination flags. Rows without a description end after NAME. `--json`
emits the curated row (`key`, `slug`, `name`, `description`,
`defaultBranch`).

## repo view

### gh

Positional repository or the current checkout; shows name, description
and the README (`gh repo view` (tty) renders the README; piped output is
`key:\tvalue` metadata followed by `--` and the README). `--json` exposes
`name`, `description`, `defaultBranchRef`, `url`, `isPrivate` and many
more.

### glab

Positional `user/repo`, `group/namespace/repo`, full git URL, or the
current checkout. Text output:

```
name:	Demo / website
description:	Demo website repo
```

TTY adds a bold name, the description, the README when present, or
`(This repository does not have a README file.)`, and
`View this project on GitLab: <url>`. `-F json` returns the API project.

### bbs

`bbs repo view DEMO/website`:

```
DEMO/website (website)
  default branch: master
```

A non-empty description adds a `  description: <text>` line before the
default branch; an empty description omits the line instead of leaving
trailing spaces. When piped the output is key/value metadata:

```
$ bbs repo view DEMO/website | cat
key:\tDEMO
slug:\twebsite
name:\twebsite
description:\t
default_branch:\tmaster
```

Differences: no README, no URL, no visibility, no last-updated date; no
positional default from the current directory. `--json` prints the raw
repository object.

## branch list

Neither reference CLI has a top-level branch command:

```
$ gh branch --help
unknown command "branch" for "gh"

$ glab branch list
ERROR
unknown command "branch" for "glab".
```

Users of gh or glab fetch branches with `gh api repos/<owner>/<repo>/branches`,
`glab api projects/:id/repository/branches` or plain `git branch`. bbs's
`branch list --repo DEMO/website` is an extra command with no precedent:

```
  feature/landing
  master
```

When piped it prints one branch name per line without the marker.

The default branch is never marked with `*`. The Bitbucket branch list
response does not carry the `default` field (only the single-branch GET
does), so `b.default` is always undefined. `--json` prints `displayId` and
`default` per row; `--limit` stops early. There is no filter, creation
date, commit, or remote/local distinction.

## pr list

GitHub calls them pull requests and GitLab calls them merge requests; the
mapping is direct.

### gh

Flags include author, assignee, base, head, draft, label, search, state
(`{open|closed|merged|all}`, default `open`), limit and web. Piped:

```
<number>	<pull request title>	<branch>	OPEN	2026-12-17T00:00:45Z
```

TTY:

```
Showing 1 of 1 open pull request in <owner>/<repo>

ID    TITLE                        BRANCH                       CREATED AT
#<number>  <pull request title>  <branch>  about 4 days ago
```

### glab

Flags cover state (`--all`, `--closed`, `--merged`, default open), author,
assignee, reviewer, source and target branch, label, draft, milestone,
search, dates, order, page and per-page. Piped:

```
Showing 1 open merge request on demo/website. (Page 1)

!1	demo/website!1	Add landing page	(main) ← (feature/landing)
```

State filters are flags rather than an enum; the header states the count
and page; the branch cell shows target first and source second.

### bbs

```
$ bbs pr list --repo DEMO/website
Showing 1 open pull request in DEMO/website

ID  TITLE             BRANCH           AUTHOR  STATE
 1  Add landing page  feature/landing  Admin   OPEN
```

When piped the heading is dropped and each pull request is one
tab-separated line:

```
$ bbs pr list --repo DEMO/website | cat
1\tAdd landing page\tfeature/landing\tAdmin\tOPEN
```

Flags: `--repo`, `--project` (accepted but ignored by the repo parser),
`--state OPEN|ALL|MERGED|DECLINED` (default OPEN, uppercase only),
`--limit`, `--json`.

Differences: heading has a count and lowercased state, columns are sized
from the values and there is no trailing padding; there are no dates and
no target branch, lowercase states are rejected, and there are no
author/label/draft/branch filters. `--json` prints the raw API rows
including every field Bitbucket returned.

## pr view

### gh

```
Walk every page of a paginated list with paginate #<number>
Merged • <author> wants to merge 2 commits into main from <branch> • about 19 days ago
+398 -15 • ✓ Checks passing

<description body>
```

`--comments` adds conversation; `--json` takes any of the fields listed in
help; it accepts number, URL or branch, and with no argument resolves the
PR of the current branch. Piped output is metadata lines, `--`, body.

### glab

Piped:

```
title:	Add landing page
state:	open
author:	root
labels:
assignees:
reviewers:
source_branch:	feature/landing
target_branch:	main
conflicts:	false
comments:	0
number:	1
url:	http://localhost:8929/demo/website/-/merge_requests/1
--
Demo merge request for the CLI
```

TTY:

```
Add landing page !1
open • @root opened less than a minute ago • merge: feature/landing → main

  Demo merge request for the CLI

0 upvotes • 0 downvotes • 0 comments
✓ This merge request has 0 changes.

View this merge request on GitLab: http://localhost:8929/demo/website/-/merge_requests/1
```

It also shows labels, assignees, reviewers, milestone, pipeline status,
conflicts, time tracking and the web URL; `--comments` shows discussions;
`-F json` returns the full merge request.

### bbs

```
$ bbs pr view 1 --repo DEMO/website
#1 Add landing page
open  Admin  feature/landing -> master

Demo pull request for the CLI
```

The second line is state, author and `source -> target`; the description
block is omitted when empty. Missing branches render as `?`. When piped
the output is key/value metadata followed by `--` and the description:

```
$ bbs pr view 1 --repo DEMO/website | cat
id:\t1
title:\tAdd landing page
state:\tOPEN
author:\tAdmin
source_branch:\tfeature/landing
target_branch:\tmaster
--
Demo pull request for the CLI
```

A missing PR
exits 1 with one line:
`Error: com.atlassian.bitbucket.pull.NoSuchPullRequestException: Pull
request 999 does not exist in DEMO/website.`

Differences: no URL, dates, reviewers, reviewers' state, commits, files
or checks.

## Gaps and decisions

| #   | Area                | Finding                                                                                  | Proposal                                                                                | Status                                                                                                                                                       |
| --- | ------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Errors              | Every failure prints a Node stack trace; invalid enum exits with `16777212`              | Catch in `main.ts`, print one line, exit 1 (invalid flag/arg exit 2)                    | Done                                                                                                                                                         |
| 2   | Repo selection      | No git-remote detection; `--repo` always required                                        | Resolve from `git remote -v` when flag is absent, like gh and glab                      | Open                                                                                                                                                         |
| 3   | `repo list`         | Requires `--project` with no way to set a default                                        | Add a default project to `auth login` and/or expose instance-wide `/rest/api/1.0/repos` | Open                                                                                                                                                         |
| 4   | `pr list` alignment | Fixed widths, no target branch, no dates                                                 | Dynamic table like gh/glab plus creation date and target branch                         | Partial: dynamic table and heading done; dates and target branch still missing                                                                               |
| 5   | `pr list` state     | Uppercase enum; `--project` parsed but ignored                                           | Accept case-insensitive values; implement or remove `--project`                         | Open                                                                                                                                                         |
| 6   | `branch list`       | Default branch marker never shown                                                        | Fetch default branch with `getDefault` or mark from repository metadata                 | Open                                                                                                                                                         |
| 7   | `repo view`         | No README, URL or no-arg default; trailing spaces on empty description                   | Align with gh/glab: metadata, README (optional `--branch`), URL                         | Partial: trailing spaces fixed; README, URL and no-arg default still missing                                                                                 |
| 8   | `pr view`           | Minimal fields; no URL or branches                                                       | Add title/state/branch line, URL, branches, dates; optional comments later              | Partial: title/state/author/branches line done; URL, dates and comments still missing                                                                        |
| 9   | `auth status`       | Prose mixes env override with active host; no JSON                                       | Per-host blocks with ASCII markers, separate env notice, optional `--output json`       | Partial: per-host block and separate env notice done; `--output json` still missing                                                                          |
| 10  | `auth logout`       | Only the active host, no `--hostname`, no revoke note                                    | Accept `--hostname`; state that server-side token is unchanged                          | Open                                                                                                                                                         |
| 11  | `--json`            | Shape differs per command and is unselected                                              | Decide between gh-style field selection or glab-style full object; keep consistent      | Open                                                                                                                                                         |
| 12  | TTY                 | TTY/pipe output diverge now: tables with headings in TTY, TSV or key/value lines in pipe | Compute widths and use plain TSV when `!process.stdout.isTTY`                           | Done: format functions take an `isTTY` path, list/view commands emit TSV or key/value lines when piped; `--json` is an explicit field-free structured output |
| 13  | Pagination          | Page size hardcoded; no page advance                                                     | Expose page/per-page or only `--limit` with auto-paging                                 | Open                                                                                                                                                         |

## Revision log

- **2026-12-21**: first version. gh 2.103.3 against github.com, glab
  1.139.0 against GitLab CE 19.7.0, bbs `68a5919` against Bitbucket DC
  10.2.
- **2026-12-21**: formatting pass on bbs without functional changes:
  auth status per-host block with ASCII markers, repo list heading and
  DESCRIPTION column, repo view omits empty description, pr list heading
  and dynamic columns, pr view single header line with branches, and
  one-line errors with exit 1 (2 for argument errors). Repository names
  in quoted gh output redacted to placeholders.
- **2026-12-22**: TTY-aware output for bbs: list and view commands
  print tables with headings in a TTY and TSV or key/value lines when
  piped; `auth status` stays human text. No functional changes.
