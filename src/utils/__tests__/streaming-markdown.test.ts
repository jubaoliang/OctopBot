import { MarkdownIt } from 'react-native-markdown-display';

import {
  STREAMING_CARET,
  balanceStreamingMarkdown,
  formatStreamingTailBlock,
  resolveMarkdownRenderMode,
  splitMarkdownBlocks,
} from '../streaming-markdown';

/** Same parser options as the chat thread renderer. */
const md = MarkdownIt({ typographer: true, linkify: true });

/** Literal text the renderer would draw (code content excluded). */
function renderedText(source: string): string {
  const html = md.render(source);
  return html
    .replace(/<pre>[\s\S]*?<\/pre>/g, '')
    .replace(/<code>[\s\S]*?<\/code>/g, '')
    .replace(/<[^>]+>/g, '');
}

describe('balanceStreamingMarkdown', () => {
  it('closes an unclosed bold span', () => {
    expect(balanceStreamingMarkdown('这是**加粗到一半')).toBe('这是**加粗到一半**');
  });

  it('closes an unclosed inline code span', () => {
    expect(balanceStreamingMarkdown('运行 `npm insta')).toBe('运行 `npm insta`');
  });

  it('closes an unclosed code fence', () => {
    expect(balanceStreamingMarkdown('代码：\n```\nconst x = 1;')).toBe(
      '代码：\n```\nconst x = 1;\n```',
    );
  });

  it('leaves balanced markdown untouched', () => {
    const src = '**完整** 且 `均衡` 的文本';
    expect(balanceStreamingMarkdown(src)).toBe(src);
  });

  it('balances emphasis outside code fences only', () => {
    // The `**` before the fence belongs to a finished block and stays as
    // written; the one after it is still streaming and gets its closer.
    const src = '前**半\n```\ncode with ` tick\n```\n尾部**完整';
    expect(balanceStreamingMarkdown(src)).toBe(`${src}**`);
  });

  it('returns empty input unchanged', () => {
    expect(balanceStreamingMarkdown('')).toBe('');
  });

  describe('list markers', () => {
    it('ignores `*` bullets', () => {
      const src = '* a\n* b\n* c';
      expect(balanceStreamingMarkdown(src)).toBe(src);
    });

    it('ignores `-`, `+` and ordered bullets', () => {
      for (const src of ['- a\n- b', '+ a\n+ b', '1. a\n2. b', '1) a']) {
        expect(balanceStreamingMarkdown(src)).toBe(src);
      }
    });

    it('ignores nested and freshly started bullets', () => {
      for (const src of ['* a\n  * b\n    * c', '* a\n*', '* a\n* ']) {
        expect(balanceStreamingMarkdown(src)).toBe(src);
      }
    });

    it('closes emphasis inside the item being written', () => {
      expect(balanceStreamingMarkdown('* a\n* **粗')).toBe('* a\n* **粗**');
      expect(balanceStreamingMarkdown('* *em')).toBe('* *em*');
      expect(balanceStreamingMarkdown('1. **Step')).toBe('1. **Step**');
    });

    it('does not carry an earlier item’s stray marker to the end', () => {
      const src = '* **unclosed\n* done';
      expect(balanceStreamingMarkdown(src)).toBe(src);
    });

    it('follows an item onto its continuation lines', () => {
      expect(balanceStreamingMarkdown('* **bold\n  more')).toBe('* **bold\n  more**');
    });
  });

  describe('bold and italic', () => {
    it('closes italic', () => {
      expect(balanceStreamingMarkdown('an *ital')).toBe('an *ital*');
    });

    it('closes bold italic in order', () => {
      expect(balanceStreamingMarkdown('***both')).toBe('***both***');
      expect(balanceStreamingMarkdown('**bold *ital')).toBe('**bold *ital***');
      expect(balanceStreamingMarkdown('*ital **bold')).toBe('*ital **bold***');
    });

    it('closes only what is still open', () => {
      expect(balanceStreamingMarkdown('**bold** then *it')).toBe('**bold** then *it*');
      expect(balanceStreamingMarkdown('***both** still it')).toBe('***both** still it*');
    });

    it('treats a closed `**` pair as balanced even with an odd `*` count', () => {
      const src = '**a** *b*';
      expect(balanceStreamingMarkdown(src)).toBe(src);
    });

    it('spans soft line breaks within a paragraph', () => {
      expect(balanceStreamingMarkdown('**bold\ncontinues')).toBe('**bold\ncontinues**');
    });

    it('keeps the closer against the text before trailing whitespace', () => {
      expect(balanceStreamingMarkdown('**bold ')).toBe('**bold** ');
      expect(balanceStreamingMarkdown('**bold\n')).toBe('**bold**\n');
    });

    it('does not close a paragraph that has already ended', () => {
      const src = '**stray\n\nnext paragraph';
      expect(balanceStreamingMarkdown(src)).toBe(src);
    });
  });

  describe('non-emphasis asterisks', () => {
    it('ignores free-standing asterisks', () => {
      for (const src of ['2 * 3 = 6', 'a * b * c', 'rate ** 2', 'text **', '**']) {
        expect(balanceStreamingMarkdown(src)).toBe(src);
      }
    });

    it('ignores escaped asterisks', () => {
      for (const src of ['5 \\* 3', '\\*not italic', '\\*\\*not bold']) {
        expect(balanceStreamingMarkdown(src)).toBe(src);
      }
    });

    it('still balances real emphasis next to an escaped one', () => {
      expect(balanceStreamingMarkdown('\\* and *it')).toBe('\\* and *it*');
    });

    it('ignores asterisks inside inline code', () => {
      for (const src of ['use `a*b` here', 'glob `**/*.ts`', '``a ` *b``']) {
        expect(balanceStreamingMarkdown(src)).toBe(src);
      }
    });

    it('ignores asterisks inside fenced code', () => {
      const src = 'see\n```py\nx = a * b\ny = **kwargs\n```\ndone';
      expect(balanceStreamingMarkdown(src)).toBe(src);
    });

    it('ignores thematic breaks', () => {
      for (const src of ['above\n\n***', 'above\n\n* * *', 'a\n\n---', '***\nbelow']) {
        expect(balanceStreamingMarkdown(src)).toBe(src);
      }
    });

    it('does not close a code span opened by a trailing backtick run', () => {
      for (const src of ['type `', 'a\n``']) {
        expect(balanceStreamingMarkdown(src)).toBe(src);
      }
    });
  });

  describe('inline code', () => {
    it('closes with the opener’s run length', () => {
      expect(balanceStreamingMarkdown('use ``a ` b')).toBe('use ``a ` b``');
    });

    it('pads when the open span ends in a backtick', () => {
      expect(balanceStreamingMarkdown('``a`')).toBe('``a` ``');
    });

    it('closes the code span before the emphasis around it', () => {
      expect(balanceStreamingMarkdown('**run `npm i')).toBe('**run `npm i`**');
    });

    it('keeps trailing whitespace inside an open code span', () => {
      expect(balanceStreamingMarkdown('`a ')).toBe('`a `');
    });
  });

  describe('code fences', () => {
    it('closes tilde and long fences with the same marker', () => {
      expect(balanceStreamingMarkdown('~~~\ncode')).toBe('~~~\ncode\n~~~');
      expect(balanceStreamingMarkdown('````md\n```\nx')).toBe('````md\n```\nx\n````');
    });

    it('does not add a blank line when the text ends in a newline', () => {
      expect(balanceStreamingMarkdown('```\ncode\n')).toBe('```\ncode\n```');
    });

    it('completes a closing fence that is still arriving', () => {
      expect(balanceStreamingMarkdown('```js\ncode\n``')).toBe('```js\ncode\n```');
      expect(balanceStreamingMarkdown('```js\ncode\n`')).toBe('```js\ncode\n```');
    });

    it('closes a fence that was just opened', () => {
      expect(balanceStreamingMarkdown('text\n```ts')).toBe('text\n```ts\n```');
    });

    it('closes a fence indented under a list item', () => {
      expect(balanceStreamingMarkdown('1. run\n   ```sh\n   ls')).toBe(
        '1. run\n   ```sh\n   ls\n```',
      );
    });

    it('treats inline triple backticks as a code span, not a fence', () => {
      const src = 'say ```hi``` ok';
      expect(balanceStreamingMarkdown(src)).toBe(src);
    });

    it('balances only the text after a closed fence', () => {
      expect(balanceStreamingMarkdown('**a\n```\nb\n```\nc **d')).toBe('**a\n```\nb\n```\nc **d**');
    });
  });

  describe('blocks', () => {
    it('closes emphasis in a heading being written', () => {
      expect(balanceStreamingMarkdown('## **Title')).toBe('## **Title**');
    });

    it('does not reach back into a finished heading', () => {
      const src = '# **Title\nbody';
      expect(balanceStreamingMarkdown(src)).toBe(src);
    });

    it('closes emphasis in a block quote', () => {
      expect(balanceStreamingMarkdown('> **quoted\n> more')).toBe('> **quoted\n> more**');
    });
  });

  it('drops a trailing lone backslash that would escape the closer', () => {
    expect(balanceStreamingMarkdown('**path C:\\')).toBe('**path C:**');
    expect(balanceStreamingMarkdown('**path C:\\\n')).toBe('**path C:**\n');
    // An escaped backslash is content and keeps its place.
    expect(balanceStreamingMarkdown('**a\\\\')).toBe('**a\\\\**');
    // Without a closer to protect, the text is left alone.
    expect(balanceStreamingMarkdown('path C:\\')).toBe('path C:\\');
  });

  describe('rendered with the chat markdown parser', () => {
    // Every prefix of these replies is a frame the user sees while it
    // streams, drawn with the thread's trailing cursor.
    const replies = [
      '* first item\n* second item\n* third item',
      'Steps:\n\n1. **Install** the app\n2. *Open* settings\n3. Done',
      'Intro with **bold** and *italic* text.\n\n* a\n* b\n\n---\n\nEnd.',
      '- uses `a*b` and **`code` in bold**',
      '这是**加粗**和*斜体*的列表：\n\n* 第一\n* 第二',
    ];

    it.each(replies)('never shows a stray asterisk: %j', reply => {
      for (let end = 1; end <= reply.length; end++) {
        const frame = `${balanceStreamingMarkdown(reply.slice(0, end))} ▍`;
        const text = renderedText(frame);
        // A delimiter is only visible when the stream ends right on it (no
        // content yet); anything else is a stray marker.
        const prefix = reply.slice(0, end);
        if (!/[*`]+\s*$/.test(prefix)) {
          expect([frame, text]).toEqual([frame, text.replace(/\*/g, '')]);
        }
      }
    });
  });
});

describe('resolveMarkdownRenderMode', () => {
  it('separates streaming and static turns explicitly', () => {
    expect(resolveMarkdownRenderMode(true)).toBe('streaming');
    expect(resolveMarkdownRenderMode(false)).toBe('static');
  });
});

describe('balanceStreamingMarkdown strikethrough', () => {
  it('closes an unclosed strikethrough span', () => {
    expect(balanceStreamingMarkdown('这是~~删除到一半')).toBe('这是~~删除到一半~~');
  });

  it('leaves balanced, escaped, range tilde, and code spans untouched', () => {
    for (const src of [
      '~~done~~',
      '20~25',
      'a ~~ b',
      'text ~~',
      '\\~\\~escaped',
      'use `~~code` here',
    ]) {
      expect(balanceStreamingMarkdown(src)).toBe(src);
    }
  });

  it('closes nested bold and strikethrough innermost-first', () => {
    expect(balanceStreamingMarkdown('**bold ~~del')).toBe('**bold ~~del~~**');
    expect(balanceStreamingMarkdown('~~del **bold')).toBe('~~del **bold**~~');
    expect(balanceStreamingMarkdown('**bold ~~del**')).toBe('**bold ~~del**~~');
  });
});

describe('splitMarkdownBlocks', () => {
  it('returns empty for empty or whitespace-only input', () => {
    expect(splitMarkdownBlocks('', md)).toEqual([]);
    expect(splitMarkdownBlocks('   \n\n  ', md)).toEqual([]);
  });

  it('splits commonmark and gfm top-level blocks accurately', () => {
    const src = [
      '# Heading',
      '',
      'Paragraph one.',
      '',
      '- item 1',
      '- item 2',
      '',
      '1. first',
      '',
      '   continued para',
      '',
      '2. second',
      '',
      '```ts',
      'const a = 1;',
      '',
      'const b = 2;',
      '```',
      '',
      '> quote 1',
      '>',
      '> quote 2',
      '',
      '| A | B |',
      '| - | - |',
      '| 1 | 2 |',
      '',
      '---',
      '',
      '    indented code',
      '',
      'Tail',
    ].join('\n');

    expect(splitMarkdownBlocks(src, md)).toEqual([
      { type: 'heading_open', content: '# Heading' },
      { type: 'paragraph_open', content: 'Paragraph one.' },
      { type: 'bullet_list_open', content: '- item 1\n- item 2' },
      { type: 'ordered_list_open', content: '1. first\n\n   continued para\n\n2. second' },
      { type: 'fence', content: '```ts\nconst a = 1;\n\nconst b = 2;\n```' },
      { type: 'blockquote_open', content: '> quote 1\n>\n> quote 2' },
      { type: 'table_open', content: '| A | B |\n| - | - |\n| 1 | 2 |' },
      { type: 'hr', content: '---' },
      { type: 'code_block', content: '    indented code' },
      { type: 'paragraph_open', content: 'Tail' },
    ]);
  });

  it('keeps an unclosed code fence spanning blank lines in one block', () => {
    const src = 'Intro\n\n```py\nx = 1\n\ny = 2';
    expect(splitMarkdownBlocks(src, md)).toEqual([
      { type: 'paragraph_open', content: 'Intro' },
      { type: 'fence', content: '```py\nx = 1\n\ny = 2' },
    ]);
  });

  it('keeps an indented code fence inside a list item in the list block', () => {
    const src = '1. run\n   ```sh\n   ls';
    expect(splitMarkdownBlocks(src, md)).toEqual([
      { type: 'ordered_list_open', content: '1. run\n   ```sh\n   ls' },
    ]);
  });

  it('falls back to a single document block when reference link definitions exist', () => {
    const src = 'See [docs][ref].\n\n[ref]: https://example.com';
    expect(splitMarkdownBlocks(src, md)).toEqual([{ type: 'document', content: src }]);
  });

  it('normalizes CRLF line endings', () => {
    expect(splitMarkdownBlocks('First\r\n\r\nSecond\r', md)).toEqual([
      { type: 'paragraph_open', content: 'First' },
      { type: 'paragraph_open', content: 'Second' },
    ]);
  });

  it('keeps completed prefix blocks strictly identical across streaming frames', () => {
    const frames = [
      '# Title\n\nIntro paragraph.',
      '# Title\n\nIntro paragraph.\n\n- item 1\n- item 2',
      '# Title\n\nIntro paragraph.\n\n- item 1\n- item 2\n\n```ts\nconst x = 1;',
      '# Title\n\nIntro paragraph.\n\n- item 1\n- item 2\n\n```ts\nconst x = 1;\n```\n\n| A | B |\n| - | - |\n| 1 | 2 |',
      '# Title\n\nIntro paragraph.\n\n- item 1\n- item 2\n\n```ts\nconst x = 1;\n```\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\nFinal **tail',
    ];
    const parsed = frames.map(frame => splitMarkdownBlocks(frame, md));
    for (let f = 1; f < parsed.length; f++) {
      const prev = parsed[f - 1];
      const curr = parsed[f];
      expect(curr.length).toBeGreaterThan(prev.length);
      // Blocks strictly before the previous tail (0 .. prev.length - 2) are
      // already closed and must never change as new blocks stream in.
      for (let i = 0; i < prev.length - 1; i++) {
        expect(curr[i].content).toBe(prev[i].content);
      }
    }
  });
});

describe('formatStreamingTailBlock', () => {
  it('balances prose, headings, lists, and blockquotes with a trailing caret', () => {
    expect(formatStreamingTailBlock({ type: 'paragraph_open', content: '这是**加粗' })).toBe(
      `这是**加粗** ${STREAMING_CARET}`,
    );
    expect(formatStreamingTailBlock({ type: 'heading_open', content: '## **Title' })).toBe(
      `## **Title** ${STREAMING_CARET}`,
    );
    expect(formatStreamingTailBlock({ type: 'bullet_list_open', content: '- *item' })).toBe(
      `- *item* ${STREAMING_CARET}`,
    );
    expect(formatStreamingTailBlock({ type: 'blockquote_open', content: '> ~~del' })).toBe(
      `> ~~del~~ ${STREAMING_CARET}`,
    );
  });

  it('omits inline caret on fences, code blocks, tables, and thematic breaks', () => {
    expect(formatStreamingTailBlock({ type: 'fence', content: '```ts\nconst x = 1;' })).toBe(
      '```ts\nconst x = 1;\n```',
    );
    expect(formatStreamingTailBlock({ type: 'code_block', content: '    x = 1' })).toBe(
      '    x = 1',
    );
    expect(
      formatStreamingTailBlock({ type: 'table_open', content: '| A | B |\n| - | - |\n| 1 | 2 |' }),
    ).toBe('| A | B |\n| - | - |\n| 1 | 2 |');
    expect(formatStreamingTailBlock({ type: 'hr', content: '---' })).toBe('---');
    expect(
      formatStreamingTailBlock({ type: 'ordered_list_open', content: '1. run\n   ```sh\n   ls' }),
    ).toBe('1. run\n   ```sh\n   ls\n```');
  });

  it('never leaks closing fence backticks into rendered code for an unclosed fence', () => {
    const formatted = formatStreamingTailBlock({
      type: 'fence',
      content: '```ts\nconst x = 1;',
    });
    const html = md.render(formatted);
    expect(html).toContain('<pre><code class="language-ts">const x = 1;\n</code></pre>');
    expect(html).not.toContain('```');
  });
});
