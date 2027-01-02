// Hesap sayfası: oturum yoksa giriş sayfasına; yöneticiye hesaplar ve denetim kaydı.
window.Kisisel.baslat(me => {
  if (!me) { location.replace('/giris.html'); return; }
  document.querySelectorAll('[data-yonetici]').forEach(b => b.classList.toggle('hidden', !me.admin));
  const alt = document.getElementById('hesapAlt'), ad = Object.assign(document.createElement('span'), { textContent: me.name, translate: false });
  alt.replaceChildren(ad, ` · ${me.admin ? 'Yönetici' : 'Kullanıcı'} · hesap yalnız MissingBrick içindir; ALACHEM hesabından ayrıdır.`);
});
