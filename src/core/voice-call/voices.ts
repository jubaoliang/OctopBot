/**
 * The voices a call can use. Pure TypeScript.
 *
 * Every id is a voice of the realtime model (`qwen-audio-3.1-realtime-flash`);
 * the realtime model refuses some text-to-speech voice names, so the list is
 * fixed rather than fetched. The portraits and the ~5 s samples ship with the
 * app (`assets/voice-call/`), keyed by the same id.
 */

export type VoiceGender = 'female' | 'male';
export type VoiceLanguage = 'zh' | 'en';

export interface CallVoice {
  id: string;
  name: { zh: string; en: string };
  style: { zh: string; en: string };
  gender: VoiceGender;
  language: VoiceLanguage;
}

function voice(
  id: string,
  nameZh: string,
  nameEn: string,
  styleZh: string,
  styleEn: string,
  gender: VoiceGender,
  language: VoiceLanguage,
): CallVoice {
  return {
    id,
    name: { zh: nameZh, en: nameEn },
    style: { zh: styleZh, en: styleEn },
    gender,
    language,
  };
}

export const CALL_VOICES: readonly CallVoice[] = [
  voice('longanqian_v3.1', '安倩', 'Anqian', '亲切自然', 'Warm and natural', 'female', 'zh'),
  voice('longanhuan_v3.1', '安欢', 'Anhuan', '活泼开朗', 'Bright and lively', 'female', 'zh'),
  voice('longanlingxin_v3.1', '灵心', 'Lingxin', '温柔陪伴', 'Gentle companion', 'female', 'zh'),
  voice('longanfengyue_v3.1', '风悦', 'Fengyue', '舒缓治愈', 'Calm and soothing', 'female', 'zh'),
  voice('xiaxiaochen_v3.1', '夏小晨', 'Xiaochen', '清甜少女', 'Sweet and youthful', 'female', 'zh'),
  voice('longanyuanfei_v3.1', '贵妃', 'Guifei', '傲娇俏皮', 'Playful and haughty', 'female', 'zh'),
  voice('xunanchuan_v3.1', '南川', 'Nanchuan', '磁性低沉', 'Deep and magnetic', 'male', 'zh'),
  voice('longanlang_v3.1', '安朗', 'Anlang', '沉稳可靠', 'Steady and reliable', 'male', 'zh'),
  voice('longanyang_v3.1', '安洋', 'Anyang', '阳光少年', 'Sunny and young', 'male', 'zh'),
  voice('libai_v3.1', '李白', 'Li Bai', '诗仙豪放', 'Poet, bold and free', 'male', 'zh'),
  voice('Emily_v3.1', 'Emily', 'Emily', '英式英语', 'British English', 'female', 'en'),
  voice('Andy_v3.1', 'Andy', 'Andy', '美式英语', 'American English', 'male', 'en'),
];

export const DEFAULT_VOICE = CALL_VOICES[0].id;

export function findVoice(id: string | null | undefined): CallVoice | undefined {
  return id ? CALL_VOICES.find(item => item.id === id) : undefined;
}

/** A known voice id, else the default (a stored id from an older catalog falls back). */
export function knownVoice(id: string | null | undefined): string {
  return findVoice(id)?.id ?? DEFAULT_VOICE;
}

/** "亲切自然 · 女声": the style and the gender word, as the pickers show them. */
export function voiceDetail(
  item: CallVoice,
  locale: VoiceLanguage,
  genderLabel: (gender: VoiceGender) => string,
): string {
  return [item.style[locale], genderLabel(item.gender)].filter(Boolean).join(' · ');
}
