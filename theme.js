/* Teme: Auto (prati telefon), Svetla, Tamna, Crna (OLED) i Auto po suncu (tamno od zalaska do izlaska sunca).
   Učitava se u <head> da ne bi bilo svetlog "treptaja" pri otvaranju. Lokacija se koristi samo za račun zalaska/izlaska
   na ovom uređaju i ne šalje se nigde. */
(function () {
  var LS = localStorage, root = document.documentElement, mq = window.matchMedia('(prefers-color-scheme: dark)');
  function hm(s, d) { var m = /^(\d{1,2}):(\d{2})$/.exec(s || d); return m ? (+m[1]) * 60 + (+m[2]) : 0; }
  /* NOAA: vreme izlaska/zalaska sunca; vraća minute lokalnog vremena ili null (polarni dan/noć) */
  function sunMinutes(lat, lon, d, rising) {
    var rad = Math.PI / 180, N = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5), lngHour = lon / 15;
    var t = N + ((rising ? 6 : 18) - lngHour) / 24, M = 0.9856 * t - 3.289;
    var L = (M + 1.916 * Math.sin(M * rad) + 0.020 * Math.sin(2 * M * rad) + 282.634 + 360) % 360;
    var RA = (Math.atan(0.91764 * Math.tan(L * rad)) / rad + 360) % 360;
    RA += Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90; RA /= 15;
    var sinDec = 0.39782 * Math.sin(L * rad), cosDec = Math.cos(Math.asin(sinDec));
    var cosH = (Math.cos(90.833 * rad) - sinDec * Math.sin(lat * rad)) / (cosDec * Math.cos(lat * rad));
    if (cosH > 1 || cosH < -1) return null;
    var H = (rising ? 360 - Math.acos(cosH) / rad : Math.acos(cosH) / rad) / 15;
    var UT = (((H + RA - 0.06571 * t - 6.622 - lngHour) % 24) + 24) % 24;
    var when = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) + UT * 3600e3);
    return when.getHours() * 60 + when.getMinutes();
  }
  function isNight() {
    var n = new Date(), now = n.getHours() * 60 + n.getMinutes(), from, to, g = null;
    try { g = JSON.parse(LS.geo || 'null'); } catch (e) { g = null; }
    if (g && isFinite(g.lat) && isFinite(g.lon)) {
      var rise = sunMinutes(g.lat, g.lon, n, true), set = sunMinutes(g.lat, g.lon, n, false);
      if (rise != null && set != null) { to = rise; from = set; }
    }
    if (from == null) { from = hm(LS.nightFrom, '19:00'); to = hm(LS.nightTo, '07:00'); }
    return from > to ? (now >= from || now < to) : (now >= from && now < to);
  }
  function effective() {
    var m = LS.theme || 'auto';
    if (m === 'light' || m === 'dark' || m === 'black') return m;
    if (m === 'sun') return isNight() ? (LS.nightStyle === 'black' ? 'black' : 'dark') : 'light';
    return mq.matches ? 'dark' : 'light';
  }
  function apply() { var e = effective(); if (root.dataset.theme !== e) root.dataset.theme = e; }
  window.Theme = {
    apply: apply, effective: effective, sunMinutes: sunMinutes,
    set: function (k, v) { LS[k] = v; apply(); },
    useLocation: function () {
      return new Promise(function (res, rej) {
        if (!navigator.geolocation) return rej(new Error('no geolocation'));
        navigator.geolocation.getCurrentPosition(function (p) { LS.geo = JSON.stringify({ lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2) }); apply(); res(JSON.parse(LS.geo)); }, rej, { timeout: 15000, maximumAge: 864e5 });
      });
    },
    clearLocation: function () { delete LS.geo; apply(); },
  };
  apply();
  (mq.addEventListener ? mq.addEventListener('change', apply) : mq.addListener(apply));
  setInterval(apply, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) apply(); });
})();
