using System;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.VolumeBoost;

/// <summary>
/// Plooum Volume Boost: a button in the web player that raises the volume above 100%.
/// The server only adds the script to the web client (see <see cref="PluginServiceRegistrator"/>);
/// the sound is boosted in the browser.
/// </summary>
public class Plugin : BasePlugin<BasePluginConfiguration>
{
    /// <summary>
    /// Initializes a new instance of the <see cref="Plugin"/> class.
    /// </summary>
    /// <param name="applicationPaths">The server's paths.</param>
    /// <param name="xmlSerializer">The XML serializer.</param>
    public Plugin(IApplicationPaths applicationPaths, IXmlSerializer xmlSerializer)
        : base(applicationPaths, xmlSerializer)
    {
    }

    /// <inheritdoc />
    public override string Name => "Plooum Volume Boost";

    /// <inheritdoc />
    public override Guid Id => Guid.Parse("ebd43331-6eaa-430f-86d0-f1ed3cb90ed9");

    /// <inheritdoc />
    public override string Description => "Raise the volume above 100% in the web player.";
}
