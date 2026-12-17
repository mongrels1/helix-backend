// Student screen marks ("Show your thinking"): a student's pen marks on whatever
// question page they are on, seen live by their tutor, who can write back in green.
//
// Held in memory only, for the life of the live session (John, 16 Dec: "they don't
// have to be saved afterwards"). Nothing here touches the database.

import { OpError, TUTOR_COLOR, sanitizeStroke, type Stroke, type StrokeTool } from './whiteboard.logic';

export const SCREEN_LIMITS = {
  /** Logical width of every student page; height follows the page's shape. */
  width: 1000,
  maxHeight: 20000,
  maxStrokesPerPage: 1500,
  maxPointsPerPage: 100_000,
  /** Pages remembered per student (oldest dropped first). */
  maxPages: 12,
  maxKey: 200,
  maxTitle: 120,
  /** A JPEG/PNG picture of the page, as a data URL. */
  maxImageChars: 900_000,
} as const;

const SCREEN_TOOLS: StrokeTool[] = ['pen', 'highlighter', 'line', 'arrow', 'rect', 'ellipse', 'text'];
const IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export interface ScreenPage {
  key: string;
  title: string;
  /** Logical height (width is always 1000). */
  h: number;
  /** Picture of the page as the student sees it, or null if none was sent. */
  image: string | null;
  at: number;
}

interface StudentScreen {
  current: ScreenPage | null;
  /** pageKey -> strokes (student's and tutor's), most recently used last. */
  pages: Map<string, Stroke[]>;
}

export interface ScreenView {
  studentId: string;
  page: ScreenPage | null;
  strokes: Stroke[];
}

export function sanitizeKey(input: unknown): string {
  if (typeof input !== 'string' || input.length === 0 || input.length > SCREEN_LIMITS.maxKey) throw new OpError('bad page');
  return input;
}

export function sanitizePage(input: unknown, now = Date.now()): ScreenPage {
  const p = (input ?? {}) as Partial<ScreenPage>;
  const key = sanitizeKey(p.key);
  const title = typeof p.title === 'string' ? p.title.slice(0, SCREEN_LIMITS.maxTitle) : '';
  const h = Number(p.h);
  if (!Number.isFinite(h) || h < 50 || h > SCREEN_LIMITS.maxHeight) throw new OpError('bad page size');
  let image: string | null = null;
  if (typeof p.image === 'string' && p.image.length <= SCREEN_LIMITS.maxImageChars && IMAGE_RE.test(p.image)) image = p.image;
  return { key, title, h: Math.round(h), image, at: now };
}

/** A finished mark on a student page: the board's stroke rules, one layer, ink set by role. */
export function sanitizeScreenStroke(input: unknown, authorId: string, color: string, now = Date.now()): Stroke {
  const s = sanitizeStroke({ ...((input ?? {}) as object), layer: 'q', color }, authorId, now);
  if (!SCREEN_TOOLS.includes(s.tool)) throw new OpError('bad tool');
  return s;
}

function points(strokes: Stroke[]): number {
  return strokes.reduce((n, s) => n + s.points.length, 0);
}

/** Every student's current page and marks, per live session. */
export class ScreenStore {
  private readonly sessions = new Map<string, Map<string, StudentScreen>>();

  private screen(sessionId: string, studentId: string): StudentScreen {
    let s = this.sessions.get(sessionId);
    if (!s) {
      s = new Map();
      this.sessions.set(sessionId, s);
    }
    let st = s.get(studentId);
    if (!st) {
      st = { current: null, pages: new Map() };
      s.set(studentId, st);
    }
    return st;
  }

  private touchPage(st: StudentScreen, key: string): Stroke[] {
    let strokes = st.pages.get(key);
    if (strokes) st.pages.delete(key);
    else strokes = [];
    st.pages.set(key, strokes);
    while (st.pages.size > SCREEN_LIMITS.maxPages) {
      const oldest = st.pages.keys().next().value as string;
      st.pages.delete(oldest);
    }
    return strokes;
  }

  /**
   * The student is now on `page`. Their own marks for it (from their browser) replace
   * what the server had; the tutor's marks on that page are kept and returned.
   */
  setPage(sessionId: string, studentId: string, page: ScreenPage, own: Stroke[]): Stroke[] {
    const st = this.screen(sessionId, studentId);
    const prev = this.touchPage(st, page.key);
    const tutorMarks = prev.filter((s) => s.authorId !== studentId);
    const mine = own.filter((s) => s.authorId === studentId);
    const merged = [...mine, ...tutorMarks].slice(-SCREEN_LIMITS.maxStrokesPerPage);
    st.pages.set(page.key, merged);
    // Keep the last picture if this message didn't bring a new one for the same page.
    const image = page.image ?? (st.current?.key === page.key ? st.current.image : null);
    st.current = { ...page, image };
    return tutorMarks;
  }

  currentKey(sessionId: string, studentId: string): string | null {
    return this.sessions.get(sessionId)?.get(studentId)?.current?.key ?? null;
  }

  /** Add a finished mark to a page the student is on (or, for the student, any page they have). */
  add(sessionId: string, studentId: string, key: string, stroke: Stroke): void {
    const st = this.screen(sessionId, studentId);
    const strokes = this.touchPage(st, key);
    if (strokes.some((s) => s.id === stroke.id)) return;
    if (strokes.length >= SCREEN_LIMITS.maxStrokesPerPage) throw new OpError('This page is full. Clear some marks first.');
    if (points(strokes) + stroke.points.length > SCREEN_LIMITS.maxPointsPerPage) {
      throw new OpError('This page is full. Clear some marks first.');
    }
    strokes.push(stroke);
  }

  /** Remove marks; each person can only take away their own. Returns the ids removed. */
  remove(sessionId: string, studentId: string, key: string, by: string, ids: string[]): string[] {
    const strokes = this.sessions.get(sessionId)?.get(studentId)?.pages.get(key);
    if (!strokes) return [];
    const want = new Set(ids);
    const gone: string[] = [];
    const keep = strokes.filter((s) => {
      if (!want.has(s.id) || s.authorId !== by) return true;
      gone.push(s.id);
      return false;
    });
    if (gone.length) this.sessions.get(sessionId)!.get(studentId)!.pages.set(key, keep);
    return gone;
  }

  /** "Clear my marks": everything `by` drew on that page. */
  clear(sessionId: string, studentId: string, key: string, by: string): void {
    const strokes = this.sessions.get(sessionId)?.get(studentId)?.pages.get(key);
    if (!strokes) return;
    this.sessions.get(sessionId)!.get(studentId)!.pages.set(key, strokes.filter((s) => s.authorId !== by));
  }

  /** What the tutor sees: each student's current page and its marks. */
  views(sessionId: string): ScreenView[] {
    const s = this.sessions.get(sessionId);
    if (!s) return [];
    return [...s.entries()].map(([studentId, st]) => ({
      studentId,
      page: st.current,
      strokes: st.current ? (st.pages.get(st.current.key) ?? []) : [],
    }));
  }

  /** The student stopped sharing (pen session left, or they disconnected). */
  forgetStudent(sessionId: string, studentId: string): void {
    this.sessions.get(sessionId)?.delete(studentId);
  }

  /** The session ended or left memory: nothing is kept. */
  drop(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  has(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }
}

export { TUTOR_COLOR };
