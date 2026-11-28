using System.Text.Json;
using Xunit;

namespace Blazor.Swiper.E2E;

/// <summary>
/// The live autoHeight of a cssMode slider, whose wrapper is the browser's own scroll container: when its height may
/// change while the browser is scrolling it.
/// </summary>
/// <remarks>
/// The scroll is a native smooth scroll to the next slide, so the browser drives it with scroll-snap on, as it does
/// the glide and the snap of a released swipe. A real finger is in <see cref="DeviceScenarioTests"/>.
/// </remarks>
[Collection(DemoCollectionDefinition.Name)]
public sealed class SwiperCssModeAutoHeightTests(DemoFixture fixture, ITestOutputHelper output)
{
    private const string AnyStory = "components-swiper--css-mode";

    private const int ShortSlideHeight = 200;
    private const int TallSlideHeight = 400;

    private static readonly string Harness = $$"""
        const interop = await import(new URL('./_content/Kebechet.Blazor.Swiper/swiper-interop.js', document.baseURI).href);
        const wait = (milliseconds) => new Promise(resolve => setTimeout(resolve, milliseconds));
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));

        const stage = document.createElement('div');
        stage.style.width = '420px';
        document.body.prepend(stage);
        const host = document.createElement('swiper-container');
        host.setAttribute('init', 'false');
        for (const height of [{{ShortSlideHeight}}, {{TallSlideHeight}}, {{ShortSlideHeight}}]) {
            const slide = document.createElement('swiper-slide');
            const content = document.createElement('div');
            content.style.height = `${height}px`;
            content.style.background = '#dde';
            slide.appendChild(content);
            host.appendChild(slide);
        }
        stage.appendChild(host);
        await interop.initialize(host, { cssMode: true, autoHeight: true, spaceBetween: 16 }, null, [], 0, false);
        const wrapper = host.swiper.wrapperEl;
        const offsetOf = (index) => host.swiper.slides[index].offsetLeft;
        await wait(300);

        // Every frame of a browser-driven scroll to `index`, until the slider has rested for half a second - or for
        // at most 4 s, so a scroll that never arrives fails on its recorded frames rather than on the test timeout.
        const scrollAndRecord = async (index) => {
            const frames = [];
            const target = offsetOf(index);
            wrapper.scrollTo({ left: target, behavior: 'smooth' });
            const deadline = performance.now() + 4000;
            let restingSince = null;
            while ((restingSince === null || performance.now() - restingSince < 500) && performance.now() < deadline) {
                await frame();
                const scrollLeft = Math.round(wrapper.scrollLeft);
                frames.push({ scrollLeft, height: wrapper.offsetHeight });
                const isOnTarget = Math.abs(scrollLeft - Math.round(target)) <= 1;
                restingSince = isOnTarget ? (restingSince ?? performance.now()) : null;
            }
            return { target: Math.round(target), frames };
        };
        """;

    /// <summary>
    /// Takes `scrollend` away before the slider is built, so the wrapper tells a scroll's rest by 150 ms without a
    /// scroll event, as it does on WebViews that have no `scrollend`. Chrome raises `scrollend` after every frame of the
    /// wrapper's own move, so only this path shows whether that move is exempt from the hold.
    /// </summary>
    private const string WithoutScrollEnd = "delete HTMLElement.prototype.onscrollend; delete Element.prototype.onscrollend;";

    private async Task<JsonElement> EvaluateAsync(string scenario, bool hasScrollEnd)
    {
        await fixture.NavigateToStoryAsync(AnyStory);
        var prelude = hasScrollEnd
            ? string.Empty
            : WithoutScrollEnd;
        var json = await fixture.Page.EvaluateAsync<string>($"async () => {{ {prelude} {Harness} {scenario} }}");
        output.WriteLine(json);
        return JsonDocument.Parse(json).RootElement;
    }

    /// <summary>The heights the wrapper had on frames where the scroll had not reached its slide yet.</summary>
    private static int[] HeightsWhileScrolling(JsonElement scroll)
    {
        var target = scroll.GetProperty("target").GetInt32();
        return scroll.GetProperty("frames")
            .EnumerateArray()
            .Where(x => Math.Abs(x.GetProperty("scrollLeft").GetInt32() - target) > 1)
            .Select(x => x.GetProperty("height").GetInt32())
            .ToArray();
    }

    private static int FinalHeight(JsonElement scroll)
    {
        return scroll.GetProperty("frames")
            .EnumerateArray()
            .Last()
            .GetProperty("height")
            .GetInt32();
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task BrowserScroll_ToATallerSlideAndBack_ChangesTheHeightOnlyOnceTheScrollRests(bool hasScrollEnd)
    {
        // Act - WebKit re-runs a running scroll snap when the scroll container changes size, and a swipe released
        // on an iPhone then flings past the slide and springs back, or comes to rest between two slides
        var result = await EvaluateAsync("""
            const toTallerSlide = await scrollAndRecord(1);
            const toShorterSlide = await scrollAndRecord(0);
            const hasScrollEnd = 'onscrollend' in wrapper;
            stage.remove();
            return JSON.stringify({ hasScrollEnd, toTallerSlide, toShorterSlide });
            """, hasScrollEnd);
        var toTallerSlide = result.GetProperty("toTallerSlide");
        var toShorterSlide = result.GetProperty("toShorterSlide");

        // Assert - the height stays the slide's it left while the scroll runs, and is the new slide's once it rests
        Assert.Equal(hasScrollEnd, result.GetProperty("hasScrollEnd").GetBoolean());
        Assert.True(HeightsWhileScrolling(toTallerSlide).Length > 3, $"The scroll was never seen moving: {toTallerSlide}");
        Assert.All(HeightsWhileScrolling(toTallerSlide), x => Assert.Equal(ShortSlideHeight, x));
        Assert.Equal(TallSlideHeight, FinalHeight(toTallerSlide));
        Assert.All(HeightsWhileScrolling(toShorterSlide), x => Assert.Equal(TallSlideHeight, x));
        Assert.Equal(ShortSlideHeight, FinalHeight(toShorterSlide));
        fixture.AssertNoJsErrors();
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task HostMoveAndContentGrowingAtRest_FollowTheSlideHeightRightAway(bool hasScrollEnd)
    {
        // Act - the wrapper's own move writes the offset with scroll-snap suspended, so the browser has no snap to
        // re-run, and a slider at rest has no scroll to disturb at all
        var result = await EvaluateAsync($$"""
            const hasScrollEnd = 'onscrollend' in wrapper;
            interop.slideTo(host, 1, 300);
            await wait(150);
            const heightDuringHostMove = wrapper.offsetHeight;
            await wait(600);
            const heightAfterHostMove = wrapper.offsetHeight;

            host.swiper.slides[1].firstElementChild.style.height = '{{TallSlideHeight + 100}}px';
            await frame();
            await frame();
            await frame();
            const heightAfterContentGrew = wrapper.offsetHeight;
            stage.remove();
            return JSON.stringify({ hasScrollEnd, heightDuringHostMove, heightAfterHostMove, heightAfterContentGrew });
            """, hasScrollEnd);

        // Assert
        Assert.Equal(hasScrollEnd, result.GetProperty("hasScrollEnd").GetBoolean());
        Assert.Equal(TallSlideHeight, result.GetProperty("heightDuringHostMove").GetInt32());
        Assert.Equal(TallSlideHeight, result.GetProperty("heightAfterHostMove").GetInt32());
        Assert.Equal(TallSlideHeight + 100, result.GetProperty("heightAfterContentGrew").GetInt32());
        fixture.AssertNoJsErrors();
    }
}
