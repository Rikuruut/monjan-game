import { afterEach, expect, it, vi } from 'vitest';
import { ELEMENTS } from './attributes';
import { FX_ART_KEY, impactArt, preloadStyleArt } from './BattleEffects';
import { ATTACK_STYLES } from './types';

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.removeItem(FX_ART_KEY);
});

it('8型×9属性は別々の4コマを使い、背景は9枚を共有する', () => {
  const requested: string[] = [];
  vi.stubGlobal('Image', class {
    onload?: () => void;
    set src(value: string) {
      requested.push(value);
      this.onload?.();
    }
  });
  const sheets = new Set<string>();
  for (const { theme } of ELEMENTS) {
    for (const style of ATTACK_STYLES) {
      preloadStyleArt(style, theme);
      const art = impactArt(style, theme);
      expect(art?.field).toContain('/impact-a/' + theme + '-field.webp');
      expect(art?.sheet).toContain('/impact-a/');
      sheets.add(art!.sheet);
    }
  }
  expect(sheets.size).toBe(72);
  expect(requested.filter(url => url.includes('/impact-a/'))).toHaveLength(81);
  expect(impactArt('slash', 'fire')?.sheet).toMatch(/fire-1\.webp$/);
  expect(impactArt('punch', 'thunder')?.sheet).toMatch(/thunder-1\.webp$/);
  expect(impactArt('dive', 'water')?.sheet).toMatch(/water-1\.webp$/);
  expect(impactArt(null, 'water')).toBeNull();
  window.localStorage.setItem(FX_ART_KEY, 'off');
  expect(impactArt('bite', 'neutral')).toBeNull();
});
