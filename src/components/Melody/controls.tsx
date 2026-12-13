"use client";

import { type ReactNode } from "react";
import { FiMinus, FiPlus } from "react-icons/fi";
import { FaPlay, FaPause, FaStop } from "react-icons/fa6";
import { Button } from "../ui/button";

export const labelClass = "text-[11px] font-semibold uppercase tracking-[0.15em] text-muted-foreground";

const stepButton =
  "flex h-7 w-7 items-center justify-center rounded-md border border-border bg-surface-raised text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50";

const segmentButton = (active: boolean) =>
  `rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
    active ? "bg-accent text-accent-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
  }`;

/** A row of toggle buttons where one option is on */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { v: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg border border-border bg-surface p-0.5">
      {options.map((option) => (
        <button
          key={option.v}
          type="button"
          aria-pressed={value === option.v}
          onClick={() => onChange(option.v)}
          className={segmentButton(value === option.v)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** A labelled value with minus and plus buttons */
export function Stepper({
  label,
  value,
  title,
  dimmed = false,
  onDown,
  onUp,
  downDisabled,
  upDisabled,
  downLabel,
  upLabel,
}: {
  label: string;
  value: ReactNode;
  title?: string;
  dimmed?: boolean;
  onDown: () => void;
  onUp: () => void;
  downDisabled: boolean;
  upDisabled: boolean;
  downLabel: string;
  upLabel: string;
}) {
  return (
    <div className="flex items-center gap-1.5" title={title}>
      <span className={labelClass}>{label}</span>
      <button type="button" className={stepButton} disabled={downDisabled} onClick={onDown} aria-label={downLabel}>
        <FiMinus className="h-4 w-4" />
      </button>
      <span className={`w-11 text-center text-sm font-medium ${dimmed ? "opacity-50" : ""}`}>{value}</span>
      <button type="button" className={stepButton} disabled={upDisabled} onClick={onUp} aria-label={upLabel}>
        <FiPlus className="h-4 w-4" />
      </button>
    </div>
  );
}

/** Play or pause, then stop; `toolbar` gives an accent play button whose words hide on phones */
export function TransportButtons({
  isPlaying,
  isLoading,
  onPlay,
  onPause,
  onStop,
  playLabel = "Play",
  playDisabled = false,
  toolbar = false,
}: {
  isPlaying: boolean;
  isLoading: boolean;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  playLabel?: string;
  playDisabled?: boolean;
  toolbar?: boolean;
}) {
  const words = (text: string) => (toolbar ? <span className="hidden md:inline">{text}</span> : text);
  const mainVariant = toolbar ? undefined : "outline";
  const mainClass = toolbar
    ? "min-w-[44px] gap-1.5 bg-accent text-accent-foreground hover:bg-accent/90 dark:bg-accent dark:text-accent-foreground md:min-h-0"
    : "gap-1.5";
  return (
    <>
      {isPlaying ? (
        <Button
          variant={mainVariant}
          size="sm"
          onClick={onPause}
          aria-label={toolbar ? "Pause" : undefined}
          className={mainClass}
        >
          <FaPause className="h-3 w-3" /> {words("Pause")}
        </Button>
      ) : (
        <Button
          variant={mainVariant}
          size="sm"
          onClick={onPlay}
          disabled={isLoading || playDisabled}
          aria-label={toolbar ? (isLoading ? "Loading piano" : "Play") : undefined}
          className={mainClass}
        >
          <FaPlay className="h-3 w-3" /> {words(isLoading ? "Loading piano…" : playLabel)}
        </Button>
      )}
      <Button
        variant="outline"
        size="sm"
        onClick={onStop}
        aria-label={toolbar ? "Stop" : undefined}
        className={toolbar ? "min-w-[44px] gap-1.5 md:min-h-0" : "gap-1.5"}
      >
        <FaStop className="h-3 w-3" /> {words("Stop")}
      </Button>
    </>
  );
}
