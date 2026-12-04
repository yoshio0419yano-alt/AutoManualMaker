import React, { useRef, useState } from 'react';
import {
  Clapperboard,
  Eye,
  EyeOff,
  FileVideo,
  KeyRound,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  Cpu,
  LogOut,
  User,
} from 'lucide-react';
import type {
  GeminiModelOption,
  GenerationProgressState,
  SlideGranularity,
} from '../types';
import { formatDuration, getVideoDuration } from '../utils/videoCapture';
import { useElapsedSeconds } from '../utils/useElapsedSeconds';

interface SetupScreenProps {
  currentUser: string;
  onLogout: () => Promise<void>;
  apiKey: string;
  onApiKeyChange: (key: string) => void;
  saveApiKeyLocally: boolean;
  onToggleSaveApiKey: (save: boolean) => void;
  models: GeminiModelOption[];
  selectedModel: string;
  onSelectModel: (model: string) => void;
  onFetchModels: () => Promise<void>;
  isFetchingModels: boolean;
  modelsStatusMessage: string | null;
  granularity: SlideGranularity;
  onSelectGranularity: (g: SlideGranularity) => void;
  videoFile: File | null;
  videoUrl: string | null;
  videoDuration: number;
  onVideoSelected: (file: File, duration: number) => void;
  onGenerate: () => Promise<void>;
  isGenerating: boolean;
  generationProgress: GenerationProgressState | null;
  errorMessage: string | null;
}

const GENERATION_STEPS: Array<{
  key: string;
  label: string;
  stages: GenerationProgressState['stage'][];
}> = [
  { key: 'upload', label: '動画送信', stages: ['uploading_local', 'uploading_gemini'] },
  { key: 'prepare', label: 'AI準備', stages: ['processing'] },
  { key: 'analyze', label: '内容解析', stages: ['analyzing'] },
  { key: 'capture', label: '画像抽出', stages: ['capturing'] },
];

const GRANULARITY_OPTIONS: Array<{
  value: SlideGranularity;
  label: string;
  badge: string;
  description: string;
}> = [
  {
    value: 'rough',
    label: '大まか',
    badge: '3〜5枚目安',
    description: '全体の流れと主要ポイントだけを短く要約',
  },
  {
    value: 'standard',
    label: '標準',
    badge: '6〜10枚目安',
    description: '過不足なく操作手順を追える実用バランス',
  },
  {
    value: 'detailed',
    label: '詳細',
    badge: '11〜20枚目安',
    description: '細かいクリックや入力項目まで丁寧に網羅',
  },
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const SetupScreen: React.FC<SetupScreenProps> = ({
  currentUser,
  onLogout,
  apiKey,
  onApiKeyChange,
  saveApiKeyLocally,
  onToggleSaveApiKey,
  models,
  selectedModel,
  onSelectModel,
  onFetchModels,
  isFetchingModels,
  modelsStatusMessage,
  granularity,
  onSelectGranularity,
  videoFile,
  videoUrl,
  videoDuration,
  onVideoSelected,
  onGenerate,
  isGenerating,
  generationProgress,
  errorMessage,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [customModelMode, setCustomModelMode] = useState(false);
  const elapsedSeconds = useElapsedSeconds(generationProgress?.startedAt);
  const activeStepIndex = generationProgress
    ? Math.max(
        0,
        GENERATION_STEPS.findIndex((s) => s.stages.includes(generationProgress.stage))
      )
    : 0;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('video/') && !/\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(file.name)) {
      return;
    }
    const duration = await getVideoDuration(file);
    onVideoSelected(file, duration);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    await handleFile(file);
  };

  const canGenerate = Boolean(apiKey.trim() && selectedModel.trim() && videoFile && !isGenerating);

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-gradient-to-br from-slate-50 via-white to-indigo-50/40 text-slate-900">
      {/* Subtle bright ambient accents */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-32 -top-32 h-[420px] w-[420px] rounded-full bg-indigo-200/35 blur-[110px]" />
        <div className="absolute -right-24 top-1/4 h-[380px] w-[380px] rounded-full bg-cyan-200/30 blur-[110px]" />
      </div>

      {/* Header */}
      <header className="relative z-10 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-500 shadow-md shadow-indigo-500/20">
              <Clapperboard className="h-4 w-4 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900">AutoManual Studio</h1>
                <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-700">
                  AI Powered
                </span>
              </div>
              <p className="text-[11px] text-slate-500">動画をドロップするだけで、図解入りマニュアル＆PowerPointを自動生成</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 md:flex">
              <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.6)]" />
              Gemini Multimodal API
            </div>

            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
              <User className="h-3.5 w-3.5 text-indigo-600" />
              <span>{currentUser}</span>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5 text-slate-500" />
              ログアウト
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto max-w-6xl px-5 py-5">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Video Upload & Preview (7 cols) */}
          <div className="flex flex-col gap-4 lg:col-span-7">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xl shadow-slate-200/60">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                    <FileVideo className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">1. 動画ファイルをアップロード</h2>
                    <p className="text-[11px] text-slate-500">操作録画や説明動画をドラッグ＆ドロップ</p>
                  </div>
                </div>
                {videoFile && (
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
                  >
                    動画を変更
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />

              {!videoFile || !videoUrl ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                  }}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`group relative flex min-h-[270px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-all duration-200 ${
                    isDragging
                      ? 'border-indigo-500 bg-indigo-50/70 shadow-[inset_0_0_30px_rgba(99,102,241,0.08)]'
                      : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/30'
                  }`}
                >
                  <div
                    className={`mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border shadow-sm transition-transform duration-200 group-hover:scale-105 ${
                      isDragging
                        ? 'border-indigo-300 bg-indigo-100 text-indigo-600'
                        : 'border-slate-200 bg-white text-indigo-600'
                    }`}
                  >
                    <UploadCloud className="h-7 w-7" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    ここに動画をドラッグ＆ドロップ
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    または{' '}
                    <span className="font-semibold text-indigo-600 underline decoration-indigo-300 underline-offset-4">
                      ファイルを選択
                    </span>
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[11px] font-medium text-slate-500">
                    <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 shadow-2xs">MP4</span>
                    <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 shadow-2xs">MOV</span>
                    <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 shadow-2xs">WebM</span>
                    <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 shadow-2xs">最大 2GB</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 shadow-sm">
                    <video
                      src={videoUrl}
                      controls
                      className="aspect-video max-h-[340px] w-full object-contain"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2 truncate">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span className="truncate font-medium text-slate-800">{videoFile.name}</span>
                    </div>
                    <div className="flex items-center gap-3 text-slate-500">
                      <span>サイズ: {formatFileSize(videoFile.size)}</span>
                      {videoDuration > 0 && (
                        <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono font-medium text-slate-700">
                          {formatDuration(videoDuration)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Highlights bar */}
            <div className="grid grid-cols-3 gap-3">
              {[
                { title: 'スクリーンショット自動抽出', desc: '手順ごとのベストフレームを自動で切り出し' },
                { title: 'トーン・箇条書き・翻訳', desc: 'プレビュー画面でワンクリック編集' },
                { title: 'PowerPoint 出力', desc: '整った16:9の .pptx をそのまま書き出し' },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-xl border border-slate-200/80 bg-white/90 p-3 shadow-sm shadow-slate-200/40"
                >
                  <p className="text-xs font-semibold text-slate-800">{item.title}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Settings & Generate (5 cols) */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xl shadow-slate-200/60">
              {/* API Key Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <KeyRound className="h-4 w-4 text-indigo-600" />
                    2. Gemini API キー
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-500 hover:text-slate-800">
                    <input
                      type="checkbox"
                      checked={saveApiKeyLocally}
                      onChange={(e) => onToggleSaveApiKey(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    ブラウザに保存
                  </label>
                </div>

                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => onApiKeyChange(e.target.value)}
                    placeholder="AIzaSy..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-3.5 pr-10 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    aria-label={showKey ? 'APIキーを隠す' : 'APIキーを表示'}
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="my-3.5 border-t border-slate-100" />

              {/* Model Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Cpu className="h-4 w-4 text-cyan-600" />
                    3. 使用モデル
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCustomModelMode((prev) => !prev)}
                      className="text-[11px] text-slate-500 underline decoration-slate-300 underline-offset-2 hover:text-slate-800"
                    >
                      {customModelMode ? 'リストから選択' : 'モデルIDを手入力'}
                    </button>
                    <button
                      type="button"
                      onClick={onFetchModels}
                      disabled={!apiKey.trim() || isFetchingModels}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
                    >
                      <RefreshCw className={`h-3 w-3 ${isFetchingModels ? 'animate-spin' : ''}`} />
                      一覧取得
                    </button>
                  </div>
                </div>

                {customModelMode ? (
                  <input
                    type="text"
                    value={selectedModel}
                    onChange={(e) => onSelectModel(e.target.value)}
                    placeholder="例: gemini-2.5-flash"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-cyan-500 focus:bg-white focus:ring-2 focus:ring-cyan-500/15"
                  />
                ) : (
                  <select
                    value={selectedModel}
                    onChange={(e) => onSelectModel(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 outline-none transition focus:border-cyan-500 focus:bg-white focus:ring-2 focus:ring-cyan-500/15"
                  >
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName} ({m.id})
                      </option>
                    ))}
                  </select>
                )}

                {modelsStatusMessage && (
                  <p className="text-[11px] font-medium text-cyan-700">{modelsStatusMessage}</p>
                )}
              </div>

              <div className="my-3.5 border-t border-slate-100" />

              {/* Slide Granularity Section */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Layers className="h-4 w-4 text-violet-600" />
                  4. スライド枚数（詳細度）
                </label>

                <div className="grid grid-cols-3 gap-2">
                  {GRANULARITY_OPTIONS.map((opt) => {
                    const active = granularity === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onSelectGranularity(opt.value)}
                        className={`flex flex-col justify-between rounded-xl border p-2.5 text-left transition-all ${
                          active
                            ? 'border-indigo-500 bg-indigo-50/70 shadow-sm shadow-indigo-500/10'
                            : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold text-slate-900">{opt.label}</span>
                            <div
                              className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 transition ${
                                active ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300 bg-white'
                              }`}
                            />
                          </div>
                          <span
                            className={`mt-1 inline-block rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                              active
                                ? 'bg-indigo-100 text-indigo-700'
                                : 'bg-slate-200/80 text-slate-600'
                            }`}
                          >
                            {opt.badge}
                          </span>
                          <p className="mt-1.5 text-[10px] leading-snug text-slate-500">{opt.description}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Error banner */}
              {errorMessage && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Generation Progress or CTA */}
              {isGenerating && generationProgress ? (
                <div className="mt-4 rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/90 via-white to-cyan-50/60 p-3.5 shadow-sm">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-600" />
                      <span className="text-xs font-bold text-slate-900">
                        マニュアルを自動作成中
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 shadow-2xs ring-1 ring-slate-200/80">
                        経過 {formatDuration(elapsedSeconds)}
                      </span>
                      <span className="font-mono text-sm font-bold text-indigo-600">
                        {Math.round(generationProgress.percent)}%
                      </span>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/90">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-600 via-violet-500 to-cyan-500 transition-all duration-300 ease-out"
                      style={{ width: `${Math.min(100, Math.max(4, generationProgress.percent))}%` }}
                    />
                  </div>

                  {/* 4-stage milestone stepper */}
                  <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                    {GENERATION_STEPS.map((step, idx) => {
                      const done = idx < activeStepIndex;
                      const current = idx === activeStepIndex;
                      return (
                        <div
                          key={step.key}
                          className={`rounded-lg border px-1.5 py-1 text-center transition ${
                            done
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : current
                                ? 'border-indigo-300 bg-indigo-50 text-indigo-700 shadow-2xs'
                                : 'border-slate-200/70 bg-white/70 text-slate-400'
                          }`}
                        >
                          <div className="text-[10px] font-bold">
                            {done ? '✓' : `${idx + 1}.`} {step.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <p className="mt-2 text-[11px] font-medium text-slate-600">
                    {generationProgress.message}
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!canGenerate}
                  onClick={onGenerate}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition-all hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
                >
                  <Sparkles className="h-4 w-4" />
                  マニュアルを自動生成する
                </button>
              )}

              {!videoFile && (
                <p className="mt-2 text-center text-[11px] text-slate-400">
                  左側のエリアに動画をドロップすると生成を開始できます
                </p>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
