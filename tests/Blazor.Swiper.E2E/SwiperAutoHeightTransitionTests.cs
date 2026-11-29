using System.Text.Json;
using Xunit;

namespace Blazor.Swiper.E2E;

/// <summary>
/// The live autoHeight of a slider Swiper moves itself (no cssMode). Swiper's <c>updateAutoHeight(speed)</c> also sets
/// the track's transition duration to that speed, which is the slide transition's too: a measurement taken with speed 0
/// as a move starts lands the slider on its slide at once, while one taken at rest must land the height at once.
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
        const moveAndRecord = async (index, { midway } = {}) => {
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

        // The track's height on every frame for 400 ms after `change`.
        const recordHeights = async (change) => {
            change();
            const heights = [];
            const startedAt = performance.now();
            while (performance.now() - startedAt < 400) {
                await frame();
                heights.push(track.offsetHeight);
            }
            return heights;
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
    private static List<JsonElement> FramesOnTheWay(JsonElement move)
    {
        var target = move.GetProperty("target").GetInt32();
        return move
            .GetProperty("frames")
            .EnumerateArray()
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

    /// <summary>
    /// The slide set observer measures in a microtask, so a slide added in the same task as a <c>translateTo</c> measures
    /// the track before the browser has started the translation (unlike <c>slideTo</c>, it never reads a layout that
    /// would start it): a speed given there is the duration the translation starts with.
    /// </summary>
    [Fact]
    public async Task SlideAdded_InTheTaskOfATranslateTo_LeavesTheTranslationItsTransition()
    {
        // Arrange
        const int translation = 200;

        // Act
        var result = await EvaluateAsync($$"""
            let transitionEndCount = 0;
            host.swiper.once('transitionEnd', () => transitionEndCount++);
            host.swiper.translateTo(-{{translation}}, {{MoveMilliseconds}});
            const slide = document.createElement('swiper-slide');
            const content = document.createElement('div');
            content.style.height = '{{ShortSlideHeight}}px';
            slide.appendChild(content);
            host.appendChild(slide);
            const positions = [];
            const startedAt = performance.now();
            while (performance.now() - startedAt < {{MoveMilliseconds * 2}}) {
                await frame();
                positions.push(positionNow());
            }
            const isStillAnimating = host.swiper.animating;
            stage.remove();
            return JSON.stringify({ positions, transitionEndCount, isStillAnimating });
            """);

        // Assert - on its way for the length of the translation, and Swiper saw it end
        var positions = result
            .GetProperty("positions")
            .EnumerateArray()
            .Select(x => x.GetInt32())
            .ToList();
        var positionsOnTheWay = positions.Count(x => x > 0 && x < translation);
        Assert.True(positionsOnTheWay >= FewestFramesOnTheWay, $"The translation was cut short: {positionsOnTheWay} frames on the way. {result}");
        Assert.Equal(translation, positions.Last());
        Assert.Equal(1, result.GetProperty("transitionEndCount").GetInt32());
        Assert.False(result.GetProperty("isStillAnimating").GetBoolean(), "Swiper still believes it is animating after the translation.");
        fixture.AssertNoJsErrors();
    }

    [Fact]
    public async Task SlideResizing_DuringAMove_EasesTheNewHeightInAndTheMoveEnds()
    {
        // Arrange
        const int grownSlideHeight = TallSlideHeight + 100;

        // Act - a slide's content arriving mid-move, the way a page mounted by the host does
        var move = await EvaluateAsync($$"""
            const move = await moveAndRecord(1, {
                midway: () => {
                    host.swiper.slides[1].firstElementChild.style.height = '{{grownSlideHeight}}px';
                }
            });
            stage.remove();
            return JSON.stringify(move);
            """);

        // Assert - the track grows towards the new height with the move instead of jumping there on the next frame
        var frames = move.GetProperty("frames").EnumerateArray().ToList();
        var midwayIndex = frames.FindIndex(x => x.TryGetProperty("isMidway", out _));
        var heightAtResize = frames.ElementAt(midwayIndex).GetProperty("height").GetInt32();
        var easingFrameCount = frames
            .Skip(midwayIndex + 1)
            .Count(x => x.GetProperty("height").GetInt32() > heightAtResize && x.GetProperty("height").GetInt32() < grownSlideHeight);
        Assert.True(easingFrameCount >= FewestFramesOnTheWay, $"The height jumped to the resized slide: {easingFrameCount} frames easing in from {heightAtResize}. {move}");
        var lastFrame = frames.Last();
        Assert.Equal(move.GetProperty("target").GetInt32(), lastFrame.GetProperty("position").GetInt32());
        Assert.Equal(grownSlideHeight, lastFrame.GetProperty("height").GetInt32());
        AssertTheMoveEnded(move);
        fixture.AssertNoJsErrors();
    }

    [Fact]
    public async Task SlideResizing_AtRestAfterATranslateTo_TakesTheNewHeightAtOnce()
    {
        // Arrange - translateTo leaves its speed on the track as the transition duration when it ends
        const int grownSlideHeight = ShortSlideHeight + 100;

        // Act
        var result = await EvaluateAsync($$"""
            host.swiper.translateTo(-100, {{MoveMilliseconds}});
            await wait({{MoveMilliseconds * 2}});
            const isAtRest = !host.swiper.animating;
            const heights = await recordHeights(() => {
                host.swiper.slides[0].firstElementChild.style.height = '{{grownSlideHeight}}px';
            });
            stage.remove();
            return JSON.stringify({ isAtRest, heights });
            """);

        // Assert - no frame on the way from the old height to the new one
        Assert.True(result.GetProperty("isAtRest").GetBoolean(), $"The translateTo had not ended. {result}");
        var heights = result
            .GetProperty("heights")
            .EnumerateArray()
            .Select(x => x.GetInt32())
            .ToList();
        Assert.DoesNotContain(heights, x => x > ShortSlideHeight && x < grownSlideHeight);
        Assert.Equal(grownSlideHeight, heights.Last());
        fixture.AssertNoJsErrors();
    }
}
