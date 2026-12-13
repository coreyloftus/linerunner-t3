"use client";

import { type ProjectJSON } from "~/server/api/routers/scriptData";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Switch } from "./ui/switch";
import { Label } from "./ui/label";
import { useScriptContext } from "~/app/context";
import { useState, useEffect, useMemo } from "react";
import { api } from "~/trpc/react";
import { useToast } from "~/components/ui/use-toast";
import { useSession } from "next-auth/react";
import { useShowData } from "~/hooks/useShowData";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { MultiCharacterSelect } from "./ui/multi-character-select";

interface FormLine {
  id: string;
  characters: string[];
  line: string;
  sung: boolean;
}

interface FormData {
  projectName: string;
  sceneTitle: string;
  lines: FormLine[];
}

// Sortable line item component
interface SortableLineItemProps {
  line: FormLine;
  index: number;
  onUpdate: (
    id: string,
    field: keyof FormLine,
    value: string | string[] | boolean,
  ) => void;
  onRemove: (id: string) => void;
  errors: Record<string, string>;
  warnings: Record<string, string>;
  availableCharacters: string[];
}

// Calculate dynamic height for textarea based on content
const calculateTextareaRows = (text: string) => {
  if (!text) return 1;
  const lines = text.split('\n').length;
  const estimatedLines = Math.ceil(text.length / 50); // Rough estimate: 50 chars per line
  return Math.max(lines, Math.min(estimatedLines, 6)); // Min 1, max 6 rows
};

// Phones stack the line text under the character row; desktop lays it all out in one row
const SortableLineItem = ({
  line,
  index,
  onUpdate,
  onRemove,
  errors,
  warnings,
  availableCharacters,
}: SortableLineItemProps) => {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({ id: line.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const characterError = errors[`character-${line.id}`];
  const characterWarning = warnings[`character-${line.id}`];
  const lineError = errors[`line-${line.id}`];
  const lineWarning = warnings[`line-${line.id}`];
  const characterNotes = (characterError ?? characterWarning) && (
    <>
      {characterError && <p className="text-xs text-red-400">{characterError}</p>}
      {characterWarning && (
        <p className="text-xs text-yellow-400">{characterWarning}</p>
      )}
    </>
  );

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-2 rounded-xl border border-border bg-surface-raised/60 p-3 md:grid-cols-12 md:items-start md:gap-3"
    >
      {/* Drag handle: a pill under the line on phones, the first column on desktop */}
      <div className="order-2 col-span-4 mt-2 flex justify-center md:order-none md:col-span-1 md:mt-0">
        <div
          className="flex h-6 w-12 cursor-grab touch-manipulation items-center justify-center rounded bg-stone-700 hover:bg-stone-600 active:bg-stone-600 md:h-auto md:w-full md:rounded-none md:bg-transparent md:pt-2 md:hover:bg-transparent md:active:bg-transparent"
          {...attributes}
          {...listeners}
        >
          <div className="text-sm text-stone-400 hover:text-stone-300 md:text-stone-900 md:hover:text-stone-300 md:dark:text-stone-600 md:dark:hover:text-stone-500">
            ⋮⋮
          </div>
        </div>
      </div>

      {/* Line Number */}
      <div className="text-mobile-sm font-medium text-stone-400 md:col-span-1 md:pt-2 md:text-sm md:font-normal md:text-muted-foreground">
        <span className="md:hidden">#</span>
        {index + 1}
      </div>

      {/* Character Name */}
      <div className="md:col-span-2 md:space-y-1">
        <MultiCharacterSelect
          value={line.characters}
          onChange={(chars) => onUpdate(line.id, "characters", chars)}
          availableCharacters={availableCharacters}
          placeholder="Select character(s)"
          error={!!characterError}
          className="min-h-[44px] md:min-h-[36px]"
        />
        {characterNotes && (
          <div className="hidden space-y-1 md:block">{characterNotes}</div>
        )}
      </div>

      {/* Line Text: its own full-width row on phones */}
      <div className="order-1 col-span-4 mt-3 space-y-1 md:order-none md:col-span-6 md:mt-0">
        <Textarea
          placeholder="Line text"
          value={line.line}
          onChange={(e) => onUpdate(line.id, "line", e.target.value)}
          className={`h-[88px] resize-none border-border bg-surface text-foreground placeholder:text-muted-foreground focus:border-ring md:h-auto ${lineError ? "border-red-500" : lineWarning ? "border-yellow-500" : ""}`}
          rows={calculateTextareaRows(line.line)}
        />
        {characterNotes && (
          <div className="space-y-1 md:hidden">{characterNotes}</div>
        )}
        {lineError && <p className="text-xs text-red-400">{lineError}</p>}
        {lineWarning && <p className="text-xs text-yellow-400">{lineWarning}</p>}
      </div>

      {/* Sung Switch */}
      <div className="flex items-center gap-1 md:col-span-1 md:flex-col md:pt-2">
        <Switch
          checked={line.sung}
          onCheckedChange={(checked) => onUpdate(line.id, "sung", checked)}
        />
        <Label className="text-mobile-xs text-stone-300 md:text-xs md:text-muted-foreground">
          Sung
        </Label>
      </div>

      {/* Remove Button */}
      <div className="md:col-span-1 md:pt-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onRemove(line.id)}
          className="h-10 w-10 touch-manipulation border-red-600 bg-red-900 p-0 text-red-300 hover:bg-red-800 hover:text-red-200 active:bg-red-800 md:h-8 md:w-8 md:dark:border-red-600 md:dark:bg-red-900 md:dark:text-red-300 md:dark:hover:bg-red-800 md:dark:hover:text-red-200"
        >
          ×
        </Button>
      </div>
    </div>
  );
};

export const ScriptData = () => {
  const { data: session } = useSession();
  const { selectedProject, selectedScene } = useScriptContext();
  const { scene } = useShowData();
  const utils = api.useUtils();
  const { toast } = useToast();

  const [formData, setFormData] = useState<FormData>({
    projectName: "",
    sceneTitle: "",
    lines: [],
  });
  const [originalData, setOriginalData] = useState<FormData | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [warnings, setWarnings] = useState<Record<string, string>>({});
  const hasChanges =
    originalData !== null &&
    JSON.stringify(formData) !== JSON.stringify(originalData);

  // JSON editor mode
  const [editorMode, setEditorMode] = useState<"form" | "json">("form");
  const [jsonText, setJsonText] = useState<string>("");
  const [jsonError, setJsonError] = useState<string | null>(null);

  // Drag and drop sensors
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  // Calculate available characters from all lines in the current form
  const availableCharacters = useMemo(() => {
    const allCharacters = formData.lines.flatMap((line) => line.characters);
    return [...new Set(allCharacters)].filter(Boolean).sort();
  }, [formData.lines]);

  // Only the user's own shows can be saved
  const script =
    selectedProject?.source === "user" && selectedScene ? scene : undefined;

  // Convert form data to JSON for the editor
  const formDataToJson = (fd: FormData): string => {
    const sceneData = {
      title: fd.sceneTitle,
      lines: fd.lines.map((line) => ({
        characters: line.characters,
        line: line.line,
        ...(line.sung && { sung: true }),
      })),
    };
    return JSON.stringify(sceneData, null, 2);
  };

  // Convert JSON to form data
  const jsonToFormData = (
    json: string,
    projectName: string,
  ): FormData | null => {
    try {
      const parsed = JSON.parse(json) as {
        title: string;
        lines: { characters: string[]; line: string; sung?: boolean }[];
      };

      if (!parsed.title || !Array.isArray(parsed.lines)) {
        throw new Error("Invalid JSON structure");
      }

      return {
        projectName,
        sceneTitle: parsed.title,
        lines: parsed.lines.map((line, index) => ({
          id: `line-${index}-${Date.now()}`,
          characters: line.characters ?? [],
          line: line.line ?? "",
          sung: line.sung ?? false,
        })),
      };
    } catch {
      return null;
    }
  };

  // Load script data into form when script changes
  useEffect(() => {
    if (script && selectedProject && selectedScene) {
      const newFormData: FormData = {
        projectName: selectedProject.name,
        sceneTitle: selectedScene,
        lines: script.lines.map((line, index) => ({
          id: `line-${index}`,
          characters: line.characters,
          line: line.line,
          sung: line.sung ?? false,
        })),
      };

      setFormData(newFormData);
      setOriginalData(newFormData);
      setJsonText(formDataToJson(newFormData));
      setJsonError(null);
      setErrors({});
      setWarnings({});
    }
  }, [script, selectedProject, selectedScene]);

  // Sync JSON text when form data changes (if in form mode)
  useEffect(() => {
    if (editorMode === "form" && formData.lines.length > 0) {
      setJsonText(formDataToJson(formData));
    }
  }, [formData, editorMode]);

  // Handle JSON text changes
  const handleJsonChange = (newJson: string) => {
    setJsonText(newJson);

    // Validate JSON
    try {
      const parsed = JSON.parse(newJson) as unknown;
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        !("title" in parsed) ||
        !("lines" in parsed)
      ) {
        setJsonError("JSON must have 'title' and 'lines' properties");
        return;
      }
      setJsonError(null);

      // Update form data from valid JSON
      const newFormData = jsonToFormData(newJson, formData.projectName);
      if (newFormData) {
        setFormData(newFormData);
      }
    } catch (e) {
      setJsonError(e instanceof Error ? e.message : "Invalid JSON");
    }
  };

  // Handle mode switch
  const handleModeSwitch = (mode: "form" | "json") => {
    if (mode === "json") {
      // Update JSON from current form data
      setJsonText(formDataToJson(formData));
      setJsonError(null);
    }
    setEditorMode(mode);
  };

  const updateScriptMutation = api.scriptData.updateScript.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        toast({
          title: "Success!",
          description: data.message,
        });
        setOriginalData(formData);
        // Refetch the user's shows to show the updated script
        void utils.scriptData.getAll.invalidate({ dataSource: "firestore" });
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

  // Utility functions
  const generateId = () => `line-${Date.now()}-${Math.random()}`;

  const findExactDuplicateLines = (): string[] => {
    const lineTexts = formData.lines.map((line) => line.line.trim());
    const duplicates: string[] = [];

    lineTexts.forEach((text, index) => {
      if (text && lineTexts.indexOf(text) !== index) {
        duplicates.push(formData.lines[index]?.id ?? "");
      }
    });

    return duplicates;
  };

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};
    const newWarnings: Record<string, string> = {};

    // Validate project name
    if (!formData.projectName.trim()) {
      newErrors.projectName = "Project name is required";
    }

    // Validate scene title
    if (!formData.sceneTitle.trim()) {
      newErrors.sceneTitle = "Scene title is required";
    }

    // Validate lines
    formData.lines.forEach((line) => {
      if (line.characters.length === 0 || line.characters.every((c) => !c.trim())) {
        newErrors[`character-${line.id}`] = "At least one character name is required";
      }
      if (!line.line.trim()) {
        newErrors[`line-${line.id}`] = "Line text is required";
      }
    });

    // Check for exact duplicates (warnings only, don't prevent submission)
    const duplicates = findExactDuplicateLines();
    duplicates.forEach((id) => {
      newWarnings[`line-${id}`] =
        "Duplicate line detected (characters may repeat lines intentionally)";
    });

    setErrors(newErrors);
    setWarnings(newWarnings);
    return Object.keys(newErrors).length === 0;
  };

  // Event handlers
  const handleProjectNameChange = (value: string) => {
    setFormData((prev) => ({ ...prev, projectName: value }));
  };

  const handleSceneTitleChange = (value: string) => {
    setFormData((prev) => ({ ...prev, sceneTitle: value }));
  };

  const handleLineChange = (
    id: string,
    field: keyof FormLine,
    value: string | string[] | boolean,
  ) => {
    setFormData((prev) => ({
      ...prev,
      lines: prev.lines.map((line) =>
        line.id === id
          ? {
              ...line,
              [field]:
                // Trim names but keep their case ("CP" stays "CP")
                field === "characters" && Array.isArray(value)
                  ? value.map((name) => name.trim())
                  : value,
            }
          : line,
      ),
    }));

    // Trigger validation to show duplicate warnings in real-time
    if (field === "line" && typeof value === "string") {
      // Use a timeout to debounce validation for performance
      setTimeout(() => validateForm(), 100);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (active.id !== over?.id) {
      setFormData((prev) => {
        const oldIndex = prev.lines.findIndex((line) => line.id === active.id);
        const newIndex = prev.lines.findIndex((line) => line.id === over?.id);

        return {
          ...prev,
          lines: arrayMove(prev.lines, oldIndex, newIndex),
        };
      });
    }
  };

  const addLine = () => {
    const newLine: FormLine = {
      id: generateId(),
      characters: [],
      line: "",
      sung: false,
    };
    setFormData((prev) => ({
      ...prev,
      lines: [...prev.lines, newLine],
    }));
  };

  const removeLine = (id: string) => {
    setFormData((prev) => ({
      ...prev,
      lines: prev.lines.filter((line) => line.id !== id),
    }));
  };

  const handleSave = () => {
    if (!validateForm()) {
      toast({
        title: "Validation Error",
        description: "Please fix the required field errors before saving.",
        variant: "destructive",
      });
      return;
    }

    if (!script || !selectedProject || !selectedScene) return;

    // Convert form data back to the expected format
    const updatedScene = {
      title: formData.sceneTitle,
      lines: formData.lines.map((line) => ({
        characters: line.characters,
        line: line.line,
        sung: line.sung,
      })),
    };

    const updatedScript: ProjectJSON = {
      project: formData.projectName,
      scenes: [updatedScene],
    };

    updateScriptMutation.mutate({
      projectName: selectedProject.name, // Use original project name for lookup
      sceneTitle: selectedScene, // Use original scene title for lookup
      updatedScript: updatedScript,
    });
  };

  // If user is not authenticated, show message
  if (!session?.user) {
    return (
      <div className="flex h-full w-full flex-col justify-center">
        <div className="px-4 text-center">
          <h2 className="text-mobile-lg iphone:text-lg mb-4 font-display font-semibold">
            Authentication Required
          </h2>
          <p className="text-mobile-base iphone:text-base text-muted-foreground">
            Please sign in to edit scripts.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex h-full flex-col">
        {/* Header */}
        <div className="iphone:flex-row iphone:items-center iphone:justify-between iphone:space-y-0 iphone:px-4 iphone:py-2 flex flex-col space-y-2 border-b border-border bg-surface-raised/60 px-3 py-2">
          <p className="text-mobile-sm iphone:text-sm truncate text-muted-foreground">
            {script
              ? `Editing: ${selectedProject?.name} — ${selectedScene}`
              : "Scene Editor"}
          </p>
          <Button
            onClick={handleSave}
            disabled={!hasChanges || updateScriptMutation.isPending || !script || (editorMode === "json" && !!jsonError)}
            variant="outline"
            size="sm"
            className="iphone:min-h-[36px] min-h-[44px] touch-manipulation"
          >
            {updateScriptMutation.isPending ? "Saving..." : "Save Script"}
          </Button>
        </div>

        {/* Form Content */}
        <div className="iphone:p-4 flex-1 overflow-auto p-3 [-webkit-overflow-scrolling:touch] [overscroll-behavior:contain] [touch-action:pan-y]">
          {!script ? (
            <div className="flex h-full items-center justify-center text-center">
              <p className="font-script text-muted-foreground">
                Choose one of your scenes from the Library to start editing.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Project and Scene Row */}
              <div className="iphone:grid iphone:grid-cols-2 iphone:gap-4 iphone:space-y-0 flex flex-col space-y-4">
                <div className="space-y-2">
                  <Label
                    htmlFor="projectName"
                    className="text-mobile-sm iphone:text-sm"
                  >
                    Project Name
                  </Label>
                  <Input
                    id="projectName"
                    value={formData.projectName}
                    onChange={(e) => handleProjectNameChange(e.target.value)}
                    className={`iphone:min-h-[36px] text-mobile-base iphone:text-sm min-h-[44px] border-border bg-surface text-foreground placeholder:text-muted-foreground focus:border-ring ${errors.projectName ? "border-red-500" : ""}`}
                  />
                  {errors.projectName && (
                    <p className="text-mobile-xs iphone:text-sm text-red-400">
                      {errors.projectName}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label
                    htmlFor="sceneTitle"
                    className="text-mobile-sm iphone:text-sm"
                  >
                    Scene Title
                  </Label>
                  <Input
                    id="sceneTitle"
                    value={formData.sceneTitle}
                    onChange={(e) => handleSceneTitleChange(e.target.value)}
                    className={`iphone:min-h-[36px] text-mobile-base iphone:text-sm min-h-[44px] border-border bg-surface text-foreground placeholder:text-muted-foreground focus:border-ring ${errors.sceneTitle ? "border-red-500" : ""}`}
                  />
                  {errors.sceneTitle && (
                    <p className="text-mobile-xs iphone:text-sm text-red-400">
                      {errors.sceneTitle}
                    </p>
                  )}
                </div>
              </div>

              {/* Lines Section */}
              <div className="space-y-4">
                <div className="iphone:flex-row iphone:items-center iphone:justify-between iphone:space-y-0 flex flex-col space-y-2">
                  <h3 className="text-mobile-lg iphone:text-lg font-display font-medium text-foreground">
                    Lines ({formData.lines.length})
                  </h3>
                  <div className="flex items-center gap-2">
                    {/* Editor Mode Toggle */}
                    <div className="flex rounded-md border border-border bg-surface p-0.5">
                      <button
                        type="button"
                        onClick={() => handleModeSwitch("form")}
                        className={`rounded px-3 py-1.5 text-sm transition-colors ${
                          editorMode === "form"
                            ? "bg-accent font-medium text-accent-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Form
                      </button>
                      <button
                        type="button"
                        onClick={() => handleModeSwitch("json")}
                        className={`rounded px-3 py-1.5 text-sm transition-colors ${
                          editorMode === "json"
                            ? "bg-accent font-medium text-accent-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        JSON
                      </button>
                    </div>
                    {editorMode === "form" && (
                      <Button
                        onClick={addLine}
                        variant="outline"
                        size="sm"
                        className="iphone:min-h-[36px] min-h-[44px] touch-manipulation"
                      >
                        Add Line
                      </Button>
                    )}
                  </div>
                </div>

                {/* Form Mode: Drag and Drop Context */}
                {editorMode === "form" && (
                  <>
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={handleDragEnd}
                    >
                      <SortableContext
                        items={formData.lines.map((line) => line.id)}
                        strategy={verticalListSortingStrategy}
                      >
                        <div className="space-y-2">
                          {formData.lines.map((line, index) => (
                            <SortableLineItem
                              key={line.id}
                              line={line}
                              index={index}
                              onUpdate={handleLineChange}
                              onRemove={removeLine}
                              errors={errors}
                              warnings={warnings}
                              availableCharacters={availableCharacters}
                            />
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>

                    {formData.lines.length === 0 && (
                      <div className="py-8 text-center text-stone-400">
                        {`No lines yet. Click "Add Line" to get started.`}
                      </div>
                    )}

                    {formData.lines.length > 0 && (
                      <div className="flex justify-center pt-2">
                        <Button
                          onClick={addLine}
                          variant="outline"
                          size="sm"
                          className="iphone:min-h-[36px] min-h-[44px] touch-manipulation"
                        >
                          Add Line
                        </Button>
                      </div>
                    )}
                  </>
                )}

                {/* JSON Mode: Raw JSON Editor */}
                {editorMode === "json" && (
                  <div className="space-y-2">
                    <div className="text-sm text-stone-400">
                      Edit the raw JSON for this scene. Format: {`{ "title": "Scene Title", "lines": [...] }`}
                    </div>
                    {jsonError && (
                      <div className="rounded-md border border-red-600 bg-red-900/50 p-3 text-sm text-red-300">
                        {jsonError}
                      </div>
                    )}
                    <Textarea
                      value={jsonText}
                      onChange={(e) => handleJsonChange(e.target.value)}
                      className={`min-h-[400px] font-mono text-sm border-border bg-surface text-foreground placeholder:text-muted-foreground focus:border-ring ${jsonError ? "border-red-500" : ""}`}
                      placeholder='{"title": "Scene Title", "lines": [{"characters": ["Character Name"], "line": "Dialogue text", "sung": false}]}'
                    />
                  </div>
                )}
              </div>

              {/* Bottom Save Button */}
              <div className="flex justify-center border-t border-border pt-4">
                <Button
                  onClick={handleSave}
                  disabled={!hasChanges || updateScriptMutation.isPending || (editorMode === "json" && !!jsonError)}
                  className="min-h-[44px] touch-manipulation bg-accent px-8 text-accent-foreground hover:bg-accent/90"
                >
                  {updateScriptMutation.isPending ? "Saving..." : "Save Script"}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
