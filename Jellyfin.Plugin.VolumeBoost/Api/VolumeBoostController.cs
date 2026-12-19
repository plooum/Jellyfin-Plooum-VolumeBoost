using System.Net.Mime;
using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Jellyfin.Plugin.VolumeBoost.Api;

/// <summary>
/// Serves the web player script. Anonymous: a script tag sends no Jellyfin token,
/// and the file holds nothing private.
/// </summary>
[ApiController]
[Route(IndexHtmlInjector.Marker)]
public class VolumeBoostController : ControllerBase
{
    private const string ResourceName = "Jellyfin.Plugin.VolumeBoost.Web.volume-boost.js";

    /// <summary>Gets the web player script.</summary>
    /// <returns>The script.</returns>
    [HttpGet("volume-boost.js")]
    [AllowAnonymous]
    [Produces("application/javascript")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult GetScript()
    {
        var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(ResourceName);
        if (stream is null)
        {
            return NotFound();
        }

        // The tag carries ?v=<version>, so a long cache is safe across upgrades.
        Response.Headers.CacheControl = "public, max-age=86400";
        return File(stream, "application/javascript; charset=utf-8");
    }
}
