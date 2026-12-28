import { findRawAccepts } from './doAccept.mjs';

export const doAcceptRule = {
  id: 'check:do-accept', scope: 'repo', targets: ['api/src'],
  accepts: file => file.startsWith('api/src/') && file.endsWith('.ts') && !/\.(?:test|spec)\.ts$/.test(file),
  run(texts) {
    const rows = [];
    for (const [file, text] of texts) {
      if (!this.accepts(file)) continue;
      for (const line of findRawAccepts(text)) rows.push({ file, line, message: 'Use state.acceptWebSocket() in a Durable Object.' });
    }
    return rows;
  },
};
