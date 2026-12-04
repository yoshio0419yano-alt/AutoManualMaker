import express, { type Request, type Response } from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {
  GoogleGenAI,
  Type,
  createPartFromUri,
  createUserContent,
  type Schema,
} from '@google/genai';
import {
  clearSessionCookie,
  createSession,
  destroySession,
  getSession,
  requireAuth,
  setSessionCookie,
  verifyCredentials,
} from './auth';

const PORT = Number(process.env.PORT ?? 3001);
const UPLOAD_DIR = path.join(os.tmpdir(), 'automanual-maker-uploads');

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));

const upload = multer({
  dest: UPLOAD_DIR,
  limits: {
    fileSize: 2 * 1024 * 1024 * 1024, // 2GB (Gemini Files API limit)
  },
});

type SlideGranularity = 'rough' | 'standard' | 'detailed';
type ToneStyle = 'business-formal' | 'business-casual' | 'friendly';

interface GeneratedSlideRaw {
  title: string;
  timestampSeconds: number;
  body: string;
  bullets: string[];
  tip: string;
}

interface GeneratedManualRaw {
  title: string;
  subtitle: string;
  summary: string;
  slides: GeneratedSlideRaw[];
}

function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getGranularityInstruction(granularity: SlideGranularity): string {
  switch (granularity) {
    case 'rough':
      return 'スライド枚数は「大まか（目安 3〜5枚）」にしてください。動画全体の要点を絞り、主要なフェーズや大きな手順単位で簡潔にまとめてください。';
    case 'detailed':
      return 'スライド枚数は「詳細（目安 11〜20枚、動画の長さに応じて過不足なく）」にしてください。細かい画面操作・クリック箇所・入力項目・確認ポイントまで丁寧にステップを分割してください。';
    case 'standard':
    default:
      return 'スライド枚数は「標準（目安 6〜10枚）」にしてください。手順の流れが過不足なく追える、実用的なバランスでステップを構成してください。';
  }
}

function getToneInstruction(tone: ToneStyle): string {
  switch (tone) {
    case 'business-formal':
      return '「ビジネスフォーマル」：社内外の公式マニュアルにふさわしい、礼儀正しく端正な敬体（「〜してください」「〜を行います」「〜にご留意ください」）で統一してください。';
    case 'business-casual':
      return '「ビジネスカジュアル」：チーム内共有に適した、簡潔で親しみやすくもプロフェッショナルなです・ます調（「〜します」「〜しましょう」「〜がポイントです」）で統一してください。';
    case 'friendly':
      return '「フレンドリー」：初心者にも安心感を与える、明るく丁寧で親しみやすいトーン（「〜してみましょう」「〜するとスムーズです」「ここがコツです」）で統一してください。';
  }
}

function formatGeminiError(err: unknown): string {
  if (err instanceof Error) {
    const msg = err.message;
    if (msg.includes('API_KEY_INVALID') || msg.includes('API key not valid') || msg.includes('401')) {
      return 'Gemini APIキーが無効です。正しいAPIキーを入力してください。';
    }
    if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota')) {
      return 'APIの利用上限（クォータ）に達しました。しばらく待つか別のモデルをお試しください。';
    }
    if (msg.includes('404') || msg.includes('not found')) {
      return '指定されたモデルが見つからないか、このAPIキーでは利用できません。別のモデルを選択してください。';
    }
    return msg;
  }
  return 'Gemini APIの処理中に予期しないエラーが発生しました。';
}

const manualGenerationSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'マニュアル全体のタイトル' },
    subtitle: { type: Type.STRING, description: 'マニュアルの目的を示す簡潔なサブタイトル' },
    summary: { type: Type.STRING, description: '動画全体の概要（2〜3文程度）' },
    slides: {
      type: Type.ARRAY,
      description: '手順ごとのスライド配列（時系列順）',
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'ステップの見出し（簡潔で行動が分かる表現）' },
          timestampSeconds: {
            type: Type.NUMBER,
            description: 'この手順を代表する動画内の時刻（秒数、小数可）',
          },
          body: {
            type: Type.STRING,
            description: 'この手順の分かりやすい解説文（2〜4文程度）',
          },
          bullets: {
            type: Type.ARRAY,
            description: 'この手順の要点をまとめた箇条書き（3〜4項目）',
            items: { type: Type.STRING },
          },
          tip: {
            type: Type.STRING,
            description: '注意点・コツ・補足（特になければ空文字または簡潔な補足）',
          },
        },
        required: ['title', 'timestampSeconds', 'body', 'bullets', 'tip'],
      },
    },
  },
  required: ['title', 'subtitle', 'summary', 'slides'],
};

const transformResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    subtitle: { type: Type.STRING },
    summary: { type: Type.STRING },
    slides: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          body: { type: Type.STRING },
          bullets: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          tip: { type: Type.STRING },
        },
        required: ['id', 'title', 'body', 'bullets', 'tip'],
      },
    },
  },
  required: ['title', 'subtitle', 'summary', 'slides'],
};

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.get('/api/auth/me', (req: Request, res: Response) => {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ authenticated: false });
    return;
  }
  res.json({ authenticated: true, user: { userId: session.userId } });
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const userId = typeof req.body?.userId === 'string' ? req.body.userId : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  try {
    const valid = await verifyCredentials(userId, password);
    if (!valid) {
      res.status(401).json({ error: 'ユーザーIDまたはパスワードが正しくありません。' });
      return;
    }

    const trimmedId = userId.trim();
    const token = createSession(trimmedId);
    setSessionCookie(req, res, token);
    res.json({ ok: true, user: { userId: trimmedId } });
  } catch {
    res.status(500).json({ error: '認証処理中にエラーが発生しました。' });
  }
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const session = getSession(req);
  if (session) {
    destroySession(session.token);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.post('/api/models', requireAuth, async (req: Request, res: Response) => {
  const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
  if (!apiKey) {
    res.status(400).json({ error: 'Gemini APIキーを入力してください。' });
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const pager = await ai.models.list();
    const models: Array<{ id: string; displayName: string; description: string }> = [];

    for await (const m of pager) {
      const rawName = m.name ?? '';
      const id = rawName.replace(/^models\//, '');
      if (!id.startsWith('gemini-')) continue;
      if (
        id.includes('embedding') ||
        id.includes('imagen') ||
        id.includes('veo') ||
        id.includes('tts') ||
        id.includes('robotics') ||
        id.includes('native-audio')
      ) {
        continue;
      }
      if (m.supportedActions && !m.supportedActions.includes('generateContent')) {
        continue;
      }
      models.push({
        id,
        displayName: m.displayName || id,
        description: m.description || '',
      });
    }

    // Prioritize newer / flash / pro models at the top
    models.sort((a, b) => {
      const score = (id: string) => {
        let s = 0;
        if (id.includes('2.5')) s += 30;
        if (id.includes('3')) s += 40;
        if (id.includes('flash')) s += 10;
        if (id.includes('pro')) s += 8;
        if (id.includes('lite')) s -= 2;
        if (id.includes('exp') || id.includes('preview')) s -= 1;
        return s;
      };
      return score(b.id) - score(a.id) || a.id.localeCompare(b.id);
    });

    res.json({ models });
  } catch (err) {
    res.status(400).json({ error: formatGeminiError(err) });
  }
});

app.post('/api/manual/generate', requireAuth, upload.single('video'), async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.flushHeaders();

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`${JSON.stringify(payload)}\n`);
    }
  };

  const file = req.file;
  const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
  const model = typeof req.body?.model === 'string' ? req.body.model.trim() : 'gemini-2.5-flash';
  const granularity = (req.body?.granularity as SlideGranularity) || 'standard';
  const durationSeconds = Number(req.body?.durationSeconds) || 0;

  let uploadedGeminiFileName: string | undefined;
  let ai: GoogleGenAI | null = null;

  try {
    if (!file) {
      sendEvent({ type: 'error', error: '動画ファイルが見つかりません。' });
      res.end();
      return;
    }
    if (!apiKey) {
      sendEvent({ type: 'error', error: 'Gemini APIキーを入力してください。' });
      res.end();
      return;
    }

    ai = new GoogleGenAI({ apiKey });

    sendEvent({
      type: 'progress',
      stage: 'uploading_gemini',
      progress: 22,
      message: '動画を Gemini にアップロードしています...',
    });

    const mimeType = file.mimetype && file.mimetype.startsWith('video/') ? file.mimetype : 'video/mp4';
    const uploaded = await ai.files.upload({
      file: file.path,
      config: { mimeType },
    });

    uploadedGeminiFileName = uploaded.name;

    if (!uploaded.name || !uploaded.uri) {
      throw new Error('Gemini へのファイルアップロードに失敗しました。');
    }

    sendEvent({
      type: 'progress',
      stage: 'processing',
      progress: 40,
      message: 'Gemini 側で動画を解析可能な状態に準備しています...',
    });

    let currentFile = uploaded;
    let pollCount = 0;
    const maxPolls = 90; // up to ~3 minutes
    while (currentFile.state === 'PROCESSING' && pollCount < maxPolls) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      currentFile = await ai.files.get({ name: uploaded.name });
      pollCount += 1;
      if (currentFile.state === 'PROCESSING') {
        const pct = Math.min(62, 40 + pollCount * 2);
        sendEvent({
          type: 'progress',
          stage: 'processing',
          progress: pct,
          message: `Gemini 側で動画を処理しています... (${pollCount * 2}秒)`,
        });
      }
    }

    if (currentFile.state === 'FAILED') {
      throw new Error('動画ファイルの処理に失敗しました。別の形式または短い動画でお試しください。');
    }
    if (currentFile.state !== 'ACTIVE') {
      throw new Error('動画の処理がタイムアウトしました。時間をおいて再度お試しください。');
    }

    sendEvent({
      type: 'progress',
      stage: 'analyzing',
      progress: 65,
      message: 'AI が動画の内容を読み取り、マニュアルスライドを構成しています...',
    });

    const durationNote =
      durationSeconds > 0
        ? `動画の総再生時間は約 ${Math.round(durationSeconds)} 秒です。各スライドの timestampSeconds は必ず 0 以上 ${durationSeconds.toFixed(1)} 以下の範囲で、その手順が画面上で最も分かりやすく表示されている瞬間の秒数を指定してください。`
        : '各スライドの timestampSeconds は、その手順が画面上で最も分かりやすく表示されている瞬間の秒数を指定してください。';

    const prompt = `あなたは優秀なテクニカルライター兼業務マニュアル作成エキスパートです。
添付された動画を最初から最後まで注意深く観察し（画面表示・操作・音声・字幕があればすべて活用）、誰でも迷わず再現できる日本語の操作マニュアルスライドを作成してください。

【スライド構成の要件】
1. ${getGranularityInstruction(granularity)}
2. ${durationNote}
3. 各スライドは時系列順に並べ、ステップごとに明確な見出し（title）、解説文（body）、要点の箇条書き（bullets：3〜4項目）、補足や注意点（tip）を作成してください。
4. 専門用語や画面上のボタン名・メニュー名が動画内に映っている場合は、正確に表記してください。
5. 出力は必ず指定の JSON スキーマに従ってください。`;

    const response = await ai.models.generateContent({
      model,
      contents: createUserContent([
        createPartFromUri(currentFile.uri ?? uploaded.uri, currentFile.mimeType ?? mimeType),
        prompt,
      ]),
      config: {
        responseMimeType: 'application/json',
        responseSchema: manualGenerationSchema,
        temperature: 0.3,
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error('AI からマニュアルの応答が返されませんでした。');
    }

    const parsed = JSON.parse(text) as GeneratedManualRaw;
    const slides = (parsed.slides || []).map((slide, index) => {
      const rawSec = Number(slide.timestampSeconds) || 0;
      const clampedSec =
        durationSeconds > 0 ? Math.min(Math.max(0, rawSec), Math.max(0, durationSeconds - 0.2)) : Math.max(0, rawSec);
      return {
        id: `slide-${Date.now()}-${index + 1}`,
        stepNumber: index + 1,
        title: slide.title || `ステップ ${index + 1}`,
        timestampSeconds: Number(clampedSec.toFixed(1)),
        timestampLabel: formatTimestamp(clampedSec),
        body: slide.body || '',
        bullets: Array.isArray(slide.bullets) ? slide.bullets.filter(Boolean) : [],
        isBulletMode: false,
        tip: slide.tip || '',
      };
    });

    sendEvent({
      type: 'result',
      data: {
        title: parsed.title || '動画操作マニュアル',
        subtitle: parsed.subtitle || '自動生成された手順ガイド',
        summary: parsed.summary || '',
        language: '日本語',
        tone: 'business-casual' as ToneStyle,
        granularity,
        slides,
        createdAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    sendEvent({
      type: 'error',
      error: formatGeminiError(err),
    });
  } finally {
    if (file) {
      await fs.unlink(file.path).catch(() => {});
    }
    if (ai && uploadedGeminiFileName) {
      await ai.files.delete({ name: uploadedGeminiFileName }).catch(() => {});
    }
    if (!res.writableEnded) {
      res.end();
    }
  }
});

app.post('/api/manual/transform', requireAuth, async (req: Request, res: Response) => {
  const { apiKey, model, action, targetTone, targetLanguage, manual } = req.body ?? {};
  const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : '';

  if (!trimmedKey) {
    res.status(400).json({ error: 'Gemini APIキーが設定されていません。' });
    return;
  }
  if (!manual || !Array.isArray(manual.slides)) {
    res.status(400).json({ error: '変換対象のマニュアルデータが不正です。' });
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey: trimmedKey });
    let instruction = '';

    if (action === 'tone') {
      const tone: ToneStyle = targetTone || 'business-casual';
      instruction = `以下のマニュアルJSONの文体を指定されたトーンへ書き換えてください。
【ターゲット文体】
${getToneInstruction(tone)}

【ルール】
- 言語は現在の言語のまま維持し、情報や手順の意味・固有名詞・ボタン名は落とさないでください。
- すべての id は入力と同じ文字列をそのまま維持してください。
- title, subtitle, summary, 各スライドの title, body, bullets, tip すべてに一貫した文体を適用してください。`;
    } else if (action === 'bullets') {
      instruction = `以下のマニュアルJSONについて、各スライドの解説文（body）の内容をもとに、要点を簡潔かつ分かりやすく整理した箇条書き配列（bullets：3〜5項目）を生成・最適化してください。
【ルール】
- 現在の言語と文体トーンを維持してください。
- 1項目あたり1文で、行動がすぐ分かる短いフレーズにしてください。
- title, subtitle, summary, body, tip は元の内容を維持しつつ、bullets を箇条書きスライド表示用に洗練させてください。
- すべての id は入力と同じ文字列をそのまま維持してください。`;
    } else if (action === 'translate') {
      const lang = typeof targetLanguage === 'string' && targetLanguage.trim() ? targetLanguage.trim() : 'English';
      instruction = `以下のマニュアルJSONの内容を、自然で正確な「${lang}」に翻訳してください。
【ルール】
- title, subtitle, summary, および各スライドの title, body, bullets, tip をすべて「${lang}」へ翻訳してください。
- 固有名詞やソフトウェアのUI表記は一般的な慣用表現に合わせて自然に翻訳・併記してください。
- すべての id は入力と同じ文字列をそのまま維持してください。`;
    } else {
      res.status(400).json({ error: '未対応の変換アクションです。' });
      return;
    }

    const prompt = `${instruction}

【入力マニュアルJSON】
${JSON.stringify(manual)}`;

    const response = await ai.models.generateContent({
      model: model || 'gemini-2.5-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: transformResponseSchema,
        temperature: 0.25,
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error('AI からの応答が空でした。');
    }

    const parsed = JSON.parse(text);
    res.json({ result: parsed });
  } catch (err) {
    res.status(400).json({ error: formatGeminiError(err) });
  }
});

// Ensure upload dir exists on startup
fs.mkdir(UPLOAD_DIR, { recursive: true }).then(() => {
  app.listen(PORT, () => {
    console.log(`AutoManual Studio API server running at http://localhost:${PORT}`);
  });
});
