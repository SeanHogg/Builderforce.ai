import { describe, expect, it } from 'vitest';
import { BFI_MODELS_DIR_ENV, defaultModelStoreDir, joinStorePath } from './storeDir.js';

describe('defaultModelStoreDir — the machine store bfi reads', () => {
  it('honours BFI_MODELS_DIR exactly as bfi does', () => {
    expect(BFI_MODELS_DIR_ENV).toBe('BFI_MODELS_DIR');
    expect(defaultModelStoreDir({ BFI_MODELS_DIR: '/data/models' }, '/home/ada')).toBe('/data/models');
    expect(defaultModelStoreDir({ BFI_MODELS_DIR: '  D:\\models  ' }, 'C:\\Users\\ada')).toBe('D:\\models');
  });

  it('defaults to <home>/.builderforce/models', () => {
    expect(defaultModelStoreDir({}, '/home/ada')).toBe('/home/ada/.builderforce/models');
    expect(defaultModelStoreDir({}, '/home/ada/')).toBe('/home/ada/.builderforce/models');
  });

  it('a blank override reads as unset', () => {
    expect(defaultModelStoreDir({ BFI_MODELS_DIR: '   ' }, '/home/ada')).toBe('/home/ada/.builderforce/models');
  });

  it('joins a Windows home with backslashes', () => {
    expect(defaultModelStoreDir({}, 'C:\\Users\\ada')).toBe('C:\\Users\\ada\\.builderforce\\models');
    expect(defaultModelStoreDir({}, 'C:\\Users\\ada\\')).toBe('C:\\Users\\ada\\.builderforce\\models');
    expect(defaultModelStoreDir({}, '\\\\server\\home\\ada')).toBe('\\\\server\\home\\ada\\.builderforce\\models');
  });
});

describe('joinStorePath', () => {
  it('never doubles a separator and keeps a root', () => {
    expect(joinStorePath('/', '.builderforce', 'models')).toBe('/.builderforce/models');
    expect(joinStorePath('/a/', '/b/', 'c')).toBe('/a/b/c');
    expect(joinStorePath('C:\\', 'x')).toBe('C:\\x');
    expect(joinStorePath('/a')).toBe('/a');
  });
});
