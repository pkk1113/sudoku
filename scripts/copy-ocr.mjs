import { cp, mkdir, rm } from 'node:fs/promises';

const target = 'public/ocr';
await rm(target, { recursive: true, force: true });
await mkdir(`${target}/core`, { recursive: true });
await mkdir(`${target}/lang`, { recursive: true });
await cp('node_modules/tesseract.js/dist/worker.min.js', `${target}/worker.min.js`);
await cp('node_modules/tesseract.js-core', `${target}/core`, { recursive: true });
await cp('node_modules/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz', `${target}/lang/eng.traineddata.gz`);
