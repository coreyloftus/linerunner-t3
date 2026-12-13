import { z } from "zod";

// Bundled shows ("local") are a dev-only source
export const LOCAL_SOURCE_ENABLED = process.env.NODE_ENV !== "production";

// Where a show list comes from: bundled files, the signed-in user's shows, public shows, or shows shared with the user
export const dataSourceSchema = z.enum(["local", "firestore", "public", "shared"]);
export type DataSource = z.infer<typeof dataSourceSchema>;

// The one public-domain show signed-out visitors can try
export const DEMO_PROJECT = "The Importance of Being Earnest";

// Key for a show in the per-user "my character" map
export const showKey = (source: string, project: string) =>
  `${source}:${project}`;

// Builds the ?project=&source=&character=&scene= query the app reads on load
export function selectionQuery({
  project,
  source,
  character,
  scene,
}: {
  project: string;
  source: string;
  character?: string;
  scene?: string;
}) {
  const params = new URLSearchParams({ project, source });
  if (character) params.set("character", character);
  if (scene) params.set("scene", scene);
  return `?${params.toString()}`;
}
