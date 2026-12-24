import { describe, expect, it } from 'vitest';
import { openSourceBySlug } from '@/lib/openSourcePackages';
import {
  BFI_CARGO_INSTALL,
  BFI_OLLAMA_BASE_URL,
  BFI_OPENAI_BASE_URL,
  BFI_QUICK_START,
  BFI_RELEASES_URL,
  BFI_REPO_URL,
  BFI_STATE_FILE,
  DOWNLOAD_PAGE_PATH,
} from './downloadPage';

describe('download page facts', () => {
  const inference = openSourceBySlug('builderforce-inference');

  it('is served at /download', () => {
    expect(DOWNLOAD_PAGE_PATH).toBe('/download');
  });

  it('reads the repository and install line off the open-source registry row', () => {
    expect(inference).toBeDefined();
    expect(BFI_REPO_URL).toBe(inference!.repoUrl);
    expect(BFI_CARGO_INSTALL).toBe(inference!.install);
    expect(BFI_CARGO_INSTALL).toBe('cargo install --git https://github.com/SeanHogg/builderforce-inference bfi');
  });

  it('points at the releases page, not a single release', () => {
    expect(BFI_RELEASES_URL).toBe('https://github.com/SeanHogg/builderforce-inference/releases');
  });

  it('quick start fits, pulls and serves the same model, in that order', () => {
    expect(BFI_QUICK_START.split('\n')).toEqual([
      'bfi fit Qwen/Qwen3-0.6B-GGUF:Q4_K_M',
      'bfi pull Qwen/Qwen3-0.6B-GGUF:Q4_K_M',
      'bfi serve',
    ]);
  });

  it('names the default OpenAI/Anthropic and Ollama base URLs and the port file', () => {
    expect(BFI_OPENAI_BASE_URL).toBe('http://127.0.0.1:11434/v1');
    expect(BFI_OLLAMA_BASE_URL).toBe('http://127.0.0.1:11434');
    expect(BFI_STATE_FILE).toBe('~/.builderforce/bfi.json');
  });
});
