<p align="center"><img src="gorseller/ikon.png" width="96" alt="MissingBrick simgesi"></p>
<h1 align="center">MissingBrick</h1>
<p align="center">LEGO talimatından parça listesi çıkaran, eksikleri izleyen program.<br>Sürüm <b>1.0.8</b> · <a href="../../releases/latest">İndir</a></p>

## Neler yapar

- Talimat PDF'ini okur, set kodunu bulur ve sayfalardaki parçaları tanır.
- Parça listesini Rebrickable kataloğuyla karşılaştırır.
- Elindeki ve eksik parçaları adetle izler.
- Her kişinin projeleri yalnız kendisine görünür.
- Veri bu bilgisayarda değil sunucuda durur.

## Kurulum

Kurulum: [Releases](../../releases/latest) sayfasındaki `MissingBrick-Kur-1.0.8.exe`. Program bir MissingBrick sunucusuna bağlanır; Tailscale ağındaki `missingbrick` adlı sunucuyu kendisi bulur, bulamazsa adresini sorar.

**Güncelleme:** Program yeni sürümü bu sayfadan kendisi görür, üst çubuktaki **Sürüm** düğmesinde yazar. "İndir ve kur" denmeden kurulmaz; imzası doğru olmayan ya da eski sürüm kabul edilmez. 1.0.1 ve öncesinden bir kez yeni setup ile geçilir.

| Dosya | Ne işe yarar |
|---|---|
| `MissingBrick-Kur-1.0.8.exe` | Programı kurar |
| `pc.json`, `MissingBrick-PC-1.0.8.tar` | İmzalı güncelleme bilgisi; kurulu program kendisi kullanır |
| `SHA256SUMS.txt` | İnen dosyaların doğruluğunu denetlemek için |

Ayrıntı: [KURULUM.txt](KURULUM.txt). Setup Windows yayımcı imzası taşımaz; Windows "tanınmayan yayımcı" uyarısı gösterebilir.

## Kaynak kod

`src` PC programı ve setup'ı, `tests` testler, `tools` paketleme ve imza. Yeni sürüm: `src/Alachem.MissingBrick.PC/Directory.Build.props` içindeki sürüm artırılır, `surum-notlari/<sürüm>.md` yazılır, `v1.0.8` biçiminde etiket konur; taslak yayın [OKU.txt](tools/missingbrick-pc-kurulum/OKU.txt) adımlarıyla yayımlanır.

## Buraya konmaz

Parola, özel anahtar, `.env` dosyası ve gerçek şirket verisi.
