import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Namespace, Socket } from 'socket.io';
import { BOARD_KIND, OpError, RateLimiter, TUTOR_COLOR, canWrite, inkFor, sanitizeInk } from './whiteboard.logic';
import { SCREEN_LIMITS, ScreenStore, sanitizeKey, sanitizePage, sanitizeScreenStroke } from './whiteboard.screens';
import { WhiteboardService } from './whiteboard.service';

/** Same allowlist idea as main.ts, kept local so a socket can't be opened from any site. */
const SOCKET_ORIGINS = [
  'https://app.edkairos.com',
  'https://helix-frontend-sigma.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  ...(process.env.CORS_ORIGINS ?? process.env.FRONTEND_URL ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
];

interface SocketData {
  userId?: string;
  role?: string;
  sessionId?: string;
  ops?: RateLimiter;
  cursors?: RateLimiter;
  ink?: RateLimiter;
  /** Student screen pictures (one every second or so). */
  pages?: RateLimiter;
  expiry?: NodeJS.Timeout;
  /** Resolves once the connection's user has been checked against the database. */
  ready?: Promise<void>;
}

/** How often idle sessions are saved and dropped from memory. */
const SWEEP_MS = 5 * 60 * 1000;
/**
 * A session closes after this long with no activity, or with the tutor gone: 5 minutes.
 * (WHITEBOARD_IDLE_CLOSE_MS exists only so tests don't have to wait 5 minutes.)
 */
export const IDLE_CLOSE_MS = Number(process.env.WHITEBOARD_IDLE_CLOSE_MS) || 5 * 60 * 1000;
/** Everyone is warned this long before it closes (1 minute). */
const IDLE_WARN_MS = Math.min(60 * 1000, IDLE_CLOSE_MS / 5);
const IDLE_CHECK_MS = Math.min(15 * 1000, IDLE_CLOSE_MS / 10);

const sRoom = (sid: string) => `s:${sid}`;
const tRoom = (sid: string) => `t:${sid}`;
const bRoom = (bid: string) => `b:${bid}`;
/** One person's sockets in one session (a student's screen marks reach only them and the tutor). */
const uRoom = (sid: string, uid: string) => `u:${sid}:${uid}`;

interface ScreenMsg {
  type?: string;
  /** Tutor only: whose screen. */
  to?: string;
  key?: string;
  page?: unknown;
  strokes?: unknown;
  stroke?: { color?: unknown } & Record<string, unknown>;
  ids?: unknown;
}

/**
 * Live whiteboard socket. Namespace /whiteboard, separate from the existing
 * messaging socket so nothing in live tutoring or messaging changes.
 *
 * Rooms: s:<session> everyone in the session, t:<session> the tutor,
 * b:<board> everyone allowed to see that board. A student is only ever in the
 * rooms of boards they may see, so a private board's strokes never reach
 * another student's browser.
 */
@WebSocketGateway({
  namespace: '/whiteboard',
  cors: {
    origin: (origin: string | undefined, cb: (err: Error | null, ok?: boolean) => void) =>
      cb(null, !origin || SOCKET_ORIGINS.includes(origin)),
    credentials: true,
  },
  maxHttpBufferSize: 1_000_000,
})
export class WhiteboardGateway
  implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(WhiteboardGateway.name);

  @WebSocketServer()
  server!: Namespace;

  constructor(
    private readonly service: WhiteboardService,
    private readonly jwt: JwtService,
  ) {}

  /** Students' screen marks, in memory only for the life of the session. */
  readonly screens = new ScreenStore();

  private sweepTimer: NodeJS.Timeout | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private idleChecking = false;

  onModuleInit(): void {
    // Save and drop sessions nobody is connected to (e.g. a tutor who closed the tab).
    this.sweepTimer = setInterval(() => void this.sweep(), SWEEP_MS);
    this.sweepTimer.unref?.();
    // Close sessions after 5 minutes without activity, or 5 minutes without the tutor.
    this.idleTimer = setInterval(() => void this.checkIdle(), IDLE_CHECK_MS);
    this.idleTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    if (this.idleTimer) clearInterval(this.idleTimer);
  }

  /**
   * The inactivity timer. A live session closes when nobody has drawn, joined or
   * changed anything for 5 minutes, or the tutor has been away for 5 minutes (signed
   * out, closed the tab, lost connection). Everyone gets a one-minute warning; the
   * tutor can keep it open. Sessions nobody is even connected to are closed from the
   * database. Work is saved before anything closes.
   */
  async checkIdle(now = Date.now()): Promise<void> {
    if (this.idleChecking) return;
    this.idleChecking = true;
    try {
      for (const id of this.service.liveSessionIds()) {
        const s = this.service.getLive(id);
        if (!s || s.state.status !== 'ACTIVE') continue;
        const tutorHere = (await this.server.in(tRoom(id)).fetchSockets()).length > 0;
        s.tutorAwaySince = tutorHere ? null : (s.tutorAwaySince ?? now);
        const idleFor = now - s.lastActivity;
        const awayFor = s.tutorAwaySince ? now - s.tutorAwaySince : 0;
        const left = IDLE_CLOSE_MS - Math.max(idleFor, awayFor);
        if (left <= 0) {
          const view = await this.service.closeSession(id);
          await this.sessionEnded(id, view, awayFor >= idleFor ? 'tutor-away' : 'inactive');
          this.logger.log(`whiteboard session ${id} closed after inactivity`);
        } else if (left <= IDLE_WARN_MS) {
          s.closingWarned = true;
          this.server.to(sRoom(id)).emit('wb:closing', {
            seconds: Math.ceil(left / 1000),
            reason: awayFor >= idleFor ? 'tutor-away' : 'inactive',
          });
        } else if (s.closingWarned) {
          s.closingWarned = false;
          this.server.to(sRoom(id)).emit('wb:closing', { seconds: null });
        }
      }
      const closed = await this.service.closeAbandoned(IDLE_CLOSE_MS);
      if (closed.length) this.logger.log(`closed ${closed.length} abandoned whiteboard session(s)`);
    } catch (err) {
      this.logger.error(`whiteboard idle check failed: ${(err as Error).message}`);
    } finally {
      this.idleChecking = false;
    }
  }

  /** The tutor clicked "Keep it open" (or is clearly present): restart the clock. */
  @SubscribeMessage('wb:keepalive')
  async keepalive(@ConnectedSocket() client: Socket) {
    const data = client.data as SocketData;
    await data.ready;
    try {
      const s = await this.liveFor(data);
      if (s.state.tutorId !== data.userId) throw new OpError('tutor only');
      this.service.touch(s);
      if (s.closingWarned) {
        s.closingWarned = false;
        this.server.to(sRoom(s.id)).emit('wb:closing', { seconds: null });
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: message(err) };
    }
  }

  async handleConnection(client: Socket): Promise<void> {
    const data = client.data as SocketData;
    data.ready = this.authenticate(client, data);
    await data.ready;
  }

  private async authenticate(client: Socket, data: SocketData): Promise<void> {
    try {
      const token = client.handshake.auth?.token as string;
      const payload = this.jwt.verify<{ sub: string; exp?: number }>(token);
      // The token proves who it is; the database says whether they may still use the app.
      const role = await this.service.activeUser(payload.sub);
      if (!role) throw new Error('inactive');
      data.userId = payload.sub;
      data.role = role;
      data.ops = new RateLimiter(60, 300);
      data.cursors = new RateLimiter(25, 50);
      data.ink = new RateLimiter(30, 60);
      data.pages = new RateLimiter(1, 4);
      if (payload.exp) {
        // Access tokens are short-lived: when it lapses, drop the socket. The client
        // reconnects with a fresh token and rejoins without losing anything.
        const ms = payload.exp * 1000 - Date.now();
        data.expiry = setTimeout(() => client.disconnect(true), Math.max(0, ms));
      }
    } catch {
      client.emit('wb:error', { error: 'Please sign in again.' });
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    const data = client.data as SocketData;
    if (data.expiry) clearTimeout(data.expiry);
    const { sessionId } = data;
    if (!sessionId) return;
    const remaining = (await this.server.in(sRoom(sessionId)).fetchSockets()).length;
    if (remaining === 0) {
      this.screens.drop(sessionId);
      await this.service.release(sessionId, () => this.isEmpty(sessionId));
      return;
    }
    await this.broadcastSession(sessionId);
  }

  @SubscribeMessage('wb:join')
  async join(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { sessionId?: string }
  ) {
    const data = client.data as SocketData;
    await data.ready;
    try {
      if (!data.userId || typeof body?.sessionId !== 'string') throw new OpError('bad request');
      const s = await this.service.joinCheck(body.sessionId, data.userId);
      this.service.touch(s);
      // One session per socket: leave anything joined before.
      for (const room of client.rooms) if (room !== client.id) await client.leave(room);
      data.sessionId = s.id;
      await client.join(sRoom(s.id));
      if (s.state.tutorId === data.userId) await client.join(tRoom(s.id));
      await client.join(uRoom(s.id, data.userId));
      const boards = this.service.boardsFor(s, data.userId);
      for (const b of boards) await client.join(bRoom(b.id));
      const result = { me: data.userId, session: this.service.sessionView(s, data.userId), boards, online: [] as string[] };
      result.online = this.visibleOnline(s, data.userId, await this.online(s.id));
      await this.broadcastSession(s.id);
      return { ok: true, data: result };
    } catch (err) {
      return { ok: false, error: message(err) };
    }
  }

  @SubscribeMessage('wb:op')
  async op(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { boardId?: string; op?: unknown }
  ) {
    const data = client.data as SocketData;
    await data.ready;
    try {
      if (!data.ops?.take()) throw new OpError('Slow down a little — too many changes at once.');
      const s = await this.liveFor(data);
      if (typeof body?.boardId !== 'string') throw new OpError('bad board');
      const res = this.service.applyBoardOp(s, data.userId as string, body.boardId, body.op);
      if (res) {
        client
          .to(bRoom(body.boardId))
          .emit('wb:op', { boardId: body.boardId, op: res.op, version: res.version, by: data.userId });
      }
      return { ok: true, data: { version: res?.version ?? null } };
    } catch (err) {
      return { ok: false, error: message(err) };
    }
  }

  @SubscribeMessage('wb:cursor')
  cursor(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { boardId?: string; layer?: string; x?: number; y?: number },
  ) {
    const data = client.data as SocketData;
    if (!data.sessionId || typeof body?.boardId !== 'string') return;
    if (!data.cursors?.take()) return;
    const s = this.service.getLive(data.sessionId);
    if (!s || s.state.status !== 'ACTIVE') return;
    if (!client.rooms.has(bRoom(body.boardId))) return;
    if (!Number.isFinite(body.x) || !Number.isFinite(body.y)) return;
    client.volatile.to(bRoom(body.boardId)).emit('wb:cursor', {
      boardId: body.boardId,
      layer: typeof body.layer === 'string' ? body.layer.slice(0, 70) : 'q',
      x: Math.round(body.x as number),
      y: Math.round(body.y as number),
      by: data.userId,
    });
  }

  /**
   * A stroke still being drawn. Relayed (never stored) so the others see the line
   * grow under the pen; the finished stroke follows as a normal 'wb:op' add.
   * Only someone allowed to write on that board can send one, in their real ink.
   */
  @SubscribeMessage('wb:ink')
  ink(@ConnectedSocket() client: Socket, @MessageBody() body: { boardId?: string; stroke?: unknown }) {
    const data = client.data as SocketData;
    if (!data.userId || !data.sessionId || typeof body?.boardId !== 'string') return;
    if (!data.ink?.take()) return;
    const s = this.service.getLive(data.sessionId);
    if (!s || s.state.status !== 'ACTIVE') return;
    const board = s.boards.get(body.boardId);
    if (!board || !client.rooms.has(bRoom(body.boardId))) return;
    if (!canWrite(data.userId, s.state, board.ref)) return;
    let ink;
    try {
      ink = sanitizeInk(body.stroke);
    } catch {
      return;
    }
    const me = s.participants.find((p) => p.userId === data.userId);
    const requested = (body.stroke as { color?: unknown })?.color;
    const color = me
      ? inkFor(typeof requested === 'string' ? requested : me.color, me.color, board.ref.kind ?? BOARD_KIND.PRIVATE)
      : '#16271b';
    client.volatile.to(bRoom(body.boardId)).emit('wb:ink', { boardId: body.boardId, by: data.userId, stroke: { ...ink, color } });
  }

  /**
   * Screen marks. A student sends their current page (a picture of it plus their own
   * marks) and each mark they make; the tutor sees them live and can write back in
   * green on that page. Relayed and held in memory only, never saved.
   */
  @SubscribeMessage('wb:screen')
  async screen(@ConnectedSocket() client: Socket, @MessageBody() body: ScreenMsg) {
    const data = client.data as SocketData;
    await data.ready;
    try {
      const s = await this.liveFor(data);
      const uid = data.userId as string;
      const fromTutor = s.state.tutorId === uid;
      const studentId = fromTutor ? body?.to : uid;
      const student = s.participants.find((p) => p.userId === studentId && p.role === 'STUDENT');
      if (typeof studentId !== 'string' || !student) throw new OpError('not in this session');
      const type = String(body?.type ?? '');
      const relay = (msg: Record<string, unknown>, volatile = false) => {
        const rooms = fromTutor ? [tRoom(s.id), uRoom(s.id, studentId)] : [tRoom(s.id)];
        (volatile ? client.volatile : client).to(rooms).emit('wb:screen', { from: studentId, by: uid, ...msg });
      };
      // Tutor ink is always the tutor's green; a student may use their own color or the palette.
      const colorFor = (requested: unknown) =>
        fromTutor ? TUTOR_COLOR : inkFor(typeof requested === 'string' ? requested : student.color, student.color, BOARD_KIND.PRIVATE);
      const inkColor = () => colorFor(body?.stroke?.color);

      if (type === 'page') {
        if (fromTutor) throw new OpError('student only');
        if (!data.pages?.take()) return { ok: true, data: { skipped: true } };
        const page = sanitizePage(body.page);
        const own = Array.isArray(body.strokes)
          ? body.strokes.slice(-SCREEN_LIMITS.maxStrokesPerPage).flatMap((x) => {
              try {
                return [sanitizeScreenStroke(x, uid, colorFor((x as { color?: unknown })?.color))];
              } catch {
                return [];
              }
            })
          : [];
        const tutorMarks = this.screens.setPage(s.id, uid, page, own);
        const view = this.screens.views(s.id).find((v) => v.studentId === uid);
        this.service.touch(s);
        client.to(tRoom(s.id)).emit('wb:screen', { from: uid, by: uid, type: 'page', page: view?.page ?? page, strokes: view?.strokes ?? [] });
        return { ok: true, data: { strokes: tutorMarks } };
      }

      const key = sanitizeKey(body?.key);
      if (fromTutor && this.screens.currentKey(s.id, studentId) !== key) {
        throw new OpError('The student has moved to another page.');
      }
      if (type === 'ink') {
        if (!data.ink?.take()) return { ok: true };
        const ink = sanitizeInk({ ...(body.stroke ?? {}), layer: 'q' });
        relay({ type: 'ink', key, stroke: { ...ink, color: inkColor() } }, true);
        return { ok: true };
      }
      if (!data.ops?.take()) throw new OpError('Slow down a little — too many changes at once.');
      if (type === 'add') {
        const stroke = sanitizeScreenStroke(body.stroke, uid, inkColor());
        this.screens.add(s.id, studentId, key, stroke);
        this.service.touch(s);
        relay({ type: 'add', key, stroke });
        return { ok: true };
      }
      if (type === 'remove') {
        const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === 'string').slice(0, 500) : [];
        const gone = this.screens.remove(s.id, studentId, key, uid, ids);
        if (gone.length) relay({ type: 'remove', key, ids: gone });
        return { ok: true };
      }
      if (type === 'clear') {
        this.screens.clear(s.id, studentId, key, uid);
        relay({ type: 'clear', key });
        return { ok: true };
      }
      if (type === 'leave' && !fromTutor) {
        this.screens.forgetStudent(s.id, uid);
        relay({ type: 'leave' });
        return { ok: true };
      }
      throw new OpError('bad request');
    } catch (err) {
      return { ok: false, error: message(err) };
    }
  }

  /** Tutor: every student's current page and marks (when opening Student screens). */
  @SubscribeMessage('wb:screens')
  async screensFor(@ConnectedSocket() client: Socket) {
    const data = client.data as SocketData;
    await data.ready;
    try {
      const s = await this.liveFor(data);
      if (s.state.tutorId !== data.userId) throw new OpError('tutor only');
      return { ok: true, data: this.screens.views(s.id) };
    } catch (err) {
      return { ok: false, error: message(err) };
    }
  }

  @SubscribeMessage('wb:hand')
  async hand(@ConnectedSocket() client: Socket, @MessageBody() body: { up?: boolean }) {
    const data = client.data as SocketData;
    await data.ready;
    try {
      if (!data.ops?.take()) throw new OpError('Slow down a little.');
      const s = await this.liveFor(data);
      this.service.setHand(s, data.userId as string, !!body?.up);
      await this.broadcastSession(s.id);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: message(err) };
    }
  }

  @SubscribeMessage('wb:control')
  async control(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    body: { action?: string; studentId?: string; boardId?: string; mode?: string; question?: unknown; on?: boolean }
  ) {
    const data = client.data as SocketData;
    await data.ready;
    let sessionId: string | null = null;
    try {
      const s = await this.liveFor(data);
      sessionId = s.id;
      const res = await this.service.control(s, data.userId as string, String(body?.action ?? ''), body ?? {});
      if (res.boardIds) {
        // A new question: send the fresh board to everyone who can see it.
        for (const id of res.boardIds) {
          const sockets = await this.server.in(bRoom(id)).fetchSockets();
          for (const sock of sockets) {
            const uid = (sock.data as SocketData).userId as string;
            const view = this.service.boardsFor(s, uid).find((b) => b.id === id);
            if (view) sock.emit('wb:board', view);
          }
        }
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: message(err) };
    } finally {
      // Always re-apply who may see what from the in-memory state, even if saving
      // the change failed — that state is what the server enforces.
      if (sessionId) await this.resyncRooms(sessionId);
    }
  }

  /** New questions on some boards: send fresh copies to everyone who can see them. */
  async questionsChanged(sessionId: string, boardIds: string[]): Promise<void> {
    const s = this.service.getLive(sessionId);
    if (!s) return;
    for (const id of boardIds) {
      const sockets = await this.server.in(bRoom(id)).fetchSockets();
      for (const sock of sockets) {
        const view = this.service.boardsFor(s, (sock.data as SocketData).userId as string).find((b) => b.id === id);
        if (view) sock.emit('wb:board', view);
      }
    }
  }

  /** A student joined by code: give the tutor their new board and refresh everyone. */
  async studentAdded(sessionId: string): Promise<void> {
    await this.resyncRooms(sessionId);
  }

  /** Called by the controller when the tutor ends the session over REST. */
  async sessionEnded(sessionId: string, session: unknown, reason: 'tutor' | 'inactive' | 'tutor-away' = 'tutor'): Promise<void> {
    this.screens.drop(sessionId);
    const sockets = await this.server.in(sRoom(sessionId)).fetchSockets();
    for (const sock of sockets) {
      sock.emit('wb:ended', { ...(session as object), endedReason: reason });
      for (const room of sock.rooms) if (room !== sock.id) sock.leave(room);
      (sock.data as SocketData).sessionId = undefined;
    }
  }

  // ---------------------------------------------------------------------------

  private async liveFor(data: SocketData) {
    if (!data.userId || !data.sessionId) throw new OpError('join a session first');
    const s = await this.service.liveOrLoad(data.sessionId);
    if (!s || s.state.status !== 'ACTIVE') throw new OpError('This session has ended');
    return s;
  }

  private async isEmpty(sessionId: string): Promise<boolean> {
    return (await this.server.in(sRoom(sessionId)).fetchSockets()).length === 0;
  }

  private async sweep(): Promise<void> {
    for (const id of this.service.liveSessionIds()) {
      if (await this.isEmpty(id)) await this.service.release(id, () => this.isEmpty(id));
    }
  }

  private async online(sessionId: string): Promise<string[]> {
    const sockets = await this.server.in(sRoom(sessionId)).fetchSockets();
    return [...new Set(sockets.map((x) => (x.data as SocketData).userId as string))];
  }

  /**
   * Each person gets their own copy: the teacher sees everyone; a student sees
   * only the teacher and themselves (never classmates' names or who is online).
   */
  private async broadcastSession(sessionId: string): Promise<void> {
    const s = this.service.getLive(sessionId);
    if (!s) return;
    const online = await this.online(sessionId);
    const sockets = await this.server.in(sRoom(sessionId)).fetchSockets();
    for (const sock of sockets) {
      const viewer = (sock.data as SocketData).userId as string;
      sock.emit('wb:session', { session: this.service.sessionView(s, viewer), online: this.visibleOnline(s, viewer, online) });
    }
  }

  private visibleOnline(s: { state: { tutorId: string } }, viewer: string, online: string[]): string[] {
    if (viewer === s.state.tutorId) return online;
    return online.filter((id) => id === viewer || id === s.state.tutorId);
  }

  /**
   * After a control change (mode, lock, present), give each socket exactly the
   * boards it may now see, with fresh write access, and send full copies of any
   * board that has just become visible (e.g. a classmate's work being presented).
   */
  private async resyncRooms(sessionId: string): Promise<void> {
    const s = this.service.getLive(sessionId);
    if (!s) return;
    const sockets = await this.server.in(sRoom(sessionId)).fetchSockets();
    for (const sock of sockets) {
      const uid = (sock.data as SocketData).userId as string;
      const views = this.service.boardsFor(s, uid);
      const visible = new Set(views.map((v) => bRoom(v.id)));
      for (const room of sock.rooms) {
        if (room.startsWith('b:') && !visible.has(room)) {
          sock.leave(room);
          sock.emit('wb:hide', { boardId: room.slice(2) });
        }
      }
      for (const v of views) {
        if (!sock.rooms.has(bRoom(v.id))) {
          sock.join(bRoom(v.id));
          sock.emit('wb:board', v);
        }
      }
      sock.emit('wb:access', Object.fromEntries(views.map((v) => [v.id, v.canWrite])));
    }
    await this.broadcastSession(sessionId);
  }
}

function message(err: unknown): string {
  if (err instanceof OpError) return err.message;
  const e = err as { message?: string; status?: number };
  if (e?.status === 403) return e.message || 'Not allowed';
  if (e?.status === 404) return e.message || 'Not found';
  return 'Something went wrong. Please try again.';
}
