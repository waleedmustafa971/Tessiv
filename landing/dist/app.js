(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduced && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('js');
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('visible'); observer.unobserve(entry.target); }
    }), {threshold: 0.08});
    document.querySelectorAll('.reveal').forEach(element => observer.observe(element));
  }
  const film = document.getElementById('film');
  const video = document.getElementById('tessiv-film');
  const showFilm = () => { film.hidden = false; };
  const hideFilm = () => { film.hidden = true; };
  video.addEventListener('loadeddata', showFilm);
  video.addEventListener('error', hideFilm);
  video.querySelector('source').addEventListener('error', hideFilm);
  if (video.readyState >= 2 && !video.error) showFilm();
  fetch('release.json', {cache: 'no-cache'}).then(response => {
    if (!response.ok) throw new Error('Release unavailable');
    return response.json();
  }).then(release => {
    if (!release.verified || !/^downloads\/[a-z0-9.-]+\.apk$/.test(release.file) || !/^[a-f0-9]{64}$/.test(release.sha256)) return;
    const link = document.getElementById('apk-download');
    link.href = release.file; link.download = release.file.split('/').pop();
    link.classList.remove('disabled'); link.removeAttribute('aria-disabled'); link.removeAttribute('tabindex');
    document.getElementById('download-status').textContent = 'Free pilot build ' + release.version + '. Everything runs on your phone. ' + (release.bytes / 1048576).toFixed(1) + ' MB download.';
    document.getElementById('apk-integrity').textContent = 'SHA-256: ' + release.sha256;
  }).catch(() => {});
})();
