import {build} from 'esbuild';
import {copyFile, readFile} from 'node:fs/promises';

const metadata = await readFile('src/userscript.meta.js', 'utf8');
await build({entryPoints: ['src/main.ts'], bundle: true, format: 'iife', target: 'es2022',
    loader: {'.css': 'text'}, banner: {js: metadata.trimEnd()}, outfile: 'dist/atcoder-sidebar.user.js'});
await copyFile('dist/atcoder-sidebar.user.js', 'source.js');
