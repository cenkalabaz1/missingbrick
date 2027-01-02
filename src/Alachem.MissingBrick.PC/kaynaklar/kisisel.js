// MissingBrick hesap ekranları: giriş, kayıt, hesabım, hesaplar, denetim kaydı.
// bildirim.js'ten SONRA, uygulamanın kendi betiklerinden ÖNCE yüklenir. Satır içi stil/betik yok (CSP).
//  - Değiştiren /api/ isteklerine X-Alachem başlığı ekler (sahte istek koruması).
//  - Hesap: /api/hesap/durum. Hesap zorunluysa giriş ekranı; değilse misafir kullanım + üst çubukta "Giriş yap".
//  - Tema: Sistem / Açık / Koyu (html[data-theme]); hesaplıysa hesaba, değilse tarayıcıya kaydedilir.
(() => {
  'use strict';
  const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ts = v => v ? new Date(v).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  const IZGARA = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/></svg>';

  // ---------------------------------------------------------------- istek başlığı
  const oncekiFetch = window.fetch.bind(window);
  window.fetch = (girdi, secenek = {}) => {
    const yol = typeof girdi === 'string' ? girdi : (girdi?.url || '');
    const yontem = (secenek.method || girdi?.method || 'GET').toUpperCase();
    if (yol.includes('/api/') && yontem !== 'GET' && yontem !== 'HEAD') {
      const h = new Headers(secenek.headers || (typeof girdi === 'object' ? girdi.headers : undefined));
      h.set('X-Alachem', '1'); secenek = { credentials: 'same-origin', ...secenek, headers: h };
    }
    return oncekiFetch(girdi, secenek).then(r => { if (r.status === 401 && durum && durum.required && !yol.includes('/api/hesap/')) kapiGoster(); return r });
  };

  async function api(yol, govde) {
    const r = await fetch(yol, govde === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(govde) });
    let x = {}; try { x = await r.json() } catch (_) { }
    if (!r.ok) throw Object.assign(Error(x.error || 'Hata ' + r.status), { durum: r.status, kod: x.kod === true });
    return x;
  }
  const bildir = (m, tur = 'bilgi') => window.alachemBildir ? window.alachemBildir(m, tur, tur === 'bilgi' ? 3500 : 8000) : alert(m);

  // ---------------------------------------------------------------- tema
  const TEMA_ANAHTAR = 'alachem-tema';
  function temaUygula(t) {
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
    document.querySelectorAll('[data-kisisel="tema"]').forEach(s => { s.value = t || 'auto' });
  }
  function temaOku() { try { return localStorage.getItem(TEMA_ANAHTAR) || 'auto' } catch (_) { return 'auto' } }
  async function temaKaydet(t) {
    try { localStorage.setItem(TEMA_ANAHTAR, t) } catch (_) { }
    temaUygula(t);
    if (durum?.me) { try { await api('/api/hesap/profil', { preferences: { tema: t } }) } catch (_) { } }
  }
  temaUygula(temaOku());

  // ---------------------------------------------------------------- pencere
  function pencere(baslik, html, genis) {
    let m = document.getElementById('kisiselModal');
    if (!m) {
      m = document.createElement('div'); m.id = 'kisiselModal'; m.className = 'modal hidden';
      m.innerHTML = '<div class="sheet ks-sheet" role="dialog" aria-modal="true"></div>'; document.body.appendChild(m);
      m.addEventListener('click', ev => { if (ev.target === m || ev.target.closest('[data-ks="kapat"]')) m.classList.add('hidden') });
      document.addEventListener('keydown', ev => { if (ev.key === 'Escape') m.classList.add('hidden') });
    }
    const s = m.firstElementChild; s.classList.toggle('wide', !!genis); s.onclick = null;   // önceki pencerenin tık işleyicisi kalmasın
    s.innerHTML = `<h2>${e(baslik)}<button type="button" class="ghost icon ks-x" data-ks="kapat" aria-label="Kapat"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg></button></h2>${html}`;
    m.classList.remove('hidden'); return s;
  }
  const pencereKapat = () => document.getElementById('kisiselModal')?.classList.add('hidden');

  // ---------------------------------------------------------------- giriş / kayıt
  let durum = null, hazirCb = null;
  /** Uygulama yasal metin bildirdiyse (KISISEL_TANIT.yasal = {surum, adres}) kayıtta zorunlu onay kutusu. */
  function yasalOnay() {
    const y = window.KISISEL_TANIT?.yasal; if (!y?.surum) return '';
    return `<label class="ks-hatirla ks-onay"><input type="checkbox" name="consent" value="${e(y.surum)}" required> <span><a href="${e(y.adres)}#kosullar" data-ks-yasal="kosullar">Kullanım koşullarını</a> okudum ve kabul ediyorum; <a href="${e(y.adres)}#kvkk" data-ks-yasal="kvkk">KVKK aydınlatma metnini</a> okudum.</span></label>`;
  }
  function yasalBag() {
    const y = window.KISISEL_TANIT?.yasal; if (!y?.adres) return '';
    return `<p class="ks-yasal-bag"><a href="${e(y.adres)}#kvkk" data-ks-yasal="kvkk">KVKK aydınlatma metni</a> · <a href="${e(y.adres)}#kosullar" data-ks-yasal="kosullar">Kullanım koşulları</a> · <a href="${e(y.adres)}#gizlilik" data-ks-yasal="gizlilik">Gizlilik ve çerezler</a></p>`;
  }
  // Şifremi unuttum: e-posta yok. İstek yöneticiye gider, verdiği kodla yeni şifre konur.
  const SIFRE_FORMU = {
    unuttum: `<form data-ks-form="unuttum"><h3>Şifremi unuttum</h3><p class="small">Kullanıcı adını ya da e-postanı yaz. İsteğin yöneticiye gider, o da sana bir kod verir. Setlerin silinmez.</p>
      <label>Kullanıcı adı ya da e-posta<input name="username" required maxlength="100" autocomplete="username" autocapitalize="none" spellcheck="false"></label>
      <button class="primary">İstek gönder</button><p class="msg" role="status"></p><button type="button" data-ks-kip="kod">Kodum var</button></form>`,
    kod: `<form data-ks-form="kod"><h3>Yeni şifreni koy</h3><p class="small">Yöneticinin verdiği kodu yaz. Kod 30 dakika geçerlidir ve bir kez kullanılır.</p>
      <label>Kullanıcı adı ya da e-posta<input name="username" required maxlength="100" autocomplete="username" autocapitalize="none" spellcheck="false"></label>
      <label>Kod<input name="code" class="ks-kod" required maxlength="20" pattern="[\\s\\-]*([2-9A-HJ-NP-Za-hj-np-z][\\s\\-]*){8}" title="8 harf ve rakam, örnek: ABCD-2345" placeholder="XXXX-XXXX" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false"></label>
      <label>Yeni şifre<input name="password" type="password" required minlength="15" maxlength="256" autocomplete="new-password" placeholder="En az 15 karakter"></label>
      <label>Yeni şifre (tekrar)<input name="again" type="password" required maxlength="256" autocomplete="new-password"></label>
      <button class="primary">Şifreyi değiştir</button><p class="msg" role="status"></p></form>`,
  };
  function formHtml(kip) {
    return SIFRE_FORMU[kip] || (kip === 'kayit'
      ? `<form data-ks-form="kayit"><label>Ad soyad<input name="name" required maxlength="100" autocomplete="name"></label>
         <label>Kullanıcı adı<input name="username" required pattern="[a-z0-9_.@+\\-]{3,100}" autocomplete="username" title="küçük harf, rakam, . _ @ + -"></label>
         <div class="ks-grid2"><label>E-posta<input name="email" type="email" maxlength="200" autocomplete="email"></label><label>Telefon<input name="phone" maxlength="40" autocomplete="tel"></label></div>
         <label>Parola<input name="password" type="password" required minlength="15" maxlength="256" autocomplete="new-password" placeholder="En az 15 karakter"></label>
         ${yasalOnay()}<button class="primary">Kayıt ol</button><p class="msg"></p>
         <p class="small">Hesabınız hemen açılır. Hesap yalnız ${e(durum?.appName)} içindir; ALACHEM hesabınızdan ayrıdır.</p></form>`
      : `<form data-ks-form="giris"><label>Kullanıcı adı ya da e-posta<input name="username" required autocomplete="username" autofocus></label>
         <label>Parola<input name="password" type="password" required autocomplete="current-password"></label>
         <label data-ks-kod hidden>Doğrulama kodu<input name="code" maxlength="20" autocomplete="one-time-code" autocapitalize="none" spellcheck="false" placeholder="6 hane ya da yedek kod"></label>
         <label class="ks-hatirla"><input type="checkbox" name="remember" ${hatirlaOku() === '0' ? '' : 'checked'}> Beni hatırla</label>
         <button class="primary">Giriş yap</button><p class="msg" role="status"></p><button type="button" class="ghost ks-unuttum" data-ks-kip="unuttum">Şifremi unuttum</button></form>`);
  }
  function sekmeler(kip) {
    if (SIFRE_FORMU[kip]) return `<button type="button" class="ghost ks-geri" data-ks-kip="${kip === 'kod' ? 'unuttum' : 'giris'}">← Geri</button>`;
    return `<div class="ac-tabs"><button type="button" class="${kip === 'giris' ? 'on' : ''}" data-ks-kip="giris">Giriş</button><button type="button" class="${kip === 'kayit' ? 'on' : ''}" data-ks-kip="kayit">Kayıt ol</button></div>`;
  }
  // "Girişi hatırla": kutu baştan işaretli, soru sorulmaz; kaldırılırsa bu seçim bu bilgisayarda saklanır.
  const hatirlaAnahtar = () => 'ks-hatirla-' + (durum?.app || location.port);
  function hatirlaOku() { try { return localStorage.getItem(hatirlaAnahtar()) } catch (_) { return null } }
  function hatirlaYaz(v) { try { localStorage.setItem(hatirlaAnahtar(), v) } catch (_) { } }
  // Bu pencerede giriş yapıldı işareti (sessionStorage: pencere kapanınca silinir).
  const pencereAnahtar = () => 'ks-pencere-' + (durum?.app || location.port);
  function pencereOturumu() { try { return sessionStorage.getItem(pencereAnahtar()) === '1' } catch (_) { return true } }
  function pencereOturumuYaz() { try { sessionStorage.setItem(pencereAnahtar(), '1') } catch (_) { } }
  async function formGonder(f) {
    const msg = f.querySelector('.msg'); msg.className = 'msg'; msg.textContent = '';
    const d = Object.fromEntries(new FormData(f)), dugme = f.querySelector('button.primary');
    if (dugme.disabled) return; dugme.disabled = true;
    try {
      if (f.dataset.ksForm === 'unuttum') { await sifre('unuttum', { username: d.username }); msg.className = 'msg ok'; msg.textContent = 'Bu adla bir hesap varsa isteğin yöneticiye gitti; sana 8 haneli bir kod verecek. Kod gelmezse yazdığın adı denetle.'; return }
      if (f.dataset.ksForm === 'kod') {
        if (d.password !== d.again) { msg.textContent = 'Yeni şifreler aynı değil.'; return }
        await sifre('yenile', { username: d.username, code: d.code, password: d.password });
        const m = kipAc(f.closest('.ks-auth-host'), 'giris').querySelector('.msg'); m.className = 'msg ok'; m.textContent = 'Şifren değişti. Yeni şifrenle gir.'; return
      }
      if (f.dataset.ksForm === 'giris') {
        const hatirla = !!f.querySelector('[name=remember]')?.checked; hatirlaYaz(hatirla ? '1' : '0');
        await api('/api/hesap/giris', { username: d.username, password: d.password, remember: hatirla, code: d.code || undefined }); pencereOturumuYaz(); location.reload(); return
      }
      // Sunucu daha eskiyse onun istediği metin sürümü gider, yoksa kayıt kapanırdı
      if (d.consent && durum?.legal && durum.legal < d.consent) d.consent = durum.legal;
      const r = await api('/api/hesap/kayit', d);
      if (r.status === 'etkin') { pencereOturumuYaz(); location.reload(); return }
      msg.className = 'msg ok'; msg.textContent = 'Kaydınız alındı; şimdi giriş yapabilirsiniz.'; f.reset();
    } catch (err) {
      const k = f.querySelector('[data-ks-kod]'); if (k && err.kod) k.hidden = false; if (k && !k.hidden) { k.lastElementChild.value = ''; k.lastElementChild.focus() }
      msg.textContent = err.durum ? err.message : 'Sunucuya ulaşılamıyor. Biraz sonra yeniden dene.'
    } finally { dugme.disabled = false }
  }
  /** Eski sunucu bu uçları bilmez. */
  async function sifre(yol, govde) { try { await api('/api/sifre/' + yol, govde) } catch (err) { if ([401, 404, 405].includes(err.durum)) err.message = 'Sunucunun güncellenmesi gerekiyor.'; throw err } }
  /** Giriş kutusunda başka forma geçer; yazılan kullanıcı adı kalır. */
  function kipAc(kap, kip) {
    const ad = kap.querySelector('[name=username]')?.value || '';
    kap.innerHTML = sekmeler(kip) + formHtml(kip);
    const k = kap.querySelector('[name=username]'); k.value = ad;
    if (matchMedia('(pointer: fine)').matches) (ad && kap.querySelector('[name=code], [name=password]') || kap.querySelector('input')).focus();
    return kap;
  }
  document.addEventListener('submit', ev => { const f = ev.target.closest('[data-ks-form]'); if (f) { ev.preventDefault(); formGonder(f) } });
  // Yasal metin bağlantıları: uygulamadan çıkmadan, üstte açılan pencerede (onay kutusu da işaretlenmez).
  document.addEventListener('click', ev => {
    const a = ev.target.closest?.('[data-ks-yasal]');
    if (!a || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0 || !window.ALACHEM_YASAL?.ac) return;
    ev.preventDefault(); ev.stopImmediatePropagation(); window.ALACHEM_YASAL.ac(a.dataset.ksYasal);
  }, true);
  document.addEventListener('click', ev => {
    const k = ev.target.closest('[data-ks-kip]');
    if (k) kipAc(k.closest('.ks-auth-host'), k.dataset.ksKip);
  });

  function kapiGoster(kip = 'giris') {
    let g = document.getElementById('kisiselKapi');
    if (!g) { g = document.createElement('div'); g.id = 'kisiselKapi'; document.body.prepend(g) }
    document.querySelectorAll('[data-kisisel-app]').forEach(x => x.classList.add('hidden'));
    const a = window.KISISEL_TANIT || {};
    g.innerHTML = `<div class="ac-auth"><section class="ac-auth-art"><div class="ac-brand"><span class="ac-mark">${a.logo || IZGARA}</span><div><b>${e(durum?.appName)}</b><small>Kişisel araç · ALACHEM</small></div></div>
      <div><h1>${e(a.baslik || durum?.appName)}</h1><p>${e(a.aciklama || '')}</p><div class="ac-auth-points">${(a.maddeler || []).map(m => `<div><span class="ks-dot"></span><span>${e(m)}</span></div>`).join('')}</div></div>
      <footer>© ${new Date().getFullYear()} ALACHEM</footer></section>
      <section class="ac-auth-form"><div class="ac-auth-card ks-auth-host-wrap"><div class="ks-auth-baslik">${a.logoBuyuk ? `<span class="ks-auth-logo">${a.logoBuyuk}</span>` : ''}<div><span class="eyebrow">${e(durum?.appName)}</span><h2>Hoş geldiniz</h2></div></div>
      <p class="lead">${durum?.required ? 'Bu uygulama hesapla kullanılır.' : 'Hesap isteğe bağlı: kişisel bilgileriniz ve tercihleriniz hesabınızda saklanır.'}</p>
      <div class="ks-auth-host">${sekmeler(durum && !durum.hasAdmin ? 'kayit' : kip)}${formHtml(durum && !durum.hasAdmin ? 'kayit' : kip)}</div>
      ${durum?.required ? '' : '<p class="small"><button type="button" class="ghost sm" data-ks="misafir">Hesapsız devam et</button></p>'}${yasalBag()}<p class="giris-surum" id="girisSurum"></p></div></section></div>`;
    g.firstElementChild.append(window.Dil.dugme());
    window.MB_PC.durum().then(pc => { g.querySelector('#girisSurum').textContent = pc?.surum ? `Sürüm ${pc.surum} · sunucu ${durum?.surum || '—'}` : `Sürüm ${durum?.surum || '—'}`; });
    g.classList.remove('hidden');
  }

  // ---------------------------------------------------------------- hesap menüsü (üst çubuk)
  function hesapDugmesi() {
    const yer = document.querySelector('[data-kisisel="hesap"]'); if (!yer) return;
    if (!durum.me) { yer.innerHTML = `<button type="button" class="sm" data-ks="giris-ac">Giriş yap</button>`; return }
    const bas = durum.me.name.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toLocaleUpperCase('tr');
    yer.innerHTML = `<details class="ks-hesap"><summary translate="no" title="${e(durum.me.name)}"><span class="ac-avatar">${e(bas)}</span></summary><div class="fam-menu ks-hesap-menu">
      <div class="ks-hesap-bas"><b translate="no">${e(durum.me.name)}</b><small>${durum.me.admin ? 'Yönetici' : 'Kullanıcı'} · <span translate="no">${e(durum.me.username)}</span></small></div>
      <button type="button" data-ks="profil">Hesabım ve kişisel bilgiler</button>
      ${durum.me.admin ? '<button type="button" data-ks="hesaplar">Hesaplar</button><button type="button" data-ks="denetim">Denetim kaydı</button>' : ''}
      <label class="ks-tema">Tema<select data-kisisel="tema"><option value="auto">Sistem</option><option value="light">Açık</option><option value="dark">Koyu</option></select></label>
      <button type="button" data-ks="cikis">Oturumu kapat</button></div></details>`;
    temaUygula(temaOku());
  }
  function temaSecici() {
    document.querySelectorAll('[data-kisisel="tema-yer"]').forEach(y => {
      if (!y.querySelector('select')) y.innerHTML = '<label class="ks-tema ks-tema-ust" title="Tema"><select data-kisisel="tema" aria-label="Tema"><option value="auto">Sistem teması</option><option value="light">Açık</option><option value="dark">Koyu</option></select></label>';
    });
    temaUygula(temaOku());
  }
  document.addEventListener('change', ev => { const s = ev.target.closest('[data-kisisel="tema"]'); if (s) temaKaydet(s.value) });

  async function profilAc() {
    const p = await api('/api/hesap/profil'); const pr = p.profil || {};
    const s = pencere('Hesabım', `<form data-ks-profil><div class="ks-grid2"><label>Ad soyad<input name="name" required maxlength="100" value="${e(p.ad)}"></label><label>Kullanıcı adı<input value="${e(p.kullanici_adi)}" disabled></label>
      <label>E-posta<input name="email" type="email" maxlength="200" value="${e(p.eposta)}"></label><label>Telefon<input name="phone" maxlength="40" value="${e(p.telefon)}"></label>
      <label>Doğum tarihi<input name="p_dogum" type="date" value="${e(pr.dogum)}"></label><label>Şehir<input name="p_sehir" maxlength="80" value="${e(pr.sehir)}"></label></div>
      <label>Adres<textarea name="p_adres" rows="2" maxlength="400">${e(pr.adres)}</textarea></label>
      <label>Notlar<textarea name="p_not" rows="3" maxlength="2000">${e(pr.not)}</textarea></label>
      <p class="small">Kişisel bilgiler yalnız bu uygulamanın veritabanında, hesabınızda durur. Hesap açılışı: ${ts(p.olusturma)} · son giriş: ${ts(p.son_giris)}</p>
      <div class="actions"><button type="button" data-ks="oturumlar">Açık oturumlar</button><button type="button" data-ks="verilerim">Verilerimi indir</button></div>
      <div class="actions"><button type="button" class="danger" data-ks="kapat-ac">Hesabımı sil</button><button type="button" data-ks="iki-adim">İki adımlı giriş</button><button type="button" data-ks="parola">Parola değiştir</button><button class="primary">Kaydet</button></div></form>`);
    s.querySelector('form').addEventListener('submit', async ev => {
      ev.preventDefault(); const d = Object.fromEntries(new FormData(ev.target));
      // Yalnız değişen alanlar, ekrandaki eski değerleriyle gider: başka pencerede yapılan değişiklik ezilmez.
      const g = { old: { profile: {} }, profile: {} };
      for (const [a, eski] of [['name', p.ad], ['email', p.eposta], ['phone', p.telefon]]) if (d[a].trim() !== (eski || '')) { g[a] = d[a]; g.old[a] = eski || '' }
      for (const a of ['dogum', 'sehir', 'adres', 'not']) if (d['p_' + a] !== (pr[a] || '')) { g.profile[a] = d['p_' + a]; g.old.profile[a] = pr[a] || '' }
      try { await api('/api/hesap/profil', g); bildir('Kaydedildi.'); pencereKapat(); durum.me.name = d.name; hesapDugmesi(); const ad = document.getElementById('hesapAd'); if (ad) ad.textContent = d.name } catch (err) { bildir(err.message, 'hata') }
    });
  }
  function parolaAc() {
    const s = pencere('Parola değiştir', `<form><label>Mevcut parola<input name="current" type="password" required autocomplete="current-password"></label>
      <label>Yeni parola<input name="new" type="password" required minlength="15" autocomplete="new-password"></label><div class="actions"><button class="primary">Değiştir</button></div></form>`);
    s.querySelector('form').addEventListener('submit', async ev => { ev.preventDefault(); try { await api('/api/hesap/parola', Object.fromEntries(new FormData(ev.target))); bildir('Parola değişti; diğer oturumlar kapatıldı.'); pencereKapat() } catch (err) { bildir(err.message, 'hata') } });
  }
  // İki adımlı giriş: parola, karekod ve ilk kod, yedek kodlar; açıksa kapatma
  async function ikiAdimAc() {
    const { kalan } = await api('/api/hesap/iki-adim'), kodAlani = '<label>Doğrulama kodu<input name="code" required maxlength="20" autocomplete="one-time-code" autocapitalize="none" spellcheck="false" placeholder="6 hane ya da yedek kod"></label>', parolaAlani = '<label>Parolanız<input name="password" type="password" required autocomplete="current-password"></label>';
    const form = (ad, ic, yol, sonra) => { const s = pencere(ad, `<form>${ic}</form>`); s.querySelector('input').focus(); s.querySelector('form').addEventListener('submit', async ev => { ev.preventDefault(); const b = s.querySelector('.actions button'); b.disabled = true; try { await sonra(await api('/api/hesap/iki-adim/' + yol, Object.fromEntries(new FormData(ev.target)))) } catch (err) { bildir(err.message, 'hata') } finally { b.disabled = false } }) };
    if (kalan !== null) return form('İki adımlı giriş açık', `<p>Kalan yedek kod: ${kalan}</p><p>Kapatırsanız girişte yalnız parolanız sorulur.</p>${parolaAlani}${kodAlani}<div class="actions"><button class="danger">Kapat</button></div>`, 'kapat', () => { pencereKapat(); bildir('İki adımlı giriş kapandı.') });
    form('İki adımlı girişi aç', `<p>Girişte parolanızdan sonra telefonunuzdaki doğrulama uygulamasının kodu da sorulur. Google Authenticator, Microsoft Authenticator gibi bir uygulama yeter.</p>${parolaAlani}<div class="actions"><button class="primary">Devam</button></div>`, 'baslat', b => {
      form('Uygulamanıza ekleyin', `<p>Karekodu doğrulama uygulamanızla okutun. Okutamıyorsanız anahtarı elle yazın:</p><div class="ks-kare"></div><p translate="no" style="text-align:center;user-select:all;overflow-wrap:anywhere"><code>${e(b.secret.match(/.{4}/g).join(' '))}</code></p>${kodAlani}<div class="actions"><button class="primary">Etkinleştir</button></div>`, 'ac', s => {
        const p = pencere('Yedek kodlarınız', `<p>Telefonunuz yanınızda yoksa bunlarla girersiniz. Her biri bir kez geçer. Şimdi saklayın, bir daha gösterilmez.</p><pre translate="no" style="text-align:center;user-select:all;line-height:1.7">${s.codes.map(e).join('\n')}</pre><div class="actions"><button type="button" class="primary">Dosyaya kaydet</button></div>`);
        p.querySelector('.actions button').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['MissingBrick · ' + durum.me.username + '\r\n' + s.codes.join('\r\n') + '\r\n'], { type: 'text/plain' })); a.download = 'missingbrick-yedek-kodlar.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000) };
      });
      const kare = document.importNode(new DOMParser().parseFromString(b.qr, 'image/svg+xml').documentElement, true); kare.setAttribute('role', 'img'); kare.setAttribute('aria-label', 'Karekod'); kare.style.cssText = 'display:block;margin:0 auto;width:200px;height:200px;border-radius:8px'; document.querySelector('.ks-kare').append(kare);
    });
  }
  function kapatAc() {
    const s = pencere('Hesabımı sil', `<form><p>Hesabınız hemen kapanır. Kişisel bilgileriniz, projeleriniz, parça listeleriniz ve yalnız sizin kullandığınız PDF’ler 30 gün sonra kalıcı olarak silinir.</p><p><b>Bu sürede giriş yaparsanız silme iptal olur.</b> Saklamak istediğiniz varsa önce verilerinizi indirin. Yedeklerdeki kopya, yedeğin süresi dolunca silinir.</p>
      <label>Parolanız<input name="password" type="password" required autocomplete="current-password"></label><div class="actions"><button class="danger">Hesabımı sil</button></div></form>`);
    s.querySelector('form').addEventListener('submit', async ev => { ev.preventDefault(); try { await api('/api/hesap/kapat', Object.fromEntries(new FormData(ev.target))); location.reload() } catch (err) { bildir(err.message, 'hata') } });
  }
  async function oturumlarAc() {
    const l = await api('/api/hesap/oturumlar');
    pencere('Açık oturumlar', `<p class="small">Hesabınızın açık olduğu cihazlar. Tanımadığınız varsa kapatın ve parolanızı değiştirin.</p><div class="ks-tablo"><table><thead><tr><th>Cihaz</th><th>Son kullanım</th><th></th></tr></thead><tbody>
      ${l.map(o => `<tr><td translate="no">${e(cihazAdi(o.tarayici))}</td><td>${ts(o.son_kullanim)}${o.ip ? `<br><small>${e(o.ip)}</small>` : ''}</td><td class="ks-islem">${o.bu ? '<small>Bu cihaz</small>' : `<button type="button" class="sm danger" data-ks="oturum-kapat" data-id="${e(o.id)}">Kapat</button>`}</td></tr>`).join('')}
      </tbody></table></div>${l.length > 1 ? '<div class="actions"><button type="button" class="danger" data-ks="oturum-kapat" data-id="">Diğerlerinin hepsini kapat</button></div>' : ''}`);
  }
  const cihazAdi = t => [/iPhone/.test(t) ? 'iPhone' : /iPad/.test(t) ? 'iPad' : /Android/.test(t) ? 'Android' : /Windows/.test(t) ? 'Windows' : /Mac OS/.test(t) ? 'Mac' : /Linux/.test(t) ? 'Linux' : '', /Edg/.test(t) ? 'Edge' : /Firefox|FxiOS/.test(t) ? 'Firefox' : /Chrome|CriOS/.test(t) ? 'Chrome' : /Safari/.test(t) ? 'Safari' : ''].filter(Boolean).join(' · ') || 'Bilinmeyen cihaz';
  async function verilerimIndir() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(await api('/api/hesap/verilerim'), null, 2)], { type: 'application/json' }));
    a.download = 'missingbrick-verilerim.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  const DURUM = { etkin: 'Etkin', kapali: 'Kapalı' };
  async function hesaplarAc() {
    const l = await api('/api/hesap/hesaplar');
    const satir = h => `<tr><td translate="no"><b>${e(h.ad)}</b><br><small>${e(h.kullanici_adi)}${h.eposta ? ' · ' + e(h.eposta) : ''}</small></td><td>${h.duzey === 'yonetici' ? 'Yönetici' : 'Kullanıcı'}</td>
      <td><span class="tag t-${e(h.durum)}">${DURUM[h.durum] || e(h.durum)}</span></td><td>${ts(h.son_giris)}</td><td class="num">${h.oturum}</td>
      <td class="ks-islem">${h.id === durum?.me?.id ? '<small>Siz</small>' : h.durum === 'etkin' ? `<button class="sm danger" data-ks-karar="${h.id}" data-durum="kapali">Kapat</button>` : `<button class="sm" data-ks-karar="${h.id}" data-durum="etkin">Aç</button>`}</td></tr>`;
    const s = pencere('Hesaplar', `<div class="ks-tablo"><table><thead><tr><th>Kişi</th><th>Düzey</th><th>Durum</th><th>Son giriş</th><th class="num">Oturum</th><th></th></tr></thead><tbody>${l.map(satir).join('') || '<tr><td colspan="6" class="empty">Hesap yok.</td></tr>'}</tbody></table></div>`, true);
    // Tek işleyici (onclick): boş yere tıklamak düğmeleri bozmaz, pencere yeniden açılınca işleyici birikmez.
    s.onclick = async ev => {
      const b = ev.target.closest('[data-ks-karar]'); if (!b || b.disabled) return;
      const ad = b.closest('tr')?.querySelector('b')?.textContent || 'Bu hesap';
      if (b.dataset.durum === 'kapali' && !confirm(`${ad} hesabı kapatılsın mı? Açık oturumları da kapanır.`)) return;
      b.disabled = true;
      try { await api('/api/hesap/hesaplar/' + b.dataset.ksKarar, { status: b.dataset.durum || null }); bildir('Kaydedildi.'); hesaplarAc() } catch (err) { b.disabled = false; bildir(err.message, 'hata') }
    };
  }
  async function denetimAc() {
    const l = await api('/api/hesap/denetim');
    pencere('Denetim kaydı', `<p class="small">Son 300 işlem: girişler, kayıtlar, hesap kararları ve uygulama işlemleri.</p><div class="ks-tablo"><table><thead><tr><th>Zaman</th><th>Kişi</th><th>İşlem</th><th>Hedef</th><th>IP</th></tr></thead><tbody>
      ${l.map(d => `<tr><td>${ts(d.zaman)}</td><td translate="no">${e(d.kisi)}</td><td translate="no"><code>${e(d.olay)}</code></td><td translate="no">${e(d.hedef || '')}</td><td>${e(d.ip || '')}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Kayıt yok.</td></tr>'}</tbody></table></div>`, true);
  }
  document.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-ks]'); if (!b) return;
    const ne = b.dataset.ks;
    try {
      if (ne === 'giris-ac') { const s = pencere(durum.appName + ' hesabı', `<p class="small">Hesap isteğe bağlı. Kişisel bilgileriniz ve tercihleriniz hesabınızda saklanır.</p><div class="ks-auth-host">${sekmeler(durum.hasAdmin ? 'giris' : 'kayit')}${formHtml(durum.hasAdmin ? 'giris' : 'kayit')}</div>`); s.querySelector('input')?.focus() }
      else if (ne === 'misafir') { document.getElementById('kisiselKapi')?.classList.add('hidden'); document.querySelectorAll('[data-kisisel-app]').forEach(x => x.classList.remove('hidden')); hazir() }
      else if (ne === 'profil') { b.closest('details')?.removeAttribute('open'); await profilAc() }
      else if (ne === 'parola') parolaAc();
      else if (ne === 'iki-adim') await ikiAdimAc();
      else if (ne === 'kapat-ac') kapatAc();
      else if (ne === 'oturumlar') await oturumlarAc();
      else if (ne === 'oturum-kapat') { await api('/api/hesap/oturumlar/kapat', { id: b.dataset.id }); await oturumlarAc() }
      else if (ne === 'verilerim') await verilerimIndir();
      else if (ne === 'hesaplar') { b.closest('details')?.removeAttribute('open'); await hesaplarAc() }
      else if (ne === 'denetim') { b.closest('details')?.removeAttribute('open'); await denetimAc() }
      else if (ne === 'cikis') { if (!await window.MB_PC.cikisSor()) return; try { await api('/api/hesap/cikis', {}) } catch (err) { if (![502, 503, 504].includes(err.durum)) throw err } location.reload() }
    } catch (err) { bildir(err.message, 'hata') }
  });

  // ---------------------------------------------------------------- başlat
  function hazir() { temaSecici(); hesapDugmesi(); if (hazirCb) { const cb = hazirCb; hazirCb = null; cb(durum.me) } }
  window.Kisisel = {
    api, pencere, pencereKapat, bildir, get durum() { return durum }, set durum(d) { durum = d },
    async baslat(cb) {
      hazirCb = cb;
      try { durum = await api('/api/hesap/durum') } catch (err) { window.MB_PC.baglantiYok(err.message); return }
      // "Hatırla" seçilmeden açılan oturum yalnız bu pencere içindir: pencere kapanıp uygulama yeniden açılınca
      // (Edge arka planda açık kalsa ve oturum çerezi silinmese de) oturum kapatılır, parola yeniden istenir.
      if (durum.me && !durum.me.remembered && !pencereOturumu()) { try { await api('/api/hesap/cikis', {}) } catch (_) { } durum.me = null }
      if (durum.me?.admin !== undefined) { try { const p = await api('/api/hesap/profil'); if (p.tercihler?.tema) { try { localStorage.setItem(TEMA_ANAHTAR, p.tercihler.tema) } catch (_) { } temaUygula(p.tercihler.tema) } } catch (_) { } }
      if (!durum.me && durum.required) { kapiGoster(); return }
      document.querySelectorAll('[data-kisisel-app]').forEach(x => x.classList.remove('hidden'));
      hazir();
    },
  };
})();
