"use client";
import { SidebarButton } from "./shell/chrome";
import { useScriptContext } from "~/app/context";
import { type ProjectJSON } from "../server/api/routers/scriptData";
import { Textarea } from "./ui/textarea";
import { useRestoreLine } from "~/hooks/useLastSpot";
import { useShowData } from "~/hooks/useShowData";

interface ScriptViewerProps {
  data: {
    projects: string[];
    allData: ProjectJSON[];
  };
}

export default function ScriptViewer({ data }: ScriptViewerProps) {
  const {
    currentLineIndex,
    wordIndex,
    playScene,
    currentLineSplit,
  } = useScriptContext();

  const { scene: script } = useShowData(data);
  useRestoreLine(script?.lines.length ?? 0);

  const formatScriptForDisplay = () => {
    if (!script?.lines) {
      return "No script selected. Please choose a project, scene, and character to view the script.";
    }

    return script.lines
      .map((line, index) => {
        // Mobile-optimized line number formatting - shorter on mobile
        const lineNumber = (index + 1).toString().padStart(2, " ");
        const isCurrentLine = index === currentLineIndex;
        const currentLineIndicator = isCurrentLine ? "▶ " : "  ";

        const characterDisplay = line.characters.join(" & ");
        let lineText = `${lineNumber} | ${characterDisplay}: ${line.line}`;

        // If this is the current line and we're in play mode, show word progress
        if (isCurrentLine && playScene && currentLineSplit.length > 0) {
          const words = line.line.split(" ");
          const highlightedWords = words.map((word, wordIdx) => {
            if (wordIdx < wordIndex) {
              return `[${word}]`; // Completed words
            } else if (wordIdx === wordIndex) {
              return `**${word}**`; // Current word
            } else {
              return word; // Future words
            }
          });
          lineText = `${lineNumber} | ${characterDisplay}: ${highlightedWords.join(" ")}`;
        }

        return `${currentLineIndicator}${lineText}`;
      })
      .join("\n");
  };

  const getStatusText = () => {
    if (!script?.lines) return "No script loaded";

    const totalLines = script.lines.length;
    const currentLine = script.lines[currentLineIndex];

    if (!playScene)
      return (
        <p className="text-foreground">
          Ready - Line {currentLineIndex + 1} of {totalLines}
        </p>
      );

    if (currentLine && currentLineSplit.length > 0) {
      return (
        <>
          <p className="text-foreground">
            Line {currentLineIndex + 1} of {totalLines}
          </p>
          <p className="text-foreground">
            {" "}
            Word {wordIndex + 1} of {currentLineSplit.length}
          </p>
        </>
      );
    }

    return (
      <p className="text-foreground">
        Line {currentLineIndex + 1} of {totalLines}
      </p>
    );
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-surface">
      <div className="flex min-h-0 flex-1 flex-col">
        {/* Mobile-optimized header */}
        <div className="glass-bar hairline-b flex min-h-14 flex-col justify-center py-2 pl-2 pr-3 iphone:flex-row iphone:items-center iphone:justify-between iphone:py-3 iphone:pr-4 desk:pl-4">
          <div className="flex items-center gap-1">
            <SidebarButton />
            <h2 className="text-[22px] font-bold tracking-tight">Read</h2>
          </div>
          <div className="text-mobile-xs text-muted-foreground iphone:text-sm">
            {getStatusText()}
          </div>
        </div>

        {/* Mobile-optimized content area */}
        <div className="min-h-0 flex-1 overflow-hidden">
          <Textarea
            value={formatScriptForDisplay()}
            readOnly
            className="h-full min-h-[60px] resize-none overflow-y-auto border-0 bg-transparent 
                      p-3 font-script text-mobile-sm 
                      leading-relaxed text-foreground
                      [-webkit-overflow-scrolling:touch] [overscroll-behavior:contain] [touch-action:pan-y]
                      focus-visible:ring-0 md:text-sm iphone:p-4
                      iphone:text-mobile-base
                      iphone:leading-loose"
            placeholder="No script selected..."
          />
        </div>
      </div>
    </div>
  );
}
