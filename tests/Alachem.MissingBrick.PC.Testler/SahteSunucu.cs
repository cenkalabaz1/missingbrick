using System.Collections.Concurrent;
using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Server.Kestrel.Core;

[assembly: CollectionBehavior(DisableTestParallelization = true)]

namespace MissingBrick.PC.Testler;

/// <summary>Sunucunun yerine: https://localhost:kapı, öz imzalı sertifika. Gelen isteği kaydeder.</summary>
sealed class SahteSunucu : IAsyncDisposable
{
    public sealed record Gelen(string Yontem, string Hedef, Dictionary<string, string> Baslik);
    public readonly ConcurrentQueue<Gelen> Istekler = new();
    public readonly TaskCompletionSource CanliBitti = new(TaskCreationOptions.RunContinuationsAsynchronously);
    public RequestDelegate? Ozel;
    WebApplication _app = null!;

    public static X509Certificate2 Sertifika(string ad = "localhost", int gun = 30)
    {
        using var k = RSA.Create(2048); var r = new CertificateRequest("CN=" + ad, k, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        var san = new SubjectAlternativeNameBuilder(); san.AddDnsName(ad); r.CertificateExtensions.Add(san.Build());
        using var c = r.CreateSelfSigned(DateTimeOffset.Now.AddDays(-60), DateTimeOffset.Now.AddDays(gun));
        return X509CertificateLoader.LoadPkcs12(c.Export(X509ContentType.Pkcs12), null);
    }

    public static async Task<SahteSunucu> Ac(int kapi, X509Certificate2? sertifika)
    {
        var p = new SahteSunucu(); var b = WebApplication.CreateEmptyBuilder(new());
        b.WebHost.UseKestrelCore().UseKestrelHttpsConfiguration().ConfigureKestrel(o => { o.Limits.MaxRequestBodySize = null; foreach (var a in new[] { IPAddress.IPv6Loopback, IPAddress.Loopback }) o.Listen(a, kapi, l => { l.Protocols = HttpProtocols.Http1; if (sertifika is not null) l.UseHttps(sertifika); }); });
        p._app = b.Build(); p._app.Run(p.Isle); await p._app.StartAsync(); return p;
    }

    async Task Isle(HttpContext c)
    {
        Istekler.Enqueue(new(c.Request.Method, c.Request.Path + c.Request.QueryString, c.Request.Headers.ToDictionary(x => x.Key, x => x.Value.ToString(), StringComparer.OrdinalIgnoreCase)));
        if (Ozel is { } o) { await o(c); return; }
        switch (c.Request.Path.Value)
        {
            case "/api/hesap/durum": await c.Response.WriteAsJsonAsync(new { app = "missingbrick", surum = Surum.Bu }); break;
            case "/api/hesap/giris":
                c.Response.Headers.Append("Set-Cookie", "__Host-missingbrick_oturum=abc%2B123; Max-Age=2592000; Path=/; Secure; HttpOnly; SameSite=Strict");
                c.Response.Headers.Append("Set-Cookie", "izleyici=1; Path=/"); c.Response.Headers["Server"] = "gizli"; c.Response.Headers["Access-Control-Allow-Origin"] = "*";
                await c.Response.WriteAsJsonAsync(new { ok = true }); break;
            case "/api/buyuk":
                var p = new byte[1 << 20]; Array.Fill(p, (byte)7); c.Response.ContentType = "application/octet-stream"; c.Response.ContentLength = 40L << 20;
                for (var i = 0; i < 40; i++) await c.Response.Body.WriteAsync(p); break;
            case "/api/yansit": var m = new MemoryStream(); await c.Request.Body.CopyToAsync(m); await c.Response.WriteAsync(m.Length.ToString()); break;
            case "/api/yarim": c.Response.ContentLength = 1000; await c.Response.WriteAsync("yarim"); await c.Response.Body.FlushAsync(); c.Abort(); break;
            case "/api/git": c.Response.Redirect("https://localhost:24972/api/hesap/durum"); break;
            case "/api/canli":
                c.Response.ContentType = "text/event-stream"; await c.Response.Body.FlushAsync();
                try { for (var i = 0; ; i++) { await Task.Delay(300, c.RequestAborted); await c.Response.WriteAsync($"data: {i} {DateTimeOffset.Now.ToUnixTimeMilliseconds()}\n\n", c.RequestAborted); await c.Response.Body.FlushAsync(c.RequestAborted); } }
                catch (OperationCanceledException) { CanliBitti.TrySetResult(); }
                break;
            default: c.Response.StatusCode = 404; await c.Response.WriteAsJsonAsync(new { error = "Bulunamadı" }); break;
        }
    }

    public async ValueTask DisposeAsync() { using var s = new CancellationTokenSource(300); try { await _app.StopAsync(s.Token); } catch (OperationCanceledException) { } await _app.DisposeAsync(); }
}
