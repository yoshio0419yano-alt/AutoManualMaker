import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { LoginScreen } from './components/LoginScreen';
import { SetupScreen } from './components/SetupScreen';
import { EditorScreen } from './components/EditorScreen';
import type {
  GeminiModelOption,
  GenerationProgressState,
  ManualDocument,
  SlideGranularity,
  ToneStyle,
  TransformProgressState,
  TransformRequest,
} from './types';
import { captureVideoFrames } from './utils/videoCapture';
import { exportManualToPptx } from './utils/exportPptx';

const API_KEY_STORAGE_KEY = 'automanual_gemini_api_key';

const DEFAULT_MODELS: GeminiModelOption[] = [
  { id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash（推奨・高速）' },
  { id: 'gemini-2.5-pro', displayName: 'Gemini 2.5 Pro（高精度）' },
  { id: 'gemini-2.5-flash-lite', displayName: 'Gemini 2.5 Flash Lite（軽量）' },
  { id: 'gemini-2.0-flash', displayName: 'Gemini 2.0 Flash' },
];

class UnauthorizedError extends Error {
  constructor(message = 'セッションが切れました。再度ログインしてください。') {
    super(message);
  }
}

function uploadVideoAndStreamManual(
  formData: FormData,
  onUploadPercent: (pct: number) => void,
  onProgressEvent: (stage: GenerationProgressState['stage'], pct: number, message: string) => void
): Promise<ManualDocument> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/manual/generate');
    xhr.withCredentials = true;

    let parsedLength = 0;
    let resolvedManual: ManualDocument | null = null;
    let streamError: string | null = null;

    const processChunk = (isFinal: boolean) => {
      const text = xhr.responseText;
      if (text.length <= parsedLength && !isFinal) return;

      const slice = text.slice(parsedLength);
      const lines = slice.split('\n');
      const remainder = isFinal ? '' : (lines.pop() ?? '');
      parsedLength = text.length - remainder.length;

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const event = JSON.parse(trimmed);
          if (event.type === 'progress') {
            const stage = (event.stage as GenerationProgressState['stage']) || 'processing';
            const pct = typeof event.progress === 'number' ? event.progress : 45;
            onProgressEvent(stage, pct, event.message || '処理中...');
          } else if (event.type === 'error') {
            streamError = event.error || 'マニュアル生成中にエラーが発生しました。';
          } else if (event.type === 'result') {
            resolvedManual = event.data as ManualDocument;
          }
        } catch {
          // Wait for remaining JSON line on next chunk
        }
      }
    };

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) {
        const pct = Math.min(20, Math.round((e.loaded / e.total) * 20));
        onUploadPercent(pct);
      }
    };

    xhr.onprogress = () => {
      processChunk(false);
    };

    xhr.onload = () => {
      if (xhr.status === 401) {
        reject(new UnauthorizedError());
        return;
      }
      processChunk(true);
      if (streamError) {
        reject(new Error(streamError));
        return;
      }
      if (xhr.status >= 400) {
        reject(new Error('サーバーとの通信に失敗しました。'));
        return;
      }
      if (!resolvedManual) {
        reject(new Error('マニュアルデータを取得できませんでした。'));
        return;
      }
      resolve(resolvedManual);
    };

    xhr.onerror = () => {
      reject(new Error('サーバーに接続できませんでした。サーバーが起動しているか確認してください。'));
    };

    xhr.send(formData);
  });
}

export function App() {
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [currentUser, setCurrentUser] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [saveApiKeyLocally, setSaveApiKeyLocally] = useState<boolean>(() => {
    return Boolean(localStorage.getItem(API_KEY_STORAGE_KEY));
  });
  const [apiKey, setApiKey] = useState<string>(() => {
    return localStorage.getItem(API_KEY_STORAGE_KEY) ?? '';
  });

  const [models, setModels] = useState<GeminiModelOption[]>(DEFAULT_MODELS);
  const [selectedModel, setSelectedModel] = useState<string>(DEFAULT_MODELS[0].id);
  const [isFetchingModels, setIsFetchingModels] = useState<boolean>(false);
  const [modelsStatusMessage, setModelsStatusMessage] = useState<string | null>(null);

  const [granularity, setGranularity] = useState<SlideGranularity>('standard');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState<number>(0);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationProgress, setGenerationProgress] = useState<GenerationProgressState | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);

  const [manual, setManual] = useState<ManualDocument | null>(null);
  const [history, setHistory] = useState<ManualDocument[]>([]);

  const [isTransforming, setIsTransforming] = useState<boolean>(false);
  const [transformProgress, setTransformProgress] = useState<TransformProgressState | null>(null);
  const [transformStatus, setTransformStatus] = useState<string | null>(null);
  const [transformError, setTransformError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Smooth asymptotic progress advancement during AI wait stages
  useEffect(() => {
    if (!isGenerating) return;
    const timer = window.setInterval(() => {
      setGenerationProgress((prev) => {
        if (!prev) return prev;
        let cap = prev.percent;
        let step = 0;
        if (prev.stage === 'uploading_gemini') {
          cap = 38;
          step = 1.2;
        } else if (prev.stage === 'processing') {
          cap = 63;
          step = 0.8;
        } else if (prev.stage === 'analyzing') {
          cap = 89;
          step = Math.max(0.4, (89 - prev.percent) * 0.08);
        }
        if (prev.percent >= cap) return prev;
        return {
          ...prev,
          percent: Math.min(cap, Number((prev.percent + step).toFixed(1))),
        };
      });
    }, 500);
    return () => window.clearInterval(timer);
  }, [isGenerating]);

  // Smooth asymptotic progress during AI transform (tone / bullets / translate)
  useEffect(() => {
    if (!isTransforming) return;
    const timer = window.setInterval(() => {
      setTransformProgress((prev) => {
        if (!prev || prev.percent >= 92) return prev;
        const step = Math.max(0.8, (92 - prev.percent) * 0.12);
        return {
          ...prev,
          percent: Math.min(92, Number((prev.percent + step).toFixed(1))),
        };
      });
    }, 350);
    return () => window.clearInterval(timer);
  }, [isTransforming]);

  // Check existing session on mount
  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/me', { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((json) => {
        if (!cancelled && json?.authenticated && json?.user?.userId) {
          setCurrentUser(json.user.userId);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAuthChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync API key to localStorage when enabled
  useEffect(() => {
    if (saveApiKeyLocally && apiKey.trim()) {
      localStorage.setItem(API_KEY_STORAGE_KEY, apiKey.trim());
    } else if (!saveApiKeyLocally) {
      localStorage.removeItem(API_KEY_STORAGE_KEY);
    }
  }, [apiKey, saveApiKeyLocally]);

  // Revoke object URL on change/unmount
  useEffect(() => {
    return () => {
      if (videoUrl) {
        URL.revokeObjectURL(videoUrl);
      }
    };
  }, [videoUrl]);

  const handleVideoSelected = (file: File, duration: number) => {
    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoUrl(nextUrl);
    setVideoDuration(duration);
    setGenerationError(null);
  };

  const handleFetchModels = async () => {
    if (!apiKey.trim()) return;
    setIsFetchingModels(true);
    setModelsStatusMessage(null);
    setGenerationError(null);

    try {
      const res = await fetch('/api/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ apiKey: apiKey.trim() }),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'モデル一覧の取得に失敗しました。');
      }
      const fetched: GeminiModelOption[] = json.models || [];
      if (fetched.length > 0) {
        setModels(fetched);
        if (!fetched.some((m) => m.id === selectedModel)) {
          setSelectedModel(fetched[0].id);
        }
        setModelsStatusMessage(`${fetched.length} 件の利用可能モデルを読み込みました。`);
      } else {
        setModelsStatusMessage('利用可能なモデルが見つかりませんでした。');
      }
    } catch (err) {
      setGenerationError(err instanceof Error ? err.message : 'モデル一覧の取得に失敗しました。');
    } finally {
      setIsFetchingModels(false);
    }
  };

  const handleGenerate = async () => {
    if (!videoFile || !apiKey.trim()) return;

    const startedAt = Date.now();
    setIsGenerating(true);
    setGenerationError(null);
    setGenerationProgress({
      stage: 'uploading_local',
      percent: 2,
      message: '動画ファイルを送信しています...',
      startedAt,
    });

    try {
      const formData = new FormData();
      formData.append('video', videoFile);
      formData.append('apiKey', apiKey.trim());
      formData.append('model', selectedModel.trim());
      formData.append('granularity', granularity);
      formData.append('durationSeconds', String(videoDuration));

      let generatedManual = await uploadVideoAndStreamManual(
        formData,
        (pct) => {
          setGenerationProgress((prev) =>
            prev && prev.stage === 'uploading_local'
              ? {
                  ...prev,
                  percent: Math.max(prev.percent, pct),
                  message: `動画ファイルを送信しています... (${Math.round((pct / 20) * 100)}%)`,
                }
              : prev
          );
        },
        (stage, pct, message) => {
          setGenerationProgress((prev) => ({
            stage,
            percent: Math.max(prev?.percent ?? 0, pct),
            message,
            startedAt: prev?.startedAt ?? startedAt,
          }));
        }
      );

      // Extract video frames for each slide in the browser
      if (videoUrl && generatedManual.slides.length > 0) {
        const totalFrames = generatedManual.slides.length;
        setGenerationProgress((prev) => ({
          stage: 'capturing',
          percent: 90,
          message: `動画からスクリーンショットを抽出中 (0 / ${totalFrames})...`,
          startedAt: prev?.startedAt ?? startedAt,
        }));

        const timestamps = generatedManual.slides.map((s) => s.timestampSeconds);
        const frames = await captureVideoFrames(videoUrl, timestamps, (doneCount, total) => {
          const pct = 90 + Math.round((doneCount / total) * 10);
          setGenerationProgress((prev) => ({
            stage: 'capturing',
            percent: pct,
            message: `動画からスクリーンショットを抽出中 (${doneCount} / ${total})...`,
            startedAt: prev?.startedAt ?? startedAt,
          }));
        });
        generatedManual = {
          ...generatedManual,
          slides: generatedManual.slides.map((s, idx) => ({
            ...s,
            screenshotDataUrl: frames[idx],
          })),
        };
      }

      setHistory([]);
      setManual(generatedManual);
      setTransformStatus(null);
      setTransformError(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleSessionExpired();
        return;
      }
      setGenerationError(
        err instanceof Error ? err.message : 'マニュアルの生成中にエラーが発生しました。'
      );
    } finally {
      setIsGenerating(false);
      setGenerationProgress(null);
    }
  };

  const handleUpdateManual = (
    updater: (prev: ManualDocument) => ManualDocument,
    recordHistory = true
  ) => {
    setManual((prev) => {
      if (!prev) return prev;
      if (recordHistory) {
        setHistory((h) => [...h.slice(-19), prev]);
      }
      return updater(prev);
    });
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setManual(previous);
    setTransformStatus('直前の状態に戻しました。');
    setTransformError(null);
  };

  const runTransform = async (
    action: TransformRequest['action'],
    options: {
      targetTone?: ToneStyle;
      targetLanguage?: string;
      scope: 'all' | 'single';
      slideId?: string;
      statusLabel: string;
      doneLabel: string;
    }
  ) => {
    if (!manual) return;

    const targetSlides =
      options.scope === 'single' && options.slideId
        ? manual.slides.filter((s) => s.id === options.slideId)
        : manual.slides;

    const scopeText =
      options.scope === 'all'
        ? `全 ${manual.slides.length} スライドを処理中（通常 5〜15秒程度）`
        : '選択中のスライドを処理中（通常 3〜8秒程度）';

    setIsTransforming(true);
    setTransformError(null);
    setTransformStatus(options.statusLabel);
    setTransformProgress({
      actionLabel: options.statusLabel,
      detailLabel: scopeText,
      percent: 12,
      startedAt: Date.now(),
    });

    try {
      const payload: TransformRequest = {
        apiKey: apiKey.trim(),
        model: selectedModel.trim(),
        action,
        targetTone: options.targetTone,
        targetLanguage: options.targetLanguage,
        scope: options.scope,
        manual: {
          title: manual.title,
          subtitle: manual.subtitle,
          summary: manual.summary,
          slides: targetSlides.map((s) => ({
            id: s.id,
            title: s.title,
            body: s.body,
            bullets: s.bullets,
            isBulletMode: s.isBulletMode,
            tip: s.tip,
          })),
        },
      };

      const res = await fetch('/api/manual/transform', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'AI変換に失敗しました。');
      }

      setTransformProgress((prev) =>
        prev ? { ...prev, percent: 98, detailLabel: 'プレビューへ反映しています...' } : prev
      );

      const transformed = json.result as {
        title: string;
        subtitle: string;
        summary: string;
        slides: Array<{
          id: string;
          title: string;
          body: string;
          bullets: string[];
          tip: string;
        }>;
      };

      const slideMap = new Map(transformed.slides.map((s) => [s.id, s]));

      handleUpdateManual((prev) => ({
        ...prev,
        title: options.scope === 'all' ? transformed.title || prev.title : prev.title,
        subtitle: options.scope === 'all' ? transformed.subtitle || prev.subtitle : prev.subtitle,
        summary: options.scope === 'all' ? transformed.summary || prev.summary : prev.summary,
        tone:
          action === 'tone' && options.targetTone && options.scope === 'all'
            ? options.targetTone
            : prev.tone,
        language:
          action === 'translate' && options.targetLanguage && options.scope === 'all'
            ? options.targetLanguage
            : prev.language,
        slides: prev.slides.map((slide) => {
          const updated = slideMap.get(slide.id);
          if (!updated) return slide;
          return {
            ...slide,
            title: updated.title || slide.title,
            body: updated.body ?? slide.body,
            bullets: Array.isArray(updated.bullets) ? updated.bullets : slide.bullets,
            tip: updated.tip ?? slide.tip,
            isBulletMode: action === 'bullets' ? true : slide.isBulletMode,
          };
        }),
      }));

      setTransformStatus(options.doneLabel);
    } catch (err) {
      setTransformError(err instanceof Error ? err.message : 'AI変換に失敗しました。');
      setTransformStatus(null);
    } finally {
      setIsTransforming(false);
      setTransformProgress(null);
    }
  };

  const handleTransformTone = async (
    tone: ToneStyle,
    scope: 'all' | 'single',
    slideId?: string
  ) => {
    const toneName =
      tone === 'business-formal'
        ? 'ビジネスフォーマル'
        : tone === 'business-casual'
          ? 'ビジネスカジュアル'
          : 'フレンドリー';
    await runTransform('tone', {
      targetTone: tone,
      scope,
      slideId,
      statusLabel: `文体を「${toneName}」に変換中...`,
      doneLabel: `文体を「${toneName}」に変更しました。`,
    });
  };

  const handleConvertToBullets = async (scope: 'all' | 'single', slideId?: string) => {
    await runTransform('bullets', {
      scope,
      slideId,
      statusLabel: '箇条書きに変換中...',
      doneLabel: '箇条書き形式に変換しました。',
    });
  };

  const handleTranslate = async (
    language: string,
    scope: 'all' | 'single',
    slideId?: string
  ) => {
    await runTransform('translate', {
      targetLanguage: language,
      scope,
      slideId,
      statusLabel: `「${language}」に翻訳中...`,
      doneLabel: `「${language}」に翻訳しました。`,
    });
  };

  const handleExportPptx = async () => {
    if (!manual) return;
    setIsExporting(true);
    try {
      await exportManualToPptx(manual);
      setTransformStatus('PowerPoint (.pptx) を出力しました。');
      setTransformError(null);
    } catch (err) {
      setTransformError(
        err instanceof Error ? err.message : 'PowerPoint の生成に失敗しました。'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleResetAll = () => {
    if (videoUrl) {
      URL.revokeObjectURL(videoUrl);
    }
    setManual(null);
    setHistory([]);
    setVideoFile(null);
    setVideoUrl(null);
    setVideoDuration(0);
    setGenerationError(null);
    setTransformStatus(null);
    setTransformError(null);
  };

  const handleSessionExpired = () => {
    handleResetAll();
    setAuthNotice('セッションが切れました。再度ログインしてください。');
    setCurrentUser(null);
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Clear local state regardless of network result
    }
    handleResetAll();
    setAuthNotice(null);
    setCurrentUser(null);
  };

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
        <div className="flex items-center gap-2.5 text-sm font-medium">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          認証状態を確認しています...
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginScreen
        initialNotice={authNotice}
        onLoginSuccess={(userId) => {
          setAuthNotice(null);
          setCurrentUser(userId);
        }}
      />
    );
  }

  if (manual) {
    return (
      <EditorScreen
        currentUser={currentUser}
        onLogout={handleLogout}
        manual={manual}
        onUpdateManual={handleUpdateManual}
        canUndo={history.length > 0}
        onUndo={handleUndo}
        videoUrl={videoUrl}
        isTransforming={isTransforming}
        transformProgress={transformProgress}
        transformStatus={transformStatus}
        transformError={transformError}
        onTransformTone={handleTransformTone}
        onConvertToBullets={handleConvertToBullets}
        onTranslate={handleTranslate}
        onExportPptx={handleExportPptx}
        isExporting={isExporting}
        onResetAll={handleResetAll}
      />
    );
  }

  return (
    <SetupScreen
      currentUser={currentUser}
      onLogout={handleLogout}
      apiKey={apiKey}
      onApiKeyChange={setApiKey}
      saveApiKeyLocally={saveApiKeyLocally}
      onToggleSaveApiKey={setSaveApiKeyLocally}
      models={models}
      selectedModel={selectedModel}
      onSelectModel={setSelectedModel}
      onFetchModels={handleFetchModels}
      isFetchingModels={isFetchingModels}
      modelsStatusMessage={modelsStatusMessage}
      granularity={granularity}
      onSelectGranularity={setGranularity}
      videoFile={videoFile}
      videoUrl={videoUrl}
      videoDuration={videoDuration}
      onVideoSelected={handleVideoSelected}
      onGenerate={handleGenerate}
      isGenerating={isGenerating}
      generationProgress={generationProgress}
      errorMessage={generationError}
    />
  );
}

export default App;
