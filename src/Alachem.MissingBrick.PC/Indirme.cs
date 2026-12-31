using System.Buffers;
using System.Net;
using System.Security.Cryptography;

namespace MissingBrick.PC;

/// <summary>Kullanıcıya gösterilebilen indirme hatası; yeniden denemek kendiliğinden sürdürmez.</summary>
sealed class IndirmeHatasi(string ileti) : Exception(ileti);

/// <summary>
/// Boyu ve SHA-256'sı bilinen dosyayı yarım dosyaya indirir, kesilirse kaldığı yerden sürdürür (Range + If-Range). Güncelleme kullanır.
/// Boy ve özet tutunca yarım dosya tamdır; tutmazsa silinir.
/// </summary>
static class Indirme
{
    /// <param name="istek">Her denemede yeni istek (adres ve başlıklar); Range'i burası ekler.</param>
    /// <param name="denetle">Başarısız yanıtta kendi hatasını atar.</param>
    /// <param name="ilerle">Diske yazılan toplam bayt.</param>
    public static async Task Al(Baglanti bag, string yarim, long boy, string sha256, Func<HttpRequestMessage> istek, Func<HttpResponseMessage, CancellationToken, Task> denetle, TimeSpan bekle, Action<long>? ilerle, CancellationToken iptal, HttpMessageInvoker? istemci = null)
    {
        var hak = 5;
        if (new FileInfo(yarim) is { Exists: true } f && f.Length > boy) f.Delete();
        while (true)
        {
            var once = File.Exists(yarim) ? new FileInfo(yarim).Length : 0; ilerle?.Invoke(once);
            if (once == boy) break;
            if (new DriveInfo(Path.GetPathRoot(Path.GetFullPath(yarim))!).AvailableFreeSpace < boy - once + (100L << 20)) throw new IndirmeHatasi("Diskte yer yok.");
            try { await Parca(bag, yarim, once, boy, sha256, istek, denetle, ilerle, iptal, istemci); if (new FileInfo(yarim).Length == boy) break; throw new HttpRequestException("Yanıt yarıda kaldı"); }
            // Ağ koptuysa kaldığı yerden; ilerleme oldukça hak yenilenir. Hiç ilerlemiyorsa yarım dosya durur, sonraki denemede sürer
            catch (Exception e) when (!iptal.IsCancellationRequested && e is HttpRequestException or OperationCanceledException && !iptal.IsCancellationRequested)
            {
                hak = File.Exists(yarim) && new FileInfo(yarim).Length > once ? 5 : hak - 1; if (hak <= 0) throw; await Task.Delay(bekle, iptal);
            }
        }
        string oz; await using (var s = File.OpenRead(yarim)) oz = Convert.ToHexStringLower(await SHA256.HashDataAsync(s, iptal));
        if (oz != sha256) { File.Delete(yarim); throw new IndirmeHatasi("Dosya bozuk geldi, saklanmadı."); }
    }

    static async Task Parca(Baglanti bag, string yarim, long once, long boy, string sha256, Func<HttpRequestMessage> istek, Func<HttpResponseMessage, CancellationToken, Task> denetle, Action<long>? ilerle, CancellationToken iptal, HttpMessageInvoker? istemci = null)
    {
        using var sure = CancellationTokenSource.CreateLinkedTokenSource(iptal); sure.CancelAfter(bag.Sinir.Hareketsiz);
        using var m = istek();
        if (once > 0) { m.Headers.Range = new(once, null); if (istemci is null) m.Headers.IfRange = new(new System.Net.Http.Headers.EntityTagHeaderValue('"' + sha256 + '"')); }
        using var r = await (istemci ?? bag.Istemci).SendAsync(m, sure.Token); await denetle(r, sure.Token);
        // 206 yalnız istenen yerden başlıyorsa eklenir; 200 baştan demektir
        var ekle = r.StatusCode == HttpStatusCode.PartialContent; if (ekle && (once == 0 || r.Content.Headers.ContentRange?.From != once)) throw new IndirmeHatasi("Sunucu dosyanın yanlış bölümünü verdi.");
        await using var g = await r.Content.ReadAsStreamAsync(sure.Token);
        await using var h = new FileStream(yarim, ekle ? FileMode.Append : FileMode.Create, FileAccess.Write, FileShare.Read, 1 << 16, true);
        var yer = ekle ? once : 0; var p = ArrayPool<byte>.Shared.Rent(1 << 16);
        try
        {
            while (true)
            {
                sure.CancelAfter(bag.Sinir.Hareketsiz); int n;
                // Okuma hatası ağdandır (sürdürülür), yazma hatası diskten (sürdürülmez)
                try { n = await g.ReadAsync(p, sure.Token); } catch (IOException e) { throw new HttpRequestException("Bağlantı koptu", e); }
                if (n == 0) break;
                if ((yer += n) > boy) { h.SetLength(0); throw new IndirmeHatasi("Dosya söylenenden büyük geldi, saklanmadı."); }
                await h.WriteAsync(p.AsMemory(0, n), iptal); ilerle?.Invoke(yer);
            }
        }
        finally { ArrayPool<byte>.Shared.Return(p); }
        await h.FlushAsync(iptal); h.Flush(true);
    }
}
