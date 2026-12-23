export interface RepoRef {
  project: string;
  slug: string;
}

export function splitRepo(ref: string | undefined): RepoRef {
  const parts = ref ? ref.split("/") : [];
  const project = parts[0];
  const slug = parts[1];
  if (parts.length !== 2 || !project || !slug) {
    throw new Error("--repo expects project/slug, for example org/website");
  }
  return { project, slug };
}
