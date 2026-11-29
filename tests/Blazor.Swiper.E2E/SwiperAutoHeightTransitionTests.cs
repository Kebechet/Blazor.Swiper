using System.Text.Json;
using Xunit;

namespace Blazor.Swiper.E2E;

/// <summary>
/// The live autoHeight of a slider Swiper moves itself (no cssMode): measuring the track must not cut the slide
/// transition short. Swiper's <c>updateAutoHeight(speed)</c> also sets the track's transition duration to that speed,
/// so a measurement taken with speed 0 while the slider is on its way lands it on its slide at once.
/// </summary>
[Collection(DemoCollectionDefinition.Name)]
public sealed class SwiperAutoHeightTransitionTests(DemoFixture fixture, ITestOutputHelper output)
{
    private const string AnyStory = "components-swiper--css-mode";

    private const int ShortSlideHeight = 200;
    private const int TallSlideHeight = 400;
    private const int MoveMilliseconds = 300;

    /// <summary>
    /// At 60 frames a second a 300 ms move shows about 17 frames on its way; a move cut short shows none or one.
    /// </summary>
    private const int FewestFramesOnTheWay = 5;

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
        await interop.initialize(host, { autoHeight: true, spaceBetween: 16 }, null, [], 0, false);
        const track = host.swiper.wrapperEl;
        const positionNow = () => Math.round(-host.swiper.getTranslate());
        await wait(300);

        // Every frame of a move to `index`, until the slider has rested on it for 300 ms - or for at most 3 s, so a
        // move that never arrives fails on its recorded frames. `midway` runs once, a third of the way through.
        const moveAndRecord = async (index, midway) => {
            const frames = [];
            const target = Math.round(host.swiper.slidesGrid[index]);
            const startedAt = performance.now();
            const deadline = startedAt + 3000;
            let restingSince = null;
            let hasRunMidway = false;
            let transitionEndCount = 0;
            host.swiper.once('slideChangeTransitionEnd', () => transitionEndCount++);
            interop.slideTo(host, index, {{MoveMilliseconds}});
            while ((restingSince === null || performance.now() - restingSince < 300) && performance.now() < deadline) {
                await frame();
                const elapsed = Math.round(performance.now() - startedAt);
                if (midway && !hasRunMidway && elapsed >= {{MoveMilliseconds / 3}}) {
                    hasRunMidway = true;
                    midway();
                    frames.push({ elapsed, isMidway: true, position: positionNow(), height: track.offsetHeight });
                    continue;
                }
                const position = positionNow();
                frames.push({ elapsed, position, height: track.offsetHeight });
                restingSince = position === target ? (restingSince ?? performance.now()) : null;
            }
            return { target, frames, transitionEndCount, isStillAnimating: host.swiper.animating };
        };
        """;

    private async Task<JsonElement> EvaluateAsync(string scenario)
    {
        await fixture.NavigateToStoryAsync(AnyStory);
        var json = await fixture.Page.EvaluateAsync<string>($"async () => {{ {Harness} {scenario} }}");
        output.WriteLine(json);
        return JsonDocument.Parse(json).RootElement;
    }

    /// <summary>The frames on which the slider was between where it started and where it was going.</summary>
    private static List<JsonElement> FramesOnTheWay(JsonElement move, bool afterMidway = false)
    {
        var target = move.GetProperty("target").GetInt32();
        var frames = move.GetProperty("frames").EnumerateArray().ToList();
        if (afterMidway)
        {
            var midwayIndex = frames.FindIndex(x => x.TryGetProperty("isMidway", out _));
            frames = frames
                .Skip(midwayIndex + 1)
                .ToList();
        }

        return frames
            .Where(x => x.GetProperty("position").GetInt32() > 0 && x.GetProperty("position").GetInt32() < target)
            .ToList();
    }

    /// <summary>
    /// A transition cut to 0 never raises <c>transitionend</c>, so Swiper goes on believing it is animating and holds
    /// back <c>slideChangeTransitionEnd</c> until the next touch.
    /// </summary>
    private static void AssertTheMoveEnded(JsonElement move)
    {
        Assert.Equal(1, move.GetProperty("transitionEndCount").GetInt32());
        Assert.False(move.GetProperty("isStillAnimating").GetBoolean(), "Swiper still believes it is animating after the move.");
    }

    [Fact]
    public async Task SlideTo_SliderWithAutoHeight_SlidesThereOverItsSpeedAndTakesTheSlidesHeight()
    {
        // Act
        var move = await EvaluateAsync("""
            const move = await moveAndRecord(1);
            stage.remove();
            return JSON.stringify(move);
            """);

        // Assert - on its way for the length of the move rather than there on the next frame
        var framesOnTheWay = FramesOnTheWay(move);
        Assert.True(framesOnTheWay.Count >= FewestFramesOnTheWay, $"The move was cut short: {framesOnTheWay.Count} frames on the way. {move}");
        var lastFrame = move.GetProperty("frames").EnumerateArray().Last();
        Assert.Equal(move.GetProperty("target").GetInt32(), lastFrame.GetProperty("position").GetInt32());
        Assert.Equal(TallSlideHeight, lastFrame.GetProperty("height").GetInt32());
        AssertTheMoveEnded(move);
        fixture.AssertNoJsErrors();
    }

    [Fact]
    public async Task SlideResizing_DuringAMove_LeavesTheMoveRunningAndIsMeasured()
    {
        // Act - a slide's content arriving mid-move, the way a page mounted by the host does
        var move = await EvaluateAsync($$"""
            const move = await moveAndRecord(1, () => {
                host.swiper.slides[1].firstElementChild.style.height = '{{TallSlideHeight + 100}}px';
            });
            stage.remove();
            return JSON.stringify(move);
            """);

        // Assert - the move goes on after the resize, and the track ends at the slide's new height
        var framesOnTheWayAfterResize = FramesOnTheWay(move, afterMidway: true);
        Assert.True(framesOnTheWayAfterResize.Count >= FewestFramesOnTheWay, $"The resize cut the move short: {framesOnTheWayAfterResize.Count} frames on the way after it. {move}");
        var lastFrame = move.GetProperty("frames").EnumerateArray().Last();
        Assert.Equal(move.GetProperty("target").GetInt32(), lastFrame.GetProperty("position").GetInt32());
        Assert.Equal(TallSlideHeight + 100, lastFrame.GetProperty("height").GetInt32());
        AssertTheMoveEnded(move);
        fixture.AssertNoJsErrors();
    }
}
