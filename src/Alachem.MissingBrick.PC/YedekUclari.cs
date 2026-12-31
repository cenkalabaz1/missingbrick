using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http;

namespace MissingBrick.PC;

/// <summary>
/// Ayarlar'daki "Yedek" bölümünün bu bilgisayardaki uçları. Köken denetimi Isle'de yapılmıştır.
///   GET  /pc/yedek         {acik, no, klasor, calisiyor, hata, sonBakis, sonYedek, eski}
///   POST /pc/yedek/ac      {parola}: anahtarı pencerenin oturumuyla sunucudan alır; anahtar arayüze hiç verilmez
///   POST /pc/yedek/kapat   anahtarı sunucuda iptal eder, sonra buradan siler
///   POST /pc/yedek/simdi   hemen bakar; sonucu GET /pc/yedek'te
/// </summary>
sealed partial class Iletici
{
    async Task YedekIsle(HttpContext c, string yol, bool oku)
    {
        if (_yedek is null) { await Hata(c, 404, "Bulunamadı"); return; }
        if (oku && yol == "/pc/yedek") { await Json(c, 200, _yedek.Durum()); return; }
        if (!HttpMethods.IsPost(c.Request.Method)) { await Hata(c, 405, "İzin yok"); return; }
        if (_ayar.Hedef is null) { await BaglantiHatasi(c, BagDurum.AdresYok); return; }
        switch (yol)
        {
            case "/pc/yedek/ac":
                string? parola; try { parola = await JsonSerializer.DeserializeAsync<JsonObject>(c.Request.Body, cancellationToken: c.RequestAborted) is { } g && g["parola"] is JsonValue v && v.TryGetValue<string>(out var p) ? p : null; } catch (JsonException) { parola = null; }
                if (string.IsNullOrEmpty(parola) || parola.Length > 256) { await Hata(c, 400, "Parolanı yaz."); return; }
                if (_yedek.Acik) { await Json(c, 200, _yedek.Durum()); return; }
                if (await Sor(c, "/api/yedek/anahtar", new() { ["parola"] = parola, ["cihaz"] = Environment.MachineName }) is not { } y) return;
                if (y["anahtar"] is not JsonValue a || !a.TryGetValue<string>(out var anahtar) || y["no"] is not JsonValue n || !n.TryGetValue<long>(out var no)) { await Hata(c, 502, "Sunucu yedek anahtarı vermedi."); return; }
                try { _yedek.Ac(anahtar, no); }
                catch (Exception e) when (e is IOException or InvalidDataException or System.Security.Cryptography.CryptographicException) { await Hata(c, 500, "Yedek anahtarı bu bilgisayara kaydedilemedi."); return; }
                _ = _yedek.SimdiAl(); break;
            case "/pc/yedek/kapat":
                // Önce sunucu: yönetici olmayan, başkasının açtığı yedeği kapatamaz
                if (_yedek.Acik) { if (await Sor(c, "/api/yedek/anahtar-iptal", new() { ["no"] = _yedek.No }) is null) return; _yedek.Kapat(); }
                break;
            case "/pc/yedek/simdi":
                if (!_yedek.Acik) { await Hata(c, 400, "Yedek kapalı."); return; }
                _ = _yedek.SimdiAl(); break;
            default: await Hata(c, 404, "Bulunamadı"); return;
        }
        await Json(c, 200, _yedek.Durum());
    }

    /// <summary>Pencerenin oturumuyla sunucuya sorar. Olmazsa sunucunun yanıtını pencereye yazar ve null döner.</summary>
    async Task<JsonObject?> Sor(HttpContext c, string yol, JsonObject govde)
    {
        // Pencere yarıda kapansa da yanıt beklenir: sunucuda açılmış anahtar sahipsiz kalmasın
        using var sure = CancellationTokenSource.CreateLinkedTokenSource(_app.Lifetime.ApplicationStopping); sure.CancelAfter(_bag.Sinir.Hareketsiz);
        try
        {
            using var m = new HttpRequestMessage(HttpMethod.Post, new Uri(_ayar.Hedef!, yol)) { Version = HttpVersion.Version11, VersionPolicy = HttpVersionPolicy.RequestVersionExact };
            var b = JsonSerializer.SerializeToUtf8Bytes(govde); m.Content = new ByteArrayContent(b); m.Content.Headers.ContentType = new("application/json");
            foreach (var (ad, d) in new[] { ("Origin", SunucuAdresi.Yaz(_ayar.Hedef!)), ("Sec-Fetch-Site", "same-origin"), ("X-Alachem", "1"), ("X-MissingBrick-Surum", Surum.Bu) }) m.Headers.TryAddWithoutValidation(ad, d);
            if (Oturum(c.Request) is { } o) m.Headers.TryAddWithoutValidation("Cookie", $"{UzakCerez}={o}; {Cerez}={o}");
            using var r = await _bag.Istemci.SendAsync(m, sure.Token);
            if (Baglanti.ArkaKapali(r)) { await BaglantiHatasi(c, BagDurum.SunucuKapali); return null; }
            await using var g = await r.Content.ReadAsStreamAsync(sure.Token); var p = new byte[65536]; var n = await g.ReadAtLeastAsync(p, p.Length, false, sure.Token);
            JsonObject? j; try { j = JsonNode.Parse(p.AsSpan(0, n)) as JsonObject; } catch (JsonException) { j = null; }
            if (r.StatusCode == HttpStatusCode.OK && j is not null) return j;
            await Hata(c, (int)r.StatusCode is >= 400 and var k ? k : 502, (j?["error"] ?? j?["hata"]) is JsonValue h && h.TryGetValue<string>(out var i) ? i : "Sunucu işlemi yapamadı"); return null;
        }
        catch (Exception e) when (e is HttpRequestException or IOException or OperationCanceledException) { await BaglantiHatasi(c, _bag.Neden(e)); return null; }
    }
}
