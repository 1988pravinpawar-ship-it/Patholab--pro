import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function readCanonicalAppVersion(): string {
  try {
    const verFile = path.resolve(__dirname, 'src/utils/appVersion.ts');
    if (fs.existsSync(verFile)) {
      const content = fs.readFileSync(verFile, 'utf8');
      const m = content.match(/export const APP_VERSION = '([^']+)';/);
      if (m && m[1]) return m[1].trim();
    }
  } catch {
    // ignore read error
  }
  return '4.1.9';
}

const APP_VERSION = readCanonicalAppVersion();
const GEMINI_MODEL = 'gemini-4-hydrogen';

const app = express();
app.use(express.json({ limit: '2mb' }));

// CORS support for offline desktop HTML (file://) and Electron renderer loopback origins
app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// Smart caching: prevent stale HTML/API data while allowing browser caching for heavy JS deps & static assets
app.use((req, res, next) => {
  const urlPath = req.path || '';
  const fullUrl = req.originalUrl || '';
  const isApi = urlPath.startsWith('/api/');
  const isSw =
    urlPath === '/registerSW.js' ||
    urlPath === '/sw.js' ||
    urlPath === '/dev-sw.js' ||
    urlPath.startsWith('/workbox-');
  const isHtml =
    urlPath === '/' ||
    urlPath.endsWith('.html') ||
    (req.headers.accept && req.headers.accept.includes('text/html') && !urlPath.includes('.'));
  const isImmutableDep =
    (urlPath.includes('/.vite/deps/') && fullUrl.includes('v=')) ||
    urlPath.startsWith('/assets/');
  const isStaticMedia = /\.(png|jpe?g|svg|ico|webp|woff2?|ttf|eot)$/i.test(urlPath);

  if (isApi || isSw || isHtml) {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  } else if (isImmutableDep) {
    // Versioned/hashed JS bundles never change under the same URL — cache aggressively to save mobile data
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  } else if (isStaticMedia) {
    res.setHeader('Cache-Control', 'public, max-age=86400');
  } else {
    // Allow ETag/304 revalidation for dev source modules instead of forcing full re-download
    res.setHeader('Cache-Control', 'no-cache');
  }
  next();
});

// File paths
const win7FilePath = path.resolve(__dirname, 'public/PathoLab_Pro_Win7_Offline.html');
const win7ZipPath = path.resolve(__dirname, 'public/PathoLab_Pro_Windows7_Setup.zip');
const batFilePath = path.resolve(__dirname, 'public/START_PATHOLAB_PRO.bat');
const setupExePath = path.resolve(__dirname, 'public/PathoLab_Pro_Setup.exe');

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Live OTA Update Manifest (v4.1.7)
app.get(['/api/app-update/manifest.json', '/api/app-update/manifest'], (_req, res) => {
  res.json({
    version: APP_VERSION,
    releasedAt: new Date().toISOString().slice(0, 10),
    notes:
      `PathoLab Pro v${APP_VERSION} — Adaptive Width/Scale, 1-Screen Entry+Test+Billing, Tab/Enter Lookup, Inline Edit/+/- & Auto-Update Support (100% Data Preserved).`,
    offlineBundleUrl: '/api/app-update/offline-bundle',
    offlineHtmlUrl: '/PathoLab_Pro_Win7_Offline.html',
    setupExeUrl: '/PathoLab_Pro_Setup.exe',
  });
});

// Live OTA Offline Single-File Bundle download
app.get('/api/app-update/offline-bundle', (_req, res) => {
  if (!fs.existsSync(win7FilePath)) {
    return res.status(404).json({ error: 'Offline bundle not generated yet.' });
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.download(win7FilePath, 'PathoLab_Pro_Win7_Offline.html');
});

// AI Status endpoint
app.get('/api/ai/status', (_req, res) => {
  const configured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
  res.json({
    configured,
    model: GEMINI_MODEL,
    version: APP_VERSION,
  });
});

// Server-side Gemini API Live Support Chat
app.post('/api/support/chat', async (req, res) => {
  try {
    const { message, history, context } = req.body || {};
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Message is required' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        mode: 'offline-required',
      });
    }

    const recentHistory = Array.isArray(history)
      ? history
          .slice(-8)
          .map((m: { role?: string; text?: string }) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text || ''}`)
          .join('\n')
      : '';

    const ctxSummary = context
      ? `Lab: ${context.labName || 'PathoLab Pro'} | Reports: ${context.reportsCount ?? 0} | Alerts: ${context.alertsCount ?? 0} | Version: ${context.version || APP_VERSION}`
      : `Version: ${APP_VERSION}`;

    const fullPrompt = recentHistory
      ? `Context: ${ctxSummary}\n\nRecent conversation:\n${recentHistory}\n\nUser Question: ${message}`
      : `Context: ${ctxSummary}\n\nUser Question: ${message}`;

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: fullPrompt,
      config: {
        systemInstruction: `You are the dedicated Pathology Laboratory & Software Expert Assistant for 'PathoLab Pro' built for user Pravin Pawar (श्री. प्रवीण पवार).
The user runs a pathology laboratory and uses PathoLab Pro on Windows desktop and browser.
Communicate politely, clearly, and concisely in Marathi (मराठी), Hindi, or English matching the user's language.
Capabilities:
1. Pathology guidance: Explain blood test reference ranges, abnormal [H]/[L] findings, and clinical context (CBC, BSL, HbA1c, KFT, LFT, Lipid, Thyroid, Widal, Dengue, Malaria, Urine). Always clarify that clinical correlation by a physician is essential.
2. Software guidance (v${APP_VERSION}): Unified 1-Screen Entry/Tests/Billing + Results workflow, Page Shift buttons, Header/Footer height sliders, Split/DPI Preview, Zero-Double-Deduction Expense Ledger, Doctor Commission Base (after Discount, Direct Cost, Extra Expense & Outsource Cost), and JSON/IndexedDB Backup.`,
      },
    });

    return res.json({
      reply: response.text || '',
      mode: 'online-gemini',
    });
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : 'Support service error';
    console.error('Support API error:', errMsg);
    return res.status(500).json({
      error: errMsg,
      mode: 'error',
    });
  }
});

// Patient-friendly read-only report explanation
app.post('/api/ai/explain-report', async (req, res) => {
  try {
    const { lang, patientSummary, resultsSummary } = req.body || {};
    if (!Array.isArray(resultsSummary) || resultsSummary.length === 0) {
      return res.status(400).json({ error: 'Test results summary is required' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    }

    const targetLang = lang === 'mr' ? 'Marathi (मराठी)' : 'English';
    const formattedRows = resultsSummary
      .map(
        (r: { name?: string; value?: string; unit?: string; range?: string; flag?: string }) =>
          `- ${r.name}: ${r.value} ${r.unit || ''} (Ref: ${r.range || '-'}) [${r.flag || 'Normal'}]`
      )
      .join('\n');

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Patient profile: ${patientSummary || 'Not specified'}\n\nLab Test Parameters:\n${formattedRows}\n\nProvide a calm, plain-language explanation in ${targetLang} summarizing which values are within normal limits and which are flagged High/Low/Critical. Do not change any numeric values, do not diagnose or prescribe medication, and clearly advise consulting their treating doctor.`,
      config: {
        systemInstruction: `You are a careful clinical lab report educator. Summarize strictly the provided test parameters and their flagged statuses in ${targetLang} using simple bullet points.`,
      },
    });

    return res.json({
      explanation: response.text || '',
      mode: 'online-gemini',
    });
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : 'Explain report error';
    console.error('Explain report API error:', errMsg);
    return res.status(500).json({ error: errMsg });
  }
});

// Structured Governance & Change-Impact Review
app.post('/api/ai/governance-report', async (req, res) => {
  try {
    const { title, module, priority, details, role, reportsCount, alertsCount } = req.body || {};
    if (!title || typeof title !== 'string') {
      return res.status(400).json({ error: 'Change title is required' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    }

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Analyze a proposed PathoLab Pro software change request:
Title: ${title}
Target Module: ${module || 'General'}
Priority: ${priority || 'Normal'}
Requested By Role: ${role || 'Owner'}
Existing Reports: ${reportsCount ?? 0}
Active System Alerts: ${alertsCount ?? 0}
Details: ${details || 'N/A'}

Evaluate backward compatibility with localStorage/IndexedDB patient data, financial accuracy (Zero Double Deduction & Doctor Commission math), risk level, rollback plan, and produce a concise implementation brief.`,
      config: {
        systemInstruction:
          'You are the Software Architecture & Patient-Data Safety Reviewer for PathoLab Pro. Never permit mutation of existing patient test results or historical bills.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            existingCheck: { type: Type.STRING, description: 'Check of existing modules & storage compatibility.' },
            benefits: { type: Type.STRING, description: 'Workflow benefits for lab staff and doctors.' },
            riskLevel: { type: Type.STRING, description: 'Low, Medium, or High.' },
            rollbackPlan: { type: Type.STRING, description: 'How Pre-Change Restore Point safely rolls back.' },
            implementationBrief: { type: Type.STRING, description: 'Concise action spec with safety guardrails.' },
            patientDataSafetyNote: { type: Type.STRING, description: 'Explicit confirmation that patient records remain read-only/untouched.' },
          },
          required: [
            'existingCheck',
            'benefits',
            'riskLevel',
            'rollbackPlan',
            'implementationBrief',
            'patientDataSafetyNote',
          ],
        },
      },
    });

    const jsonText = (response.text || '{}').trim();
    const parsed = JSON.parse(jsonText);
    return res.json(parsed);
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : 'Governance analysis error';
    console.error('Governance API error:', errMsg);
    return res.status(500).json({ error: errMsg });
  }
});

// Direct Windows 1-Click Setup.exe download (falls back to download portal if missing)
app.get(['/PathoLab_Pro_Setup.exe', '/download-exe', '/setup.exe', '/setup'], (_req, res) => {
  if (fs.existsSync(setupExePath)) {
    res.setHeader('Content-Type', 'application/octet-stream');
    return res.download(setupExePath, 'PathoLab_Pro_Setup.exe');
  }
  return res.redirect('/download-win7/index.html');
});

// Direct 1-Click File Download for Windows 7 ZIP Package (Force Attachment)
app.get(['/PathoLab_Pro_Windows7_Setup.zip', '/download-zip', '/download-setup', '/win7-zip'], (_req, res) => {
  res.download(win7ZipPath, 'PathoLab_Pro_Windows7_Setup.zip');
});

// Direct Batch file launcher download
app.get(['/START_PATHOLAB_PRO.bat', '/download-bat'], (_req, res) => {
  res.download(batFilePath, 'START_PATHOLAB_PRO.bat');
});

// Direct 1-Click File Download for Windows 7 HTML
app.get(
  ['/PathoLab_Pro_Windows7_Setup.html', '/PathoLab_Pro_Win7_Offline.html', '/download-win7', '/download-win7.html', '/download'],
  (_req, res) => {
    res.download(win7FilePath, 'PathoLab_Pro_Win7_Offline.html');
  }
);

// Direct route to view Windows 7 Standalone Offline Edition in browser
app.get(['/win7', '/win7.html'], (_req, res) => {
  res.sendFile(win7FilePath);
});

// Serve public static directory after specific download routes
app.use(
  express.static(path.resolve(__dirname, 'public'), {
    setHeaders: (res, filePath) => {
      const fileName = path.basename(filePath);
      if (filePath.endsWith('.exe')) {
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        res.setHeader('Content-Type', 'application/octet-stream');
      } else if (filePath.endsWith('.zip')) {
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      } else if (filePath.endsWith('.bat')) {
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      }
    },
  })
);

// Handle process-level errors safely so server remains alive
process.on('uncaughtException', (err) => {
  console.error('Server uncaughtException:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('Server unhandledRejection:', reason);
});

async function startServer() {
  const args = process.argv.slice(2);
  let customPort: number | null = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && args[i + 1]) {
      customPort = Number(args[i + 1]);
    } else if (args[i].startsWith('--port=')) {
      customPort = Number(args[i].split('=')[1]);
    } else if (args[i] === '-p' && args[i + 1]) {
      customPort = Number(args[i + 1]);
    }
  }
  const port = customPort || (process.env.PORT ? Number(process.env.PORT) : 3000);

  if (process.env.NODE_ENV !== 'production') {
    // Prevent stale PWA Service Workers registered on the preview origin from intercepting dev ESM modules
    app.get('/registerSW.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.send(
        "if ('serviceWorker' in navigator) { navigator.serviceWorker.getRegistrations().then(function(rs){ rs.forEach(function(r){ r.unregister(); }); }).catch(function(){}); }"
      );
    });

    app.get(['/sw.js', '/dev-sw.js', '/workbox-:id.js'], (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      // Unregister stale dev SW cleanly WITHOUT calling c.navigate(c.url), which caused forced reload loops
      res.send(
        "self.addEventListener('install', function(){ self.skipWaiting(); });\n" +
        "self.addEventListener('activate', function(e){ e.waitUntil(self.registration.unregister()); });"
      );
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    if (typeof vite.warmupRequest === 'function') {
      vite.warmupRequest('/src/main.tsx').catch(() => {});
    }

    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
    app.get('*', (_req, res) => {
      res.sendFile('dist/index.html', { root: '.' });
    });
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`PathoLab Pro v${APP_VERSION} server with Hybrid AI & OTA running on port ${port}`);
  });

  server.on('error', (err: unknown) => {
    console.error('Server listen error:', err);
  });
}

startServer().catch((err) => {
  console.error('Fatal startServer error:', err);
});
