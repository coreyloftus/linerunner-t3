"use client";
import { useScriptContext, type ProjectSource } from "~/app/context";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Label } from "./ui/label";
import { useShowData } from "~/hooks/useShowData";
import { selectionQuery } from "~/lib/sources";

const LABEL = "text-base md:text-sm";
const TRIGGER = "h-12 text-base md:h-9 md:text-sm";
// Shared empty list, so a missing source doesn't re-run the URL-sync effect every render
const NO_PROJECTS: string[] = [];

export default function NewScriptSelect({
  onScenePicked,
}: {
  onScenePicked?: () => void;
}) {
  const router = useRouter();

  // add query params to select the project, scene, and character
  const {
    selectedProject,
    setSelectedProject,
    selectedScene,
    setSelectedScene,
    selectedCharacter,
    setSelectedCharacter,
    queryParams,
  } = useScriptContext();
  const { project, scene, character } = queryParams;

  const { bySource, project: selectedShow } = useShowData();
  const localProjects = bySource.local?.projects ?? NO_PROJECTS;
  const publicProjects = bySource.public?.projects ?? NO_PROJECTS;
  const userProjects = bySource.user?.projects ?? NO_PROJECTS;
  const sharedProjects = bySource.shared?.projects ?? NO_PROJECTS;

  // Create hierarchical project list
  const hierarchicalProjects = [
    ...localProjects.map((project) => ({
      name: project,
      type: "local" as const,
    })),
    ...publicProjects.map((project) => ({
      name: project,
      type: "public" as const,
    })),
    ...sharedProjects.map((project) => ({
      name: project,
      type: "shared" as const,
    })),
    ...userProjects.map((project) => ({
      name: project,
      type: "user" as const,
    })),
  ];

  // Unique characters across every line of the selected show
  const characterList = Array.from(
    new Set(
      selectedShow?.scenes
        .flatMap((scene) => scene.lines.flatMap((line) => line.characters))
        .sort((a, b) => a.localeCompare(b)) ?? [],
    ),
  );

  // Scenes that contain the selected character
  const sceneList = selectedCharacter
    ? (selectedShow?.scenes
        .filter((scene) =>
          scene.lines.some((line) =>
            line.characters.includes(selectedCharacter),
          ),
        )
        .sort((a, b) => a.title.localeCompare(b.title)) ?? [])
    : [];

  const handleProjectChange = (compositeValue: string) => {
    const [source, ...nameParts] = compositeValue.split(':');
    const name = nameParts.join(':'); // Handle names containing colons
    setSelectedProject({ name, source: source as ProjectSource });
    // Clear dependent selections when project changes
    setSelectedCharacter("");
    setSelectedScene("");
    router.push(selectionQuery({ project: name, source: source ?? "" }));
  };

  const handleCharacterChange = (newCharacter: string) => {
    setSelectedCharacter(newCharacter);
    // Clear scene selection when character changes
    setSelectedScene("");
    router.push(
      selectionQuery({
        project: selectedProject?.name ?? "",
        source: selectedProject?.source ?? "",
        character: newCharacter,
      }),
    );
  };

  const handleSceneChange = (newScene: string) => {
    setSelectedScene(newScene);
    router.push(
      selectionQuery({
        project: selectedProject?.name ?? "",
        source: selectedProject?.source ?? "",
        character: selectedCharacter,
        scene: newScene,
      }),
    );
    onScenePicked?.();
  };

  useEffect(() => {
    if (project) {
      const projectName = project.toString();
      const sourceParam = queryParams.source as ProjectSource | undefined;

      // If source is provided in URL, use it directly
      let resolvedSource: ProjectSource;
      if (sourceParam && ["public", "shared", "user", "local"].includes(sourceParam)) {
        resolvedSource = sourceParam;
      } else {
        // Legacy URL support: infer source by checking which list contains the project
        resolvedSource = "public";
        if (localProjects.includes(projectName)) {
          resolvedSource = "local";
        } else if (publicProjects.includes(projectName)) {
          resolvedSource = "public";
        } else if (sharedProjects.includes(projectName)) {
          resolvedSource = "shared";
        } else if (userProjects.includes(projectName)) {
          resolvedSource = "user";
        }
      }
      // Keep the previous object when nothing changed, so its dependents don't re-run
      setSelectedProject((prev) =>
        prev?.name === projectName && prev.source === resolvedSource
          ? prev
          : { name: projectName, source: resolvedSource },
      );

      if (character) {
        setSelectedCharacter(character.toString());
      }
      if (scene) {
        setSelectedScene(scene.toString());
      }
    }
  }, [
    project,
    scene,
    character,
    queryParams.source,
    localProjects,
    publicProjects,
    sharedProjects,
    userProjects,
    setSelectedProject,
    setSelectedScene,
    setSelectedCharacter,
  ]);

  // Create composite value for Select (source:name)
  const selectedCompositeValue = selectedProject
    ? `${selectedProject.source}:${selectedProject.name}`
    : "";

  return (
    <div className="flex flex-col gap-5">
      {/* Project Selection */}
      <div className="flex flex-col gap-2">
        <Select onValueChange={handleProjectChange} value={selectedCompositeValue}>
          <Label className={LABEL}>Show</Label>
          <SelectTrigger className={TRIGGER}>
            <SelectValue placeholder="Select Project">
              {selectedProject?.name}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {hierarchicalProjects.map((project, index) => (
              <SelectItem value={`${project.type}:${project.name}`} key={index}>
                {project.type === "local"
                  ? `💻 ${project.name}`
                  : project.type === "public"
                    ? `📁 ${project.name}`
                    : project.type === "shared"
                      ? `🔗 ${project.name}`
                      : `👤 ${project.name}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Character Selection - only show if project is selected */}
      {selectedProject && (
        <div className="flex flex-col gap-2">
          <Select
            onValueChange={handleCharacterChange}
            value={selectedCharacter}
            disabled={!selectedProject}
          >
            <Label className={LABEL}>Character</Label>
            <SelectTrigger className={TRIGGER}>
              <SelectValue placeholder="Select Character">
                {selectedCharacter}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {characterList?.map((char, index) => (
                <SelectItem value={char} key={index}>
                  {char}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Scene Selection - only show if character is selected */}
      {selectedProject && selectedCharacter && (
        <div className="flex flex-col gap-2">
          <Select
            onValueChange={handleSceneChange}
            value={selectedScene}
            disabled={!selectedCharacter}
          >
            <Label className={LABEL}>Scene</Label>
            <SelectTrigger className={TRIGGER}>
              <SelectValue placeholder="Select Scene">
                {selectedScene}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {sceneList?.map((scene, index) => (
                <SelectItem value={scene.title} key={index}>
                  {scene.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}
