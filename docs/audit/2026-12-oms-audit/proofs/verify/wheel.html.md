# wheel.html

A scratch page (not the app) used by the independent reader of A-135 to show the browser fact: a focused number box under the pointer changes its value on a wheel notch.

```html
<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>wheel on a focused number box</title>
<style>
  body { margin: 0; font: 16px sans-serif; }
  #root { padding: 40px; height: 4000px; }
  input { display: block; width: 240px; height: 40px; margin-top: 200px; font-size: 16px; }
</style>
</head>
<body>
<div id="root">
  <input id="amount" type="number" step="1" value="250">
</div>
<script>
  // Variants, chosen by the hash:
  //   #react  — a passive wheel listener on the root container and one on window (what a React 19 root and an idle watcher attach)
  //   #bare   — no wheel listener anywhere
  //   #guard  — as #react, plus the proposed fix on the box: blur on wheel
  const variant = location.hash.slice(1) || 'react';
  const root = document.getElementById('root');
  const box = document.getElementById('amount');
  window.__wheelSeen = 0;
  if (variant === 'react' || variant === 'guard') {
    root.addEventListener('wheel', () => { window.__wheelSeen += 1; }, { passive: true });
    window.addEventListener('wheel', () => {}, { passive: true });
  }
  if (variant === 'guard') {
    box.addEventListener('wheel', (e) => { e.currentTarget.blur(); });
  }
  window.__ready = true;
</script>
</body>
</html>
```
