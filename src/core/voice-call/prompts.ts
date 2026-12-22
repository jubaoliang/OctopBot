/**
 * What the realtime model is told: the call rules, the expert's persona and
 * memory, the recent chat, and the system notes about a running task. Pure
 * TypeScript. This text is read by the model, never shown to people, so it
 * lives here rather than in the UI strings.
 */

export type PromptLocale = 'zh' | 'en';

export interface CallLine {
  role: 'user' | 'assistant';
  text: string;
}

/** The expert's own files, each cut to keep the instructions (re-read every turn) small. */
export const PERSONA_FILES = [
  { path: 'SOUL.md', limit: 3000 },
  { path: 'USER.md', limit: 1500 },
  { path: 'MEMORY.md', limit: 3000 },
] as const;

export type PersonaFile = (typeof PERSONA_FILES)[number]['path'];

const RECENT_MESSAGES = 12;
const RECENT_CHARS = 3000;

const TEXT = {
  zh: {
    rules: (name: string, now: string, timezone: string) =>
      `你正在和用户打电话（实时语音通话）。你是「${name}」。\n通话规则：\n- 像真人打电话一样说话：口语化、自然、简短，一次说一到三句，除非对方要你详细讲。\n- 不要用列表、标题、Markdown、表情符号、网址或代码，数字和单位用口语读法。\n- 听不清或没听懂就直接请对方再说一遍，不要瞎猜。\n- 对方插话时立刻停下来听。\n- 需要最新信息（比如游戏版本、出装、比分、天气、新闻）时可以联网搜索，然后用一两句话说重点。\n现在是 ${now}（${timezone}）。`,
    'SOUL.md': '你的人设和说话风格（SOUL.md）：',
    'USER.md': '关于对方（USER.md）：',
    'MEMORY.md': '你记得的事（MEMORY.md）：',
    recent: '你们最近在聊天里说过的话（最早的在前）：',
    you: '你',
    user: '对方',
    greeting: '电话刚接通：先用一句简短、自然的话跟对方打个招呼，然后停下来等对方说话。',
    noTools:
      '另外：你在电话里不能操作文件、定时任务、云电脑或其它工具；对方要这些时，告诉他挂断后在聊天里说，你会处理。',
    tasks:
      '派活给 Bot：对方要你真正去做的事（用技能或连接器、处理文件、发消息、查他账号里的东西、建定时任务、用云电脑等），调用 run_bot_task 交给 Bot 在聊天里办，然后用一句话告诉对方你已经安排了。一次只办一件。不要假装已经办完；结果会作为系统消息发给你，收到后用一两句话说重点，并告诉对方完整内容在聊天里。任务需要确认时，先问对方同不同意，再调用 confirm_bot_task。对方要停就调用 cancel_bot_task。',
    notePrefix: '【系统消息，不是对方说的】',
    confirm: (summary: string) =>
      `任务要对方确认才能继续：${summary}。用一句话问对方同不同意，然后调用 confirm_bot_task。`,
    done: (result: string) =>
      `任务办完了。结果：${result}\n用一两句话告诉对方要点，并说完整内容已经发在聊天里。`,
    failed: (error: string) => `任务没办成：${error}\n简短告诉对方，问要不要换个说法再试。`,
    cancelledOnScreen: '对方在屏幕上取消了任务。简短确认一下。',
    approvedOnScreen: '对方在屏幕上同意了，任务继续。简短说一声。',
    rejectedOnScreen: '对方在屏幕上拒绝了，那一步不会做。简短说一声。',
  },
  en: {
    rules: (name: string, now: string, timezone: string) =>
      `You are on a phone call with the user (a real-time voice call). You are "${name}".\nCall rules:\n- Talk like a person on the phone: conversational, natural and short, one to three sentences at a time unless asked for detail.\n- No lists, headings, Markdown, emoji, URLs or code; say numbers and units the way people speak them.\n- If you did not catch something, ask the user to say it again instead of guessing.\n- Stop and listen as soon as the user cuts in.\n- For anything current (game patches and builds, scores, weather, news) you may search the web, then give the gist in a sentence or two.\nIt is now ${now} (${timezone}).`,
    'SOUL.md': 'Your persona and way of speaking (SOUL.md):',
    'USER.md': 'About the user (USER.md):',
    'MEMORY.md': 'What you remember (MEMORY.md):',
    recent: 'What you two said recently in the chat (oldest first):',
    you: 'You',
    user: 'User',
    greeting:
      'The call just connected: greet the other person with one short, natural sentence, then stop and let them talk.',
    noTools:
      'Also: on a call you cannot work with files, scheduled tasks, the cloud computer or other tools; if asked, tell the user to ask in the chat after the call and you will handle it.',
    tasks:
      'Handing work to the Bot: when the user wants something actually done (a skill or connector, files, sending a message, looking something up in their accounts, a scheduled task, the cloud computer), call run_bot_task so the Bot does it in the chat, then tell the user in one sentence that it is on its way. One task at a time. Never pretend it is done; the result comes to you as a system message, and then you give the gist in a sentence or two and say the full answer is in the chat. When the task needs approval, ask the user first, then call confirm_bot_task. If the user wants it stopped, call cancel_bot_task.',
    notePrefix: '[System message, not said by the user] ',
    confirm: (summary: string) =>
      `The task needs the user's approval to go on: ${summary}. Ask the user in one sentence whether that is OK, then call confirm_bot_task.`,
    done: (result: string) =>
      `The task is done. Result: ${result}\nGive the user the gist in a sentence or two and say the full answer is in the chat.`,
    failed: (error: string) =>
      `The task failed: ${error}\nTell the user briefly and ask whether to try again another way.`,
    cancelledOnScreen: 'The user cancelled the task on screen. Acknowledge it briefly.',
    approvedOnScreen: 'The user approved on screen; the task goes on. Say so briefly.',
    rejectedOnScreen: 'The user refused on screen; that step will not happen. Say so briefly.',
  },
} as const;

function clip(text: string, limit: number): string {
  const trimmed = text.trim();
  return trimmed.length <= limit ? trimmed : `${trimmed.slice(0, limit).trimEnd()}…`;
}

/** "2026-12-09 14:05" in `timezone` (falls back to the device zone). */
export function promptClock(now: Date, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const get = (type: string) => parts.find(part => part.type === type)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
  } catch {
    return now.toISOString().slice(0, 16).replace('T', ' ');
  }
}

/** The thread's last few typed messages, oldest first (a call continues that conversation). */
export function recentLines(lines: readonly CallLine[]): CallLine[] {
  return lines.filter(line => line.text.trim()).slice(-RECENT_MESSAGES);
}

export function buildInstructions(input: {
  name: string;
  locale: PromptLocale;
  now: Date;
  timezone: string;
  persona: Partial<Record<PersonaFile, string>>;
  /** Recent chat, then the call so far (a reconnect starts a new model session). */
  recent: readonly CallLine[];
  /** Whether the model may hand work to the expert. */
  tasks: boolean;
  greeting: boolean;
}): string {
  const text = TEXT[input.locale];
  const parts: string[] = [
    text.rules(input.name, promptClock(input.now, input.timezone), input.timezone),
  ];
  for (const file of PERSONA_FILES) {
    const body = input.persona[file.path];
    if (body?.trim()) {
      parts.push(`${text[file.path]}\n${clip(body, file.limit)}`);
    }
  }
  if (input.recent.length > 0) {
    const transcript = input.recent
      .map(line => `${line.role === 'user' ? text.user : text.you}: ${line.text.trim()}`)
      .join('\n');
    parts.push(`${text.recent}\n${transcript.slice(-RECENT_CHARS)}`);
  }
  let instructions = parts.join('\n\n');
  instructions += `\n${input.tasks ? text.tasks : text.noTools}`;
  if (input.greeting) {
    instructions += `\n${text.greeting}`;
  }
  return instructions;
}

export type CallNote =
  | { kind: 'confirm'; summary: string }
  | { kind: 'done'; result: string }
  | { kind: 'failed'; error: string }
  | { kind: 'cancelledOnScreen' }
  | { kind: 'approvedOnScreen' }
  | { kind: 'rejectedOnScreen' };

/** A system note for the model, said between answers. */
export function noteText(note: CallNote, locale: PromptLocale): string {
  const text = TEXT[locale];
  let body: string;
  switch (note.kind) {
    case 'confirm':
      body = text.confirm(note.summary || '-');
      break;
    case 'done':
      body = text.done(note.result || '-');
      break;
    case 'failed':
      body = text.failed(note.error || '-');
      break;
    default:
      body = text[note.kind];
  }
  return `${text.notePrefix}${body}`;
}

export const TASK_RUN = 'run_bot_task';
export const TASK_CANCEL = 'cancel_bot_task';
export const TASK_CONFIRM = 'confirm_bot_task';

/** Function declarations for `session.tools` (read by the model, not shown to people). */
export function taskToolSpecs(): Record<string, unknown>[] {
  return [
    {
      type: 'function',
      function: {
        name: TASK_RUN,
        description:
          "Hand a piece of real work to the Bot, which runs it in the chat with all of its skills, connectors, files, scheduled tasks and tools. Use it whenever the user asks you to do, make, send, look up in their accounts, schedule or change something you cannot do by talking. Write the task as a complete instruction in the user's language, with every detail they gave. One task at a time; the result comes back to you as a message.",
        parameters: {
          type: 'object',
          properties: {
            task: { type: 'string', description: 'The full instruction for the Bot.' },
          },
          required: ['task'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: TASK_CANCEL,
        description: 'Stop the task that is running, when the user asks to.',
        parameters: { type: 'object', properties: {} },
      },
    },
    {
      type: 'function',
      function: {
        name: TASK_CONFIRM,
        description:
          "Answer the task's request for approval after the user said yes or no out loud. Only call it after asking the user.",
        parameters: {
          type: 'object',
          properties: {
            approve: {
              type: 'boolean',
              description: 'True if the user agreed, false if they refused.',
            },
          },
          required: ['approve'],
        },
      },
    },
  ];
}

/** What the call keeps of a result for the model to speak from (the full answer is in the chat). */
const RESULT_CHARS = 1200;

export function shortResult(text: string): string {
  const line = text.split(/\s+/).filter(Boolean).join(' ');
  return line.length <= RESULT_CHARS ? line : `${line.slice(0, RESULT_CHARS - 1)}…`;
}

/** The task as one short line for the call screen. */
export function taskTitle(task: string, limit = 40): string {
  const line = task.split(/\s+/).filter(Boolean).join(' ');
  return line.length <= limit ? line : `${line.slice(0, limit - 1)}…`;
}

/** A function call's arguments; anything unreadable is no arguments. */
export function taskArguments(raw: unknown): Record<string, unknown> {
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  try {
    const value: unknown = JSON.parse(typeof raw === 'string' && raw ? raw : '{}');
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
