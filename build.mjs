// npm run build        -> www/ that talks to the live Supabase project
// npm run build:local  -> the same app pointed at the stand-in on this machine
import { build } from 'esbuild'; import fs from 'fs';
const local = process.argv.includes('--local');
// The publishable key is meant to be public. It only opens what the database rules allow.
const url = local ? 'http://127.0.0.1:8124' : 'https://yiyvzomelguexemlxgzv.supabase.co', key = local ? 'sb_publishable_test' : 'sb_publishable_b7R9-xeXzxflzpNJKvVDVA_nvWk70qp';
fs.rmSync('www', { recursive: true, force: true }); fs.cpSync('static', 'www', { recursive: true });
const r = await build({ entryPoints: { app: 'src/main.js' }, bundle: true, splitting: true, format: 'esm', target: ['es2022', 'safari16', 'chrome111'], minify: true, outdir: 'www', entryNames: '[name]-[hash]', chunkNames: 'c-[hash]', define: { __URL__: JSON.stringify(url), __KEY__: JSON.stringify(key), __WEB__: JSON.stringify(process.env.WEB_URL || '') }, metafile: true, legalComments: 'none' });
fs.writeFileSync('/tmp/wotcha.css', fs.readFileSync('src/base.css', 'utf8') + fs.readFileSync('src/more.css', 'utf8'));
const c = await build({ entryPoints: { style: '/tmp/wotcha.css' }, minify: true, outdir: 'www', entryNames: '[name]-[hash]', external: ['fonts/*'], bundle: true, metafile: true, target: ['chrome123', 'safari17.5'] });
const name = (m, e) => Object.keys(m.metafile.outputs).find(o => m.metafile.outputs[o].entryPoint && o.endsWith(e)).replace('www/', '');
const csp = `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; manifest-src 'self'; img-src 'self' blob: data: ${url}; connect-src ${url} ${url.replace('http', 'ws')}; base-uri 'none'; form-action 'none'`;
fs.writeFileSync('www/index.html', `<!DOCTYPE html>
<html lang="en-GB"><head><meta charset="utf-8"><title>Wotcha</title><meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><meta name="theme-color" content="#6d1a35">
<link rel="manifest" href="app.webmanifest"><link rel="icon" href="img/icon-192.png"><link rel="apple-touch-icon" href="img/icon-192.png"><link rel="preload" href="fonts/gabarito.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="${name(c, '.css')}"></head>
<body><svg width="0" height="0" style="position:absolute" aria-hidden="true">${fs.readFileSync('src/icons.html', 'utf8')}</svg>
<div id="app"><main id="main"></main><nav id="tabs" aria-label="Main" hidden></nav><div id="over"></div></div>
<input type="file" id="file" accept="image/*" hidden aria-label="Your photo"><noscript>Wotcha needs JavaScript turned on.</noscript>
<script type="module" src="${name(r, '.js')}"></script></body></html>
`);
console.log(local ? 'local build' : 'live build', fs.readdirSync('www').join(' '));
