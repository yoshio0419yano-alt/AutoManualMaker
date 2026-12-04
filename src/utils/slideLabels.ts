import type { ToneStyle } from '../types';

const TONE_LABELS_JA: Record<ToneStyle, string> = {
  'business-formal': 'ビジネスフォーマル',
  'business-casual': 'ビジネスカジュアル',
  friendly: 'フレンドリー',
};

const TONE_LABELS_EN: Record<ToneStyle, string> = {
  'business-formal': 'Business Formal',
  'business-casual': 'Business Casual',
  friendly: 'Friendly',
};

export function isJapaneseLanguage(language: string): boolean {
  const normalized = language.trim().toLowerCase();
  return normalized === '日本語' || normalized === 'japanese' || normalized === 'ja';
}

export function getTipHeading(language: string): string {
  const lang = language.trim();
  if (isJapaneseLanguage(lang)) return 'POINT / 補足';
  if (lang === '中文（簡体字）') return '要点 / 补充';
  if (lang === '中文（繁体字）') return '要點 / 補充';
  if (lang === '한국어') return '핵심 포인트 / 참고';
  if (lang === 'Español') return 'PUNTO CLAVE / NOTA';
  if (lang === 'Français') return 'POINT CLÉ / NOTE';
  if (lang === 'Deutsch') return 'HINWEIS / TIPP';
  if (lang === 'Tiếng Việt') return 'ĐIỂM CHÍNH / GHI CHÚ';
  return 'POINT / NOTE';
}

export function formatCoverMetadata(
  createdAtIso: string,
  stepCount: number,
  language: string,
  tone: ToneStyle
): string {
  if (isJapaneseLanguage(language)) {
    const createdDate = new Date(createdAtIso).toLocaleDateString('ja-JP');
    return `作成日: ${createdDate}   |   全 ${stepCount} ステップ   |   言語: ${language}   |   トーン: ${TONE_LABELS_JA[tone]}`;
  }
  const createdDate = new Date(createdAtIso).toLocaleDateString('en-US');
  return `Created: ${createdDate}   |   ${stepCount} Steps   |   Language: ${language}   |   Tone: ${TONE_LABELS_EN[tone]}`;
}
