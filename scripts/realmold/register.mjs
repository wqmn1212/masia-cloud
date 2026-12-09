// realMold 워커(split.worker.js)를 Node 에서 돌리기 위한 준비: 'replicad-opencascadejs/wasm?url' 을 wasm 파일 경로로 바꾼다
import { register } from 'node:module';
register('./loader.mjs', import.meta.url);
