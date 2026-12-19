using System;
using System.Globalization;
using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.VolumeBoost;

/// <summary>
/// Adds the plugin's script tag to the web client's index.html, or takes it away.
/// Pure string functions, so they can be tested without a server.
/// </summary>
internal static partial class IndexHtmlInjector
{
    /// <summary>The marker attribute that identifies our tag.</summary>
    internal const string Marker = "PlooumVolumeBoost";

    /// <summary>
    /// Builds the script tag. The web client lives under {base}/web/, so a relative
    /// "../" path reaches the plugin's controller and keeps working behind a base URL.
    /// </summary>
    /// <param name="version">The plugin version, appended to bust browser caches.</param>
    /// <returns>The tag.</returns>
    internal static string ScriptTag(Version version) => string.Format(
        CultureInfo.InvariantCulture,
        "<script plugin=\"{0}\" defer src=\"../{0}/volume-boost.js?v={1}\"></script>",
        Marker,
        version);

    /// <summary>
    /// Returns the page with exactly one copy of the tag, just before &lt;/body&gt;.
    /// An older copy (another version) is replaced.
    /// </summary>
    /// <param name="html">The page.</param>
    /// <param name="tag">The tag from <see cref="ScriptTag"/>.</param>
    /// <returns>The new page, or null when the page has no &lt;/body&gt;.</returns>
    internal static string? Inject(string html, string tag)
    {
        var cleaned = Remove(html);
        var index = cleaned.LastIndexOf("</body>", StringComparison.OrdinalIgnoreCase);
        return index < 0 ? null : cleaned.Insert(index, tag);
    }

    /// <summary>Returns the page without any copy of the tag.</summary>
    /// <param name="html">The page.</param>
    /// <returns>The page without the tag.</returns>
    internal static string Remove(string html) => OurTag().Replace(html, string.Empty);

    [GeneratedRegex("<script[^>]*plugin=\"" + Marker + "\"[^>]*>\\s*</script>", RegexOptions.IgnoreCase)]
    private static partial Regex OurTag();
}
