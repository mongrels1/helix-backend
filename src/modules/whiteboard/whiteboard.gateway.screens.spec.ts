/**
 * Screen marks over the socket (batch 2, 16 Dec 2026): a student's pen marks on their
 * question page reach the tutor live, and the tutor's green marks reach only that
 * student. Fake sockets and a fake service: no database needed.
 */
import { WhiteboardGateway } from './whiteboard.gateway';
import { RateLimiter, TUTOR_COLOR } from './whiteboard.logic';

type Emitted = { rooms: string[]; event: string; payload: any; volatile: boolean };

function fakeClient(userId: string, sessionId: string, sent: Emitted[]) {
  const make = (volatile: boolean) => ({
    to: (rooms: string | string[]) => ({
      emit: (event: string, payload: any) => sent.push({ rooms: ([] as string[]).concat(rooms), event, payload, volatile }),
    }),
  });
  return {
    data: {
      userId,
      sessionId,
      ready: Promise.resolve(),
      ops: new RateLimiter(60, 300),
      ink: new RateLimiter(30, 60),
      pages: new RateLimiter(1, 4),
    },
    ...make(false),
    volatile: make(true),
  } as any;
}

describe('WhiteboardGateway screen marks', () => {
  const S = 'sess1';
  let session: any;
  let gw: WhiteboardGateway;
  let sent: Emitted[];
  const touched: string[] = [];

  beforeEach(() => {
    sent = [];
    session = {
      id: S,
      state: { status: 'ACTIVE', tutorId: 'T' },
      participants: [
        { userId: 'T', name: 'John', role: 'TUTOR', color: TUTOR_COLOR },
        { userId: 'A', name: 'Amy', role: 'STUDENT', color: '#c2410c' },
        { userId: 'B', name: 'Ben', role: 'STUDENT', color: '#1d4ed8' },
      ],
    };
    const service = {
      liveOrLoad: async () => session,
      getLive: () => session,
      touch: (s: any) => touched.push(s.id),
    };
    gw = new WhiteboardGateway(service as any, {} as any);
  });

  const stroke = (id: string, color = '#dc2626') => ({ id, tool: 'pen', width: 4, color, points: [1, 2, 30, 40] });

  it("sends the student's page and marks to the tutor room only", async () => {
    const amy = fakeClient('A', S, sent);
    const res = await gw.screen(amy, { type: 'page', page: { key: '/dashboard/student/learn?kc=1', title: 'Learn this', h: 1400, image: 'data:image/jpeg;base64,AAAA' }, strokes: [stroke('s1')] });
    expect(res).toEqual({ ok: true, data: { strokes: [] } });
    const page = sent.find((e) => e.payload.type === 'page');
    expect(page?.rooms).toEqual(['t:sess1']);
    expect(page?.payload.from).toBe('A');
    expect(page?.payload.page.image).toContain('base64');
    expect(page?.payload.strokes.map((s: any) => s.id)).toEqual(['s1']);

    await gw.screen(amy, { type: 'add', key: '/dashboard/student/learn?kc=1', stroke: stroke('s2') });
    const add = sent.find((e) => e.payload.type === 'add');
    expect(add?.rooms).toEqual(['t:sess1']);
    expect(add?.payload.stroke.authorId).toBe('A');
    expect(add?.payload.stroke.color).toBe('#dc2626');
  });

  it("the tutor's marks are always green and go to that student (and the tutor's other windows) only", async () => {
    const amy = fakeClient('A', S, sent);
    const tutor = fakeClient('T', S, sent);
    await gw.screen(amy, { type: 'page', page: { key: 'k1', title: 'Practice', h: 900 } });
    const res = await gw.screen(tutor, { type: 'add', to: 'A', key: 'k1', stroke: stroke('t1', '#ff00ff') });
    expect(res).toEqual({ ok: true });
    const add = sent.find((e) => e.payload.type === 'add' && e.payload.by === 'T');
    expect(add?.rooms.sort()).toEqual(['t:sess1', 'u:sess1:A']);
    expect(add?.payload.stroke.color).toBe(TUTOR_COLOR);

    // Coming back to the page later returns the tutor's marks to the student.
    await gw.screen(amy, { type: 'page', page: { key: 'k2', title: 'Other', h: 900 } });
    await new Promise((r) => setTimeout(r, 5));
    const back = await gw.screen(amy, { type: 'page', page: { key: 'k1', title: 'Practice', h: 900 } });
    expect((back as any).data.strokes.map((s: any) => s.id)).toEqual(['t1']);
  });

  it('the tutor cannot write on a page the student has left, or on someone who is not in the session', async () => {
    const amy = fakeClient('A', S, sent);
    const tutor = fakeClient('T', S, sent);
    await gw.screen(amy, { type: 'page', page: { key: 'k1', title: 'Practice', h: 900 } });
    expect(await gw.screen(tutor, { type: 'add', to: 'A', key: 'old', stroke: stroke('t1') })).toEqual({ ok: false, error: 'The student has moved to another page.' });
    expect(await gw.screen(tutor, { type: 'add', to: 'Z', key: 'k1', stroke: stroke('t2') })).toEqual({ ok: false, error: 'not in this session' });
  });

  it('a student cannot write on another student, send a page as the tutor, or use the tutor green', async () => {
    const amy = fakeClient('A', S, sent);
    await gw.screen(amy, { type: 'page', page: { key: 'k1', title: 'Practice', h: 900 } });
    // "to" is ignored for students: the mark lands on Amy's own screen.
    await gw.screen(amy, { type: 'add', to: 'B', key: 'k1', stroke: stroke('x', TUTOR_COLOR) });
    const add = sent.find((e) => e.payload.type === 'add');
    expect(add?.payload.from).toBe('A');
    expect(add?.rooms).toEqual(['t:sess1']);
    expect(add?.payload.stroke.color).toBe('#c2410c');
    const tutor = fakeClient('T', S, sent);
    expect(await gw.screen(tutor, { type: 'page', page: { key: 'k9', h: 900 } })).toMatchObject({ ok: false });
    expect(await gw.screen(tutor, { type: 'page', to: 'A', page: { key: 'k9', h: 900 } })).toEqual({ ok: false, error: 'student only' });
  });

  it('live ink is relayed volatile and never stored; the tutor can list every screen', async () => {
    const amy = fakeClient('A', S, sent);
    const tutor = fakeClient('T', S, sent);
    await gw.screen(amy, { type: 'page', page: { key: 'k1', title: 'Practice', h: 900 } });
    await gw.screen(amy, { type: 'ink', key: 'k1', stroke: stroke('live1') });
    const ink = sent.find((e) => e.payload.type === 'ink');
    expect(ink?.volatile).toBe(true);
    const list: any = await gw.screensFor(tutor);
    expect(list.ok).toBe(true);
    expect(list.data).toHaveLength(1);
    expect(list.data[0].strokes).toHaveLength(0);
    expect(await gw.screensFor(amy)).toEqual({ ok: false, error: 'tutor only' });
  });

  it('forgets every screen when the session ends', async () => {
    const amy = fakeClient('A', S, sent);
    await gw.screen(amy, { type: 'page', page: { key: 'k1', title: 'Practice', h: 900 } });
    (gw as any).server = { in: () => ({ fetchSockets: async () => [] }) };
    await gw.sessionEnded(S, {});
    expect(gw.screens.has(S)).toBe(false);
  });
});
