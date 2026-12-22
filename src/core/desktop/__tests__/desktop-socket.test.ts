import { DesktopSocket } from '../desktop-socket';
import { DESKTOP_STREAM_PATH } from '../messages';

type Listener = (event: { data?: unknown; code?: number; reason?: string }) => void;

class FakeSocket {
  static instances: FakeSocket[] = [];
  readyState = 0;
  readonly url: string;
  private readonly listeners = new Map<string, Listener[]>();
  sent: string[] = [];

  constructor(url: string) {
    this.url = url;
    FakeSocket.instances.push(this);
  }

  addEventListener(type: string, listener: Listener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(code = 1000, reason = ''): void {
    this.readyState = 3;
    this.emit('close', { code, reason });
  }

  open(): void {
    this.readyState = 1;
    this.emit('open', {});
  }

  emit(type: string, event: { data?: unknown; code?: number; reason?: string }): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }
}

describe('DesktopSocket', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
  });

  it('opens with a start handshake and delivers frames', async () => {
    const frames: { data: string; w: number; h: number }[] = [];
    const statuses: string[] = [];
    const socket = new DesktopSocket({
      baseUrl: 'https://octop.example',
      tokenFactory: async () => 'tok',
      onFrame: (data, w, h) => frames.push({ data, w, h }),
      onStatus: status => statuses.push(status),
      socketFactory: url => new FakeSocket(url) as unknown as WebSocket,
      reconnectDelaysMs: [10],
    });

    const connect = socket.connect();
    // tokenFactory is awaited before the factory runs
    await Promise.resolve();
    const fake = FakeSocket.instances[0];
    expect(fake).toBeDefined();
    expect(fake.url).toContain(DESKTOP_STREAM_PATH);
    expect(fake.url).toContain('token=tok');
    fake.open();
    await connect;

    expect(JSON.parse(fake.sent[0])).toMatchObject({
      type: 'start',
      token: 'tok',
      quality: 65,
      max_fps: 8,
    });

    fake.emit('message', {
      data: JSON.stringify({ type: 'frame', data: 'abc', width: 10, height: 20 }),
    });
    expect(frames).toEqual([{ data: 'abc', w: 10, h: 20 }]);
    expect(statuses).toContain('streaming');

    expect(
      socket.send({
        type: 'click',
        x: 1,
        y: 2,
        canvas_width: 10,
        canvas_height: 10,
        screen_width: 10,
        screen_height: 10,
      }),
    ).toBe(true);
    expect(JSON.parse(fake.sent[1])).toMatchObject({ type: 'click', x: 1, y: 2 });

    socket.stop();
    expect(statuses.at(-1)).toBe('stopped');
  });

  it('releases a held mouse button before stopping', async () => {
    const socket = new DesktopSocket({
      baseUrl: 'https://octop.example',
      tokenFactory: async () => 'tok',
      onFrame: () => undefined,
      onStatus: () => undefined,
      socketFactory: url => new FakeSocket(url) as unknown as WebSocket,
    });
    const connect = socket.connect();
    await Promise.resolve();
    const fake = FakeSocket.instances[0];
    fake.open();
    await connect;
    fake.emit('message', {
      data: JSON.stringify({ type: 'frame', data: 'abc', width: 10, height: 20 }),
    });
    expect(
      socket.send({
        type: 'mousedown',
        x: 3,
        y: 4,
        canvas_width: 10,
        canvas_height: 10,
        screen_width: 10,
        screen_height: 10,
      }),
    ).toBe(true);
    socket.stop();
    expect(JSON.parse(fake.sent.at(-2)!)).toMatchObject({ type: 'mouseup', x: 3, y: 4 });
    expect(JSON.parse(fake.sent.at(-1)!)).toMatchObject({ type: 'stop' });
  });

  it('surfaces unauthorized close without reconnecting', async () => {
    const statuses: string[] = [];
    const socket = new DesktopSocket({
      baseUrl: 'http://192.168.1.2:8088',
      tokenFactory: async () => 'tok',
      onFrame: () => undefined,
      onStatus: status => statuses.push(status),
      socketFactory: url => new FakeSocket(url) as unknown as WebSocket,
    });

    const connect = socket.connect();
    await Promise.resolve();
    const fake = FakeSocket.instances[0];
    fake.open();
    await connect;
    fake.close(4001, 'token rejected');
    expect(statuses).toContain('unauthorized');
  });

  it('treats a replaced stream as terminal', async () => {
    const statuses: string[] = [];
    const errors: string[] = [];
    const socket = new DesktopSocket({
      baseUrl: 'https://octop.example',
      tokenFactory: async () => 'tok',
      onFrame: () => undefined,
      onStatus: status => statuses.push(status),
      onError: error => errors.push(error.code ?? ''),
      socketFactory: url => new FakeSocket(url) as unknown as WebSocket,
      reconnectDelaysMs: [10],
    });
    const connect = socket.connect();
    await Promise.resolve();
    const fake = FakeSocket.instances[0];
    fake.open();
    await connect;
    fake.close(4000, 'replaced by new connection');
    expect(errors).toEqual(['DESKTOP_REPLACED']);
    expect(statuses).toContain('error');
    expect(FakeSocket.instances).toHaveLength(1);
  });
});
