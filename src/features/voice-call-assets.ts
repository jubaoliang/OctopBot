/**
 * The bundled portrait and sample of each call voice (`CALL_VOICES`), so the
 * picker and the call screen need no server and no download.
 */

const AVATARS: Record<string, number> = {
  'longanqian_v3.1': require('@/assets/voice-call/avatars/longanqian_v3.1.webp'),
  'longanhuan_v3.1': require('@/assets/voice-call/avatars/longanhuan_v3.1.webp'),
  'longanlingxin_v3.1': require('@/assets/voice-call/avatars/longanlingxin_v3.1.webp'),
  'longanfengyue_v3.1': require('@/assets/voice-call/avatars/longanfengyue_v3.1.webp'),
  'xiaxiaochen_v3.1': require('@/assets/voice-call/avatars/xiaxiaochen_v3.1.webp'),
  'longanyuanfei_v3.1': require('@/assets/voice-call/avatars/longanyuanfei_v3.1.webp'),
  'xunanchuan_v3.1': require('@/assets/voice-call/avatars/xunanchuan_v3.1.webp'),
  'longanlang_v3.1': require('@/assets/voice-call/avatars/longanlang_v3.1.webp'),
  'longanyang_v3.1': require('@/assets/voice-call/avatars/longanyang_v3.1.webp'),
  'libai_v3.1': require('@/assets/voice-call/avatars/libai_v3.1.webp'),
  'Emily_v3.1': require('@/assets/voice-call/avatars/Emily_v3.1.webp'),
  'Andy_v3.1': require('@/assets/voice-call/avatars/Andy_v3.1.webp'),
};

const PREVIEWS: Record<string, number> = {
  'longanqian_v3.1': require('@/assets/voice-call/previews/longanqian_v3.1.m4a'),
  'longanhuan_v3.1': require('@/assets/voice-call/previews/longanhuan_v3.1.m4a'),
  'longanlingxin_v3.1': require('@/assets/voice-call/previews/longanlingxin_v3.1.m4a'),
  'longanfengyue_v3.1': require('@/assets/voice-call/previews/longanfengyue_v3.1.m4a'),
  'xiaxiaochen_v3.1': require('@/assets/voice-call/previews/xiaxiaochen_v3.1.m4a'),
  'longanyuanfei_v3.1': require('@/assets/voice-call/previews/longanyuanfei_v3.1.m4a'),
  'xunanchuan_v3.1': require('@/assets/voice-call/previews/xunanchuan_v3.1.m4a'),
  'longanlang_v3.1': require('@/assets/voice-call/previews/longanlang_v3.1.m4a'),
  'longanyang_v3.1': require('@/assets/voice-call/previews/longanyang_v3.1.m4a'),
  'libai_v3.1': require('@/assets/voice-call/previews/libai_v3.1.m4a'),
  'Emily_v3.1': require('@/assets/voice-call/previews/Emily_v3.1.m4a'),
  'Andy_v3.1': require('@/assets/voice-call/previews/Andy_v3.1.m4a'),
};

export function voiceAvatar(id: string | null | undefined): number | undefined {
  return id ? AVATARS[id] : undefined;
}

export function voicePreview(id: string | null | undefined): number | undefined {
  return id ? PREVIEWS[id] : undefined;
}
