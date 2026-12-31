import fs from 'fs';
import path from 'path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { build } from 'vite';

const DEFAULT_SERVER_ORIGIN =
  process.env.APK_SERVER_ORIGIN?.replace(/\/+$/, '') ||
  'https://ais-pre-bemqlic7tgnj35frgx4dkj-1064138183185.europe-west2.run.app';

const ROOT = process.cwd();
const TEMP_OUT = path.resolve(ROOT, '.apk-tmp');
const PUBLIC_APK_DIR = path.resolve(ROOT, 'public', 'apk');
const TARGET_HTML = path.resolve(PUBLIC_APK_DIR, 'index.html');
const TEMP_ENTRY_HTML = path.resolve(ROOT, 'apk-entry.tmp.html');

async function run() {
  fs.rmSync(TEMP_OUT, { recursive: true, force: true });
  fs.mkdirSync(PUBLIC_APK_DIR, { recursive: true });

  fs.writeFileSync(
    TEMP_ENTRY_HTML,
    `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="screen-orientation" content="landscape" />
    <meta name="theme-color" content="#0e120f" />
    <title>Sancak Cephesi</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=IBM+Plex+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/apk/main.tsx"></script>
  </body>
</html>
`,
    'utf8'
  );

  try {
    await build({
      configFile: false,
      root: ROOT,
      base: './',
      plugins: [react(), tailwindcss()],
      resolve: {
        dedupe: ['react', 'react-dom'],
        alias: [
          {
            find: 'virtual:pwa-register',
            replacement: path.resolve(ROOT, 'src/apk/EmptyPortal.tsx'),
          },
        ],
      },
      build: {
        outDir: TEMP_OUT,
        emptyOutDir: true,
        assetsInlineLimit: 100000000,
        cssCodeSplit: false,
        modulePreload: false,
        rollupOptions: {
          input: TEMP_ENTRY_HTML,
          output: {
            format: 'iife',
            entryFileNames: 'bundle.js',
            assetFileNames: 'bundle.[ext]',
          },
        },
      },
    });

    const jsPath = path.resolve(TEMP_OUT, 'bundle.js');
    const cssPath = path.resolve(TEMP_OUT, 'bundle.css');
    let jsCode = fs.readFileSync(jsPath, 'utf8');
    const cssCode = fs.existsSync(cssPath) ? fs.readFileSync(cssPath, 'utf8') : '';

    // Rewrite relative asset URLs to live server origin so images and audio load inside file:// / WebView APK
    jsCode = jsCode
      .replace(/\/src\/assets\/images\//g, `${DEFAULT_SERVER_ORIGIN}/src/assets/images/`)
      .replace(/\/assets\/aistudio\//g, `${DEFAULT_SERVER_ORIGIN}/assets/aistudio/`);
    // Prevent accidental closing script tag termination inside inline script
    const safeJs = jsCode.replace(/<\/script/gi, '<\\/script');
    const safeCss = cssCode.replace(/<\/style/gi, '<\\/style');

    const finalHtml = `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="UTF-8" />
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover"
    />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="screen-orientation" content="landscape" />
    <meta name="theme-color" content="#0e120f" />
    <title>Sancak Cephesi</title>

    <!-- Tipografi -->
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=IBM+Plex+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
      rel="stylesheet"
    />

    <!-- Derlenmiş Oyun Stilleri -->
    <style>${safeCss}</style>

    <!-- Sunucu ve Mobil APK Ortam Yapılandırması -->
    <script>
      (function () {
        var proto = window.location.protocol;
        var host = window.location.hostname;
        var port = window.location.port;
        var isWebServer =
          (proto === 'https:' || proto === 'http:') &&
          host.indexOf('androidplatform') === -1 &&
          ((host !== 'localhost' && host !== '127.0.0.1') || port === '3000');
        window.__SANCAK_APK_MODE__ = true;
        window.__SANCAK_SERVER_ORIGIN__ = isWebServer
          ? window.location.origin
          : "${DEFAULT_SERVER_ORIGIN}";
      })();
    </script>
  </head>
  <body class="bg-[#0e120f] text-[#eef1ec] antialiased selection:bg-amber-600/30 selection:text-amber-100">
    <div id="root"></div>

    <!-- Sancak Cephesi Tam Oyun Paketi -->
    <script>${safeJs}</script>
  </body>
</html>
`;

    fs.writeFileSync(TARGET_HTML, finalHtml, 'utf8');
    const distApkDir = path.resolve(ROOT, 'dist', 'apk');
    if (fs.existsSync(path.resolve(ROOT, 'dist'))) {
      fs.mkdirSync(distApkDir, { recursive: true });
      fs.writeFileSync(path.resolve(distApkDir, 'index.html'), finalHtml, 'utf8');
    }

    const hasStaffPortal = /Admin Portalı|Moderatör Portalı|\/api\/staff\/mods/.test(finalHtml);
    console.log(
      JSON.stringify({
        ok: true,
        output: 'public/apk/index.html',
        sizeKB: Math.round(Buffer.byteLength(finalHtml, 'utf8') / 1024),
        serverOrigin: DEFAULT_SERVER_ORIGIN,
        hasStaffPortal,
      })
    );
  } finally {
    fs.rmSync(TEMP_ENTRY_HTML, { force: true });
    fs.rmSync(TEMP_OUT, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('APK HTML build failed:', err);
  process.exit(1);
});
