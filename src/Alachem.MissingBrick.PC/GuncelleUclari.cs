using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http;

namespace MissingBrick.PC;

/// <summary>
/// Güncelleme şeridinin uçları (kaynaklar/pc.js). Köken denetimi Isle'de yapılmıştır.
///   GET  /pc/guncelleme          {var:false} ya da {var:true, surum, tarih, notlar, durum:"hazir|iniyor|kuruluyor|hata", yuzde, hata}
///   POST /pc/guncelleme/denetle  hemen sorar; GET ile aynı yanıt
///   POST /pc/guncelleme/baslat   indirir ve kurar; aynı yanıtı verir. Yeni sürüm yoksa 409
/// </summary>
sealed partial class Iletici
{
    async Task GuncelleIsle(HttpContext c, string yol, bool oku)
    {
        bool baslat = yol == "/pc/guncelleme/baslat", denetle = yol == "/pc/guncelleme/denetle";
        if (!baslat && !denetle && yol != "/pc/guncelleme") { await Hata(c, 404, "Bulunamadı"); return; }
        if (baslat || denetle ? !HttpMethods.IsPost(c.Request.Method) : !oku) { await Hata(c, 405, "İzin yok"); return; }
        if (baslat && _guncelle?.Baslat() != true) { await Hata(c, 409, "Yeni sürüm yok."); return; }
        if (denetle && _guncelle is { } g) await g.Bak();
        await Json(c, 200, _guncelle?.Durum() ?? new JsonObject { ["var"] = false });
    }
}
