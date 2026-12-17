import { OpError, TUTOR_COLOR } from './whiteboard.logic';
import { SCREEN_LIMITS, ScreenStore, sanitizePage, sanitizeScreenStroke } from './whiteboard.screens';

const S = 'sess1';
const STU = 'stu1';
const T = 'tutor1';
const pen = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  tool: 'pen',
  width: 4,
  color: '#1d4ed8',
  points: [10, 10, 40, 40],
  ...extra,
});

describe('screen marks', () => {
  it('accepts a page with a picture and keeps a sane height', () => {
    const p = sanitizePage({ key: '/dashboard/student/learn?kc=1', title: 'Learn this', h: 1834.4, image: 'data:image/jpeg;base64,AAAA' });
    expect(p.h).toBe(1834);
    expect(p.image).toContain('data:image/jpeg');
  });

  it('drops a picture that is not an image data URL, and refuses a bad page', () => {
    expect(sanitizePage({ key: 'k', h: 900, image: 'javascript:alert(1)' }).image).toBeNull();
    expect(sanitizePage({ key: 'k', h: 900, image: 'data:image/svg+xml;base64,AAAA' }).image).toBeNull();
    expect(() => sanitizePage({ key: '', h: 900 })).toThrow(OpError);
    expect(() => sanitizePage({ key: 'k', h: SCREEN_LIMITS.maxHeight + 1 })).toThrow(OpError);
  });

  it('forces one layer and the given ink, and refuses board-only tools', () => {
    const s = sanitizeScreenStroke(pen('a', { layer: 'p:x', color: '#ffffff' }), STU, '#dc2626');
    expect(s.layer).toBe('q');
    expect(s.color).toBe('#dc2626');
    expect(s.authorId).toBe(STU);
    expect(() => sanitizeScreenStroke(pen('g', { tool: 'grid' }), STU, '#dc2626')).toThrow(OpError);
  });

  it("keeps the tutor's marks when the student comes back to a page, and replaces the student's own", () => {
    const store = new ScreenStore();
    const page = sanitizePage({ key: 'p1', h: 1000 });
    store.setPage(S, STU, page, [sanitizeScreenStroke(pen('s1'), STU, '#1d4ed8')]);
    store.add(S, STU, 'p1', sanitizeScreenStroke(pen('t1'), T, TUTOR_COLOR));
    store.setPage(S, STU, sanitizePage({ key: 'p2', h: 800 }), []);
    const back = store.setPage(S, STU, page, [sanitizeScreenStroke(pen('s2'), STU, '#1d4ed8')]);
    expect(back.map((x) => x.id)).toEqual(['t1']);
    const v = store.views(S)[0];
    expect(v.page?.key).toBe('p1');
    expect(v.strokes.map((x) => x.id).sort()).toEqual(['s2', 't1']);
  });

  it('a student page message cannot smuggle in marks as someone else', () => {
    const store = new ScreenStore();
    const forged = { ...sanitizeScreenStroke(pen('f'), T, TUTOR_COLOR) };
    store.setPage(S, STU, sanitizePage({ key: 'p1', h: 1000 }), [forged]);
    expect(store.views(S)[0].strokes).toHaveLength(0);
  });

  it('each person removes and clears only their own marks', () => {
    const store = new ScreenStore();
    store.setPage(S, STU, sanitizePage({ key: 'p1', h: 1000 }), []);
    store.add(S, STU, 'p1', sanitizeScreenStroke(pen('s1'), STU, '#1d4ed8'));
    store.add(S, STU, 'p1', sanitizeScreenStroke(pen('t1'), T, TUTOR_COLOR));
    expect(store.remove(S, STU, 'p1', STU, ['s1', 't1'])).toEqual(['s1']);
    store.clear(S, STU, 'p1', STU);
    expect(store.views(S)[0].strokes.map((x) => x.id)).toEqual(['t1']);
    store.clear(S, STU, 'p1', T);
    expect(store.views(S)[0].strokes).toHaveLength(0);
  });

  it('ignores a repeated mark and refuses a full page', () => {
    const store = new ScreenStore();
    store.setPage(S, STU, sanitizePage({ key: 'p1', h: 1000 }), []);
    const s = sanitizeScreenStroke(pen('a'), STU, '#1d4ed8');
    store.add(S, STU, 'p1', s);
    store.add(S, STU, 'p1', s);
    expect(store.views(S)[0].strokes).toHaveLength(1);
    for (let i = 1; i < SCREEN_LIMITS.maxStrokesPerPage; i++) store.add(S, STU, 'p1', sanitizeScreenStroke(pen(`x${i}`), STU, '#1d4ed8'));
    expect(() => store.add(S, STU, 'p1', sanitizeScreenStroke(pen('over'), STU, '#1d4ed8'))).toThrow(OpError);
  });

  it('remembers a limited number of pages and forgets everything when the session ends', () => {
    const store = new ScreenStore();
    for (let i = 0; i < SCREEN_LIMITS.maxPages + 5; i++) {
      store.setPage(S, STU, sanitizePage({ key: `p${i}`, h: 1000 }), [sanitizeScreenStroke(pen(`s${i}`), STU, '#1d4ed8')]);
    }
    expect(store.currentKey(S, STU)).toBe(`p${SCREEN_LIMITS.maxPages + 4}`);
    store.drop(S);
    expect(store.has(S)).toBe(false);
    expect(store.views(S)).toEqual([]);
  });
});
