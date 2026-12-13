"use client";
import React, {
  createContext,
  type Dispatch,
  type SetStateAction,
  useContext,
  useState,
  type ReactNode,
  useEffect,
  useMemo,
} from "react";
import { useSearchParams } from "next/navigation";
import {
  defaultPreferences,
  loadPreferences,
  savePreferences,
  type DisplayPreferences,
  type LayoutPreferences,
  type MelodyPreferences,
  type PlaybackPreferences,
} from "~/lib/preferences";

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
  queryParams: Record<string, string>;
  // Theme state
  theme: ThemePreference;
  setTheme: Dispatch<SetStateAction<ThemePreference>>;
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
  // Add-tab draft, kept here so it survives leaving the tab
  newScriptBox: string;
  setNewScriptBox: Dispatch<SetStateAction<string>>;
  scriptCharacterNames: string[];
  setScriptCharacterNames: Dispatch<SetStateAction<string[]>>;
}

// Fast-changing playback state, kept apart so word ticks only re-render the runner
interface PlaybackContextProps {
  currentLineIndex: number;
  setCurrentLineIndex: Dispatch<SetStateAction<number>>;
  // Saved line to jump to once the restored scene's lines load
  pendingLineIndex: number | null;
  setPendingLineIndex: Dispatch<SetStateAction<number | null>>;
  wordIndex: number;
  setWordIndex: Dispatch<SetStateAction<number>>;
  playScene: boolean;
  setPlayScene: Dispatch<SetStateAction<boolean>>;
}

export type ThemePreference = "system" | "light" | "dark";

const DEFAULTS = defaultPreferences();

const ScriptContext = createContext<ScriptContextProps | null>(null);

export function useScriptContext() {
  const context = useContext(ScriptContext);
  if (!context) throw new Error("useScriptContext must be used inside ScriptProvider");
  return context;
}

const PlaybackContext = createContext<PlaybackContextProps | null>(null);

export function usePlayback() {
  const context = useContext(PlaybackContext);
  if (!context) throw new Error("usePlayback must be used inside ScriptProvider");
  return context;
}

export const ScriptProvider = ({ children }: { children: ReactNode }) => {
  const [selectedProject, setSelectedProject] = useState<SelectedProject | null>(null);
  const [selectedScene, setSelectedScene] = useState<string>("");
  const [selectedCharacter, setSelectedCharacter] = useState<string>("");
  const [queryParams, setQueryParams] = useState<Record<string, string>>({});
  const searchParams = useSearchParams();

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
  const [isAdmin, setIsAdmin] = useState<boolean>(false);

  // Preferences hydrate after mount so the server render matches the first client render.
  const [displayPreferences, setDisplayPreferences] = useState(DEFAULTS.display);
  const [playbackPreferences, setPlaybackPreferences] = useState(DEFAULTS.playback);
  const [layoutPreferences, setLayoutPreferences] = useState(DEFAULTS.layout);
  const [melodyPreferences, setMelodyPreferences] = useState(DEFAULTS.melody);
  const [speechMatchEnabled, setSpeechMatchEnabled] = useState(false);
  const [newScriptBox, setNewScriptBox] = useState("");
  const [scriptCharacterNames, setScriptCharacterNames] = useState<string[]>([]);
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

  const scriptValue = useMemo<ScriptContextProps>(
    () => ({
      selectedProject,
      setSelectedProject,
      selectedScene,
      setSelectedScene,
      selectedCharacter,
      setSelectedCharacter,
      queryParams,
      theme,
      setTheme,
      isAdmin,
      setIsAdmin,
      displayPreferences,
      setDisplayPreferences,
      playbackPreferences,
      setPlaybackPreferences,
      layoutPreferences,
      setLayoutPreferences,
      melodyPreferences,
      setMelodyPreferences,
      speechMatchEnabled,
      setSpeechMatchEnabled,
      newScriptBox,
      setNewScriptBox,
      scriptCharacterNames,
      setScriptCharacterNames,
    }),
    [
      selectedProject,
      selectedScene,
      selectedCharacter,
      queryParams,
      theme,
      isAdmin,
      displayPreferences,
      playbackPreferences,
      layoutPreferences,
      melodyPreferences,
      speechMatchEnabled,
      newScriptBox,
      scriptCharacterNames,
    ],
  );

  const playbackValue = useMemo<PlaybackContextProps>(
    () => ({
      currentLineIndex,
      setCurrentLineIndex,
      pendingLineIndex,
      setPendingLineIndex,
      wordIndex,
      setWordIndex,
      playScene,
      setPlayScene,
    }),
    [currentLineIndex, pendingLineIndex, wordIndex, playScene],
  );

  return (
    <ScriptContext.Provider value={scriptValue}>
      <PlaybackContext.Provider value={playbackValue}>
        {children}
      </PlaybackContext.Provider>
    </ScriptContext.Provider>
  );
};
