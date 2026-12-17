// 11.5.0 plugin entry point (stable path): re-exports only; the real implementation lives in src/engine/host.ts.

export {
  apply,
  name,
  inject,
  meta,
  PLUGIN_VERSION,
  PROMPT_ORDER,
  PROMPT_SECTION,
  toolAdmittedFor,
} from './engine/host.js';
