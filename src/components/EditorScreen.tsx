import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Download,
  FileText,
  Globe,
  List,
  Loader2,
  MessageSquareText,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Undo2,
  AlertTriangle,
  X,
  LogOut,
  User,
} from 'lucide-react';
import type {
  ManualDocument,
  ManualSlide,
  ToneStyle,
  TransformProgressState,
} from '../types';
import { captureSingleFrame, formatDuration } from '../utils/videoCapture';
import { formatCoverMetadata, getTipHeading } from '../utils/slideLabels';
import { useElapsedSeconds } from '../utils/useElapsedSeconds';

interface EditorScreenProps {
  currentUser: string;
  onLogout: () => Promise<void>;
  manual: ManualDocument;
  onUpdateManual: (updater: (prev: ManualDocument) => ManualDocument, recordHistory?: boolean) => void;
  canUndo: boolean;
  onUndo: () => void;
  videoUrl: string | null;
  isTransforming: boolean;
  transformProgress: TransformProgressState | null;
  transformStatus: string | null;
  transformError: string | null;
  onTransformTone: (tone: ToneStyle, scope: 'all' | 'single', slideId?: string) => Promise<void>;
  onConvertToBullets: (scope: 'all' | 'single', slideId?: string) => Promise<void>;
  onTranslate: (language: string, scope: 'all' | 'single', slideId?: string) => Promise<void>;
  onExportPptx: () => Promise<void>;
  isExporting: boolean;
  onResetAll: () => void;
}

const TONE_OPTIONS: Array<{ value: ToneStyle; label: string }> = [
  { value: 'business-formal', label: 'ビジネスフォーマル' },
  { value: 'business-casual', label: 'ビジネスカジュアル' },
  { value: 'friendly', label: 'フレンドリー' },
];

const LANGUAGE_PRESETS = [
  'English',
  '中文（簡体字）',
  '中文（繁体字）',
  '한국어',
  'Tiếng Việt',
  'Español',
  'Français',
  'Deutsch',
  '日本語',
];

export const EditorScreen: React.FC<EditorScreenProps> = ({
  currentUser,
  onLogout,
  manual,
  onUpdateManual,
  canUndo,
  onUndo,
  videoUrl,
  isTransforming,
  transformProgress,
  transformStatus,
  transformError,
  onTransformTone,
  onConvertToBullets,
  onTranslate,
  onExportPptx,
  isExporting,
  onResetAll,
}) => {
  const [selectedId, setSelectedId] = useState<string>(
    manual.slides[0]?.id ?? 'cover'
  );
  const transformElapsed = useElapsedSeconds(transformProgress?.startedAt);
  const [aiScope, setAiScope] = useState<'all' | 'single'>('all');
  const [targetLanguage, setTargetLanguage] = useState<string>('English');
  const [customLanguage, setCustomLanguage] = useState<string>('');
  const [useCustomLanguage, setUseCustomLanguage] = useState<boolean>(false);
  const [showResetConfirm, setShowResetConfirm] = useState<boolean>(false);
  const [isCapturingFrame, setIsCapturingFrame] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement>(null);

  const selectedSlideIndex = manual.slides.findIndex((s) => s.id === selectedId);
  const selectedSlide: ManualSlide | undefined =
    selectedId === 'cover' ? undefined : manual.slides[selectedSlideIndex];

  const isCoverSelected = selectedId === 'cover' || !selectedSlide;
  const effectiveScope: 'all' | 'single' = isCoverSelected ? 'all' : aiScope;

  const tipHeading = getTipHeading(manual.language);
  const coverMeta = formatCoverMetadata(
    manual.createdAt,
    manual.slides.length,
    manual.language,
    manual.tone
  );

  const handleSlideFieldChange = <K extends keyof ManualSlide>(
    slideId: string,
    key: K,
    value: ManualSlide[K]
  ) => {
    onUpdateManual(
      (prev) => ({
        ...prev,
        slides: prev.slides.map((s) => (s.id === slideId ? { ...s, [key]: value } : s)),
      }),
      false
    );
  };

  const handleMoveSlide = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= manual.slides.length) return;
    onUpdateManual((prev) => {
      const next = [...prev.slides];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return {
        ...prev,
        slides: next.map((s, i) => ({ ...s, stepNumber: i + 1 })),
      };
    });
  };

  const handleDeleteSlide = (index: number) => {
    if (manual.slides.length <= 1) return;
    const deletedId = manual.slides[index].id;
    onUpdateManual((prev) => {
      const next = prev.slides.filter((s) => s.id !== deletedId);
      return {
        ...prev,
        slides: next.map((s, i) => ({ ...s, stepNumber: i + 1 })),
      };
    });
    if (selectedId === deletedId) {
      const fallback = manual.slides[index + 1] ?? manual.slides[index - 1];
      setSelectedId(fallback ? fallback.id : 'cover');
    }
  };

  const handleAddSlide = () => {
    const newId = `slide-${Date.now()}`;
    const newSlide: ManualSlide = {
      id: newId,
      stepNumber: manual.slides.length + 1,
      title: `新しいステップ ${manual.slides.length + 1}`,
      timestampSeconds: 0,
      timestampLabel: '00:00',
      body: 'ここに操作手順の説明を入力してください。',
      bullets: ['手順のポイントを入力'],
      isBulletMode: false,
      tip: '',
      screenshotDataUrl: undefined,
    };
    onUpdateManual((prev) => ({
      ...prev,
      slides: [...prev.slides, newSlide],
    }));
    setSelectedId(newId);
  };

  const handleRecaptureFromVideo = async () => {
    if (!videoUrl || !videoRef.current || !selectedSlide) return;
    const currentSec = Number(videoRef.current.currentTime.toFixed(1));
    setIsCapturingFrame(true);
    try {
      const frame = await captureSingleFrame(videoUrl, currentSec);
      if (frame) {
        onUpdateManual((prev) => ({
          ...prev,
          slides: prev.slides.map((s) =>
            s.id === selectedSlide.id
              ? {
                  ...s,
                  timestampSeconds: currentSec,
                  timestampLabel: formatDuration(currentSec),
                  screenshotDataUrl: frame,
                }
              : s
          ),
        }));
      }
    } finally {
      setIsCapturingFrame(false);
    }
  };

  const handleJumpVideoToSlide = (seconds: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = seconds;
    }
  };

  const goPrev = () => {
    if (isCoverSelected) return;
    if (selectedSlideIndex === 0) {
      setSelectedId('cover');
    } else if (selectedSlideIndex > 0) {
      setSelectedId(manual.slides[selectedSlideIndex - 1].id);
    }
  };

  const goNext = () => {
    if (isCoverSelected) {
      if (manual.slides[0]) setSelectedId(manual.slides[0].id);
      return;
    }
    if (selectedSlideIndex < manual.slides.length - 1) {
      setSelectedId(manual.slides[selectedSlideIndex + 1].id);
    }
  };

  const resolvedLanguage = useCustomLanguage ? customLanguage.trim() : targetLanguage;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50 text-slate-900">
      {/* Top Studio Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-500 shadow-sm shadow-indigo-500/20">
            <Clapperboard className="h-4 w-4 text-white" />
          </div>
          <div className="min-w-0">
            <h1 className="max-w-[240px] truncate text-sm font-bold text-slate-900 sm:max-w-[340px]">
              {manual.title}
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <span>{manual.slides.length} ステップ</span>
              <span>•</span>
              <span>{manual.language}</span>
              <span>•</span>
              <span className="font-medium text-indigo-600">
                {TONE_OPTIONS.find((t) => t.value === manual.tone)?.label}
              </span>
            </div>
          </div>
        </div>

        {/* Right Global Actions */}
        <div className="flex items-center gap-2">
          {canUndo && (
            <button
              type="button"
              onClick={onUndo}
              disabled={isTransforming}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
              title="直前のAI変換・操作を元に戻す"
            >
              <Undo2 className="h-3.5 w-3.5" />
              元に戻す
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowResetConfirm(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:border-rose-300 hover:bg-rose-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            最初からやり直す
          </button>

          <button
            type="button"
            onClick={onExportPptx}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
          >
            {isExporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            PowerPoint出力 (.pptx)
          </button>

          <div className="hidden h-5 w-px bg-slate-200 sm:block" />

          <div className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 sm:flex">
            <User className="h-3.5 w-3.5 text-indigo-600" />
            <span>{currentUser}</span>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5 text-slate-500" />
            ログアウト
          </button>
        </div>
      </header>

      {/* AI Transformation Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/90 px-4 py-2 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-600">
            <Sparkles className="h-3.5 w-3.5" />
            <span>AI編集</span>
          </div>

          {/* Scope toggle */}
          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setAiScope('all')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                effectiveScope === 'all'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              全スライド
            </button>
            <button
              type="button"
              disabled={isCoverSelected}
              onClick={() => setAiScope('single')}
              className={`rounded-md px-2.5 py-1 font-medium transition disabled:opacity-35 ${
                effectiveScope === 'single'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              選択中のみ
            </button>
          </div>

          <div className="h-5 w-px bg-slate-200" />

          {/* Tone selector */}
          <div className="flex items-center gap-1.5">
            <MessageSquareText className="h-3.5 w-3.5 text-slate-400" />
            <span className="text-[11px] font-medium text-slate-500">文体:</span>
            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5">
              {TONE_OPTIONS.map((opt) => {
                const active = manual.tone === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={isTransforming}
                    onClick={() => onTransformTone(opt.value, effectiveScope, selectedSlide?.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-50 ${
                      active
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-5 w-px bg-slate-200" />

          {/* Bullet points conversion */}
          <button
            type="button"
            disabled={isTransforming}
            onClick={() => onConvertToBullets(effectiveScope, selectedSlide?.id)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-200 bg-cyan-50 px-3 py-1.5 text-[11px] font-semibold text-cyan-800 transition hover:bg-cyan-100 disabled:opacity-50"
          >
            <List className="h-3.5 w-3.5" />
            箇条書きに変更
          </button>

          <div className="h-5 w-px bg-slate-200" />

          {/* Translation controls */}
          <div className="flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-slate-400" />
            {useCustomLanguage ? (
              <input
                type="text"
                value={customLanguage}
                onChange={(e) => setCustomLanguage(e.target.value)}
                placeholder="言語名 (例: タイ語)"
                className="w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-900 outline-none focus:border-indigo-500"
              />
            ) : (
              <select
                value={targetLanguage}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setUseCustomLanguage(true);
                  } else {
                    setTargetLanguage(e.target.value);
                  }
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-700 outline-none focus:border-indigo-500"
              >
                {LANGUAGE_PRESETS.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
                <option value="__custom__">その他の言語を入力...</option>
              </select>
            )}
            {useCustomLanguage && (
              <button
                type="button"
                onClick={() => setUseCustomLanguage(false)}
                className="text-[11px] text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              disabled={isTransforming || !resolvedLanguage}
              onClick={() => onTranslate(resolvedLanguage, effectiveScope, selectedSlide?.id)}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-40"
            >
              翻訳
            </button>
          </div>
        </div>

        {/* Status feedback */}
        {(isTransforming || transformStatus || transformError) && (
          <div className="flex items-center gap-2 text-xs font-medium">
            {isTransforming && (
              <span className="inline-flex items-center gap-1.5 text-indigo-600">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {transformStatus || 'AI変換中...'}
              </span>
            )}
            {!isTransforming && transformError && (
              <span className="text-rose-600">{transformError}</span>
            )}
            {!isTransforming && !transformError && transformStatus && (
              <span className="text-emerald-600">{transformStatus}</span>
            )}
          </div>
        )}
      </div>

      {/* Slim top progress indicator bar during AI transformations */}
      {isTransforming && transformProgress && (
        <div className="h-1 w-full shrink-0 overflow-hidden bg-slate-200">
          <div
            className="h-full bg-gradient-to-r from-indigo-600 via-violet-500 to-cyan-500 transition-all duration-300 ease-out"
            style={{ width: `${Math.min(100, Math.max(5, transformProgress.percent))}%` }}
          />
        </div>
      )}

      {/* 3-Pane Studio Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Sidebar: Slide Navigator */}
        <aside className="flex w-52 shrink-0 flex-col border-r border-slate-200 bg-white xl:w-60">
          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              スライド構成
            </span>
            <button
              type="button"
              onClick={handleAddSlide}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
            >
              <Plus className="h-3 w-3" />
              追加
            </button>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {/* Cover slide item */}
            <button
              type="button"
              onClick={() => setSelectedId('cover')}
              className={`w-full rounded-xl border p-2.5 text-left transition ${
                isCoverSelected
                  ? 'border-indigo-500 bg-indigo-50/70 shadow-2xs'
                  : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                  COVER
                </span>
                <span className="text-[10px] text-slate-500">表紙</span>
              </div>
              <p className="mt-1.5 line-clamp-2 text-xs font-semibold text-slate-900">
                {manual.title}
              </p>
            </button>

            {/* Step slides */}
            {manual.slides.map((slide, idx) => {
              const active = selectedId === slide.id;
              return (
                <div
                  key={slide.id}
                  onClick={() => setSelectedId(slide.id)}
                  className={`group cursor-pointer rounded-xl border p-2.5 transition ${
                    active
                      ? 'border-indigo-500 bg-indigo-50/70 shadow-2xs'
                      : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        STEP {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {slide.timestampLabel}
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveSlide(idx, -1)}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-800 disabled:opacity-25"
                        title="上へ移動"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === manual.slides.length - 1}
                        onClick={() => handleMoveSlide(idx, 1)}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-800 disabled:opacity-25"
                        title="下へ移動"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={manual.slides.length <= 1}
                        onClick={() => handleDeleteSlide(idx)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 disabled:opacity-25"
                        title="削除"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {slide.screenshotDataUrl && (
                    <div className="mb-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
                      <img
                        src={slide.screenshotDataUrl}
                        alt={slide.title}
                        className="aspect-video w-full object-cover"
                      />
                    </div>
                  )}

                  <p className="line-clamp-2 text-xs font-medium text-slate-800">
                    {slide.title}
                  </p>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Center Stage: 16:9 Slide Visual Preview */}
        <main className="relative flex flex-1 flex-col items-center overflow-y-auto bg-slate-100 p-4 lg:p-5">
          {/* Subtle light dot grid */}
          <div
            className="pointer-events-none absolute inset-0 opacity-60"
            style={{
              backgroundImage:
                'radial-gradient(rgba(148,163,184,0.35) 1px, transparent 1px)',
              backgroundSize: '22px 22px',
            }}
          />

          {/* Slide Canvas Wrapper (constrained so 16:9 slide always fits in viewport height) */}
          <div
            className="relative z-10 my-auto w-full max-w-4xl"
            style={{ maxWidth: 'min(56rem, calc((100vh - 195px) * 16 / 9))' }}
          >
            {isTransforming && transformProgress && (
              <div className="mb-4 rounded-2xl border border-indigo-200 bg-white/95 p-4 shadow-lg shadow-indigo-500/10 backdrop-blur">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-600" />
                    <span className="text-sm font-bold text-slate-900">
                      {transformProgress.actionLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                      経過 {formatDuration(transformElapsed)}
                    </span>
                    <span className="font-mono text-sm font-bold text-indigo-600">
                      {Math.round(transformProgress.percent)}%
                    </span>
                  </div>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-600 via-violet-500 to-cyan-500 transition-all duration-300 ease-out"
                    style={{
                      width: `${Math.min(100, Math.max(5, transformProgress.percent))}%`,
                    }}
                  />
                </div>
                <p className="mt-2 text-xs text-slate-500">{transformProgress.detailLabel}</p>
              </div>
            )}

            <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
              <span className="font-medium">
                {isCoverSelected
                  ? `表紙スライド (1 / ${manual.slides.length + 1})`
                  : `スライド ${selectedSlideIndex + 2} / ${manual.slides.length + 1}`}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isCoverSelected}
                  onClick={goPrev}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-35"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  前へ
                </button>
                <button
                  type="button"
                  disabled={!isCoverSelected && selectedSlideIndex >= manual.slides.length - 1}
                  onClick={goNext}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-35"
                >
                  次へ
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Authentic 16:9 Slide Frame (Bright White Executive Theme) */}
            {isCoverSelected ? (
              <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-300/60 sm:p-9">
                <div className="absolute left-0 right-0 top-0 flex h-1.5">
                  <div className="w-2/3 bg-indigo-600" />
                  <div className="w-1/3 bg-cyan-500" />
                </div>

                <div className="flex h-full min-h-0 flex-col justify-between">
                  <div>
                    <span className="inline-block rounded-full border border-indigo-200 bg-indigo-50 px-3 py-0.5 text-[10px] font-bold tracking-widest text-indigo-700">
                      VIDEO OPERATION MANUAL
                    </span>
                    <h2 className="mt-3 text-xl font-bold leading-tight text-slate-900 sm:text-3xl">
                      {manual.title}
                    </h2>
                    <p className="mt-2 text-xs text-slate-600 sm:text-base">
                      {manual.subtitle}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-[10px] font-bold tracking-wider text-indigo-600">
                      OVERVIEW
                    </p>
                    <p className="mt-1.5 line-clamp-4 text-xs leading-relaxed text-slate-700 sm:text-sm">
                      {manual.summary}
                    </p>
                  </div>

                  <div className="text-[11px] text-slate-500">{coverMeta}</div>
                </div>
              </div>
            ) : (
              <div className="relative flex aspect-video w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xl shadow-slate-300/60">
                <div className="h-1.5 w-full shrink-0 bg-indigo-600" />

                <div className="flex min-h-0 flex-1 flex-col justify-between p-5 sm:p-6">
                  {/* Slide Header (No video timestamp on the slide itself) */}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                        STEP {String(selectedSlideIndex + 1).padStart(2, '0')}
                      </span>
                    </div>
                    <h2 className="mt-2 border-b border-slate-200 pb-2 text-base font-bold text-slate-900 sm:text-xl">
                      {selectedSlide.title}
                    </h2>
                  </div>

                  {/* Slide Body Grid */}
                  <div className="my-2.5 grid min-h-0 flex-1 grid-cols-12 gap-4">
                    {/* Left Screenshot */}
                    <div className="col-span-7 flex min-h-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-900 p-1.5">
                      {selectedSlide.screenshotDataUrl ? (
                        <img
                          src={selectedSlide.screenshotDataUrl}
                          alt={selectedSlide.title}
                          className="max-h-full max-w-full rounded-lg object-contain"
                        />
                      ) : (
                        <span className="text-xs text-slate-400">
                          右のパネルから動画フレームをキャプチャできます
                        </span>
                      )}
                    </div>

                    {/* Right Text & Tip */}
                    <div className="col-span-5 flex min-h-0 flex-col gap-2.5">
                      <div className="flex-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                        {selectedSlide.isBulletMode && selectedSlide.bullets.length > 0 ? (
                          <ul className="space-y-1.5 text-xs leading-relaxed text-slate-800">
                            {selectedSlide.bullets.map((bullet, bIdx) => (
                              <li key={bIdx} className="flex items-start gap-2">
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600" />
                                <span>{bullet}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-800">
                            {selectedSlide.body}
                          </p>
                        )}
                      </div>

                      {selectedSlide.tip.trim() && (
                        <div className="shrink-0 rounded-xl border border-indigo-200 bg-indigo-50 p-2.5">
                          <p className="text-[10px] font-bold tracking-wider text-indigo-700">
                            {tipHeading}
                          </p>
                          <p className="mt-0.5 text-[11px] leading-snug text-indigo-950">
                            {selectedSlide.tip}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Slide Footer */}
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span className="truncate">{manual.title}</span>
                    <span>
                      {selectedSlideIndex + 2} / {manual.slides.length + 1}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>

        {/* Right Inspector Panel */}
        <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-slate-200 bg-white p-4 xl:w-80">
          {isCoverSelected ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600">
                <FileText className="h-4 w-4" />
                表紙の編集
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  マニュアルタイトル
                </label>
                <input
                  type="text"
                  value={manual.title}
                  onChange={(e) =>
                    onUpdateManual((prev) => ({ ...prev, title: e.target.value }), false)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  サブタイトル
                </label>
                <input
                  type="text"
                  value={manual.subtitle}
                  onChange={(e) =>
                    onUpdateManual((prev) => ({ ...prev, subtitle: e.target.value }), false)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  全体の概要
                </label>
                <textarea
                  rows={5}
                  value={manual.summary}
                  onChange={(e) =>
                    onUpdateManual((prev) => ({ ...prev, summary: e.target.value }), false)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm leading-relaxed text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                  STEP {String(selectedSlideIndex + 1).padStart(2, '0')} の編集
                </span>
                <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      handleSlideFieldChange(selectedSlide.id, 'isBulletMode', false)
                    }
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      !selectedSlide.isBulletMode
                        ? 'bg-white text-indigo-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    文章
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleSlideFieldChange(selectedSlide.id, 'isBulletMode', true)
                    }
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      selectedSlide.isBulletMode
                        ? 'bg-white text-cyan-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    箇条書き
                  </button>
                </div>
              </div>

              {/* Title */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  見出し
                </label>
                <input
                  type="text"
                  value={selectedSlide.title}
                  onChange={(e) =>
                    handleSlideFieldChange(selectedSlide.id, 'title', e.target.value)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              {/* Body or Bullets Editor */}
              {!selectedSlide.isBulletMode ? (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    説明文
                  </label>
                  <textarea
                    rows={4}
                    value={selectedSlide.body}
                    onChange={(e) =>
                      handleSlideFieldChange(selectedSlide.id, 'body', e.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm leading-relaxed text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700">
                      箇条書き項目
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        handleSlideFieldChange(selectedSlide.id, 'bullets', [
                          ...selectedSlide.bullets,
                          '新しい項目',
                        ])
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-700 hover:text-cyan-800"
                    >
                      <Plus className="h-3 w-3" />
                      項目を追加
                    </button>
                  </div>

                  {selectedSlide.bullets.map((bullet, idx) => (
                    <div key={idx} className="flex items-start gap-1.5">
                      <input
                        type="text"
                        value={bullet}
                        onChange={(e) => {
                          const updated = [...selectedSlide.bullets];
                          updated[idx] = e.target.value;
                          handleSlideFieldChange(selectedSlide.id, 'bullets', updated);
                        }}
                        className="flex-1 rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-cyan-500 focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const updated = selectedSlide.bullets.filter((_, i) => i !== idx);
                          handleSlideFieldChange(selectedSlide.id, 'bullets', updated);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Tip */}
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  {tipHeading}（任意）
                </label>
                <textarea
                  rows={2}
                  value={selectedSlide.tip}
                  onChange={(e) =>
                    handleSlideFieldChange(selectedSlide.id, 'tip', e.target.value)
                  }
                  placeholder="注意点やコツがあれば入力..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs leading-relaxed text-slate-900 placeholder-slate-400 outline-none focus:border-indigo-500 focus:bg-white"
                />
              </div>

              {/* Video Frame Recapture */}
              {videoUrl && (
                <div className="space-y-2.5 border-t border-slate-100 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">
                      スライド画像の差し替え
                    </span>
                    <button
                      type="button"
                      onClick={() => handleJumpVideoToSlide(selectedSlide.timestampSeconds)}
                      className="font-mono text-[11px] font-medium text-indigo-600 underline decoration-indigo-300 hover:text-indigo-700"
                    >
                      該当位置 ({selectedSlide.timestampLabel}) へ移動
                    </button>
                  </div>

                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                    <video
                      ref={videoRef}
                      src={videoUrl}
                      controls
                      className="aspect-video max-h-40 w-full object-contain"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isCapturingFrame}
                    onClick={handleRecaptureFromVideo}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 disabled:opacity-50"
                  >
                    {isCapturingFrame ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5 text-indigo-600" />
                    )}
                    再生中の画面をスライド画像に設定
                  </button>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Confirmation Modal for "最初からやり直す" */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">最初からやり直しますか？</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                  現在プレビュー・編集中のマニュアル内容は破棄され、動画アップロード画面に戻ります。（APIキーやモデル設定は保持されます）
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowResetConfirm(false);
                  onResetAll();
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-500"
              >
                はい、最初からやり直す
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
