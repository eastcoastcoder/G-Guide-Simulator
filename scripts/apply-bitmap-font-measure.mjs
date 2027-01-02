import fs from 'node:fs';
import path from 'node:path';

const customPaintMarker = '// g-guide-bitmap-font';

function patchFile(relativePath, replacements) {
  const filePath = path.resolve(relativePath);
  let source = fs.readFileSync(filePath, 'utf8');
  const hadMarker = source.includes(customPaintMarker);
  if (hadMarker) {
    source = source
      .replace('import android.graphics.Paint\n', '')
      .replaceAll('        // g-guide-bitmap-font\n', '')
      .replaceAll('      // g-guide-bitmap-font\n', '')
      .replaceAll('        isEmbeddedBitmapText = true\n', '')
      .replaceAll('          hinting = Paint.HINTING_ON\n', '')
      .replaceAll('        paint.isEmbeddedBitmapText = true\n', '')
      .replaceAll('        paint.hinting = Paint.HINTING_ON\n', '');
  }
  let changed = false;
  for (const [from, to] of replacements) {
    if (!source.includes(from)) {
      continue;
    }
    if (source.includes(to)) {
      continue;
    }
    source = source.replace(from, to);
    changed = true;
  }
  if (changed || hadMarker) {
    fs.writeFileSync(filePath, source);
  }
  return changed;
}

patchFile(
  'node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/views/text/internal/span/CustomStyleSpan.kt',
  [],
);

patchFile(
  'node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/views/text/TextLayoutManager.kt',
  [],
);
