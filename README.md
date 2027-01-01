<picture>
  <source media="(prefers-color-scheme: dark)" srcset="gorseller/afis-koyu.jpg">
  <img src="gorseller/afis-acik.jpg" alt="MissingBrick: talimat PDF’inden parça listesi çıkarır, eksikleri izler" width="100%">
</picture>
<p align="center"><a href="../../releases/latest"><b>Son sürümü indir</b></a> · <a href="#kurulum">Kurulum</a> · <a href="../../releases">Bütün sürümler</a></p>

LEGO talimatından parça listesi çıkaran, elindeki ve eksik parçaları izleyen program. Kutudaki parçaları sayfa sayfa işaretlersin, sonunda ne eksikse tek listede durur.

## Ekranlar

<table><tr>
<td width="50%" valign="top"><img src="gorseller/set.jpg" alt="Set" width="100%"><br><b>Set.</b> Solda talimat sayfası, sağda o sayfanın parçaları. Var, eksik ya da kaç tanesi var, tek dokunuşla.</td>
<td width="50%" valign="top"><img src="gorseller/setler.jpg" alt="Setlerim" width="100%"><br><b>Setlerim.</b> Her setin ne kadarı tamam, kaç parçası eksik.</td>
</tr></table>

<sub>Görsellerdeki setler ve yapım sayfası örnektir; gerçek ürün ya da talimat değildir.</sub>

## Özellikler

<table><tr>
<td width="34%" align="center"><img src="gorseller/telefon.png" alt="Telefonda eksikler" width="240"></td>
<td valign="top">

**Talimattan liste:** PDF'i okur, set kodunu bulur, sayfalardaki parçaları tanır ve Rebrickable kataloğuyla karşılaştırır.

**Eksikler tek yerde:** bütün setlerin eksik parçaları renk, kod ve sayfa numarasıyla. Liste indirilir ya da kopyalanır.

**Sunucu kapalıyken de açılır:** setlerin, parça listelerin ve açtığın sayfalar bu bilgisayardaki kopyadan gelir; yaptığın işaretleme bağlantı gelince gönderilir.

**Kişiye özel:** her kişinin setleri yalnız kendisine görünür. Başka hesap girince kopya silinir.

**Şifremi unuttum:** istek yöneticiye gider, verdiği kodla yeni şifreni kendin koyarsın.

</td>
</tr></table>

<img src="gorseller/eksikler.jpg" alt="Eksikler: bütün setlerin eksik parçaları yan yana" width="100%">

## Nasıl çalışır

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="gorseller/sema-koyu.png">
  <img src="gorseller/sema-acik.png" alt="PC programı kapalı ağdan MissingBrick sunucusuna bağlanır; katalog Rebrickable, parça tanıma Brickognize üzerinden gelir" width="100%">
</picture>

## Kurulum

Bağlanacak bir MissingBrick sunucusu gerekir; asıl veri orada durur.

1. [Son sürümden](../../releases/latest) `MissingBrick-Kur-<sürüm>.exe` dosyasını indir, çalıştır.
2. Program Tailscale ağındaki `missingbrick` adlı sunucuyu kendisi bulur, bulamazsa adresini sorar.
3. Hesabınla gir, **Set ekle** ile ilk talimatını yükle.

Yeni sürüm bu sayfadan gelir; program üst çubuktaki **Sürüm** düğmesinde gösterir. "İndir ve kur" denmeden kurulmaz. İmzası doğru olmayan ya da daha eski paket kabul edilmez. 1.0.1 ve öncesinden bir kez yeni setup ile geçilir.

| Dosya | Ne işe yarar |
|---|---|
| `MissingBrick-Kur-<sürüm>.exe` | Programı kurar |
| `pc.json`, `MissingBrick-PC-<sürüm>.tar` | İmzalı güncelleme bilgisi; kurulu program kendisi kullanır |
| `SHA256SUMS.txt` | İnen dosyaların doğruluğunu denetlemek için |

> Setup Windows yayımcı imzası taşımaz; Windows "tanınmayan yayımcı" uyarısı gösterebilir. İnen dosya `SHA256SUMS.txt` ile denetlenebilir.

Ayrıntı: [KURULUM.txt](KURULUM.txt)

## Kaynak kod

`src` PC programı ve setup'ı, `tests` testler, `tools` paketleme ve imza.

<details><summary>Yeni sürüm çıkarma</summary>

`src/Alachem.MissingBrick.PC/Directory.Build.props` içindeki sürüm artırılır, `surum-notlari/<sürüm>.md` yazılır, `v<sürüm>` biçiminde etiket konur; taslak yayın [OKU.txt](tools/missingbrick-pc-kurulum/OKU.txt) adımlarıyla yayımlanır.

Depoya konmaz: parola, özel anahtar, `.env` dosyası ve gerçek şirket verisi.

</details>

## Ailenin öbür programları

[BrickLab](../../../bricklab): stok ve fiyat listesi · [Alachemin](../../../alachemin): oyun altyazısı çevirisi · [TabletDeck](../../../tabletdeck): PC kontrol paneli, iPad

<sub>LEGO, LEGO Group'un tescilli markasıdır; bu program onunla bağlantılı değildir.</sub>
