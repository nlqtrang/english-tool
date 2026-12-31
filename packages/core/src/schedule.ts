import { createEmptyCard, fsrs, Rating as FsrsRating, type Card as FsrsCard, type Grade } from "ts-fsrs";
import type { ScheduleState } from "./types";

export type Rating = "again" | "hard" | "good" | "easy";

const scheduler = fsrs();

const GRADE: Record<Rating, Grade> = {
  again: FsrsRating.Again,
  hard: FsrsRating.Hard,
  good: FsrsRating.Good,
  easy: FsrsRating.Easy,
};

function toState(c: FsrsCard): ScheduleState {
  return {
    due: c.due.getTime(),
    stability: c.stability,
    difficulty: c.difficulty,
    scheduledDays: c.scheduled_days,
    learningSteps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    lastReview: c.last_review ? c.last_review.getTime() : null,
  };
}

function toCard(s: ScheduleState): FsrsCard {
  return {
    due: new Date(s.due),
    stability: s.stability,
    difficulty: s.difficulty,
    scheduled_days: s.scheduledDays,
    learning_steps: s.learningSteps,
    reps: s.reps,
    lapses: s.lapses,
    state: s.state,
    ...(s.lastReview !== null ? { last_review: new Date(s.lastReview) } : {}),
  };
}

export function newSchedule(now: number): ScheduleState {
  return toState(createEmptyCard(new Date(now)));
}

export function rate(state: ScheduleState, rating: Rating, now: number): ScheduleState {
  return toState(scheduler.next(toCard(state), new Date(now), GRADE[rating]).card);
}

export function isDue(state: ScheduleState, now: number): boolean {
  return state.due <= now;
}

export function hasBeenReviewed(state: ScheduleState): boolean {
  return state.reps > 0;
}
