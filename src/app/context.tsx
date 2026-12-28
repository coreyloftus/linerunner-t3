"use client";
import React, {
  createContext,
  type Dispatch,
  type SetStateAction,
  useState,
  type ReactNode,
  useEffect,
} from "react";
import { useSearchParams } from "next/navigation";
import { type GetAllResponse } from "~/server/api/routers/scriptData";
import {
  defaultPreferences,
  loadPreferences,
  savePreferences,
  type LayoutPreferences,
  type MelodyPreferences,
  type PlaybackPreferences,
} from "~/lib/preferences";
import { type DataSource } from "~/lib/sources";

// Project source types for distinguishing projects with the same name
export type ProjectSource = "public" | "shared" | "user" | "local";

export interface SelectedProject {
  name: string;
  source: ProjectSource;
}

interface ScriptContextProps {
  selectedProject: SelectedProject | null;
  setSelectedProject: Dispatch<SetStateAction<SelectedProject | null>>;
  selectedScene: string;
  setSelectedScene: Dispatch<SetStateAction<string>>;
  selectedCharacter: string;
  setSelectedCharacter: Dispatch<SetStateAction<string>>;
  userConfig: UserConfig;
  setUserConfig: Dispatch<SetStateAction<UserConfig>>;
  gameMode: "navigate" | "linerun";
  setGameMode: Dispatch<SetStateAction<"navigate" | "linerun">>;
  queryParams: Record<string, string>;
  setQueryParams: Dispatch<SetStateAction<Record<string, string>>>;
  allProjects: GetAllResponse;
  setAllProjects: Dispatch<SetStateAction<GetAllResponse>>;
  // Theme state
  theme: ThemePreference;
  setTheme: Dispatch<SetStateAction<ThemePreference>>;
  // Script playback state
  currentLineIndex: number;
  setCurrentLineIndex: Dispatch<SetStateAction<number>>;
  // Saved line to jump to once the restored scene's lines load
  pendingLineIndex: number | null;
  setPendingLineIndex: Dispatch<SetStateAction<number | null>>;
  wordIndex: number;
  setWordIndex: Dispatch<SetStateAction<number>>;
  playScene: boolean;
  setPlayScene: Dispatch<SetStateAction<boolean>>;
  awaitingInput: boolean;
  setAwaitingInput: Dispatch<SetStateAction<boolean>>;
  currentLineSplit: string[];
  setCurrentLineSplit: Dispatch<SetStateAction<string[]>>;
  // Script creation state
  scriptCharacterNames: string[];
  setScriptCharacterNames: Dispatch<SetStateAction<string[]>>;
  newScriptBox: string;
  setNewScriptBox: Dispatch<SetStateAction<string>>;
  isAdmin: boolean;
  setIsAdmin: Dispatch<SetStateAction<boolean>>;
  // Display preferences
  displayPreferences: DisplayPreferences;
  setDisplayPreferences: Dispatch<SetStateAction<DisplayPreferences>>;
  // Playback preferences
  playbackPreferences: PlaybackPreferences;
  setPlaybackPreferences: Dispatch<SetStateAction<PlaybackPreferences>>;
  // Layout preferences
  layoutPreferences: LayoutPreferences;
  setLayoutPreferences: Dispatch<SetStateAction<LayoutPreferences>>;
  // Melody preferences
  melodyPreferences: MelodyPreferences;
  setMelodyPreferences: Dispatch<SetStateAction<MelodyPreferences>>;
  // Speech recognition line matching
  speechMatchEnabled: boolean;
  setSpeechMatchEnabled: Dispatch<SetStateAction<boolean>>;
}

type UserConfig = {
  dataSource: DataSource;
};

// Color presets for line styling
export type ColorPreset =
  | "default"
  | "violet-400"
  | "blue-400"
  | "emerald-400"
  | "rose-400"
  | "amber-400"
  | "cyan-400"
  | "stone-400";

// Display preferences for customizing script appearance
export interface DisplayPreferences {
  ownCharacterColor: ColorPreset;
  otherCharacterColor: ColorPreset;
  sharedLineColor: ColorPreset;
  fontSize: number; // percentage: 75-300
}

const DEFAULT_DISPLAY_PREFERENCES: DisplayPreferences = {
  ownCharacterColor: "default",
  otherCharacterColor: "default",
  sharedLineColor: "violet-400",
  fontSize: 100,
};

// Create the context with default values
export type ThemePreference = "system" | "light" | "dark";

export const ScriptContext = createContext<ScriptContextProps>({
  selectedProject: null,
  setSelectedProject: () => null,
  selectedScene: "",
  setSelectedScene: () => "",
  selectedCharacter: "",
  setSelectedCharacter: () => "",
  userConfig: {
    dataSource: "public",
  },
  gameMode: "linerun",
  setUserConfig: () => ({
    dataSource: "public",
  }),
  setGameMode: () => "linerun",
  queryParams: {},
  setQueryParams: () => ({}),
  allProjects: { projects: [], allData: [] },
  setAllProjects: () => ({ projects: [], allData: [] }),
  // Theme defaults
  theme: "system",
  setTheme: () => "system",
  // Script playback state defaults
  currentLineIndex: 0,
  setCurrentLineIndex: () => 0,
  pendingLineIndex: null,
  setPendingLineIndex: () => null,
  wordIndex: 0,
  setWordIndex: () => 0,
  playScene: false,
  setPlayScene: () => false,
  awaitingInput: false,
  setAwaitingInput: () => false,
  currentLineSplit: [],
  setCurrentLineSplit: () => [],
  // Script creation state defaults
  scriptCharacterNames: [],
  setScriptCharacterNames: () => [],
  newScriptBox: "",
  setNewScriptBox: () => "",
  isAdmin: false,
  setIsAdmin: () => false,
  // Display preferences defaults
  displayPreferences: DEFAULT_DISPLAY_PREFERENCES,
  setDisplayPreferences: () => DEFAULT_DISPLAY_PREFERENCES,
  // Playback preferences defaults
  playbackPreferences: defaultPreferences().playback,
  setPlaybackPreferences: () => defaultPreferences().playback,
  // Layout preferences defaults
  layoutPreferences: defaultPreferences().layout,
  setLayoutPreferences: () => defaultPreferences().layout,
  // Melody preferences defaults
  melodyPreferences: defaultPreferences().melody,
  setMelodyPreferences: () => defaultPreferences().melody,
  // Speech matching defaults
  speechMatchEnabled: false,
  setSpeechMatchEnabled: () => false,
});

export const ScriptProvider = ({ children }: { children: ReactNode }) => {
  const [selectedProject, setSelectedProject] = useState<SelectedProject | null>(null);
  const [selectedScene, setSelectedScene] = useState<string>("");
  const [selectedCharacter, setSelectedCharacter] = useState<string>("");
  const [userConfig, setUserConfig] = useState<UserConfig>({
    dataSource: "public",
  });
  const [gameMode, setGameMode] = useState<"navigate" | "linerun">("linerun");
  const [queryParams, setQueryParams] = useState({});
  const searchParams = useSearchParams();
  const [allProjects, setAllProjects] = useState<GetAllResponse>({
    projects: [],
    allData: [],
  });

  // Theme preference; "system" is stored as no localStorage entry
  const [theme, setTheme] = useState<ThemePreference>(() => {
    if (typeof window === "undefined") return "system";
    const saved = localStorage.getItem("linerunner-theme");
    return saved === "light" || saved === "dark" ? saved : "system";
  });

  // Script playback state
  const [currentLineIndex, setCurrentLineIndex] = useState<number>(0);
  const [pendingLineIndex, setPendingLineIndex] = useState<number | null>(
    null,
  );
  const [wordIndex, setWordIndex] = useState<number>(0);
  const [playScene, setPlayScene] = useState<boolean>(false);
  const [awaitingInput, setAwaitingInput] = useState<boolean>(false);
  const [currentLineSplit, setCurrentLineSplit] = useState<string[]>([]);

  // Script creation state
  const [scriptCharacterNames, setScriptCharacterNames] = useState<string[]>(
    [],
  );
  const [newScriptBox, setNewScriptBox] = useState<string>("");
  const [isAdmin, setIsAdmin] = useState<boolean>(false);

  // Preferences hydrate after mount so the server render matches the first client render.
  const [displayPreferences, setDisplayPreferences] =
    useState<DisplayPreferences>(DEFAULT_DISPLAY_PREFERENCES);
  const [playbackPreferences, setPlaybackPreferences] =
    useState<PlaybackPreferences>(defaultPreferences().playback);
  const [layoutPreferences, setLayoutPreferences] =
    useState<LayoutPreferences>(defaultPreferences().layout);
  const [melodyPreferences, setMelodyPreferences] =
    useState<MelodyPreferences>(defaultPreferences().melody);
  const [speechMatchEnabled, setSpeechMatchEnabled] = useState(false);
  const [prefsHydrated, setPrefsHydrated] = useState(false);

  useEffect(() => {
    const loaded = loadPreferences();
    setDisplayPreferences(loaded.display);
    setPlaybackPreferences(loaded.playback);
    setLayoutPreferences(loaded.layout);
    setMelodyPreferences(loaded.melody);
    setSpeechMatchEnabled(loaded.speechMatchEnabled);
    setPrefsHydrated(true);
  }, []);

  useEffect(() => {
    if (!prefsHydrated) return;
    savePreferences({
      version: 1,
      display: displayPreferences,
      speechMatchEnabled,
      playback: playbackPreferences,
      layout: layoutPreferences,
      melody: melodyPreferences,
    });
  }, [
    prefsHydrated,
    displayPreferences,
    speechMatchEnabled,
    playbackPreferences,
    layoutPreferences,
    melodyPreferences,
  ]);

  useEffect(() => {
    setQueryParams(Object.fromEntries(searchParams));
  }, [searchParams]);

  // Apply the theme to the document, following the system setting when the preference is "system"
  useEffect(() => {
    if (theme === "system") localStorage.removeItem("linerunner-theme");
    else localStorage.setItem("linerunner-theme", theme);
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () =>
      document.documentElement.classList.toggle(
        "dark",
        theme === "dark" || (theme === "system" && query.matches),
      );
    apply();
    if (theme !== "system") return;
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [theme]);

  return (
    <ScriptContext.Provider
      value={{
        selectedProject,
        setSelectedProject,
        selectedScene,
        setSelectedScene,
        selectedCharacter,
        setSelectedCharacter,
        setUserConfig,
        userConfig,
        gameMode,
        setGameMode,
        queryParams,
        setQueryParams,
        allProjects,
        setAllProjects,
        // Theme state
        theme,
        setTheme,
        // Script playback state
        currentLineIndex,
        setCurrentLineIndex,
        pendingLineIndex,
        setPendingLineIndex,
        wordIndex,
        setWordIndex,
        playScene,
        setPlayScene,
        awaitingInput,
        setAwaitingInput,
        currentLineSplit,
        setCurrentLineSplit,
        // Script creation state
        scriptCharacterNames,
        setScriptCharacterNames,
        newScriptBox,
        setNewScriptBox,
        isAdmin,
        setIsAdmin,
        // Display preferences
        displayPreferences,
        setDisplayPreferences,
        // Playback preferences
        playbackPreferences,
        setPlaybackPreferences,
        // Layout preferences
        layoutPreferences,
        setLayoutPreferences,
        // Melody preferences
        melodyPreferences,
        setMelodyPreferences,
        // Speech matching
        speechMatchEnabled,
        setSpeechMatchEnabled,
      }}
    >
      {children}
    </ScriptContext.Provider>
  );
};
