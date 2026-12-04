import PptxGenJS from 'pptxgenjs';
import type { ManualDocument } from '../types';
import { formatCoverMetadata, getTipHeading } from './slideLabels';

const FONT_FAMILY = 'Yu Gothic UI';

export async function exportManualToPptx(manual: ManualDocument): Promise<void> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in (16:9)
  pptx.author = 'AutoManual Studio';
  pptx.title = manual.title;
  pptx.subject = manual.subtitle;

  const tipHeading = getTipHeading(manual.language);
  const coverMeta = formatCoverMetadata(
    manual.createdAt,
    manual.slides.length,
    manual.language,
    manual.tone
  );

  // --- Cover Slide (Clean Bright White Executive Theme) ---
  const cover = pptx.addSlide();
  cover.background = { color: 'FFFFFF' };

  // Top accent gradient strip (two-tone bars)
  cover.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 9.0,
    h: 0.1,
    fill: { color: '4F46E5' },
    line: { color: '4F46E5', width: 0 },
  });
  cover.addShape(pptx.ShapeType.rect, {
    x: 9.0,
    y: 0,
    w: 4.333,
    h: 0.1,
    fill: { color: '06B6D4' },
    line: { color: '06B6D4', width: 0 },
  });

  // Category badge
  cover.addShape(pptx.ShapeType.roundRect, {
    x: 0.85,
    y: 1.05,
    w: 2.8,
    h: 0.36,
    rectRadius: 0.18,
    fill: { color: 'EEF2FF' },
    line: { color: 'C7D2FE', width: 1 },
  });
  cover.addText('VIDEO OPERATION MANUAL', {
    x: 0.85,
    y: 1.05,
    w: 2.8,
    h: 0.36,
    fontFace: FONT_FAMILY,
    fontSize: 10,
    bold: true,
    color: '4338CA',
    align: 'center',
    valign: 'middle',
  });

  cover.addText(manual.title || 'Operation Manual', {
    x: 0.85,
    y: 1.65,
    w: 11.6,
    h: 1.35,
    fontFace: FONT_FAMILY,
    fontSize: 34,
    bold: true,
    color: '0F172A',
    valign: 'top',
  });

  cover.addText(manual.subtitle || '', {
    x: 0.85,
    y: 3.0,
    w: 11.6,
    h: 0.65,
    fontFace: FONT_FAMILY,
    fontSize: 16,
    color: '475569',
    valign: 'top',
  });

  // Summary Card
  cover.addShape(pptx.ShapeType.roundRect, {
    x: 0.85,
    y: 3.9,
    w: 11.6,
    h: 2.0,
    rectRadius: 0.12,
    fill: { color: 'F8FAFC' },
    line: { color: 'E2E8F0', width: 1 },
  });
  cover.addText('OVERVIEW', {
    x: 1.15,
    y: 4.1,
    w: 3.0,
    h: 0.3,
    fontFace: FONT_FAMILY,
    fontSize: 10,
    bold: true,
    color: '4F46E5',
  });
  cover.addText(manual.summary || '', {
    x: 1.15,
    y: 4.45,
    w: 11.0,
    h: 1.25,
    fontFace: FONT_FAMILY,
    fontSize: 14,
    color: '334155',
    valign: 'top',
  });

  // Metadata footer
  cover.addText(coverMeta, {
    x: 0.85,
    y: 6.55,
    w: 11.6,
    h: 0.4,
    fontFace: FONT_FAMILY,
    fontSize: 11,
    color: '64748B',
  });

  // --- Step Slides ---
  const totalSlides = manual.slides.length + 1;

  manual.slides.forEach((slide, index) => {
    const s = pptx.addSlide();
    s.background = { color: 'FFFFFF' };

    // Top bar
    s.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 13.333,
      h: 0.08,
      fill: { color: '4F46E5' },
      line: { color: '4F46E5', width: 0 },
    });

    // Step pill (no video timestamp in PowerPoint)
    s.addShape(pptx.ShapeType.roundRect, {
      x: 0.65,
      y: 0.42,
      w: 1.3,
      h: 0.36,
      rectRadius: 0.18,
      fill: { color: '4F46E5' },
      line: { color: '4F46E5', width: 0 },
    });
    s.addText(`STEP ${String(index + 1).padStart(2, '0')}`, {
      x: 0.65,
      y: 0.42,
      w: 1.3,
      h: 0.36,
      fontFace: FONT_FAMILY,
      fontSize: 11,
      bold: true,
      color: 'FFFFFF',
      align: 'center',
      valign: 'middle',
    });

    // Slide title
    s.addText(slide.title, {
      x: 0.65,
      y: 0.92,
      w: 12.0,
      h: 0.65,
      fontFace: FONT_FAMILY,
      fontSize: 22,
      bold: true,
      color: '0F172A',
      valign: 'middle',
    });

    // Divider line
    s.addShape(pptx.ShapeType.rect, {
      x: 0.65,
      y: 1.62,
      w: 12.03,
      h: 0.015,
      fill: { color: 'E2E8F0' },
      line: { color: 'E2E8F0', width: 0 },
    });

    // Left: Screenshot card
    s.addShape(pptx.ShapeType.roundRect, {
      x: 0.65,
      y: 1.88,
      w: 7.15,
      h: 4.75,
      rectRadius: 0.1,
      fill: { color: '0F172A' },
      line: { color: 'CBD5E1', width: 1 },
    });

    if (slide.screenshotDataUrl) {
      s.addImage({
        data: slide.screenshotDataUrl,
        x: 0.75,
        y: 1.98,
        w: 6.95,
        h: 4.55,
        sizing: { type: 'contain', w: 6.95, h: 4.55 },
      });
    } else {
      s.addText('No Screenshot', {
        x: 0.75,
        y: 1.98,
        w: 6.95,
        h: 4.55,
        fontFace: FONT_FAMILY,
        fontSize: 14,
        color: '64748B',
        align: 'center',
        valign: 'middle',
      });
    }

    // Right: Explanation card
    const hasTip = Boolean(slide.tip && slide.tip.trim());
    const contentHeight = hasTip ? 3.25 : 4.75;

    s.addShape(pptx.ShapeType.roundRect, {
      x: 8.05,
      y: 1.88,
      w: 4.63,
      h: contentHeight,
      rectRadius: 0.1,
      fill: { color: 'F8FAFC' },
      line: { color: 'E2E8F0', width: 1 },
    });

    if (slide.isBulletMode && slide.bullets.length > 0) {
      const bulletItems = slide.bullets.map((b) => ({
        text: b,
        options: {
          bullet: { code: '2022' },
          color: '1E293B',
          fontSize: 13,
          fontFace: FONT_FAMILY,
          breakLine: true,
          paraSpaceAfter: 8,
        },
      }));
      s.addText(bulletItems, {
        x: 8.28,
        y: 2.08,
        w: 4.18,
        h: contentHeight - 0.4,
        valign: 'top',
      });
    } else {
      s.addText(slide.body || '', {
        x: 8.28,
        y: 2.08,
        w: 4.18,
        h: contentHeight - 0.4,
        fontFace: FONT_FAMILY,
        fontSize: 13.5,
        color: '1E293B',
        valign: 'top',
        lineSpacingMultiple: 1.35,
      });
    }

    if (hasTip) {
      s.addShape(pptx.ShapeType.roundRect, {
        x: 8.05,
        y: 5.3,
        w: 4.63,
        h: 1.33,
        rectRadius: 0.1,
        fill: { color: 'EEF2FF' },
        line: { color: 'C7D2FE', width: 1 },
      });
      s.addText(tipHeading, {
        x: 8.25,
        y: 5.42,
        w: 4.2,
        h: 0.28,
        fontFace: FONT_FAMILY,
        fontSize: 9.5,
        bold: true,
        color: '4338CA',
      });
      s.addText(slide.tip, {
        x: 8.25,
        y: 5.72,
        w: 4.23,
        h: 0.82,
        fontFace: FONT_FAMILY,
        fontSize: 11.5,
        color: '312E81',
        valign: 'top',
      });
    }

    // Footer
    s.addText(manual.title, {
      x: 0.65,
      y: 6.95,
      w: 9.5,
      h: 0.35,
      fontFace: FONT_FAMILY,
      fontSize: 9.5,
      color: '94A3B8',
    });
    s.addText(`${index + 2} / ${totalSlides}`, {
      x: 11.2,
      y: 6.95,
      w: 1.48,
      h: 0.35,
      fontFace: FONT_FAMILY,
      fontSize: 9.5,
      color: '64748B',
      align: 'right',
    });
  });

  const safeFileName = (manual.title || 'manual')
    .replace(/[\\/:*?"<>|]/g, '_')
    .slice(0, 60);
  await pptx.writeFile({ fileName: `${safeFileName}.pptx`, compression: true });
}
