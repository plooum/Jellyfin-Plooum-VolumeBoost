using System;
using System.IO;
using System.Text;
using System.Threading.Tasks;
using MediaBrowser.Controller;
using MediaBrowser.Controller.Plugins;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Net.Http.Headers;

namespace Jellyfin.Plugin.VolumeBoost;

/// <summary>
/// Registers a middleware that adds the script tag to the web client's index.html
/// as it is served. Nothing is written to disk, so it works when Jellyfin cannot
/// write to its web folder (a container run with --user), and nothing is left
/// behind when the plugin is removed.
/// </summary>
public class PluginServiceRegistrator : IPluginServiceRegistrator
{
    /// <inheritdoc />
    public void RegisterServices(IServiceCollection serviceCollection, IServerApplicationHost applicationHost)
    {
        serviceCollection.AddTransient<IStartupFilter, InjectScriptStartupFilter>();
    }
}

/// <summary>Puts <see cref="InjectScriptMiddleware"/> first in the pipeline.</summary>
internal sealed class InjectScriptStartupFilter : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
    {
        app.UseMiddleware<InjectScriptMiddleware>();
        next(app);
    };
}

/// <summary>Adds the script tag to index.html responses of the web client.</summary>
internal sealed class InjectScriptMiddleware
{
    private static readonly string Tag = IndexHtmlInjector.ScriptTag(
        typeof(InjectScriptMiddleware).Assembly.GetName().Version ?? new Version(0, 0));

    private readonly RequestDelegate _next;

    public InjectScriptMiddleware(RequestDelegate next) => _next = next;

    /// <summary>
    /// Whether the request is for the web client's page: {base}/web/ or {base}/web/index.html.
    /// The path still holds the base URL here, since this middleware runs before UsePathBase.
    /// </summary>
    /// <param name="request">The request.</param>
    /// <returns>True for the page.</returns>
    internal static bool IsIndexRequest(HttpRequest request)
    {
        if (!HttpMethods.IsGet(request.Method))
        {
            return false;
        }

        var path = request.Path.Value ?? string.Empty;
        return path.EndsWith("/web/", StringComparison.OrdinalIgnoreCase)
            || path.EndsWith("/web/index.html", StringComparison.OrdinalIgnoreCase);
    }

    public async Task InvokeAsync(HttpContext context)
    {
        if (!IsIndexRequest(context.Request))
        {
            await _next(context).ConfigureAwait(false);
            return;
        }

        // Ask for the plain, full page: no compression to undo, no 304 that would
        // keep a copy cached before the plugin was installed.
        var headers = context.Request.Headers;
        headers.Remove(HeaderNames.AcceptEncoding);
        headers.Remove(HeaderNames.IfNoneMatch);
        headers.Remove(HeaderNames.IfModifiedSince);

        var original = context.Response.Body;
        using var buffer = new MemoryStream();
        context.Response.Body = buffer;
        try
        {
            await _next(context).ConfigureAwait(false);
        }
        finally
        {
            context.Response.Body = original;
        }

        var response = context.Response;
        buffer.Position = 0;
        var isHtml = response.ContentType?.StartsWith("text/html", StringComparison.OrdinalIgnoreCase) == true;
        if (response.StatusCode == StatusCodes.Status200OK && isHtml && !response.Headers.ContainsKey(HeaderNames.ContentEncoding))
        {
            var html = Encoding.UTF8.GetString(buffer.ToArray());
            var injected = IndexHtmlInjector.Inject(html, Tag);
            if (injected is not null)
            {
                var bytes = Encoding.UTF8.GetBytes(injected);
                response.ContentLength = bytes.Length;
                response.Headers.Remove(HeaderNames.ETag);
                response.Headers.Remove(HeaderNames.LastModified);
                response.Headers.CacheControl = "no-cache";
                await original.WriteAsync(bytes).ConfigureAwait(false);
                return;
            }
        }

        await buffer.CopyToAsync(original).ConfigureAwait(false);
    }
}
