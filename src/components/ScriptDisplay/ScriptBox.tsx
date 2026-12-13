"use client";
import { useCallback, useEffect, useState, useRef } from "react";
import { FaMicrophone } from "react-icons/fa6";
import { useScriptContext } from "~/app/context";
import { type ProjectJSON } from "../../server/api/routers/scriptData";
import ControlBar from "../ControlBar";
import { CharacterLineDisplay } from "./CharacterLineDisplay";
import { useSpeechMatch } from "~/hooks/useSpeechMatch";
import { useAutoAdvance } from "~/hooks/useAutoAdvance";
import { useRestoreLine } from "~/hooks/useLastSpot";
import { useMyShows } from "~/hooks/useMyShows";
import { usePickCharacter } from "~/hooks/useMyCharacter";
import { useOpenShow } from "~/hooks/useOpenShow";
import { useShowData } from "~/hooks/useShowData";
import { DEMO_PROJECT } from "~/lib/sources";
import { NewUserWelcome, SignedOutWelcome } from "../Welcome";
import { chromeFade, useChrome } from "../shell/chrome";

// Helper to check if user is in the line's characters (outside component for memoization)
const checkIsUserLine = (
  characters: string[] | undefined,
  selectedCharacter: string,
) => characters?.includes(selectedCharacter) ?? false;

interface ScriptBoxProps {
  data: {
    projects: string[];
    allData: ProjectJSON[];
  };
  onAddScript?: () => void;
}

export default function ScriptBox({ data, onAddScript }: ScriptBoxProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const { signedIn, sessionLoading, isEmpty } = useMyShows();
  const pickCharacter = usePickCharacter();
  const openShow = useOpenShow();
  const {
    selectedProject,
    selectedScene,
    selectedCharacter,
    // Script playback state from context
    currentLineIndex,
    setCurrentLineIndex,
    wordIndex,
    setWordIndex,
    playScene,
    setPlayScene,
    currentLineSplit,
    setCurrentLineSplit,
    speechMatchEnabled,
    playbackPreferences,
    layoutPreferences,
  } = useScriptContext();
  const controlsRight = layoutPreferences.controlsSide === "right";

  const { bySource, scene: script } = useShowData(data);

  // Local state that doesn't need to persist across tabs
  const [paused, setPaused] = useState(false);
  const { hidden: chromeHidden, setPlaying, justWoke, tabsOpen } = useChrome();

  // Bars and controls fade only while the scene is actually running
  useEffect(() => {
    setPlaying(playScene && !paused);
    return () => setPlaying(false);
  }, [playScene, paused, setPlaying]);
  const [showFullScript, setShowFullScript] = useState(false);

  // Reset playback when the runner opens
  useEffect(() => {
    setCurrentLineIndex(0);
    setWordIndex(0);
    setPlayScene(false);
    setPaused(false);
    setCurrentLineSplit([]);
  }, [setCurrentLineIndex, setWordIndex, setPlayScene, setCurrentLineSplit]);

  useRestoreLine(script?.lines.length ?? 0);

  const sceneCharacters = [
    ...new Set(script?.lines.flatMap((line) => line.characters) ?? []),
  ].sort((a, b) => a.localeCompare(b));

  const tryDemo = () => {
    const demo = bySource.public?.allData.find(
      (project) => project.project === DEMO_PROJECT,
    );
    const scene = demo?.scenes[0]?.title;
    if (demo && scene) openShow(demo.project, "public", scene);
  };

  // Hide the current line's words until revealed; also when the character changes
  useEffect(() => {
    if (!playScene) return;
    const line = script?.lines[currentLineIndex];
    if (!line) return;
    setCurrentLineSplit(line.line.split(" "));
    setWordIndex(0);
  }, [playScene, script, currentLineIndex, selectedCharacter, setCurrentLineSplit, setWordIndex]);

  useEffect(() => {
    // The full script centers the current line itself
    if (showFullScript) return;
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [script?.lines, currentLineIndex, showFullScript]);

  const goToLine = useCallback(
    (index: number) => {
      setCurrentLineIndex(index);
      setCurrentLineSplit(script?.lines[index]?.line.split(" ") ?? []);
      setWordIndex(0); // Show character name only
    },
    [script, setCurrentLineIndex, setCurrentLineSplit, setWordIndex],
  );

  const handleLineNavigation = useCallback(
    (direction: "up" | "down") => {
      if (!playScene || !script) return;
      if (direction === "up") {
        if (currentLineIndex > 0) goToLine(currentLineIndex - 1);
      } else if (!showFullScript && wordIndex < currentLineSplit.length) {
        // Two-step flow: first show the full line, then advance; the full script already shows it
        setWordIndex(currentLineSplit.length);
      } else if (currentLineIndex < script.lines.length - 1) {
        goToLine(currentLineIndex + 1);
      }
    },
    [
      currentLineIndex,
      currentLineSplit,
      wordIndex,
      showFullScript,
      playScene,
      script,
      goToLine,
      setWordIndex,
    ],
  );
  const handleWordNavigation = useCallback(
    (direction: "left" | "right") => {
      if (!playScene) return;
      if (direction === "right" && wordIndex < currentLineSplit.length) {
        setWordIndex((prev) => prev + 1);
      } else if (direction === "left" && wordIndex > 0) {
        setWordIndex((prev) => prev - 1);
      }
    },
    [playScene, wordIndex, currentLineSplit, setWordIndex],
  );
  // keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)
      ) {
        event.preventDefault();
      }
      switch (event.key) {
        case " ":
          if (!playScene) {
            setPaused(false);
            setPlayScene(true);
          } else if (paused) {
            setPaused(false);
          }
          break;
        case "ArrowDown":
          handleLineNavigation("down");
          break;
        case "ArrowUp":
          handleLineNavigation("up");
          break;
        case "ArrowRight":
          handleWordNavigation("right");
          break;
        case "ArrowLeft":
          handleWordNavigation("left");
          break;
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    handleLineNavigation,
    handleWordNavigation,
    playScene,
    paused,
    setPaused,
    setPlayScene,
  ]);

  // --- Speech recognition line matching ---
  const currentScriptLine = script?.lines[currentLineIndex];
  const isUsersLine = checkIsUserLine(
    currentScriptLine?.characters,
    selectedCharacter,
  );
  const speechActive =
    speechMatchEnabled &&
    playScene &&
    !paused &&
    isUsersLine &&
    !!currentScriptLine;

  // The advance fires from a timeout, so route it through a ref to always
  // call the latest navigation handler
  const lineNavRef = useRef(handleLineNavigation);
  useEffect(() => {
    lineNavRef.current = handleLineNavigation;
  });

  const lineCount = script?.lines.length ?? 0;
  const lineReady = currentScriptLine
    ? currentScriptLine.line === "" || currentLineSplit.length > 0
    : false;

  useAutoAdvance({
    enabled: playbackPreferences.autoAdvanceOthers && !paused,
    playScene,
    selectedCharacter,
    isUserLine: isUsersLine,
    lineReady,
    wordIndex,
    wordCount: currentLineSplit.length,
    isLastLine: lineCount === 0 || currentLineIndex >= lineCount - 1,
    wordIntervalMs: playbackPreferences.wordIntervalMs,
    lineGapMs: playbackPreferences.lineGapMs,
    onNextWord: () => setWordIndex((index) => index + 1),
    onNextLine: () => lineNavRef.current("down"),
  });

  const handleSpeechMatch = useCallback(() => {
    // Reveal the full line so the actor sees they nailed it...
    setWordIndex(currentLineSplit.length);
    // ...then advance to the next line after a beat
    window.setTimeout(() => lineNavRef.current("down"), 900);
  }, [currentLineSplit.length, setWordIndex]);

  const {
    supported: speechSupported,
    listening,
    transcript,
    ratio,
  } = useSpeechMatch({
    targetText: currentScriptLine?.line ?? "",
    active: speechActive,
    onMatch: handleSpeechMatch,
  });

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-surface">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="relative min-h-0 flex-grow overflow-hidden">
          <ul
            // Tap the page to advance; tap the left edge to go back
            onClick={(event) => {
              // In the full script a tap is for scrolling, never for advancing
              if (!playScene || showFullScript || justWoke()) return;
              if ((event.target as HTMLElement).closest("button, a")) return;
              const box = event.currentTarget.getBoundingClientRect();
              const x = (event.clientX - box.left) / box.width;
              handleLineNavigation(x < 0.25 ? "up" : "down");
            }}
            className={`overscroll-bounce h-full overflow-y-auto px-4 pb-28 pt-20 [-webkit-overflow-scrolling:touch] [overscroll-behavior:contain] [touch-action:pan-y] desk:pb-32 desk:pt-6 tablet:px-10 tablet:pb-36 tablet:pt-24 tablet:portrait:pb-52 ${controlsRight ? "md:pr-28 tablet:pr-32" : ""}`}
          >
            {playScene || (showFullScript && script) ? (
              <CharacterLineDisplay
                showAll={showFullScript}
                script={script}
                currentLineIndex={currentLineIndex}
                selectedCharacter={selectedCharacter}
                scrollRef={scrollRef}
                wordIndex={wordIndex}
                projectName={selectedProject?.name}
              />
            ) : !script && !signedIn && !sessionLoading ? (
              <div className="flex min-h-full items-center justify-center py-6">
                <SignedOutWelcome onTryDemo={tryDemo} />
              </div>
            ) : !script && isEmpty && onAddScript ? (
              <div className="flex min-h-full items-center justify-center py-6">
                <NewUserWelcome onAddScript={onAddScript} />
              </div>
            ) : script && !selectedCharacter ? (
              <div className="flex min-h-full items-center justify-center py-6">
                <div className="w-full max-w-md px-6 text-center">
                  <p className="truncate text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                    {selectedProject?.name} · {selectedScene}
                  </p>
                  <h2 className="mt-3 text-3xl font-bold tracking-tight">
                    Who are you playing?
                  </h2>
                  <div className="mt-6 flex flex-wrap justify-center gap-2">
                    {sceneCharacters.map((character) => (
                      <button
                        key={character}
                        type="button"
                        onClick={() => pickCharacter(character)}
                        className="min-h-[44px] touch-manipulation rounded-full border border-border bg-surface-raised px-4 text-sm font-medium transition-colors hover:border-accent/50 hover:bg-accent-soft"
                      >
                        {character}
                      </button>
                    ))}
                  </div>
                  {signedIn && (
                    <p className="mt-5 text-xs text-muted-foreground">
                      Remembered for this show.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center">
                <div className="max-w-md px-6 text-center">
                  {/* Playbill-style masthead */}
                  <div className="mb-3 flex items-center justify-center gap-3">
                    <span className="h-px w-10 bg-border" />
                    <p className="text-xs font-semibold uppercase tracking-[0.35em] text-muted-foreground">
                      LineRunner
                    </p>
                    <span className="h-px w-10 bg-border" />
                  </div>
                  <h1 className="text-4xl font-bold leading-tight tracking-tight md:text-5xl">
                    Know <span className="italic text-accent">every</span> line.
                  </h1>
                  <p className="mt-4 text-[17px] leading-relaxed text-muted-foreground">
                    {script ? (
                      <>
                        You&apos;re {selectedCharacter} in {selectedScene}.
                        <br className="hidden md:block" /> Press play.
                      </>
                    ) : (
                      <>
                        Pick a scene and your character,
                        <br className="hidden md:block" /> then press play.
                      </>
                    )}
                  </p>

                  {/* Keyboard cues */}
                  <div className="mt-10 hidden flex-col items-center gap-2.5 text-sm text-muted-foreground md:flex">
                    <div className="flex items-center gap-2">
                      <span className="kbd-chip">Space</span>
                      <span>start the scene</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="kbd-chip">↓</span>
                      <span>
                        {playbackPreferences.autoAdvanceOthers
                          ? "your line: reveal, then advance. other lines run on their own"
                          : "reveal line, then advance"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="kbd-chip">↑</span>
                      <span>previous line</span>
                      <span className="mx-1 text-border">·</span>
                      <span className="kbd-chip">←</span>
                      <span className="kbd-chip">→</span>
                      <span>word by word</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
            {/* for scrolling to bottom */}
            <div ref={scrollRef}></div>
          </ul>
        </div>

        {/* Speech match status — visible while listening for the user's line */}
        {speechActive && speechSupported && (
          <div className="flex items-center gap-3 border-t border-border bg-accent/5 px-4 py-2">
            <FaMicrophone
              className={`h-4 w-4 flex-shrink-0 ${listening ? "blink-on-and-off text-accent" : "text-muted-foreground"}`}
              aria-label={listening ? "Listening" : "Microphone idle"}
            />
            <div className="min-w-0 flex-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-300"
                  style={{ width: `${Math.round(ratio * 100)}%` }}
                />
              </div>
              <p className="mt-1 truncate font-script text-xs text-muted-foreground">
                {transcript || "Say your line…"}
              </p>
            </div>
          </div>
        )}
      </div>
      <div
        data-chrome
        className={`pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center ${tabsOpen ? "hidden md:flex" : ""} desk:bottom-3 tablet:bottom-6 tablet:justify-end tablet:pr-6 tablet:portrait:bottom-[104px] tablet:portrait:justify-center tablet:portrait:pr-0 ${chromeFade(chromeHidden)} ${controlsRight ? "md:!bottom-auto md:!left-auto md:!right-4 md:top-1/2 md:-translate-y-1/2 md:!pr-0" : ""}`}
      >
        <div className="pointer-events-auto">
          <ControlBar
            side={layoutPreferences.controlsSide}
            fullScript={
              script
                ? {
                    on: showFullScript,
                    toggle: () => setShowFullScript((show) => !show),
                  }
                : undefined
            }
            playScene={playScene}
            setPlayScene={setPlayScene}
            paused={paused}
            setPaused={setPaused}
            setCurrentLineIndex={setCurrentLineIndex}
            setWordIndex={setWordIndex}
            handleLineNavigation={handleLineNavigation}
            handleWordNavigation={handleWordNavigation}
          />
        </div>
      </div>
    </div>
  );
}
