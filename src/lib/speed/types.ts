import type { StepQuestion } from "@/components/quiz/SteppedQuiz";
import type { ReadingLevel } from "@/types";

export type TextKind = "curated" | "live";

/** One text offered in the Speed Reading Trainer. */
export interface SpeedText {
  /** Stable id, saved with the run so the same text isn't offered again soon. */
  key: string;
  title: string;
  author?: string;
  source: string;
  url?: string;
  license?: string;
  text: string;
  level: ReadingLevel;
  topic?: string;
  /** Built-in samples come with their own questions. */
  quiz?: StepQuestion[];
}

export interface SpeedTopics {
  /** From My Interests. */
  interests: string[];
  /** Added here, for reading only. */
  added: string[];
}

export interface SpeedTextsResponse {
  texts: SpeedText[];
  topics: SpeedTopics;
  /** Live: how many of the texts match the chosen topics. */
  matched: number;
}

export const FICTION = "Classic fiction";
export const MAX_TOPICS = 12;
