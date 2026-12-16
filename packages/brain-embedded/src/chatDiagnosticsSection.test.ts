import { describe, it, expect } from 'vitest';
import { diagnosticsReport } from '@builderforce/diagnostics-report';
import { chatDiagnosticsSection, formatChatDiagnostics, type ChatDiagnosticsData } from './chatDiagnostics';
import { buildChatDiagnosticsReport, chatReportJsonSection, formatChatDiagnosticsReportJson } from './chatDiagnosticsReport';

const CHAT: ChatDiagnosticsData = { surface: 'VS Code (VSIX)', chatId: 12, chatTitle: 'Fix the build', mode: 'work' };

describe('chat diagnostics as report sections', () => {
  it('regression: the chat section renders exactly the lines formatChatDiagnostics always produced', () => {
    const section = chatDiagnosticsSection(CHAT);
    expect(section.id).toBe('chat-diagnostics');
    expect(section.title).toBeUndefined();
    expect(section.lines).toEqual(formatChatDiagnostics(CHAT));
    expect(diagnosticsReport(null, [section])).toBe(formatChatDiagnostics(CHAT).join('\n'));
  });

  it('regression: the JSON section renders exactly the fenced block it always did', () => {
    const report = buildChatDiagnosticsReport({
      diagnostics: CHAT,
      events: [],
      messages: [],
      surface: 'VS Code (VSIX)',
      now: () => new Date('2026-09-15T12:00:00.000Z'),
    });
    const section = chatReportJsonSection(report);
    expect(section.id).toBe('json');
    expect(diagnosticsReport(null, [section])).toBe(formatChatDiagnosticsReportJson(report).join('\n'));
  });
});
