import { Component, memo, useMemo, type ReactNode } from 'react';
import { Text, View, type StyleProp, type TextStyle } from 'react-native';
import Markdown, { type MarkdownProps } from 'react-native-markdown-display';

import {
  STREAMING_CARET,
  formatStreamingTailBlock,
  splitMarkdownBlocks,
  type MarkdownRenderMode,
} from '@/utils/streaming-markdown';

/** Instance type. The package re-exports the constructor as a value, so it cannot be imported as a type. */
type MarkdownItInstance = NonNullable<MarkdownProps['markdownit']>;

export interface StreamingMarkdownProps {
  content: string;
  mode: MarkdownRenderMode;
  style: MarkdownProps['style'];
  rules: MarkdownProps['rules'];
  /** Optional rules used only for the active streaming tail block (e.g. unhighlighted CodeFence). */
  streamingTailRules?: MarkdownProps['rules'];
  onLinkPress?: (url: string) => boolean;
  markdownit: MarkdownItInstance;
  fallbackTextStyle?: StyleProp<TextStyle>;
}

interface MarkdownBoundaryProps {
  children: ReactNode;
  fallbackText: string;
  fallbackStyle?: StyleProp<TextStyle>;
  resetKey: string;
}

interface MarkdownBoundaryState {
  hasError: boolean;
}

/**
 * Isolates markdown parser/renderer failures to the single turn so a malformed
 * chunk degrades to plain text instead of taking down the transcript screen.
 */
class MarkdownErrorBoundary extends Component<MarkdownBoundaryProps, MarkdownBoundaryState> {
  state: MarkdownBoundaryState = { hasError: false };

  static getDerivedStateFromError(): MarkdownBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // Intentionally silent — error details can contain user message text.
  }

  componentDidUpdate(previousProps: MarkdownBoundaryProps): void {
    if (this.state.hasError && previousProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return <Text style={this.props.fallbackStyle}>{this.props.fallbackText}</Text>;
    }
    return this.props.children;
  }
}

const StableMarkdownBlock = memo(function StableMarkdownBlock({
  content,
  style,
  rules,
  onLinkPress,
  markdownit,
}: {
  content: string;
  style: MarkdownProps['style'];
  rules: MarkdownProps['rules'];
  onLinkPress?: (url: string) => boolean;
  markdownit: MarkdownItInstance;
}) {
  return (
    <Markdown style={style} rules={rules} onLinkPress={onLinkPress} markdownit={markdownit}>
      {content}
    </Markdown>
  );
});

/**
 * Two-mode RN markdown renderer:
 * - `static`: single-pass `<Markdown>` with no block splitting or balancing.
 * - `streaming`: splits into top-level CommonMark blocks derived directly from
 *   `content` (no second text state); completed prefix blocks stay memoized
 *   while only the active tail block is balanced and updated.
 */
export const StreamingMarkdown = memo(function StreamingMarkdown({
  content,
  mode,
  style,
  rules,
  streamingTailRules,
  onLinkPress,
  markdownit,
  fallbackTextStyle,
}: StreamingMarkdownProps) {
  const streamingBlocks = useMemo(
    () => (mode === 'streaming' ? splitMarkdownBlocks(content, markdownit) : null),
    [content, markdownit, mode],
  );
  const resetKey = mode === 'streaming' ? 'streaming' : `static:${content}`;

  if (mode === 'static' || streamingBlocks === null) {
    return (
      <MarkdownErrorBoundary
        fallbackText={content}
        fallbackStyle={fallbackTextStyle}
        resetKey={resetKey}
      >
        <Markdown style={style} rules={rules} onLinkPress={onLinkPress} markdownit={markdownit}>
          {content}
        </Markdown>
      </MarkdownErrorBoundary>
    );
  }

  const tailRules = streamingTailRules ?? rules;

  return (
    <MarkdownErrorBoundary
      fallbackText={content}
      fallbackStyle={fallbackTextStyle}
      resetKey={resetKey}
    >
      <View>
        {streamingBlocks.length === 0 ? (
          <StableMarkdownBlock
            key={0}
            content={STREAMING_CARET}
            style={style}
            rules={tailRules}
            onLinkPress={onLinkPress}
            markdownit={markdownit}
          />
        ) : (
          streamingBlocks.map((block, index) => {
            const isTail = index === streamingBlocks.length - 1;
            return (
              <StableMarkdownBlock
                key={index}
                content={isTail ? formatStreamingTailBlock(block) : block.content}
                style={style}
                rules={isTail ? tailRules : rules}
                onLinkPress={onLinkPress}
                markdownit={markdownit}
              />
            );
          })
        )}
      </View>
    </MarkdownErrorBoundary>
  );
});
