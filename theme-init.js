(function () {
  var saved = localStorage.getItem('bebomane-theme');
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.setAttribute('data-theme', saved);
  }
})();
