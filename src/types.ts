export type SlideGranularity = 'rough' | 'standard' | 'detailed';

export type ToneStyle = 'business-formal' | 'business-casual' | 'friendly';

export interface ManualSlide {
  id: string;
  stepNumber: number;
  title: string;
  timestampSeconds: number;
  timestampLabel: string;
  body: string;
  bullets: string[];
  isBulletMode: boolean;
  tip: string;
  screenshotDataUrl?: string;
}

export interface ManualDocument {
  title: string;
  subtitle: string;
  summary: string;
  language: string;
  tone: ToneStyle;
  granularity: SlideGranularity;
  slides: ManualSlide[];
  createdAt: string;
}

export interface GeminiModelOption {
  id: string;
  displayName: string;
  description?: string;
}

export interface GenerationProgressState {
  stage: 'uploading_local' | 'uploading_gemini' | 'processing' | 'analyzing' | 'capturing';
  percent: number;
  message: string;
  startedAt: number;
}

export interface TransformProgressState {
  actionLabel: string;
  detailLabel: string;
  percent: number;
  startedAt: number;
}

export interface TransformRequest {
  apiKey: string;
  model: string;
  action: 'tone' | 'bullets' | 'translate';
  targetTone?: ToneStyle;
  targetLanguage?: string;
  scope: 'all' | 'single';
  manual: {
    title: string;
    subtitle: string;
    summary: string;
    slides: Array<{
      id: string;
      title: string;
      body: string;
      bullets: string[];
      isBulletMode: boolean;
      tip: string;
    }>;
  };
}
