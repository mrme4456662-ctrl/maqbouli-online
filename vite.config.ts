import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {transformSync} from 'esbuild';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const configDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    // Use relative base so scripts, CSS, and assets always load cleanly inside Android WebView (Capacitor)
    base: './',
    build: {
      target: 'es2020',
      cssTarget: 'chrome80',
      emptyOutDir: true,
      modulePreload: false,
    },
    plugins: [
      react(),
      tailwindcss(),
      // Downlevel the single entry bundle to a classic Chrome 67 IIFE script so older
      // Android WebViews execute cleanly without ESM/CORS/optional-chaining/nullish parse errors
      // while preserving Firestore BigInt literals without build warnings.
      {
        name: 'android-webview-compat',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(configDir, 'dist');
          const htmlPath = path.resolve(distDir, 'index.html');
          if (!fs.existsSync(htmlPath)) {
            return;
          }

          let html = fs.readFileSync(htmlPath, 'utf8');
          const scriptMatch = html.match(/<script\s+type="module"\s+(?:crossorigin\s+)?src="(\.\/assets\/[^"]+\.js)"\s*><\/script>/);
          if (scriptMatch) {
            const relJsPath = scriptMatch[1].replace(/^\.\//, '');
            const absJsPath = path.resolve(distDir, relJsPath);
            if (fs.existsSync(absJsPath)) {
              const rawCode = fs.readFileSync(absJsPath, 'utf8');
              const transformed = transformSync(rawCode, {
                target: 'chrome67',
                loader: 'js',
                format: 'iife',
                minify: true,
              });
              fs.writeFileSync(absJsPath, transformed.code, 'utf8');
              html = html.replace(
                scriptMatch[0],
                `<script defer src="${scriptMatch[1]}"></script>`,
              );
            }
          }

          html = html.replace(
            /<link\s+rel="stylesheet"\s+crossorigin\s+href="([^"]+)"\s*\/?>/g,
            '<link rel="stylesheet" href="$1" />',
          );
          fs.writeFileSync(htmlPath, html, 'utf8');
        },
      },
      // Copies src/assets into dist/ so any relative URLs under "./src/assets/..." resolve too.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(configDir, 'dist');
          const srcAssets = path.resolve(configDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': configDir,
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
