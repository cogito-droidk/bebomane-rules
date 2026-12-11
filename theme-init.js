(function () {
  var saved = localStorage.getItem('bebomane-theme');
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.setAttribute('data-theme', saved);
  }
  var allowedColors = { green: 1, navy: 1, crimson: 1, royal_blue: 1, amber: 1, slate: 1 };
  try {
    var params = new URLSearchParams(window.location.search);
    var qColor = params.get('color') || params.get('themeColor');
    if (qColor && allowedColors[qColor]) {
      document.documentElement.setAttribute('data-theme-color', qColor);
    }
  } catch (e) {}
})();
