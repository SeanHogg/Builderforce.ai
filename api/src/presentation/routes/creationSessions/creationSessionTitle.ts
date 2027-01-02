import { UNNAMED_SESSION, givenBoardName } from '@builderforce/creation-canvas-contract';

/** A board's (or a card's) title as stored: trimmed, never empty (the fallback), at most 255 characters. Shared by every creation-session route. */
export function cleanTitle(raw: unknown, fallback: string = UNNAMED_SESSION): string {
  const title = typeof raw === 'string' ? raw.trim() : '';
  return (title || fallback).slice(0, 255);
}

/** The title a change of a board gives it: null takes its name away, an empty or default one is no name and changes nothing (undefined). */
export function changedTitle(raw: string | null | undefined): string | undefined {
  if (raw === null) return UNNAMED_SESSION;
  return givenBoardName(raw) === undefined ? undefined : cleanTitle(raw);
}

/** The title of a board made from another one: `name` of the name somebody gave that one. A board made from an unnamed one is unnamed too. */
export function derivedTitle(source: unknown, name: (given: string) => string): string {
  const given = givenBoardName(source);
  return given === undefined ? UNNAMED_SESSION : cleanTitle(name(given));
}
