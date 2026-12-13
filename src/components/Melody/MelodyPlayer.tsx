"use client";

import { useEffect, useMemo, useState } from "react";
import { saveAs } from "file-saver";
import { FaPen, FaDownload, FaTrash, FaRepeat, FaSliders } from "react-icons/fa6";
import { Button } from "../ui/button";
import { renderWav, useMelodyPlayer } from "~/hooks/useMelodyPlayer";
import { MelodyPanel } from "./MelodyPanel";
import { labelClass, Segmented, Stepper, TransportButtons } from "./controls";
import { groupByMeasure, loopRange, melodyParts, withMainPart, type Melody } from "~/lib/melody";
import { useScriptContext } from "~/app/context";
import {
  clampStaffScale,
  STAFF_SCALE_MAX,
  STAFF_SCALE_MIN,
  STAFF_SCALE_STEP,
  type MelodyView,
} from "~/lib/preferences";

interface MelodyPlayerProps {
  melody: Melody;
  onEdit: () => void;
  onDelete: () => Promise<void>;
}

const TEMPO_MIN = 50;
const TEMPO_MAX = 150;
const TEMPO_STEP = 5;

const VIEWS: { v: MelodyView; label: string }[] = [
  { v: "score", label: "Score" },
  { v: "lyrics", label: "Lyrics" },
  { v: "both", label: "Both" },
];
type OthersMix = "off" | "soft" | "full";
const OTHERS_MIXES: { v: OthersMix; label: string }[] = [
  { v: "off", label: "Off" },
  { v: "soft", label: "Soft" },
  { v: "full", label: "Full" },
];
const SOFT_VELOCITY = 0.35;

const OCTAVES = [
  { v: -1, label: "Down" },
  { v: 0, label: "Normal" },
  { v: 1, label: "Up" },
];

export function MelodyPlayer({ melody: saved, onEdit, onDelete }: MelodyPlayerProps) {
  const parts = useMemo(() => melodyParts(saved), [saved]);
  // Whose line shows and leads, and how loud the other parts play under it
  const [focusPart, setFocusPart] = useState(0);
  const [othersMix, setOthersMix] = useState<OthersMix>("off");
  const melody = useMemo(() => {
    const m = withMainPart(saved, focusPart);
    return othersMix === "off" ? { ...m, otherParts: undefined } : m;
  }, [saved, focusPart, othersMix]);
  const others = useMemo(() => (melody.otherParts ?? []).map((p) => p.notes), [melody.otherParts]);
  const othersVelocity = othersMix === "soft" ? SOFT_VELOCITY : 1;
  const player = useMelodyPlayer(melody, others, othersVelocity);
  const { melodyPreferences, setMelodyPreferences, displayPreferences } = useScriptContext();
  const { view, staffScale } = melodyPreferences;
  const measures = useMemo(() => groupByMeasure(melody.notes), [melody.notes]);
  const measureNumbers = measures.map(([m]) => m);
  const [loopStart, setLoopStart] = useState(measureNumbers[0] ?? 1);
  const [loopEnd, setLoopEnd] = useState(measureNumbers[Math.min(1, measureNumbers.length - 1)] ?? 1);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);

  const tempoPercent = Math.round(player.tempoScale * 100);
  const { setLoop, loop } = player;

  const selectedLoop = useMemo(
    () => loopRange(melody.notes, loopStart, loopEnd),
    [loopStart, loopEnd, melody.notes],
  );

  // Keep an active loop in step with its measure selects
  useEffect(() => {
    if (loop) setLoop(selectedLoop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLoop]);

  const setStaffScale = (next: number) =>
    setMelodyPreferences((prev) => ({ ...prev, staffScale: clampStaffScale(next) }));

  const meta = [
    `♩ = ${melody.tempoBpm}`,
    melody.timeSignature.join("/"),
    melody.keySignature,
    melody.link && `${melody.link.projectName} — ${melody.link.sectionTitle}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const handleDownload = async () => {
    setRenderError(null);
    setIsRendering(true);
    try {
      const blob = await renderWav(melody, player.tempoScale, player.octaveShift, others, othersVelocity);
      const safeTitle = melody.title.replace(/[^\w\s-]/g, "").trim() || "melody";
      saveAs(blob, `${safeTitle} (${tempoPercent}%).wav`);
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : "Could not render audio");
    } finally {
      setIsRendering(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <h3 title={meta} className="min-w-0 max-w-full truncate font-display text-lg font-semibold md:max-w-[16rem]">
          {melody.title}
        </h3>

        <div className="flex gap-1.5">
          <TransportButtons
            toolbar
            isPlaying={player.isPlaying}
            isLoading={player.isLoading}
            onPlay={() => void player.play()}
            onPause={player.pause}
            onStop={player.stop}
          />
        </div>

        <Stepper
          label="Tempo"
          title={`${Math.round(melody.tempoBpm * player.tempoScale)} bpm`}
          value={`${tempoPercent}%`}
          downDisabled={tempoPercent <= TEMPO_MIN}
          upDisabled={tempoPercent >= TEMPO_MAX}
          onDown={() => player.setTempoScale(Math.max(TEMPO_MIN, tempoPercent - TEMPO_STEP) / 100)}
          onUp={() => player.setTempoScale(Math.min(TEMPO_MAX, tempoPercent + TEMPO_STEP) / 100)}
          downLabel="Slower"
          upLabel="Faster"
        />

        {parts.length > 1 && (
          <>
            <Segmented
              label="Part"
              options={parts.map((p, i) => ({ v: i, label: p.name }))}
              value={focusPart}
              onChange={setFocusPart}
            />
            <div className="flex items-center gap-1.5">
              <span className={labelClass}>{parts.length > 2 ? "Others" : parts.find((_, i) => i !== focusPart)?.name}</span>
              <Segmented label="Other parts" options={OTHERS_MIXES} value={othersMix} onChange={setOthersMix} />
            </div>
          </>
        )}

        <Segmented
          label="View"
          options={VIEWS}
          value={view}
          onChange={(v) => setMelodyPreferences((prev) => ({ ...prev, view: v }))}
        />

        <Stepper
          label="Zoom"
          value={`${Math.round(staffScale * 100)}%`}
          dimmed={view === "lyrics"}
          downDisabled={view === "lyrics" || staffScale <= STAFF_SCALE_MIN}
          upDisabled={view === "lyrics" || staffScale >= STAFF_SCALE_MAX}
          onDown={() => setStaffScale(staffScale - STAFF_SCALE_STEP)}
          onUp={() => setStaffScale(staffScale + STAFF_SCALE_STEP)}
          downLabel="Zoom out"
          upLabel="Zoom in"
        />

        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          aria-expanded={showMore}
          aria-controls="melody-more-controls"
          aria-label="More controls"
          title="More controls"
          className={`flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
            showMore ? "border-accent bg-accent text-accent-foreground" : "border-border bg-surface-raised text-foreground hover:bg-muted"
          }`}
        >
          <FaSliders className="h-3.5 w-3.5" />
        </button>
      </div>

      {showMore && (
        <div
          id="melody-more-controls"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border bg-surface-raised/60 px-3 py-2"
        >
          <div className="flex items-center gap-1.5">
            <span className={labelClass}>Octave</span>
            <Segmented label="Octave" options={OCTAVES} value={player.octaveShift} onChange={player.setOctaveShift} />
          </div>

          <div className="flex items-center gap-1.5">
            <span className={labelClass}>Loop</span>
            <select
              aria-label="Loop start measure"
              className="rounded-md border border-border bg-surface px-1.5 py-1 text-sm"
              value={loopStart}
              onChange={(e) => setLoopStart(Number(e.target.value))}
            >
              {measureNumbers.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <span className="text-xs text-muted-foreground">to</span>
            <select
              aria-label="Loop end measure"
              className="rounded-md border border-border bg-surface px-1.5 py-1 text-sm"
              value={loopEnd}
              onChange={(e) => setLoopEnd(Number(e.target.value))}
            >
              {measureNumbers.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setLoop(loop ? null : selectedLoop)}
              aria-pressed={!!loop}
              className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                loop ? "border-accent bg-accent text-accent-foreground" : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              <FaRepeat className="h-3 w-3" /> {loop ? "Looping" : "Loop"}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 md:ml-auto">
            <Button variant="outline" size="sm" onClick={onEdit} className="gap-1.5 md:min-h-0">
              <FaPen className="h-3 w-3" /> Edit
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleDownload()}
              disabled={isRendering}
              className="gap-1.5 md:min-h-0"
            >
              <FaDownload className="h-3 w-3" /> {isRendering ? "Rendering…" : "Download WAV"}
            </Button>
            {confirmDelete ? (
              <>
                <Button
                  size="sm"
                  onClick={() => void onDelete()}
                  className="bg-curtain text-white hover:bg-curtain/90 dark:bg-curtain dark:text-white md:min-h-0"
                >
                  Delete for good
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)} className="md:min-h-0">
                  Keep
                </Button>
              </>
            ) : (
              <Button variant="outline" size="sm" onClick={() => setConfirmDelete(true)} className="gap-1.5 text-curtain md:min-h-0">
                <FaTrash className="h-3 w-3" /> Delete
              </Button>
            )}
          </div>
        </div>
      )}

      {renderError && <p className="px-3 pt-2 text-sm text-curtain">{renderError}</p>}

      <MelodyPanel
        melody={melody}
        view={view}
        staffScale={staffScale}
        currentNoteIndex={player.currentNoteIndex}
        loop={loop}
        onNoteClick={(i) => void player.play(i)}
        lyricFontSize={displayPreferences.fontSize}
        className="flex-1 p-2 iphone:p-3"
      />
    </div>
  );
}
