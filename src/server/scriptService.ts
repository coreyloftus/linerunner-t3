import fs from "fs";
import path from "path";
import { DEMO_PROJECT, LOCAL_SOURCE_ENABLED, type DataSource } from "~/lib/sources";
import { showSizeError } from "~/lib/script-limits";
import demoScript from "../../data/sceneData/the-importance-of-being-earnest.json";
import { addShow, findShow, readPublicShows, readSharedShows, readShows } from "./store";

// Bundled shows live outside public/ so the site never serves them as files
const LOCAL_DIRECTORY = path.join(process.cwd(), "data/sceneData");

export interface ProjectJSON {
  project: string;
  scenes: SceneJSON[];
  characters?: string[]; // Optional for backward compatibility
  sharedBy?: string; // Owner's email, set on shows shared with the user
}

export interface LineJSON {
  characters: string[];
  line: string;
  sung?: boolean;
}

export interface SceneJSON {
  title: string;
  lines: LineJSON[];
}

// Shapes accepted on read, before normalization to LineJSON/ProjectJSON
export interface RawLine {
  characters?: unknown;
  character?: unknown;
  line?: unknown;
  sung?: boolean;
}

export interface RawScene {
  title?: unknown;
  lines?: RawLine[];
}

export interface RawProject {
  project?: unknown;
  scenes?: RawScene[];
  characters?: unknown;
}

export interface GetAllResponse {
  projects: string[];
  allData: ProjectJSON[];
}

type SaveResult = { success: boolean; message: string };

const fail = (message: string): SaveResult => ({ success: false, message });

const EMPTY: GetAllResponse = { projects: [], allData: [] };

const toResponse = (allData: ProjectJSON[]): GetAllResponse => ({
  projects: allData.map((doc) => doc.project),
  allData,
});

export class ScriptService {
  // Scripts on disk and in Firestore predate the current schema: older lines
  // store a single `character: string`, and some files hold an array of
  // projects rather than one. Normalize both on read so a legacy document
  // cannot take down the whole data source.
  static normalizeLine(line: RawLine): LineJSON {
    const characters = Array.isArray(line?.characters)
      ? line.characters.filter((c): c is string => typeof c === "string")
      : typeof line?.character === "string" && line.character
        ? [line.character]
        : [];

    return {
      characters,
      line: typeof line?.line === "string" ? line.line : "",
      ...(line?.sung ? { sung: true } : {}),
    };
  }

  static normalizeProject(project: RawProject): ProjectJSON {
    const rawScenes = Array.isArray(project?.scenes) ? project.scenes : [];
    const scenes: SceneJSON[] = rawScenes.map((scene) => ({
      title: typeof scene?.title === "string" ? scene.title : "",
      lines: Array.isArray(scene?.lines)
        ? scene.lines.map((line) => this.normalizeLine(line))
        : [],
    }));

    const declared = Array.isArray(project?.characters)
      ? project.characters.filter((c): c is string => typeof c === "string")
      : [];

    return {
      project: typeof project?.project === "string" ? project.project : "",
      scenes,
      characters:
        declared.length > 0 ? declared : this.generateCharactersFromScenes(scenes),
    };
  }

  // Helper function to generate characters array from scenes
  static generateCharactersFromScenes(scenes: SceneJSON[]): string[] {
    const charactersSet = new Set<string>();
    (scenes ?? []).forEach((scene) => {
      (scene?.lines ?? []).forEach((line) => {
        // Use characters array (new schema)
        (line?.characters ?? []).forEach((char) => charactersSet.add(char));
      });
    });
    return Array.from(charactersSet).sort();
  }

  // Load scripts from local files
  static async getLocalScripts(): Promise<GetAllResponse> {
    if (!LOCAL_SOURCE_ENABLED) return EMPTY;
    const files = fs.readdirSync(LOCAL_DIRECTORY);
    const allData: ProjectJSON[] = files
      .filter((file) => file.endsWith(".json") && !file.endsWith(".voices.json"))
      .map((file) => {
        const data = fs.readFileSync(path.join(LOCAL_DIRECTORY, file), "utf8");
        // A file may hold a single project or an array of them
        const parsed = JSON.parse(data) as RawProject | RawProject[];
        const projects = Array.isArray(parsed) ? parsed : [parsed];
        return projects.map((project) => this.normalizeProject(project));
      })
      .flat();
    return toResponse(allData);
  }

  // Firestore failures show an empty list instead of breaking the page
  private static async load(
    source: DataSource,
    read: () => Promise<ProjectJSON[]>,
  ): Promise<GetAllResponse> {
    try {
      return toResponse(await read());
    } catch (error) {
      console.error(`Error loading ${source} scripts:`, error);
      return EMPTY;
    }
  }

  // Signed-out visitors only get the demo show
  private static async publicShows(signedIn: boolean): Promise<ProjectJSON[]> {
    const allData = (await readPublicShows()).map((doc) => this.normalizeProject(doc));
    if (!allData.some((doc) => doc.project === DEMO_PROJECT)) {
      allData.push(this.normalizeProject(demoScript as RawProject));
    }
    return signedIn ? allData : allData.filter((doc) => doc.project === DEMO_PROJECT);
  }

  static async getScripts(dataSource: DataSource, userId?: string): Promise<GetAllResponse> {
    if (dataSource === "local") return this.getLocalScripts();
    if (dataSource === "public") return this.load(dataSource, () => this.publicShows(!!userId));
    if (!userId) throw new Error("Invalid data source or missing userId for Firestore/shared");
    if (dataSource === "firestore") {
      return this.load(dataSource, async () =>
        (await readShows(userId)).map((doc) => this.normalizeProject(doc)),
      );
    }
    return this.load(dataSource, async () =>
      (await readSharedShows(userId)).map(({ ownerId, content }) => ({
        ...this.normalizeProject(content),
        sharedBy: ownerId,
      })),
    );
  }

  // Finds the user's show by name, rewrites its scenes with fn (or returns fn's error), and saves; null if no such show
  private static async mutateShow(
    userId: string,
    projectName: string,
    fn: (scenes: SceneJSON[]) => SceneJSON[] | string,
    message: string,
  ): Promise<SaveResult | null> {
    const show = await findShow(userId, projectName);
    if (!show) return null;
    const scenes = fn((show.data as ProjectJSON).scenes ?? []);
    if (typeof scenes === "string") return fail(scenes);
    const characters = this.generateCharactersFromScenes(scenes);
    const sizeError = showSizeError({ ...show.data, scenes, characters });
    if (sizeError) return fail(sizeError);
    await show.ref.update({ scenes, characters });
    return { success: true, message };
  }

  // Adds scenes to the user's show with this name, or creates the show
  static async addScenes(
    userId: string,
    projectName: string,
    scenes: SceneJSON[],
  ): Promise<SaveResult> {
    try {
      const added = await this.mutateShow(
        userId,
        projectName,
        (existing) => [...existing, ...scenes],
        `Added to "${projectName}"`,
      );
      if (added) return added;
      const show: ProjectJSON = {
        project: projectName,
        scenes,
        characters: this.generateCharactersFromScenes(scenes),
      };
      const sizeError = showSizeError(show);
      if (sizeError) return fail(sizeError);
      await addShow(userId, show);
      return { success: true, message: `Saved "${projectName}"` };
    } catch (error) {
      console.error("❌ [ScriptService.addScenes] Error:", error);
      return fail((error as Error).message);
    }
  }

  // Replaces one scene, found by title, in the user's show
  static async updateScript(
    userId: string,
    projectName: string,
    sceneTitle: string,
    updatedScript: ProjectJSON,
  ): Promise<SaveResult> {
    const matches = (scene: SceneJSON) => scene.title.trim() === sceneTitle.trim();
    try {
      const updated = await this.mutateShow(
        userId,
        projectName,
        (scenes) => {
          const updatedScene = updatedScript.scenes[0];
          if (!updatedScene) return "No scene data provided";
          if (!scenes.some(matches)) return `Scene "${sceneTitle}" not found in project`;
          return scenes.map((scene) => (matches(scene) ? updatedScene : scene));
        },
        `Scene "${sceneTitle}" in project "${projectName}" updated successfully`,
      );
      return updated ?? fail("Project not found");
    } catch (error) {
      console.error("❌ [ScriptService.updateScript] Error:", error);
      return fail((error as Error).message);
    }
  }
}
