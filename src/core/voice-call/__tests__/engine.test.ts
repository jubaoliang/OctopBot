import {
  CallEngine,
  MAX_DROPS,
  TaskBusy,
  base64Bytes,
  testRealtimeKey,
  type CallEngineOptions,
  type ConnectSocket,
  type EngineEvent,
  type SocketHandlers,
  type TaskEvent,
  type TaskHandle,
  type Timers,
} from '../engine';

class FakeSocket {
  sent: Record<string, unknown>[] = [];
  closed = false;
  constructor(
    readonly url: string,
    readonly headers: Record<string, string>,
    readonly handlers: SocketHandlers,
  ) {}
  send(data: string) {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close() {
    this.closed = true;
  }
  /** Server → phone. */
  push(event: Record<string, unknown>) {
    this.handlers.onMessage(JSON.stringify(event));
  }
  types() {
    return this.sent.map(event => event.type);
  }
}

class FakeTimers implements Timers {
  now = 1_000_000;
  private queue: { at: number; run: () => void; id: number }[] = [];
  private serial = 0;
  set = (run: () => void, ms: number) => {
    this.serial += 1;
    this.queue.push({ at: this.now + ms, run, id: this.serial });
    return this.serial;
  };
  clear = (handle: unknown) => {
    this.queue = this.queue.filter(item => item.id !== handle);
  };
  advance(ms: number) {
    const target = this.now + ms;
    for (;;) {
      this.queue.sort((a, b) => a.at - b.at);
      const next = this.queue[0];
      if (!next || next.at > target) {
        break;
      }
      this.queue.shift();
      this.now = next.at;
      next.run();
    }
    this.now = target;
  }
}

function setup(overrides: Partial<CallEngineOptions> = {}) {
  const sockets: FakeSocket[] = [];
  const events: EngineEvent[] = [];
  const timers = new FakeTimers();
  const connect: ConnectSocket = (url, headers, handlers) => {
    const socket = new FakeSocket(url, headers, handlers);
    sockets.push(socket);
    return socket;
  };
  const engine = new CallEngine({
    endpoint: {
      provider: 'dashscope',
      apiKey: 'sk-test-key-0000',
      url: 'wss://example.test/realtime',
      model: 'm1',
    },
    voice: 'longanqian_v3.1',
    greeting: false,
    locale: 'en',
    name: 'Ada',
    timezone: 'UTC',
    persona: { 'SOUL.md': 'Calm and kind.' },
    recent: [{ role: 'user', text: 'earlier question' }],
    connect,
    onEvent: event => events.push(event),
    now: () => timers.now,
    timers,
    ...overrides,
  });
  const last = () => sockets[sockets.length - 1];
  /** Opens the newest socket and answers its session.update. */
  const accept = async () => {
    last().handlers.onOpen();
    last().push({ type: 'session.updated' });
    await Promise.resolve();
    await Promise.resolve();
  };
  return { engine, sockets, events, timers, last, accept };
}

async function live(overrides: Partial<CallEngineOptions> = {}) {
  const ctx = setup(overrides);
  const started = ctx.engine.start();
  await ctx.accept();
  await started;
  return ctx;
}

const ofType = <T extends EngineEvent['type']>(events: EngineEvent[], type: T) =>
  events.filter((event): event is Extract<EngineEvent, { type: T }> => event.type === type);

describe('CallEngine connecting', () => {
  it('opens the model with the key in a header and the instructions in session.update', async () => {
    const { sockets, events } = await live();
    const socket = sockets[0];
    expect(socket.url).toBe('wss://example.test/realtime?model=m1');
    expect(socket.headers).toEqual({ Authorization: 'Bearer sk-test-key-0000' });
    const update = socket.sent[0] as { type: string; session: Record<string, unknown> };
    expect(update.type).toBe('session.update');
    expect(update.session.voice).toBe('longanqian_v3.1');
    expect(update.session.instructions).toContain('"Ada"');
    expect(update.session.instructions).toContain('Calm and kind.');
    expect(update.session.instructions).toContain('User: earlier question');
    expect(update.session.tools).toBeUndefined();
    expect(events[0]).toEqual({ type: 'ready' });
  });

  it('greets first when asked to', async () => {
    const { sockets } = await live({ greeting: true });
    expect(sockets[0].types()).toEqual(['session.update', 'response.create']);
  });

  it('maps a refused handshake to the key codes', async () => {
    const { engine, last, events } = setup();
    const started = engine.start();
    last().handlers.onError("Expected HTTP 101 response but was '401 Unauthorized'");
    await started;
    expect(ofType(events, 'ended')[0]).toMatchObject({
      reason: 'error',
      error: 'VOICE_CALL_KEY_INVALID',
    });
  });

  it('maps an error event before the session is ready', async () => {
    const { engine, last, events } = setup();
    const started = engine.start();
    last().handlers.onOpen();
    last().push({ type: 'error', error: { code: 'Arrearage' } });
    await started;
    expect(ofType(events, 'ended')[0].error).toBe('VOICE_CALL_KEY_NO_BALANCE');
    expect(last().closed).toBe(true);
  });

  it('gives up after the ready timeout', async () => {
    const { engine, events, timers } = setup();
    const started = engine.start();
    timers.advance(10_000);
    await started;
    expect(ofType(events, 'ended')[0].error).toBe('NETWORK_ERROR');
  });
});

describe('CallEngine conversation', () => {
  it('forwards microphone frames', async () => {
    const { engine, last } = await live();
    engine.audio('AAAA');
    expect(last().sent.at(-1)).toEqual({ type: 'input_audio_buffer.append', audio: 'AAAA' });
  });

  it('turns model events into states, captions and audio', async () => {
    const { last, events } = await live();
    const socket = last();
    socket.push({ type: 'input_audio_buffer.speech_started', item_id: 'u1' });
    socket.push({
      type: 'conversation.item.input_audio_transcription.delta',
      item_id: 'u1',
      text: 'hel',
      stash: 'lo',
    });
    socket.push({ type: 'input_audio_buffer.speech_stopped' });
    socket.push({
      type: 'conversation.item.input_audio_transcription.completed',
      item_id: 'u1',
      transcript: 'hello',
    });
    socket.push({ type: 'response.created', response: { id: 'r1' } });
    socket.push({ type: 'response.audio_transcript.delta', response_id: 'r1', delta: 'Hi' });
    socket.push({ type: 'response.audio.delta', response_id: 'r1', delta: 'AAAA' });
    socket.push({ type: 'response.audio_transcript.delta', response_id: 'r1', delta: ' there' });
    socket.push({ type: 'response.done', response: { id: 'r1', status: 'completed' } });

    expect(ofType(events, 'state').map(event => event.state)).toEqual([
      'listening',
      'user_speaking',
      'thinking',
      'bot_speaking',
    ]);
    expect(ofType(events, 'transcript')).toEqual([
      { type: 'transcript', speaker: 'user', id: 'u1', text: 'hello', final: false },
      { type: 'transcript', speaker: 'user', id: 'u1', text: 'hello', final: true },
      { type: 'transcript', speaker: 'bot', id: 'r1', text: 'Hi', final: false },
      { type: 'transcript', speaker: 'bot', id: 'r1', text: 'Hi there', final: false },
      { type: 'transcript', speaker: 'bot', id: 'r1', text: 'Hi there', final: true },
    ]);
    expect(ofType(events, 'audio')).toEqual([{ type: 'audio', pcm: 'AAAA' }]);
  });

  it('goes back to listening once the queued voice has played', async () => {
    const { last, events, timers } = await live();
    const socket = last();
    socket.push({ type: 'response.created', response: { id: 'r1' } });
    // 48 000 bytes = one second at 24 kHz.
    socket.push({ type: 'response.audio.delta', response_id: 'r1', delta: 'A'.repeat(64_000) });
    socket.push({ type: 'response.done', response: { id: 'r1', status: 'completed' } });
    expect(ofType(events, 'state').at(-1)?.state).toBe('bot_speaking');
    timers.advance(999);
    expect(ofType(events, 'state').at(-1)?.state).toBe('bot_speaking');
    timers.advance(2);
    expect(ofType(events, 'state').at(-1)?.state).toBe('listening');
  });

  it('a tap cancels the answer and drops its audio', async () => {
    const { engine, last, events } = await live();
    const socket = last();
    socket.push({ type: 'response.created', response: { id: 'r1' } });
    socket.push({ type: 'response.audio.delta', response_id: 'r1', delta: 'AAAA' });
    engine.interrupt();
    expect(socket.types()).toContain('response.cancel');
    expect(ofType(events, 'interrupted')).toHaveLength(1);
    socket.push({ type: 'response.audio.delta', response_id: 'r1', delta: 'BBBB' });
    expect(ofType(events, 'audio')).toHaveLength(1);
  });

  it('leaves an answer cut off before it was heard out of the transcript', async () => {
    const { engine, last, events } = await live();
    const socket = last();
    socket.push({
      type: 'conversation.item.input_audio_transcription.completed',
      item_id: 'u1',
      transcript: 'hi',
    });
    socket.push({ type: 'response.created', response: { id: 'r1' } });
    socket.push({
      type: 'response.audio_transcript.delta',
      response_id: 'r1',
      delta: 'never heard',
    });
    socket.push({ type: 'input_audio_buffer.speech_started', item_id: 'u2' });
    socket.push({ type: 'response.done', response: { id: 'r1', status: 'cancelled' } });
    engine.hangup();
    expect(ofType(events, 'ended')[0].lines).toEqual([{ role: 'user', text: 'hi' }]);
  });

  it('hangs up with what was said', async () => {
    const { engine, last, events, timers } = await live();
    last().push({
      type: 'conversation.item.input_audio_transcription.completed',
      item_id: 'u1',
      transcript: 'bye',
    });
    timers.advance(65_000);
    engine.hangup();
    expect(ofType(events, 'ended')[0]).toEqual({
      type: 'ended',
      reason: 'hangup',
      seconds: 65,
      error: null,
      lines: [{ role: 'user', text: 'bye' }],
      voice: 'longanqian_v3.1',
    });
    expect(last().closed).toBe(true);
  });

  it('ends with the phone-side code when the microphone fails', async () => {
    const { engine, last, events } = await live();
    engine.abort('MIC_UNAVAILABLE');
    expect(ofType(events, 'ended')[0]).toMatchObject({ reason: 'error', error: 'MIC_UNAVAILABLE' });
    expect(last().closed).toBe(true);
    engine.hangup();
    expect(ofType(events, 'ended')).toHaveLength(1);
  });

  it('warns a minute before the time limit and then ends', async () => {
    const { events, timers } = await live();
    timers.advance(59 * 60 * 1000);
    expect(ofType(events, 'notice')).toEqual([
      { type: 'notice', code: 'time_limit', secondsLeft: 60 },
    ]);
    timers.advance(60 * 1000);
    expect(ofType(events, 'ended')[0].reason).toBe('time_limit');
  });
});

describe('CallEngine reconnecting', () => {
  it('a voice change opens a new session told what was said', async () => {
    const ctx = await live();
    ctx.last().push({
      type: 'conversation.item.input_audio_transcription.completed',
      item_id: 'u1',
      transcript: 'call words',
    });
    const switching = ctx.engine.switchVoice('Andy_v3.1');
    expect(ctx.sockets[0].closed).toBe(true);
    await ctx.accept();
    await switching;
    const update = ctx.last().sent[0] as { session: { voice: string; instructions: string } };
    expect(update.session.voice).toBe('Andy_v3.1');
    expect(update.session.instructions).toContain('User: call words');
    expect(ofType(ctx.events, 'notice').map(event => event.code)).toEqual([
      'reconnecting',
      'reconnected',
    ]);
    expect(ctx.engine.voice).toBe('Andy_v3.1');
  });

  it('reconnects quietly after the idle close', async () => {
    const ctx = await live();
    ctx.last().push({ type: 'error', error: { code: 'response_idle_timeout' } });
    ctx.last().handlers.onClose(1000);
    await ctx.accept();
    expect(ctx.sockets).toHaveLength(2);
    expect(ofType(ctx.events, 'notice')).toEqual([]);
  });

  it('ends the call when the model keeps dropping', async () => {
    const ctx = await live();
    for (let drop = 0; drop < MAX_DROPS; drop += 1) {
      ctx.last().handlers.onClose(1006);
      await ctx.accept();
    }
    ctx.last().handlers.onClose(1006);
    await Promise.resolve();
    expect(ofType(ctx.events, 'ended')[0]).toMatchObject({
      reason: 'error',
      error: 'NETWORK_ERROR',
    });
  });
});

describe('CallEngine tasks', () => {
  function taskSetup() {
    const started: { text: string; report: (event: TaskEvent) => void }[] = [];
    const handle: TaskHandle & { cancelled: boolean; decisions: boolean[]; released: boolean } = {
      cancelled: false,
      decisions: [],
      released: false,
      cancel() {
        this.cancelled = true;
      },
      decide(approve: boolean) {
        this.decisions.push(approve);
        return true;
      },
      release() {
        this.released = true;
      },
    };
    const startTask = (text: string, report: (event: TaskEvent) => void) => {
      started.push({ text, report });
      return handle;
    };
    return { started, handle, startTask };
  }

  it('declares the task functions and runs one when the model calls it', async () => {
    const { started, startTask } = taskSetup();
    const { last, events } = await live({ startTask });
    const socket = last();
    expect((socket.sent[0] as { session: { tools: unknown[] } }).session.tools).toHaveLength(3);
    socket.push({
      type: 'response.function_call_arguments.done',
      call_id: 'c1',
      name: 'run_bot_task',
      arguments: JSON.stringify({ task: 'Email the report to the team' }),
    });
    expect(started.map(item => item.text)).toEqual(['Email the report to the team']);
    const output = socket.sent.find(event => event.type === 'conversation.item.create') as {
      item: { call_id: string; output: string };
    };
    expect(output.item.call_id).toBe('c1');
    expect(JSON.parse(output.item.output)).toMatchObject({ ok: true, status: 'started' });
    expect(socket.types().at(-1)).toBe('response.create');
    expect(ofType(events, 'task')[0].task).toMatchObject({
      status: 'running',
      title: 'Email the report to the team',
    });
  });

  it('reports steps, approvals and the result back to the model', async () => {
    const { started, handle, startTask } = taskSetup();
    const { engine, last, events } = await live({ startTask });
    const socket = last();
    socket.push({
      type: 'response.function_call_arguments.done',
      call_id: 'c1',
      name: 'run_bot_task',
      arguments: { task: 'send mail' },
    });
    const report = started[0].report;
    report({ kind: 'step', text: 'Send email' });
    expect(ofType(events, 'task').at(-1)?.task).toMatchObject({
      status: 'running',
      step: 'Send email',
    });
    report({ kind: 'confirm', text: 'Send email' });
    expect(ofType(events, 'task').at(-1)?.task.status).toBe('confirm');
    const note = socket.sent.filter(event => event.type === 'conversation.item.create').at(-1) as {
      item: { content: { text: string }[] };
    };
    expect(note.item.content[0].text).toContain('approval');
    engine.confirmTask(true);
    expect(handle.decisions).toEqual([true]);
    report({ kind: 'done', text: 'Sent to 3 people.' });
    expect(ofType(events, 'task').at(-1)?.task).toMatchObject({
      status: 'done',
      summary: 'Sent to 3 people.',
    });
    engine.hangup();
    // A finished task is no longer the call's to release.
    expect(handle.released).toBe(false);
  });

  it('says the expert is busy when a turn is already running', async () => {
    const startTask = () => {
      throw new TaskBusy();
    };
    const { last } = await live({ startTask });
    last().push({
      type: 'response.function_call_arguments.done',
      call_id: 'c1',
      name: 'run_bot_task',
      arguments: '{"task":"x"}',
    });
    const output = last().sent.find(event => event.type === 'conversation.item.create') as {
      item: { output: string };
    };
    expect(JSON.parse(output.item.output)).toEqual({
      ok: false,
      error: 'the Bot is busy answering in the chat',
    });
  });

  it('hanging up leaves a running task to the chat', async () => {
    const { handle, startTask } = taskSetup();
    const { engine, last } = await live({ startTask });
    last().push({
      type: 'response.function_call_arguments.done',
      call_id: 'c1',
      name: 'run_bot_task',
      arguments: '{"task":"x"}',
    });
    engine.hangup();
    expect(handle.released).toBe(true);
    expect(handle.cancelled).toBe(false);
  });
});

describe('testRealtimeKey', () => {
  function connector() {
    const sockets: FakeSocket[] = [];
    const connect: ConnectSocket = (url, headers, handlers) => {
      const socket = new FakeSocket(url, headers, handlers);
      sockets.push(socket);
      return socket;
    };
    return { sockets, connect };
  }
  const endpoint = {
    provider: 'dashscope',
    apiKey: 'sk-x',
    url: 'wss://example.test/realtime',
    model: 'm1',
  } as const;
  const lynxce = { ...endpoint, provider: 'lynxce' } as const;

  it('passes once the session is accepted, without sending audio', async () => {
    const { sockets, connect } = connector();
    const result = testRealtimeKey(endpoint, connect);
    sockets[0].handlers.onOpen();
    sockets[0].push({ type: 'session.updated' });
    await expect(result).resolves.toBeNull();
    expect(sockets[0].types()).toEqual(['session.update']);
    expect(sockets[0].closed).toBe(true);
  });

  it('names a refused key', async () => {
    const { sockets, connect } = connector();
    const result = testRealtimeKey(endpoint, connect);
    sockets[0].handlers.onError('Received bad response code from server: 403.');
    await expect(result).resolves.toBe('VOICE_CALL_KEY_INVALID');
  });

  it('names a refused Lynxce key and a relay out of credits', async () => {
    const refused = connector();
    const invalid = testRealtimeKey(lynxce, refused.connect);
    refused.sockets[0].handlers.onError('Received bad response code from server: 401.');
    await expect(invalid).resolves.toBe('LYNXCE_KEY_INVALID');

    const broke = connector();
    const credits = testRealtimeKey(lynxce, broke.connect);
    broke.sockets[0].handlers.onClose(4402);
    await expect(credits).resolves.toBe('LYNXCE_NO_CREDITS');
  });
});

describe('base64Bytes', () => {
  it('counts decoded bytes', () => {
    expect(base64Bytes('AAAA')).toBe(3);
    expect(base64Bytes('AAA=')).toBe(2);
    expect(base64Bytes('AA==')).toBe(1);
  });
});
