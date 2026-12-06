/**
 * The RFP proposal as a slide deck — DESIGN only. The documents service draws it
 * (`documents.render({ format: 'pptx', content: { slides } })`); this module decides what goes on each slide.
 *
 * One title slide, then one slide per section of `rfpDocSlides`, so a slide cannot quote a number the PDF does not.
 */

import type { DeckSpec, SlideElement, SlideSpec } from '@builderforce/document-contract';
import type { RfpDocSlide } from './rfpBranding';
import type { BrandPalette } from './types';

const PPTX_FONT = 'Arial';

/** pptxgenjs wants 6-digit hex without `#`; palettes store CSS hex. */
export function pptxHex(css: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(css.trim());
  return m?.[1] ? m[1].toUpperCase() : '111827';
}

function titleSlide(opts: { title: string; subtitle: string; badgeLabel: string; badgeValue: string; primary: string }): SlideSpec {
  const elements: SlideElement[] = [
    {
      type: 'text',
      content: opts.title,
      options: { x: 0.6, y: 1.5, w: 8.8, h: 1.3, fontSize: 28, bold: true, color: 'FFFFFF', fontFace: PPTX_FONT },
    },
  ];
  if (opts.subtitle) {
    elements.push({
      type: 'text',
      content: opts.subtitle,
      options: { x: 0.6, y: 2.9, w: 8.8, h: 0.5, fontSize: 14, color: 'E0E7FF', fontFace: PPTX_FONT },
    });
  }
  elements.push(
    {
      type: 'text',
      content: opts.badgeLabel,
      options: { x: 0.6, y: 3.6, w: 8.8, h: 0.28, fontSize: 11, color: 'E0E7FF', fontFace: PPTX_FONT },
    },
    {
      type: 'text',
      content: opts.badgeValue,
      options: { x: 0.6, y: 3.9, w: 8.8, h: 0.5, fontSize: 24, bold: true, color: 'FFFFFF', fontFace: PPTX_FONT },
    },
  );
  return { background: opts.primary, elements };
}

function contentSlide(slide: RfpDocSlide, theme: { primary: string; secondary: string; ink: string; bg: string }): SlideSpec {
  const elements: SlideElement[] = [
    {
      type: 'text',
      content: slide.title || ' ',
      options: { x: 0.5, y: 0.28, w: 9, h: 0.5, fontSize: 20, bold: true, color: theme.ink, fontFace: PPTX_FONT },
    },
    {
      type: 'shape',
      shape: 'line',
      options: { x: 0.5, y: 0.82, w: 9, h: 0, line: { color: theme.primary, width: 2 } },
    },
  ];

  let y = 1.0;
  const maxY = 5.2;

  if (slide.paragraphs.length) {
    const text = slide.paragraphs.join('\n\n');
    const h = Math.min(1.8, 0.22 * Math.ceil(text.length / 90) + 0.35);
    elements.push({
      type: 'text',
      content: text,
      options: { x: 0.5, y, w: 9, h, fontSize: 14, color: theme.ink, fontFace: PPTX_FONT, valign: 'top' },
    });
    y += h + 0.12;
  }

  if (slide.bullets.length && y < maxY) {
    const n = Math.min(slide.bullets.length, 8);
    const h = Math.min(2.2, 0.32 * n + 0.15);
    elements.push({
      type: 'text',
      content: slide.bullets.slice(0, 8).map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
      options: { x: 0.6, y, w: 8.8, h, fontSize: 14, color: theme.ink, fontFace: PPTX_FONT, valign: 'top' },
    });
    y += h + 0.12;
  }

  if (slide.tables.length && y < maxY) {
    for (const table of slide.tables) {
      if (y >= maxY) break;
      const head = table.head.map((cell) => ({
        text: cell,
        options: { bold: true, color: 'FFFFFF', fill: { color: theme.secondary }, fontSize: 10 },
      }));
      const rows = table.rows.slice(0, 8).map((r) =>
        table.head.map((_, i) => ({ text: r[i] ?? '', options: { color: theme.ink, fontSize: 10 } })),
      );
      const tableH = Math.min(2.4, 0.28 * (rows.length + 1) + 0.1);
      elements.push({
        type: 'table',
        rows: [head, ...rows],
        options: { x: 0.5, y, w: 9, border: { type: 'solid', color: 'E5E7EB', pt: 1 }, fontFace: PPTX_FONT, autoPage: false },
      });
      y += tableH + 0.12;
    }
  }

  return { background: theme.bg, elements };
}

/** The proposal deck: blended primary paints the title slide, blended secondary the table header bands. */
export function buildRfpDeckSpec(opts: {
  title: string;
  subtitle: string;
  badgeLabel: string;
  badgeValue: string;
  blended: BrandPalette;
  slides: RfpDocSlide[];
}): DeckSpec {
  const primary = pptxHex(opts.blended.primary);
  const theme = {
    primary,
    secondary: pptxHex(opts.blended.secondary),
    ink: pptxHex(opts.blended.text),
    bg: pptxHex(opts.blended.background),
  };
  return {
    layout: 'LAYOUT_16x9',
    slides: [
      titleSlide({ title: opts.title, subtitle: opts.subtitle, badgeLabel: opts.badgeLabel, badgeValue: opts.badgeValue, primary }),
      ...opts.slides.map((slide) => contentSlide(slide, theme)),
    ],
  };
}
