using System;
using Xunit;

namespace Jellyfin.Plugin.VolumeBoost.Tests;

public class IndexHtmlInjectorTests
{
    private const string Page = "<html><head></head><body><div id=\"app\"></div></body></html>";

    private static readonly string Tag = IndexHtmlInjector.ScriptTag(new Version(1, 0, 0, 0));

    [Fact]
    public void TagPointsAtThePluginControllerFromTheWebFolder()
    {
        Assert.Equal(
            "<script plugin=\"PlooumVolumeBoost\" defer src=\"../PlooumVolumeBoost/volume-boost.js?v=1.0.0.0\"></script>",
            Tag);
    }

    [Fact]
    public void InjectPutsTheTagJustBeforeTheEndOfBody()
    {
        Assert.Equal(
            "<html><head></head><body><div id=\"app\"></div>" + Tag + "</body></html>",
            IndexHtmlInjector.Inject(Page, Tag));
    }

    [Fact]
    public void InjectTwiceKeepsOneTag()
    {
        var once = IndexHtmlInjector.Inject(Page, Tag)!;
        Assert.Equal(once, IndexHtmlInjector.Inject(once, Tag));
    }

    [Fact]
    public void InjectReplacesTheTagOfAnOlderVersion()
    {
        var old = IndexHtmlInjector.Inject(Page, IndexHtmlInjector.ScriptTag(new Version(0, 9, 0, 0)))!;
        Assert.Equal(IndexHtmlInjector.Inject(Page, Tag), IndexHtmlInjector.Inject(old, Tag));
    }

    [Fact]
    public void InjectLeavesOtherPluginsScriptsAlone()
    {
        const string Other = "<script plugin=\"Other\" src=\"x.js\"></script>";
        var page = Page.Replace("</body>", Other + "</body>", StringComparison.Ordinal);
        var injected = IndexHtmlInjector.Inject(page, Tag)!;
        Assert.Contains(Other, injected, StringComparison.Ordinal);
        Assert.Equal(page, IndexHtmlInjector.Remove(injected));
    }

    [Fact]
    public void InjectGivesUpWithoutBody()
    {
        Assert.Null(IndexHtmlInjector.Inject("<html></html>", Tag));
    }

    [Fact]
    public void RemoveRestoresTheOriginalPage()
    {
        Assert.Equal(Page, IndexHtmlInjector.Remove(IndexHtmlInjector.Inject(Page, Tag)!));
    }
}
