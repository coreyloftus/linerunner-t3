import { z } from "zod";

export interface MelodySummary {
  id: string;
  title: string;
  link?: MelodyLink;
  updatedAt: string;
  noteCount?: number;
}

export const PITCH_PATTERN = /^([A-Ga-g])(##|bb|#|b)?(-?\d)$/;

export const melodyNoteSchema = z.object({
  // Scientific pitch, e.g. "C4", "F#4", "Bb3"; null = rest
  pitch: z
    .string()
    .regex(PITCH_PATTERN, "Pitch must look like C4, F#4 or Bb3")
    .nullable(),
  beats: z.number().positive().max(16), // duration in quarter-note beats
  lyric: z.string().max(40).optional(), // syllable under this note, hyphen kept for split words
  tieToNext: z.boolean().optional(),
  measure: z.number().int().min(1), // 1-based
});

const melodyLinkSchema = z.object({
  projectName: z.string().min(1).max(200),
  source: z.enum(["local", "public", "shared", "user"]),
  sectionTitle: z.string().min(1).max(200),
});

/** Another singer's line over the same measures, e.g. the other half of a duet */
const melodyPartSchema = z.object({
  name: z.string().min(1).max(100),
  notes: z.array(melodyNoteSchema).max(2000),
});

/** A spoken line pinned to the start of a measure, e.g. dialogue over a vamp */
const melodySpokenCueSchema = z.object({
  measure: z.number().int().min(1),
  character: z.string().max(100), // "" for a stage direction
  line: z.string().min(1).max(2000),
});

const melodySchema = z.object({
  id: z.string(),
  title: z.string().min(1).max(200),
  tempoBpm: z.number().min(20).max(300),
  timeSignature: z.tuple([
    z.number().int().min(1).max(16),
    z.number().int().refine((n) => [1, 2, 4, 8, 16].includes(n), {
      message: "Time signature bottom must be 1, 2, 4, 8 or 16",
    }),
  ]),
  keySignature: z.string().max(40).optional(),
  pickupBeats: z.number().min(0).max(16).optional(),
  notes: z.array(melodyNoteSchema).max(2000),
  partName: z.string().min(1).max(100).optional(), // who sings `notes`; set when the melody has other parts
  otherParts: z.array(melodyPartSchema).max(8).optional(),
  link: melodyLinkSchema.optional(),
  spoken: z.array(melodySpokenCueSchema).max(500).optional(),
  sourceFileName: z.string().max(300),
  extractionModel: z.string().max(100),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const melodyDraftSchema = melodySchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type MelodyNote = z.infer<typeof melodyNoteSchema>;
export type MelodyLink = z.infer<typeof melodyLinkSchema>;
export type MelodySource = MelodyLink["source"];
export type MelodySpokenCue = z.infer<typeof melodySpokenCueSchema>;
export type MelodyPart = z.infer<typeof melodyPartSchema>;
export type Melody = z.infer<typeof melodySchema>;
export type MelodyDraft = z.infer<typeof melodyDraftSchema>;

/** Beats one full measure holds, in quarter notes */
export const measureLength = ([top, bottom]: [number, number]): number =>
  (top * 4) / bottom;

/** Cumulative start offset (in quarter-note beats) of every note */
export const noteStartBeats = (notes: MelodyNote[]): number[] => {
  const starts: number[] = [];
  let t = 0;
  for (const note of notes) {
    starts.push(t);
    t += note.beats;
  }
  return starts;
};

/** Start beat of each of another part's notes on the main part's timeline; null when its measure is not in the main part */
export const alignedStartBeats = (main: MelodyNote[], part: MelodyNote[]): (number | null)[] => {
  const measureStart = new Map<number, number>();
  noteStartBeats(main).forEach((t, i) => {
    if (!measureStart.has(main[i]!.measure)) measureStart.set(main[i]!.measure, t);
  });
  const offsets = new Map<number, number>();
  return part.map((n) => {
    const start = measureStart.get(n.measure);
    const offset = offsets.get(n.measure) ?? 0;
    offsets.set(n.measure, offset + n.beats);
    return start === undefined ? null : start + offset;
  });
};

/** Every part of a melody, main part first */
export const melodyParts = (m: Pick<Melody, "notes" | "partName" | "otherParts">): MelodyPart[] => [
  { name: m.partName ?? "Melody", notes: m.notes },
  ...(m.otherParts ?? []),
];

/** The melody with part `index` as its main part */
export const withMainPart = <M extends Pick<Melody, "notes" | "partName" | "otherParts">>(m: M, index: number): M => {
  const parts = melodyParts(m);
  const main = parts[index];
  if (!main || index === 0) return m;
  return { ...m, notes: main.notes, partName: main.name, otherParts: parts.filter((_, i) => i !== index) };
};

export const totalBeats = (notes: MelodyNote[]): number =>
  notes.reduce((sum, n) => sum + n.beats, 0);

export interface NoteRange {
  start: number; // first note index
  end: number; // last note index, inclusive
}

/** Note indexes from measure `from` through measure `to` (either order); null when none fall inside */
export const loopRange = (notes: MelodyNote[], from: number, to: number): NoteRange | null => {
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const start = notes.findIndex((n) => n.measure >= lo);
  let end = -1;
  notes.forEach((n, i) => {
    if (n.measure <= hi) end = i;
  });
  return start >= 0 && end >= start ? { start, end } : null;
};

export interface ScheduledNote {
  index: number;
  startBeat: number;
  pitch: string | null; // null = rest or tied continuation (no attack)
  soundingBeats: number; // tied chains merged into one attack
}

/** One attack per untied note or tie chain; every note still gets a highlight slot */
export const buildSchedule = (
  notes: MelodyNote[],
  starts: (number | null)[] = noteStartBeats(notes),
): ScheduledNote[] => {
  return notes.flatMap((note, i) => {
    const prev = notes[i - 1];
    const continuesTie = !!prev?.tieToNext && prev.pitch === note.pitch;
    if (starts[i] === null) return [];
    if (note.pitch === null || continuesTie) {
      return { index: i, startBeat: starts[i]!, pitch: null, soundingBeats: 0 };
    }
    let beats = note.beats;
    for (let j = i; notes[j]?.tieToNext && notes[j + 1]?.pitch === note.pitch; j++) {
      beats += notes[j + 1]!.beats;
    }
    return { index: i, startBeat: starts[i]!, pitch: note.pitch, soundingBeats: beats };
  });
};

/** Attacks for the other parts, placed on the main part's timeline */
export const buildOtherSchedule = (notes: MelodyNote[], others: MelodyNote[][]): ScheduledNote[] =>
  others.flatMap((part) => buildSchedule(part, alignedStartBeats(notes, part)).filter((ev) => ev.pitch));

const LETTER_SEMITONES: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};
const ACCIDENTAL: Record<string, number> = {
  "": 0,
  "#": 1,
  "##": 2,
  b: -1,
  bb: -2,
};

/** MIDI number for a scientific pitch (C4 = 60), or null when unparseable */
const pitchToMidi = (pitch: string): number | null => {
  const m = PITCH_PATTERN.exec(pitch.trim());
  if (!m) return null;
  const letter = m[1]!.toUpperCase();
  const acc = ACCIDENTAL[m[2] ?? ""] ?? 0;
  const octave = Number(m[3]);
  return (octave + 1) * 12 + LETTER_SEMITONES[letter]! + acc;
};

/** Normalize user input like "f#4" or "bb3" to "F#4" / "Bb3" */
export const normalizePitch = (pitch: string): string | null => {
  const m = PITCH_PATTERN.exec(pitch.trim());
  if (!m) return null;
  return `${m[1]!.toUpperCase()}${m[2] ?? ""}${m[3]}`;
};

/** Shift a pitch by semitones, keeping its spelling when shifting by octaves */
export const transpose = (pitch: string, semitones: number): string => {
  const m = PITCH_PATTERN.exec(pitch.trim());
  if (!m) return pitch;
  if (semitones % 12 === 0) {
    return `${m[1]!.toUpperCase()}${m[2] ?? ""}${Number(m[3]) + semitones / 12}`;
  }
  const midi = pitchToMidi(pitch)! + semitones;
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  return `${names[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
};

const C2 = 36;
const C7 = 96;

/** Measure numbers whose beats do not add up to the time signature */
export const badMeasures = (
  m: Pick<Melody, "notes" | "timeSignature" | "pickupBeats">,
): Set<number> => {
  const expected = measureLength(m.timeSignature);
  const sums = new Map<number, number>();
  for (const n of m.notes) sums.set(n.measure, (sums.get(n.measure) ?? 0) + n.beats);
  const bad = new Set<number>();
  const measures = [...sums.keys()].sort((a, b) => a - b);
  const last = measures[measures.length - 1];
  for (const measure of measures) {
    const sum = sums.get(measure)!;
    if (Math.abs(sum - expected) < 1e-6) continue;
    if (measure === 1 && (m.pickupBeats ?? 0) > 0) continue;
    // A song that opens with a pickup usually ends on a short last measure
    if (measure === last && (m.pickupBeats ?? 0) > 0 && sum < expected) continue;
    bad.add(measure);
  }
  return bad;
};

/** Human-readable problems with a melody */
export const validateMelody = (
  m: Pick<Melody, "notes" | "timeSignature" | "pickupBeats">,
): string[] => {
  const warnings: string[] = [];
  if (m.notes.length === 0) {
    warnings.push("No notes were found.");
    return warnings;
  }
  const expected = measureLength(m.timeSignature);
  const sums = new Map<number, number>();
  for (const n of m.notes) sums.set(n.measure, (sums.get(n.measure) ?? 0) + n.beats);
  for (const measure of badMeasures(m)) {
    warnings.push(
      `Measure ${measure} has ${formatBeats(sums.get(measure) ?? 0)} beats; expected ${formatBeats(expected)}.`,
    );
  }
  m.notes.forEach((n, i) => {
    if (n.pitch === null) return;
    const midi = pitchToMidi(n.pitch);
    if (midi === null) {
      warnings.push(`Note ${i + 1} (measure ${n.measure}) has an unreadable pitch "${n.pitch}".`);
    } else if (midi < C2 || midi > C7) {
      warnings.push(`Note ${i + 1} (measure ${n.measure}) pitch ${n.pitch} is outside C2–C7.`);
    }
  });
  return warnings;
};

export const formatBeats = (b: number): string =>
  Number.isInteger(b) ? String(b) : String(Math.round(b * 1000) / 1000);

export const DURATION_OPTIONS: { beats: number; label: string }[] = [
  { beats: 4, label: "whole" },
  { beats: 3, label: "dotted half" },
  { beats: 2, label: "half" },
  { beats: 1.5, label: "dotted quarter" },
  { beats: 1, label: "quarter" },
  { beats: 0.75, label: "dotted eighth" },
  { beats: 0.5, label: "eighth" },
  { beats: 0.25, label: "sixteenth" },
];

export const durationLabel = (beats: number): string =>
  DURATION_OPTIONS.find((d) => Math.abs(d.beats - beats) < 1e-6)?.label ??
  `${formatBeats(beats)} beats`;

const importFileSchema = melodyDraftSchema
  .extend({
    sourceFileName: z.string().max(300).optional(),
    extractionModel: z.string().max(100).optional(),
    warnings: z.array(z.string()).optional(),
  })
  .passthrough();

const normalizeNotes = (notes: MelodyNote[]): MelodyNote[] =>
  notes.map((n) => ({ ...n, pitch: n.pitch === null ? null : (normalizePitch(n.pitch) ?? n.pitch) }));

/** Parse a hand-written melody JSON file into a draft plus its warnings */
export const parseMelodyJson = (
  text: string,
  fileName: string,
): { draft: MelodyDraft; warnings: string[] } => {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("That file is not valid JSON.");
  }
  const parsed = importFileSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(
      `That JSON is not a melody: ${issue?.path.join(".") ?? ""} ${issue?.message ?? ""}`.trim(),
    );
  }
  const d = parsed.data;
  const draft: MelodyDraft = {
    title: d.title,
    tempoBpm: d.tempoBpm,
    timeSignature: d.timeSignature,
    ...(d.keySignature ? { keySignature: d.keySignature } : {}),
    pickupBeats: d.pickupBeats ?? 0,
    notes: normalizeNotes(d.notes),
    ...(d.partName ? { partName: d.partName } : {}),
    ...(d.otherParts?.length
      ? { otherParts: d.otherParts.map((p) => ({ name: p.name, notes: normalizeNotes(p.notes) })) }
      : {}),
    ...(d.link ? { link: d.link } : {}),
    ...(d.spoken?.length ? { spoken: sortCues(d.spoken) } : {}),
    sourceFileName: d.sourceFileName ?? fileName,
    extractionModel: d.extractionModel ?? "json import",
  };
  return { draft, warnings: d.warnings ?? [] };
};

/** Note indexes grouped by measure, in measure order */
export const groupByMeasure = (notes: MelodyNote[]) => {
  const groups = new Map<number, number[]>();
  notes.forEach((n, i) => {
    const list = groups.get(n.measure) ?? [];
    list.push(i);
    groups.set(n.measure, list);
  });
  return [...groups.entries()].sort((a, b) => a[0] - b[0]);
};

/** Cues in show order: by measure, keeping their order within a measure */
export const sortCues = (cues: MelodySpokenCue[]): MelodySpokenCue[] =>
  cues
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.measure - b.c.measure || a.i - b.i)
    .map(({ c }) => c);

export const cuesByMeasure = (cues: MelodySpokenCue[] = []): Map<number, MelodySpokenCue[]> => {
  const out = new Map<number, MelodySpokenCue[]>();
  for (const c of sortCues(cues)) out.set(c.measure, [...(out.get(c.measure) ?? []), c]);
  return out;
};

const wordKey = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Whole words of the sung lyrics, each with the measure its last syllable lands in */
const lyricWords = (notes: MelodyNote[]): { word: string; measure: number }[] => {
  const words: { word: string; measure: number }[] = [];
  let pending = "";
  for (const n of notes) {
    if (!n.lyric) continue;
    const syl = n.lyric.trim();
    if (syl.endsWith("-")) {
      pending += syl.slice(0, -1);
      continue;
    }
    for (const part of (pending + syl).split(/\s+/)) {
      const word = wordKey(part);
      if (word) words.push({ word, measure: n.measure });
    }
    pending = "";
  }
  return words;
};

export interface ScriptLineForCues {
  characters: string[];
  line: string;
  sung?: boolean;
}

const LINE_SEARCH = 40; // how far ahead a sung line's first word may be
const WORD_SEARCH = 4; // how far apart its later words may be

/**
 * Pin a script section's spoken lines to the melody's rest measures. Sung lines are matched to
 * the lyrics word by word; each run of spoken lines spreads across the rest measures that follow
 * the last matched lyric, or that open the song when no sung line came before it.
 */
export const placeSpokenLines = (lines: ScriptLineForCues[], notes: MelodyNote[]): MelodySpokenCue[] => {
  const words = lyricWords(notes);
  const measures = groupByMeasure(notes);
  const isRest = new Set(measures.filter(([, idx]) => idx.every((i) => notes[i]!.pitch === null)).map(([m]) => m));
  const allMeasures = measures.map(([m]) => m);
  const firstSung = allMeasures.find((m) => !isRest.has(m)) ?? Infinity;

  // Consecutive rest measures starting at the first one after `after`
  const restRunAfter = (after: number): number[] => {
    const run: number[] = [];
    for (const m of allMeasures) {
      if (m <= after) continue;
      if (isRest.has(m)) run.push(m);
      else if (run.length) break;
    }
    return run;
  };

  const cues: MelodySpokenCue[] = [];
  let pos = 0;
  let lastMeasure: number | null = null;
  let pending: ScriptLineForCues[] = [];

  const flush = () => {
    if (!pending.length) return;
    let run = lastMeasure === null ? allMeasures.filter((m) => m < firstSung) : restRunAfter(lastMeasure);
    if (!run.length) run = [allMeasures.find((m) => m > (lastMeasure ?? 0)) ?? lastMeasure ?? allMeasures[0] ?? 1];
    pending.forEach((l, k) => {
      cues.push({ measure: run[Math.floor((k * run.length) / pending.length)]!, character: l.characters.join(" & "), line: l.line });
    });
    pending = [];
  };

  for (const l of lines) {
    if (!l.sung) {
      pending.push(l);
      continue;
    }
    const tokens = l.line.split(/\s+/).map(wordKey).filter(Boolean);
    let p = pos;
    let matched = 0;
    let lastHit = -1;
    for (const t of tokens) {
      const limit = Math.min(words.length, p + (matched === 0 ? LINE_SEARCH : WORD_SEARCH));
      for (let j = p; j < limit; j++) {
        if (words[j]!.word !== t) continue;
        matched++;
        lastHit = j;
        p = j + 1;
        break;
      }
    }
    // A line that mostly is not in these lyrics is another character's part
    if (lastHit < 0 || matched * 2 < tokens.length) continue;
    flush();
    pos = p;
    lastMeasure = words[lastHit]!.measure;
  }
  flush();
  return cues;
};
