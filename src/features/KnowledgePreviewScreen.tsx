import { useCallback, useRef, useState, type ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { CloudOff, FileText } from 'lucide-react-native';

import { ScreenHeader, TOP_EDGES } from '@/platform/screen-header';
import { EmptyState, SkeletonList } from '@/components/ListStates';
import { MarkdownDocument } from '@/components/MarkdownDocument';
import { KnowledgeApi } from '@/core/api/knowledge';
import { useAuth } from '@/features/auth';
import {
  useGatedLoad,
  useTransitionGate,
  type TransitionAwareNavigation,
} from '@/features/use-transition-gate';
import { useI18n } from '@/i18n/I18nProvider';
import { layout, useTokens } from '@/theme';
import { isMarkdownFileName } from '@/utils/knowledge-tree';
import { firstRouteParam } from '@/utils/route-params';

/**
 * Preview of a knowledge document's extracted text: Markdown files render
 * as Markdown, everything else as literal text in the same typography.
 */
export function KnowledgePreviewScreen() {
  const tokens = useTokens();
  const { t: strings } = useI18n();
  const { httpClient, user, ready } = useAuth();
  const router = useRouter();
  const navigation = useNavigation<TransitionAwareNavigation>();
  const insets = useSafeAreaInsets();
  // The document fetch waits out the push so its render (markdown-scale
  // text) can never land mid-transition.
  const { waitSettled } = useTransitionGate(navigation);
  const params = useLocalSearchParams<{
    kbId?: string | string[];
    docId?: string | string[];
    title?: string | string[];
  }>();
  const kbId = firstRouteParam(params.kbId);
  const docId = firstRouteParam(params.docId);
  const title = firstRouteParam(params.title) || strings.knowledge.title;

  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const requestSeq = useRef(0);

  const load = useCallback((): Promise<void> => {
    requestSeq.current += 1;
    const seq = requestSeq.current;
    return (async () => {
      if (!kbId || !docId) {
        if (seq === requestSeq.current) {
          setFailed(true);
          setPending(false);
          setRefreshing(false);
        }
        return;
      }
      try {
        const next = await new KnowledgeApi(httpClient).preview(kbId, docId);
        if (seq !== requestSeq.current) {
          return;
        }
        setText(next);
        setFailed(false);
      } catch {
        if (seq !== requestSeq.current) {
          return;
        }
        setFailed(true);
      } finally {
        if (seq === requestSeq.current) {
          setPending(false);
          setRefreshing(false);
        }
      }
    })();
  }, [httpClient, kbId, docId]);

  useGatedLoad(waitSettled, ready && !!user, load);

  const onRefresh = () => {
    setRefreshing(true);
    void load();
  };

  const retry = () => {
    setPending(true);
    void load();
  };

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else if (kbId) {
      router.replace({ pathname: '/knowledge/[kbId]', params: { kbId } });
    } else {
      router.replace('/knowledge');
    }
  };

  const trimmed = text?.trim() ?? '';

  let body: ReactNode;
  if (pending && text === null) {
    body = <SkeletonList rows={6} />;
  } else if (failed && text === null) {
    body = (
      <EmptyState
        icon={<CloudOff size={26} color={tokens.textTertiary} />}
        title={strings.knowledge.previewError}
        hint={strings.knowledge.errorHint}
        action={{
          label: strings.chat.crashRetry,
          onPress: retry,
          testID: 'knowledge-preview-retry',
        }}
      />
    );
  } else if (!trimmed) {
    body = (
      <EmptyState
        icon={<FileText size={26} color={tokens.textTertiary} />}
        title={strings.knowledge.previewEmptyTitle}
        hint={strings.knowledge.previewEmptyHint}
      />
    );
  } else {
    body = (
      <View style={pending ? styles.dimmed : null} testID="knowledge-preview-text">
        <MarkdownDocument
          text={trimmed}
          format={isMarkdownFileName(title) ? 'markdown' : 'plain'}
        />
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: tokens.bg }]} testID="knowledge-preview">
      <SafeAreaView edges={TOP_EDGES} style={styles.safe}>
        <ScreenHeader title={title} onBack={goBack} />
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={tokens.accent}
            />
          }
        >
          {body}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1 },
  content: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 8,
    flexGrow: 1,
  },
  dimmed: { opacity: 0.55 },
});
