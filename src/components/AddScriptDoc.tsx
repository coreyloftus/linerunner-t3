"use client";

import { useContext, useState, useEffect, useRef } from "react";
import { Textarea } from "./ui/textarea";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { ScriptContext } from "~/app/context";
import { api } from "~/trpc/react";
import { useToast } from "~/components/ui/use-toast";
import { signIn, useSession } from "next-auth/react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { FileDropZone } from "./FileDropZone";
import { ScriptPdfImport } from "./ScriptPdfImport";
import { type ImportedShow } from "~/lib/script-import";
import { FaArrowLeft } from "react-icons/fa6";
import { applyRenames, parseScript, type ParsedLine } from "~/lib/parse-script";

const PRIMARY =
  "h-12 w-full rounded-xl bg-accent text-base font-semibold text-accent-foreground shadow-sm hover:bg-accent/90 md:w-auto md:px-8";
const FIELD_LABEL = "mb-1.5 block text-sm font-medium";
const FIELD = "h-12 text-base md:h-10 md:text-sm";
const SECTION_LABEL =
  "text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground";

const INPUT_METHODS: { id: "text" | "file" | "pdf"; label: string }[] = [
  { id: "text", label: "Paste" },
  { id: "file", label: "Upload file" },
  { id: "pdf", label: "PDF" },
];

const SCRIPT_PLACEHOLDER = `Paste a scene here.

STANLEY
Stella!!!

BLANCHE: I have always depended on the kindness of strangers.`;

const FORMAT_EXAMPLES = [
  { title: "Name on its own line", example: "STANLEY\nStella!!!" },
  {
    title: "Name, colon, line",
    example: "NUNS: Have you seen Maria?",
  },
  {
    title: "Several characters at once",
    example: "MARIA & TONY: Tonight, tonight!\nNUNS/MOTHER ABBESS: How do you solve a problem like Maria?",
  },
  {
    title: "Sung lines in caps",
    example: "MARIA\nTHE HILLS ARE ALIVE WITH THE SOUND OF MUSIC",
  },
];

interface AddScriptDocProps {
  // Called after a scene is saved to the user's shows
  onSaved?: (projectName: string, sceneTitle: string) => void;
}

// Characters in order of first appearance
const charactersIn = (lines: ParsedLine[]) => [
  ...new Set(lines.flatMap((line) => line.characters)),
];

export const AddScriptDoc = ({ onSaved }: AddScriptDocProps = {}) => {
  const { data: session } = useSession();
  const utils = api.useUtils();
  const {
    scriptCharacterNames,
    setScriptCharacterNames,
    newScriptBox,
    setNewScriptBox,
  } = useContext(ScriptContext);

  const [projectName, setProjectName] = useState("");
  const [sceneTitle, setSceneTitle] = useState("");
  const [isNewProject, setIsNewProject] = useState(false);
  const [inputMethod, setInputMethod] = useState<"text" | "file" | "pdf">(
    "text",
  );
  const [pdfShow, setPdfShow] = useState<ImportedShow | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [characterInput, setCharacterInput] = useState("");
  const [step, setStep] = useState<"input" | "preview">("input");
  const [parsedLines, setParsedLines] = useState<ParsedLine[]>([]);
  // Preview fixes: new display names, and characters folded into another one
  const [names, setNames] = useState<Record<string, string>>({});
  const [mergedInto, setMergedInto] = useState<Record<string, string>>({});
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const { toast } = useToast();

  // Sync characterInput with scriptCharacterNames when it changes externally (e.g., form clear)
  useEffect(() => {
    if (scriptCharacterNames.length === 0 && characterInput !== "") {
      setCharacterInput("");
    }
  }, [scriptCharacterNames, characterInput]);

  // Fetch existing projects from user data
  const { data: userData, isLoading: isLoadingUserProjects } =
    api.scriptData.getAll.useQuery(
      { dataSource: "firestore" },
      {
        enabled: !!session?.user,
      },
    );

  // Saves a whole PDF show in one write, without the single-scene success handling
  const saveShowMutation = api.scriptData.createScript.useMutation();
  const { data: pdfStatus } = api.scriptData.pdfImportStatus.useQuery(
    undefined,
    { enabled: !!session?.user, refetchOnWindowFocus: false },
  );
  // PDF import only shows once the server has a Claude key
  const inputMethods = INPUT_METHODS.filter(
    ({ id }) => id !== "pdf" || pdfStatus?.enabled,
  );

  const saveAllPdfScenes = async () => {
    if (!pdfShow) return;
    const name = projectName.trim() || pdfShow.project;
    setSavingAll(true);
    try {
      const result = await saveShowMutation.mutateAsync({
        projectName: name,
        scenes: pdfShow.scenes,
      });
      if (!result.success) throw new Error(result.message);
      toast({
        title: "Saved",
        description: `${pdfShow.scenes.length} scenes are in ${name}.`,
      });
      await utils.scriptData.getAll.invalidate();
      onSaved?.(name, pdfShow.scenes[0]?.title ?? "");
      setPdfShow(null);
      setProjectName("");
    } catch (error) {
      toast({
        title: "Couldn't save every scene",
        description: (error as Error).message,
        variant: "destructive",
      });
    } finally {
      setSavingAll(false);
    }
  };

  const createScriptMutation = api.scriptData.createScript.useMutation({
    onSuccess: async (data, variables) => {
      if (data.success) {
        const savedTitle = variables.scenes[0]?.title ?? "";
        toast({
          title: "Saved",
          description: `${savedTitle} is in ${variables.projectName}.`,
        });
        await utils.scriptData.getAll.invalidate();
        onSaved?.(variables.projectName, savedTitle);
        // Clear the form
        setProjectName("");
        setSceneTitle("");
        setNewScriptBox("");
        setScriptCharacterNames([]);
        setIsNewProject(false);
        resetPreview();
      } else {
        toast({
          title: "Error",
          description: data.message,
          variant: "destructive",
        });
      }
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleAddCharacters = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputValue = e.target.value;
    setCharacterInput(inputValue);

    // Clear existing debounce timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // Debounce the parsing - wait 500ms after user stops typing
    debounceTimerRef.current = setTimeout(() => {
      const characterNamesArray = inputValue
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name.length > 0);
      setScriptCharacterNames(characterNamesArray);
    }, 500);
  };

  // Also parse on blur for immediate feedback when leaving the field
  const handleCharacterInputBlur = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    const characterNamesArray = characterInput
      .split(",")
      .map((name) => name.trim())
      .filter((name) => name.length > 0);
    setScriptCharacterNames(characterNamesArray);
  };

  const handleProjectChange = (value: string) => {
    if (value === "new") {
      setIsNewProject(true);
      setProjectName("");
    } else {
      setIsNewProject(false);
      // Remove the icon prefix if present
      const cleanProjectName = value.replace(/^[👤📁]\s*/, "");
      setProjectName(cleanProjectName);
    }
  };

  const resetPreview = () => {
    setStep("input");
    setParsedLines([]);
    setNames({});
    setMergedInto({});
  };

  // Opens the preview for parsed lines; a PDF import can call this with its own lines
  const showPreview = (lines: ParsedLine[]) => {
    if (lines.length === 0) {
      toast({
        title: "No lines found",
        description:
          "Put each name in caps on its own line, or use NAME: line.",
        variant: "destructive",
      });
      return;
    }
    setParsedLines(lines);
    setNames({});
    setMergedInto({});
    setStep("preview");
  };

  const previewText = (script: string) => {
    if (!script.trim()) {
      toast({
        title: "Nothing to preview",
        description: "Paste a script or upload a file first.",
        variant: "destructive",
      });
      return;
    }
    showPreview(parseScript(script, scriptCharacterNames));
  };

  const handleFileContent = (content: string) => {
    setNewScriptBox(content);
    previewText(content);
  };

  // Follows merges to the character a name was folded into
  const rootOf = (name: string): string => {
    const seen = new Set<string>();
    let current = name;
    while (mergedInto[current] && !seen.has(current)) {
      seen.add(current);
      current = mergedInto[current]!;
    }
    return current;
  };
  const finalName = (name: string) => {
    const root = rootOf(name);
    return names[root]?.trim() ?? root;
  };
  const merge = (name: string, target: string) =>
    setMergedInto((prev) => ({ ...prev, [name]: target }));
  const unmerge = (name: string) =>
    setMergedInto(({ [name]: _removed, ...rest }) => rest);
  const originalCharacters = charactersIn(parsedLines);
  const renames = Object.fromEntries(
    originalCharacters.map((name) => [name, finalName(name) || name]),
  );
  const previewLines = applyRenames(parsedLines, renames);
  const lineCounts = parsedLines.reduce<Record<string, number>>((counts, line) => {
    line.characters.forEach((name) => (counts[name] = (counts[name] ?? 0) + 1));
    return counts;
  }, {});

  const handleAddScript = () => {
    if (!projectName.trim()) {
      toast({
        title: "Name the show",
        description: "Add a show name before you save.",
        variant: "destructive",
      });
      return;
    }

    if (!sceneTitle.trim()) {
      toast({
        title: "Name the scene",
        description: "Add a scene title before you save.",
        variant: "destructive",
      });
      return;
    }

    const parsedLines = previewLines;

    if (parsedLines.length === 0) {
      toast({
        title: "Error",
        description:
          "No valid lines found. Please check your script format and character names.",
        variant: "destructive",
      });
      return;
    }

    createScriptMutation.mutate({
      projectName: projectName.trim(),
      scenes: [{ title: sceneTitle.trim(), lines: parsedLines }],
    });
  };

  // If user is not authenticated, show message
  if (!session?.user) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <h2 className="mb-2 font-display text-2xl font-semibold">
            Sign in to add a script
          </h2>
          <p className="mb-6 font-script text-muted-foreground">
            Your shows stay with your account.
          </p>
          <Button onClick={() => signIn("google")} className={PRIMARY}>
            Sign in with Google
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full overflow-y-auto [-webkit-overflow-scrolling:touch] [overscroll-behavior:contain]">
      <>
        <div className="mx-auto flex w-full max-w-3xl flex-col">
          <div className="flex flex-col">
            <div className="flex min-h-12 items-center justify-between gap-3 border-b border-border px-4 py-2">
              {step === "preview" ? (
                <button
                  type="button"
                  onClick={() => setStep("input")}
                  className="-ml-2 flex min-h-[44px] items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted-foreground hover:text-foreground"
                >
                  <FaArrowLeft className="h-3.5 w-3.5" />
                  Edit text
                </button>
              ) : (
                <h3 className="font-display text-lg font-semibold">
                  Add a script
                </h3>
              )}
            </div>

            {step === "input" ? (
              <div className="flex flex-col gap-4 p-4">
                {/* How the script gets in; a PDF import adds a method here and calls showPreview */}
                <div className="flex rounded-xl border border-border bg-surface p-1">
                  {inputMethods.map(({ id, label }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setInputMethod(id)}
                      aria-pressed={inputMethod === id}
                      className={`min-h-[44px] flex-1 rounded-lg px-3 text-sm font-medium transition-colors ${
                        inputMethod === id
                          ? "bg-accent font-semibold text-accent-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {inputMethod === "pdf" ? (
                  pdfShow ? (
                    <div className="flex flex-col gap-3">
                      <div>
                        <label htmlFor="pdf-show-name" className={FIELD_LABEL}>
                          Show name
                        </label>
                        <Input
                          id="pdf-show-name"
                          value={projectName || pdfShow.project}
                          onChange={(e) => setProjectName(e.target.value)}
                          className={FIELD}
                        />
                      </div>
                      <ul className="divide-y divide-border rounded-xl border border-border bg-surface-raised/60">
                        {pdfShow.scenes.map((scene) => (
                          <li
                            key={scene.title}
                            className="flex min-h-[52px] items-center justify-between gap-2 px-3"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">
                                {scene.title}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {scene.lines.length} lines
                              </p>
                            </div>
                            <Button
                              variant="outline"
                              className="min-h-[44px]"
                              onClick={() => {
                                if (!projectName) setProjectName(pdfShow.project);
                                setSceneTitle(scene.title);
                                showPreview(scene.lines);
                              }}
                            >
                              Review
                            </Button>
                          </li>
                        ))}
                      </ul>
                      <div className="flex gap-2">
                        <Button
                          variant="outline"
                          className="min-h-[44px]"
                          onClick={() => setPdfShow(null)}
                          disabled={savingAll}
                        >
                          Start over
                        </Button>
                        <Button
                          className={`${PRIMARY} flex-1`}
                          onClick={() => void saveAllPdfScenes()}
                          disabled={savingAll}
                        >
                          {savingAll
                            ? "Saving…"
                            : `Save all ${pdfShow.scenes.length} scenes`}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <ScriptPdfImport onParsed={(result) => setPdfShow(result.show)} />
                  )
                ) : inputMethod === "text" ? (
                  <Textarea
                    value={newScriptBox}
                    onChange={(e) => setNewScriptBox(e.target.value)}
                    aria-label="Script text"
                    className="min-h-[40vh] resize-y rounded-xl border-border bg-surface-raised/60 p-3 font-script text-base leading-relaxed md:text-sm [-webkit-overflow-scrolling:touch] [overscroll-behavior:contain]"
                    placeholder={SCRIPT_PLACEHOLDER}
                  />
                ) : (
                  <FileDropZone
                    onFileContent={handleFileContent}
                    acceptedTypes={[".txt", ".md", ".rtf"]}
                  />
                )}

                <div>
                  <label htmlFor="character-names" className={FIELD_LABEL}>
                    Character names{" "}
                    <span className="font-normal text-muted-foreground">
                      (optional)
                    </span>
                  </label>
                  <Input
                    id="character-names"
                    placeholder="Rosencrantz, Guildenstern"
                    value={characterInput}
                    onChange={(e) => handleAddCharacters(e)}
                    onBlur={handleCharacterInputBlur}
                    className={FIELD}
                  />
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Names in caps are found on their own. List any that get
                    missed.
                  </p>
                </div>

                <details className="rounded-xl border border-border bg-surface-raised/40 px-3">
                  <summary className="flex min-h-[44px] cursor-pointer list-none items-center text-sm font-medium [&::-webkit-details-marker]:hidden">
                    Formats that work
                  </summary>
                  <div className="space-y-3 pb-3 text-xs text-muted-foreground">
                    {FORMAT_EXAMPLES.map(({ title, example }) => (
                      <div key={title}>
                        <p className="mb-1 font-medium text-foreground">
                          {title}
                        </p>
                        <pre className="whitespace-pre-wrap rounded-lg border border-border bg-surface p-2 font-script">
                          {example}
                        </pre>
                      </div>
                    ))}
                  </div>
                </details>

                <Button
                  onClick={() => previewText(newScriptBox)}
                  className={PRIMARY}
                >
                  Preview
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-6 p-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="show-name" className={FIELD_LABEL}>
                      Show
                    </label>
                    {(userData?.projects.length ?? 0) > 0 ? (
                      <div className="space-y-2">
                        <Select
                          onValueChange={handleProjectChange}
                          value={isNewProject ? "new" : projectName}
                        >
                          <SelectTrigger id="show-name" className={FIELD}>
                            <SelectValue placeholder="Pick a show" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="new">+ New show</SelectItem>
                            {userData?.projects.map((project) => (
                              <SelectItem key={project} value={project}>
                                {project}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {isNewProject && (
                          <Input
                            placeholder="Show name"
                            aria-label="New show name"
                            value={projectName}
                            onChange={(e) => setProjectName(e.target.value)}
                            className={FIELD}
                          />
                        )}
                      </div>
                    ) : (
                      <Input
                        id="show-name"
                        placeholder="Show name"
                        value={projectName}
                        onChange={(e) => setProjectName(e.target.value)}
                        className={FIELD}
                      />
                    )}
                  </div>
                  <div>
                    <label htmlFor="scene-title" className={FIELD_LABEL}>
                      Scene
                    </label>
                    <Input
                      id="scene-title"
                      placeholder="Act 1, Scene 2"
                      value={sceneTitle}
                      onChange={(e) => setSceneTitle(e.target.value)}
                      className={FIELD}
                    />
                  </div>
                </div>

                <section>
                  <p className={SECTION_LABEL}>
                    Characters · {new Set(Object.values(renames)).size}
                  </p>
                  <p className="mb-3 mt-1 text-sm text-muted-foreground">
                    Fix a name, or merge two into one.
                  </p>
                  <ul className="divide-y divide-border rounded-xl border border-border bg-surface-raised/60">
                    {originalCharacters.map((name) => {
                      const merged = !!mergedInto[name];
                      const count = lineCounts[name] ?? 0;
                      const countLabel = `${count} ${count === 1 ? "line" : "lines"}`;
                      return (
                        <li key={name} className="flex items-start gap-2 p-3">
                          {merged ? (
                            <>
                              <p className="min-h-[44px] min-w-0 flex-1 text-sm">
                                <span className="text-muted-foreground line-through">
                                  {name}
                                </span>{" "}
                                into{" "}
                                <span className="font-semibold">
                                  {finalName(name)}
                                </span>
                                <span className="block text-xs text-muted-foreground">
                                  {countLabel}
                                </span>
                              </p>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => unmerge(name)}
                              >
                                Undo
                              </Button>
                            </>
                          ) : (
                            <>
                              <div className="min-w-0 flex-1">
                                <Input
                                  aria-label={`Name for ${name}`}
                                  value={names[name] ?? name}
                                  onChange={(e) =>
                                    setNames((prev) => ({
                                      ...prev,
                                      [name]: e.target.value,
                                    }))
                                  }
                                  className="h-11 font-semibold"
                                />
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {countLabel}
                                </p>
                              </div>
                              {originalCharacters.length > 1 && (
                                <Select
                                  value=""
                                  onValueChange={(target) =>
                                    merge(name, target)
                                  }
                                >
                                  <SelectTrigger
                                    aria-label={`Merge ${name} into`}
                                    className="h-11 w-auto min-w-[6.5rem] text-sm"
                                  >
                                    <SelectValue placeholder="Merge" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {originalCharacters
                                      .filter(
                                        (other) =>
                                          other !== name && !mergedInto[other],
                                      )
                                      .map((other) => (
                                        <SelectItem key={other} value={other}>
                                          Into {finalName(other)}
                                        </SelectItem>
                                      ))}
                                  </SelectContent>
                                </Select>
                              )}
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>

                <section>
                  <p className={SECTION_LABEL}>
                    {sceneTitle.trim() || "Scene"} · {previewLines.length}{" "}
                    {previewLines.length === 1 ? "line" : "lines"}
                  </p>
                  <ol className="mt-3 space-y-3 rounded-xl border border-border bg-surface-raised/40 p-4">
                    {previewLines.map((line, index) => (
                      <li key={index}>
                        <p className="text-xs font-semibold uppercase tracking-[0.15em]">
                          {line.characters.join(" & ")}
                        </p>
                        <p
                          className={`font-script text-sm leading-relaxed ${line.sung ? "italic text-muted-foreground" : ""}`}
                        >
                          {line.line}
                        </p>
                      </li>
                    ))}
                  </ol>
                </section>

                <div className="sticky bottom-0 -mx-4 border-t border-border bg-surface/95 p-4 backdrop-blur-sm">
                  <Button
                    onClick={handleAddScript}
                    className={PRIMARY}
                    disabled={
                      createScriptMutation.isPending || isLoadingUserProjects
                    }
                  >
                    {createScriptMutation.isPending
                      ? "Saving…"
                      : "Save scene"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </>
    </div>
  );
};

