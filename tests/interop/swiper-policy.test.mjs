import assert from "node:assert/strict";
import test from "node:test";

import {
    applicableOptions,
    changedOptions,
    isInitOnlyParam,
    optionalSpeed,
    navigationMode,
    isIntentArmed,
    shouldDisarmIntent,
    shouldReanchor,
    scrollPlan,
    scrollPositionAt,
    isSwiperCorrection,
    isSwiperTakingOver,
    isWheelIgnoredBySwiper,
    isMoveTurnedDown,
    shouldHoldAutoHeight,
    shouldWatchGlideTail,
    snapAlignOnAxis,
    snapPosition,
    restingPoints,
    nearestRestingPoint,
    isScrollTail,
    snapTypeToHandBack,
    isInitPhaseEvent,
    isHighFrequencyEvent,
    shouldSendThrottledEvent,
    extractPaginationTemplates,
    renderTemplate,
    formatFractionNumber,
    virtualExternalOptions
} from "../../src/Blazor.Swiper/wwwroot/swiper-policy.js";

/** The applied options as an object, which reads better than an entry array in an assertion. */
function applied(options) {
    return Object.fromEntries(applicableOptions(options));
}

test("ApplicableOptions_UnsetMember_IsSkippedSoSwiperKeepsItsOwnDefault", () => {
    // Arrange - SwiperOptions serializes an unset member as null; applying it would override
    // Swiper's default with nothing.
    const options = { slidesPerView: 2, spaceBetween: null, initialSlide: undefined };

    // Act & Assert
    assert.deepEqual(applied(options), { slidesPerView: 2, observer: false });
});

test("ApplicableOptions_FalseOrZero_IsAppliedRatherThanSkipped", () => {
    // Arrange - the difference between "unset" and "explicitly off" is the whole point of the
    // filter, and every falsy value here is a legitimate Swiper setting.
    const options = { loop: false, spaceBetween: 0, wrapperClass: "" };

    // Act & Assert
    assert.deepEqual(applied(options), { loop: false, spaceBetween: 0, wrapperClass: "", observer: false });
});

test("ApplicableOptions_NoOptionsAtAll_StillTurnsSwiperElementsObserverOff", () => {
    // Swiper Element spreads {observer: true} in ahead of the caller's parameters, so leaving the
    // member unset is not "off" the way it is everywhere else - it has to be said explicitly.
    assert.deepEqual(applied(null), { observer: false });
    assert.deepEqual(applied(undefined), { observer: false });
});

test("ApplicableOptions_ObserverAskedForExplicitly_IsLeftAlone", () => {
    assert.equal(applied({ observer: true }).observer, true);
});

test("ApplicableOptions_CssModeWithNoMousewheel_SwitchesTheMousewheelModuleOn", () => {
    // Arrange - Swiper 14 cancels every wheel event of a cssMode slider while its mousewheel module is
    // off, and steps one page instead. An options object without `enabled` is what turns the module on.
    const options = { cssMode: true, mousewheel: null };

    // Act & Assert
    assert.deepEqual(applied(options).mousewheel, {});
});

test("ApplicableOptions_CssModeWithMousewheelUnsetEntirely_SwitchesTheMousewheelModuleOn", () => {
    assert.deepEqual(applied({ cssMode: true }).mousewheel, {});
});

test("ApplicableOptions_CssModeWithMousewheelDisabledExplicitly_LeavesItDisabled", () => {
    // Arrange - `Mousewheel = false` reaches the interop as { enabled: false }, and the caller asking
    // for the module off is not the same as the caller never having said.
    const options = { cssMode: true, mousewheel: { enabled: false } };

    // Act & Assert
    assert.equal(applied(options).mousewheel, false);
});

test("ApplicableOptions_CssModeWithMousewheelConfigured_KeepsTheCallersOwnSettings", () => {
    // Arrange
    const options = { cssMode: true, mousewheel: { sensitivity: 2, forceToAxis: true, invert: null } };

    // Act & Assert
    assert.deepEqual(applied(options).mousewheel, { sensitivity: 2, forceToAxis: true });
});

test("ApplicableOptions_CssModeWithMousewheelEnabledExplicitly_KeepsTheEnabledFlag", () => {
    assert.deepEqual(applied({ cssMode: true, mousewheel: { enabled: true } }).mousewheel, { enabled: true });
});

test("ApplicableOptions_NoCssMode_LeavesTheMousewheelUntouched", () => {
    // Without cssMode Swiper's own default stands: the module is off unless the caller asked for it.
    assert.equal("mousewheel" in applied({ cssMode: false, mousewheel: null }), false);
    assert.equal("mousewheel" in applied({ cssMode: null }), false);
    assert.equal("mousewheel" in applied({ loop: true }), false);
    assert.equal("mousewheel" in applied(null), false);
});

test("ApplicableOptions_NoCssModeWithMousewheelConfigured_KeepsTheCallersOwnSettings", () => {
    assert.deepEqual(applied({ mousewheel: { sensitivity: 2 } }).mousewheel, { sensitivity: 2 });
});

test("ApplicableOptions_UnsetMemberOfAModulesOptions_IsDroppedToo", () => {
    // Arrange - a module's options are their own object, so an unset member arrives as
    // pagination.type = null and would blank Swiper's default just as effectively as a top-level one.
    const options = { pagination: { clickable: true, type: null, dynamicBullets: undefined } };

    // Act & Assert
    assert.deepEqual(applied(options).pagination, { clickable: true });
});

test("ApplicableOptions_ModuleOptionsLeftEmptyByCleaning_StillEnableTheModule", () => {
    // Swiper Element reads the mere presence of a module's options as "module wanted", which is
    // exactly what `Pagination = new()` means - so an empty object must survive the cleaning.
    assert.deepEqual(applied({ pagination: { type: null } }).pagination, {});
});

test("ApplicableOptions_ModuleDisabledExplicitly_CollapsesToFalseRatherThanAnObject", () => {
    // Handing over {enabled:false} would enable the module: the element treats any object as
    // "module wanted" and builds its elements before the module declines to run, leaving the
    // pagination container and both navigation buttons behind.
    assert.equal(applied({ pagination: { enabled: false } }).pagination, false);
    assert.equal(applied({ navigation: { enabled: false, hideOnClick: true } }).navigation, false);
});

test("ApplicableOptions_ModuleEnabledExplicitly_StaysAnObject", () => {
    assert.deepEqual(applied({ pagination: { enabled: true } }).pagination, { enabled: true });
});

test("ApplicableOptions_ArrayValues_SurviveIntact", () => {
    // creativeEffect's transforms are arrays of numbers, and injectStyles is an array of strings.
    const options = { injectStyles: ["a", "b"], creativeEffect: { prev: { translate: [0, 0, -400] } } };

    // Act
    const result = applied(options);

    // Assert
    assert.deepEqual(result.injectStyles, ["a", "b"]);
    assert.deepEqual(result.creativeEffect.prev.translate, [0, 0, -400]);
});

test("OptionalSpeed_NullFromDotNet_BecomesUndefinedSoSwiperUsesItsConfiguredSpeed", () => {
    // Swiper reads a missing argument as "use params.speed"; passing null instead would be
    // coerced to 0 and make every programmatic move jump.
    assert.equal(optionalSpeed(null), undefined);
    assert.equal(optionalSpeed(undefined), undefined);
});

test("OptionalSpeed_Zero_StaysZeroBecauseAnInstantMoveIsARealSpeed", () => {
    // Guards against "speed || undefined", which reads an intentional 0 as "unset".
    assert.equal(optionalSpeed(0), 0);
    assert.equal(optionalSpeed(400), 400);
});

test("NavigationMode_CssMode_ScrollsTheWrapperEvenWhenLooping", () => {
    // cssMode has no transform track to slide, so it wins over loop.
    assert.equal(navigationMode({ cssMode: true, loop: true }), "scroll");
    assert.equal(navigationMode({ cssMode: true, loop: false }), "scroll");
});

test("NavigationMode_Loop_TakesTheLogicalIndexRoute", () => {
    // slideTo would take the shifted index, which does not match the realIndex reported to .NET.
    assert.equal(navigationMode({ cssMode: false, loop: true }), "loop");
});

test("NavigationMode_PlainSlider_TakesTheDirectRoute", () => {
    assert.equal(navigationMode({ cssMode: false, loop: false }), "direct");
    assert.equal(navigationMode({}), "direct");
});

test("IsIntentArmed_SlideZero_CountsAsArmed", () => {
    // The resize guard schedules its deferred check on this alone, so treating falsy 0 as "nothing
    // pending" would leave a move to the first slide undefended.
    assert.equal(isIntentArmed(0), true);
});

test("IsIntentArmed_NothingPending_IsNotArmed", () => {
    assert.equal(isIntentArmed(null), false);
    assert.equal(isIntentArmed(undefined), false);
});

test("ShouldDisarmIntent_MoveArrived_ClearsTheIntent", () => {
    assert.equal(shouldDisarmIntent(3, 3, false), true);
});

test("ShouldDisarmIntent_UserDragged_ClearsTheIntentBecauseTheSwipeSupersedesIt", () => {
    assert.equal(shouldDisarmIntent(1, 3, true), true);
});

test("ShouldDisarmIntent_ReanchorMidFlight_KeepsTheIntentArmed", () => {
    // Swiper's own re-anchors slide at speed 0 and raise their own transitionend. Disarming on
    // any transitionend would drop the guard in the very frame it exists to correct, and the
    // re-anchor would stand.
    assert.equal(shouldDisarmIntent(1, 3, false), false);
});

test("ShouldDisarmIntent_NothingArmed_HasNothingToClear", () => {
    assert.equal(shouldDisarmIntent(0, null, false), false);
});

test("ShouldReanchor_ResizeDriftedOffTheIntendedSlide_Reanchors", () => {
    assert.equal(shouldReanchor(0, 3, false), true);
});

test("ShouldReanchor_IntendedSlideIsZero_StillReanchors", () => {
    // Slide 0 is falsy. A "!intendedIndex" guard would silently refuse to correct the first
    // slide - the one a reset lands on most often.
    assert.equal(shouldReanchor(2, 0, false), true);
});

test("ShouldReanchor_AlreadyOnTheIntendedSlide_LeavesTheSliderAlone", () => {
    assert.equal(shouldReanchor(3, 3, false), false);
});

test("ShouldReanchor_UserIsDragging_LeavesTheSliderAlone", () => {
    // The host's move is stale the moment the user takes over.
    assert.equal(shouldReanchor(0, 3, true), false);
});

test("ShouldReanchor_NoIntentArmed_LeavesASliderAtRestAlone", () => {
    assert.equal(shouldReanchor(2, null, false), false);
    assert.equal(shouldReanchor(2, undefined, false), false);
});

test("ScrollPlan_SubPixelDistance_DoesNothing", () => {
    // Sub-pixel corrections are invisible and would restart the snap-type dance for nothing.
    assert.equal(scrollPlan(100, 100.4, 300, 300).kind, "none");
});

test("ScrollPlan_ZeroSpeed_JumpsStraightToTheTarget", () => {
    // Act
    const plan = scrollPlan(0, 480, 0, 300);

    // Assert
    assert.equal(plan.kind, "instant");
    assert.equal(plan.target, 480);
});

test("ScrollPlan_NoSpeedGiven_FallsBackToTheSlidersConfiguredSpeed", () => {
    // Act
    const plan = scrollPlan(0, 480, null, 700);

    // Assert
    assert.equal(plan.kind, "animate");
    assert.equal(plan.duration, 700);
});

test("ScrollPlan_NoSpeedAnywhere_FallsBackToSwipersOwnDefault", () => {
    assert.equal(scrollPlan(0, 480, null, undefined).duration, 300);
});

test("ScrollPlan_BackwardsMove_AnimatesOverANegativeDistance", () => {
    // Act
    const plan = scrollPlan(480, 0, 300, 300);

    // Assert
    assert.equal(plan.kind, "animate");
    assert.equal(plan.distance, -480);
});

test("ScrollPositionAt_TheFirstFrame_IsStillTheStartingOffset", () => {
    assert.equal(scrollPositionAt(20, 100, 0, 300), 20);
});

test("ScrollPositionAt_PastTheDuration_LandsExactlyOnTargetWithoutOvershooting", () => {
    // A late frame must not carry the easing past 1, which would scroll beyond the slide.
    assert.equal(scrollPositionAt(20, 100, 300, 300), 120);
    assert.equal(scrollPositionAt(20, 100, 5000, 300), 120);
});

test("ScrollPositionAt_Midway_IsAlreadyMostOfTheWayBecauseTheEaseIsFrontLoaded", () => {
    // easeOutCubic(0.5) = 1 - 0.5^3 = 0.875
    assert.equal(scrollPositionAt(0, 100, 150, 300), 87.5);
});

test("IsSwiperCorrection_InstantInternalAndSilent_IsSwiperReseatingItself", () => {
    // The call Swiper makes after a resize or an update: slideTo(activeIndex, 0, false, true).
    assert.equal(isSwiperCorrection(0, false, true), true);
});

test("IsSwiperCorrection_InternalFlagLeftUnset_IsNavigation", () => {
    // Arrows, bullets and keys never set the flag - not even for an instant move.
    assert.equal(isSwiperCorrection(0, undefined, undefined), false);
    assert.equal(isSwiperCorrection(0, false, false), false);
    assert.equal(isSwiperCorrection(300, undefined, undefined), false);
    assert.equal(isSwiperCorrection(undefined, undefined, undefined), false);
});

test("IsSwiperCorrection_InternalButAnimated_IsNavigation", () => {
    // Autoplay flags its moves internal too, and those do send the slider somewhere.
    assert.equal(isSwiperCorrection(300, true, true), false);
    assert.equal(isSwiperCorrection(undefined, true, true), false);
});

test("IsSwiperCorrection_AutoplayAtSpeedZero_IsNavigation", () => {
    // At Speed = 0 an autoplay step is instant and internal just like a re-seat, but it runs its callbacks,
    // and every re-seat in the bundle passes runCallbacks = false.
    assert.equal(isSwiperCorrection(0, true, true), false);
});

test("IsSwiperTakingOver_SwiperMovedTheSlider_IsTakingOver", () => {
    assert.equal(isSwiperTakingOver(true, false), true);
    // A lock on one direction does not stop a move the other way.
    assert.equal(isSwiperTakingOver(true, true), true);
});

test("IsSwiperTakingOver_NothingToMoveAndNothingLocked_IsTakingOver", () => {
    // Without a lock Swiper cannot have turned the call down, so its false means the slider already rests
    // where the call asks - a reset, or the bullet of a slide the slider has not left yet.
    assert.equal(isSwiperTakingOver(false, false), true);
});

test("IsSwiperTakingOver_NothingMovedWhileLocked_IsNotTakingOver", () => {
    // Swiper may have turned the call down, and a call it turns down sends the slider nowhere.
    assert.equal(isSwiperTakingOver(false, true), false);
});

/** An element that matches the selectors it is built with, standing in for a DOM node in the wheel tests. */
function elementInside(...matchingSelectors) {
    return { closest: (selector) => matchingSelectors.includes(selector) ? {} : null };
}

test("IsWheelIgnoredBySwiper_TargetInsideTheDefaultNoMousewheelElement_IsIgnored", () => {
    // Arrange - Swiper's mousewheel module returns before doing anything with such an event
    const target = elementInside(".swiper-no-mousewheel");

    // Act & Assert
    assert.equal(isWheelIgnoredBySwiper(target, "swiper-no-mousewheel"), true);
});

test("IsWheelIgnoredBySwiper_TargetInsideNoSuchElement_IsNotIgnored", () => {
    assert.equal(isWheelIgnoredBySwiper(elementInside(), "swiper-no-mousewheel"), false);
});

test("IsWheelIgnoredBySwiper_CustomNoMousewheelClass_IsTheOneThatCounts", () => {
    // Arrange - `noMousewheelClass` replaces the default rather than adding to it, as it does for Swiper
    const insideCustom = elementInside(".no-wheel");
    const insideDefault = elementInside(".swiper-no-mousewheel");

    // Act & Assert
    assert.equal(isWheelIgnoredBySwiper(insideCustom, "no-wheel"), true);
    assert.equal(isWheelIgnoredBySwiper(insideDefault, "no-wheel"), false);
});

const unlocked = { enabled: true, allowSlideNext: true, allowSlidePrev: true, isTransitionLocked: false };

test("IsMoveTurnedDown_NothingLocked_GoesAhead", () => {
    assert.equal(isMoveTurnedDown(unlocked, 1, 3), false);
    assert.equal(isMoveTurnedDown(unlocked, 3, 1), false);
});

test("IsMoveTurnedDown_LockedInThatDirection_IsTurnedDown", () => {
    assert.equal(isMoveTurnedDown({ ...unlocked, allowSlideNext: false }, 1, 3), true);
    assert.equal(isMoveTurnedDown({ ...unlocked, allowSlidePrev: false }, 3, 1), true);
    // Slide 0 is falsy and still a slide to step back to.
    assert.equal(isMoveTurnedDown({ ...unlocked, allowSlidePrev: false }, 1, 0), true);
});

test("IsMoveTurnedDown_LockedTheOtherWay_GoesAhead", () => {
    assert.equal(isMoveTurnedDown({ ...unlocked, allowSlidePrev: false }, 1, 3), false);
    assert.equal(isMoveTurnedDown({ ...unlocked, allowSlideNext: false }, 3, 1), false);
});

test("IsMoveTurnedDown_OntoTheSlideItIsOn_GoesAheadDespiteALock", () => {
    // Swiper checks the direction locks only for a move to another slide.
    assert.equal(isMoveTurnedDown({ ...unlocked, allowSlideNext: false, allowSlidePrev: false }, 2, 2), false);
});

test("IsMoveTurnedDown_DisabledOrMidTransition_IsTurnedDownEitherWay", () => {
    assert.equal(isMoveTurnedDown({ ...unlocked, enabled: false }, 1, 3), true);
    assert.equal(isMoveTurnedDown({ ...unlocked, enabled: false }, 2, 2), true);
    assert.equal(isMoveTurnedDown({ ...unlocked, isTransitionLocked: true }, 3, 1), true);
});

test("SnapTypeToHandBack_SwipersOwnNone_IsTheStylesheet", () => {
    // Swiper writes "none" inline itself around virtual instant moves and scrollbar drags.
    assert.equal(snapTypeToHandBack("none"), "");
});

test("SnapTypeToHandBack_StylesheetOrHostValue_IsKept", () => {
    assert.equal(snapTypeToHandBack(""), "");
    assert.equal(snapTypeToHandBack("x proximity"), "x proximity");
    assert.equal(snapTypeToHandBack("x mandatory"), "x mandatory");
});

test("ShouldHoldAutoHeight_BrowserScrollingACssModeSlider_Holds", () => {
    // A height written while the browser's snap runs makes WebKit fling the slider past its slide.
    assert.equal(shouldHoldAutoHeight({ isCssMode: true, isScrolling: true, isHostMoveRunning: false }), true);
});

test("ShouldHoldAutoHeight_CssModeSliderAtRest_MeasuresAtOnce", () => {
    assert.equal(shouldHoldAutoHeight({ isCssMode: true, isScrolling: false, isHostMoveRunning: false }), false);
});

test("ShouldHoldAutoHeight_TheWrappersOwnMove_MeasuresAtOnce", () => {
    // The move suspends scroll-snap and writes the offset itself, so there is no snap to re-run.
    assert.equal(shouldHoldAutoHeight({ isCssMode: true, isScrolling: true, isHostMoveRunning: true }), false);
});

test("ShouldHoldAutoHeight_TransformDrivenSlider_MeasuresAtOnce", () => {
    // Without cssMode the wrapper is a transformed track, not a scroll container.
    assert.equal(shouldHoldAutoHeight({ isCssMode: false, isScrolling: true, isHostMoveRunning: false }), false);
});

test("ShouldWatchGlideTail_FingerScrolledThisSliderAndLifted_Watches", () => {
    assert.equal(shouldWatchGlideTail(false, true), true);
});

test("ShouldWatchGlideTail_TapOrScrollElsewhere_DoesNot", () => {
    // A tap, a vertical page scroll or a swipe on a nested slider left this one at rest: a wheel scroll after it
    // must not be cut short as a glide's tail.
    assert.equal(shouldWatchGlideTail(false, false), false);
});

test("ShouldWatchGlideTail_AnotherFingerStillOnTheSlider_DoesNot", () => {
    assert.equal(shouldWatchGlideTail(true, true), false);
});

test("SnapAlignOnAxis_TwoValues_InlineIsTheSecond", () => {
    assert.equal(snapAlignOnAxis("start center", true), "center");
    assert.equal(snapAlignOnAxis("start center", false), "start");
});

test("SnapAlignOnAxis_OneValue_StandsForBothAxes", () => {
    assert.equal(snapAlignOnAxis("center", true), "center");
    assert.equal(snapAlignOnAxis("none", false), "none");
});

test("SnapPosition_StartAligned_IsTheSlidesStart", () => {
    // slidesOffsetBefore is a margin on the first slide, so it is already in where each slide starts.
    assert.equal(snapPosition("start", 412, 382, 382), 412);
});

test("SnapPosition_CenterAligned_PutsTheSlidesCenterInTheMiddle", () => {
    assert.equal(snapPosition("center", 300, 200, 400), 200);
});

test("SnapPosition_EndAligned_PutsTheSlidesEndAtTheScrollportsEnd", () => {
    assert.equal(snapPosition("end", 300, 200, 400), 100);
});

test("SnapPosition_SlideThatDoesNotSnap_IsNull", () => {
    assert.equal(snapPosition("none", 300, 200, 400), null);
});

test("RestingPoints_SnappingSlider_AreItsSnapPoints", () => {
    assert.deepEqual(restingPoints(true, [0, 140, 280], 1010), [0, 140, 280]);
});

test("RestingPoints_SlidesThatDoNotSnap_AreLeftOut", () => {
    assert.deepEqual(restingPoints(true, [0, null, 280], 1010), [0, 280]);
});

test("RestingPoints_FreeModeSlider_AreTheTwoEndsOfTheTrack", () => {
    // A free glide stops anywhere; only at the ends, where it bounces back, does it have a tail to end.
    assert.deepEqual(restingPoints(false, [0, 140, 280], 1010), [0, 1010]);
});

test("NearestRestingPoint_BetweenTwoSlides_IsTheCloserOne", () => {
    assert.equal(nearestRestingPoint(405, [0, 406, 812], 812), 406);
    assert.equal(nearestRestingPoint(150, [0, 406, 812], 812), 0);
});

test("NearestRestingPoint_GridPastTheEndOfTheTrack_IsKeptInsideTheScrollableRange", () => {
    // The last grid points of a slider showing several slides can lie past where the browser can scroll to.
    assert.equal(nearestRestingPoint(598, [0, 300, 600, 900], 599), 599);
});

test("NearestRestingPoint_NoPoints_IsNull", () => {
    assert.equal(nearestRestingPoint(10, [], 400), null);
});

test("IsScrollTail_FreeStripBouncingBackToItsStart_IsTheTail", () => {
    // A bounce past the start reads below zero; returning, a few px out and slow.
    assert.equal(isScrollTail(-5, -6.5, nearestRestingPoint(-5, restingPoints(false, [], 1010), 1010)), true);
});

test("IsScrollTail_FastStepAcrossTheStart_IsNot", () => {
    // Signed positions: a fling running 2 -> -2 into the bounce is a 4 px step, not a standstill.
    assert.equal(isScrollTail(-2, 2, 0), false);
});

test("IsScrollTail_FreeGlideStoppingMidTrack_IsNot", () => {
    // Nowhere near either end: the free strip simply stops where it stops.
    assert.equal(isScrollTail(600, 599, nearestRestingPoint(600, restingPoints(false, [0, 140, 560, 700], 1010), 1010)), false);
});

test("IsScrollTail_SlowGlideAFewPixelsShort_IsTheTail", () => {
    // iOS, 350 ms after the lift: 7 px short and creeping a pixel per frame - it looks still, yet a touch now
    // would go to the slider, not the nested scroller.
    assert.equal(isScrollTail(399, 398, 406), true);
    assert.equal(isScrollTail(405, 404, 406), true);
});

test("IsScrollTail_FlingPassingASnapPoint_IsNot", () => {
    // Moving fast: on its way to another slide, not settling on this one.
    assert.equal(isScrollTail(405.5, 380, 406), false);
});

test("IsScrollTail_StillVisiblyGliding_IsNot", () => {
    // 16 px short and moving 3 px a frame: the user can see it move, and a step to the slide would show.
    assert.equal(isScrollTail(390, 387, 406), false);
    assert.equal(isScrollTail(396, 393, 406), false);
});

test("IsScrollTail_FirstScrollEventOrNoSnapPoint_IsNot", () => {
    assert.equal(isScrollTail(405, null, 406), false);
    assert.equal(isScrollTail(405, 404, null), false);
});

test("ChangedOptions_MemberThatMoved_IsTheOnlyOneReported", () => {
    // Arrange
    const previous = { slidesPerView: 1, spaceBetween: 16, observer: false };
    const next = { slidesPerView: 3, spaceBetween: 16 };

    // Act
    const changes = changedOptions(previous, next);

    // Assert
    assert.deepEqual(changes, [["slidesPerView", 3]]);
});

test("ChangedOptions_NestedModuleOptionsRebuiltButUnchanged_AreNotReported", () => {
    // A record is a fresh instance on every render, so identity says "changed" when nothing moved.
    const previous = { pagination: { clickable: true }, observer: false };
    const next = { pagination: { clickable: true } };

    assert.deepEqual(changedOptions(previous, next), []);
});

test("ChangedOptions_NestedMemberThatMoved_ReportsTheWholeModuleObject", () => {
    // Swiper takes a module's parameters as one object, so the whole thing is what gets assigned.
    const previous = { pagination: { clickable: true }, observer: false };
    const next = { pagination: { clickable: true, dynamicBullets: true } };

    assert.deepEqual(changedOptions(previous, next), [["pagination", { clickable: true, dynamicBullets: true }]]);
});

test("ChangedOptions_MemberThatDisappeared_IsNotReported", () => {
    // Swiper cannot unset a parameter back to its default, so reporting it would push undefined and
    // blank the value instead of restoring anything.
    const previous = { slidesPerView: 3, observer: false };
    const next = {};

    assert.deepEqual(changedOptions(previous, next), []);
});

test("ChangedOptions_NoPreviousSetAtAll_ReportsEverything", () => {
    assert.deepEqual(changedOptions(null, { loop: true }), [["loop", true], ["observer", false]]);
});

test("IsInitOnlyParam_ParametersSwiperOnlyReadsWhileInitializing_AreRecognised", () => {
    // Assigning one of these reaches Swiper and does nothing, so the wrapper says so out loud.
    assert.equal(isInitOnlyParam("effect"), true);
    assert.equal(isInitOnlyParam("cssMode"), true);
    assert.equal(isInitOnlyParam("initialSlide"), true);
    assert.equal(isInitOnlyParam("keyboard"), true);
    assert.equal(isInitOnlyParam("lazyPreload"), true);
});

test("IsInitOnlyParam_ParametersSwiperReAppliesOnUpdate_AreNot", () => {
    assert.equal(isInitOnlyParam("slidesPerView"), false);
    assert.equal(isInitOnlyParam("spaceBetween"), false);
    assert.equal(isInitOnlyParam("loop"), false);
    assert.equal(isInitOnlyParam("pagination"), false);
});

test("IsInitPhaseEvent_TheThreeEventsRaisedFromInsideInitialize_NeedSubscribingFirst", () => {
    // Every other listener is attached after initialize() so that Swiper's opening announcement is
    // not forwarded as news. These three ARE the initialization, so they get the exception.
    assert.equal(isInitPhaseEvent("beforeInit"), true);
    assert.equal(isInitPhaseEvent("init"), true);
    assert.equal(isInitPhaseEvent("afterInit"), true);
});

test("IsInitPhaseEvent_EverythingElse_KeepsTheAfterInitializeOrdering", () => {
    assert.equal(isInitPhaseEvent("slideChange"), false);
    assert.equal(isInitPhaseEvent("reachEnd"), false);
    assert.equal(isInitPhaseEvent("transitionEnd"), false);
});

test("IsHighFrequencyEvent_TheOnesRaisedPerAnimationFrame_AreThrottled", () => {
    // On Blazor Server each delivery is a network round trip, so a per-frame event subscribed
    // without a throttle is a round trip per frame.
    for (const name of ["progress", "setTranslate", "setTransition", "sliderMove", "touchMove", "autoplayTimeLeft", "zoomChange"]) {
        assert.equal(isHighFrequencyEvent(name), true, `${name} should be throttled`);
    }
});

test("IsHighFrequencyEvent_TheOnesRaisedAtAMoment_AreDeliveredAsTheyHappen", () => {
    for (const name of ["slideChange", "reachEnd", "transitionEnd", "autoplayStart", "tap"]) {
        assert.equal(isHighFrequencyEvent(name), false, `${name} should not be throttled`);
    }
});

test("ShouldSendThrottledEvent_TheFirstEventOfABurst_GoesImmediately", () => {
    // Leading edge, so a host watching progress sees the drag start rather than waiting an interval.
    assert.equal(shouldSendThrottledEvent(null, 1000, 16), true);
    assert.equal(shouldSendThrottledEvent(undefined, 1000, 16), true);
});

test("ShouldSendThrottledEvent_WithinTheInterval_IsHeldBack", () => {
    assert.equal(shouldSendThrottledEvent(1000, 1008, 16), false);
});

test("ShouldSendThrottledEvent_OnceTheIntervalHasPassed_GoesAgain", () => {
    assert.equal(shouldSendThrottledEvent(1000, 1016, 16), true);
    assert.equal(shouldSendThrottledEvent(1000, 1200, 16), true);
});

test("ShouldSendThrottledEvent_NoThrottleConfigured_SendsEverything", () => {
    assert.equal(shouldSendThrottledEvent(1000, 1001, 0), true);
    assert.equal(shouldSendThrottledEvent(1000, 1001, null), true);
});

test("ShouldSendThrottledEvent_ABurstStartingAtTimeZero_IsNotMistakenForOneAlreadySent", () => {
    // The distinction between "never sent" and "sent at time 0" is why this is a null check rather
    // than a truthiness one - the same reason isIntentArmed is.
    assert.equal(shouldSendThrottledEvent(0, 1, 16), false);
    assert.equal(shouldSendThrottledEvent(null, 1, 16), true);
});

test("ExtractPaginationTemplates_TheWrappersOwnMembers_AreSeparatedFromSwipersParameters", () => {
    // Arrange - leaving the templates in would set parameters Swiper has never heard of, and make
    // the reactive diff report a change every time one of them was set.
    const pagination = { clickable: true, type: "bullets", renderBulletTemplate: "<b>{{index}}</b>", fractionMinimumDigits: 2 };

    // Act
    const { templates, parameters } = extractPaginationTemplates(pagination);

    // Assert
    assert.deepEqual(parameters, { clickable: true, type: "bullets" });
    assert.deepEqual(templates, { renderBulletTemplate: "<b>{{index}}</b>", fractionMinimumDigits: 2 });
});

test("ExtractPaginationTemplates_NoPaginationAtAll_IsLeftAlone", () => {
    assert.deepEqual(extractPaginationTemplates(null), { templates: {}, parameters: null });
    assert.deepEqual(extractPaginationTemplates(true), { templates: {}, parameters: true });
});

test("RenderTemplate_Placeholders_AreFilledIn", () => {
    const rendered = renderTemplate("<span class='{{className}}'>{{index}}</span>", { className: "bullet", index: 3 });

    assert.equal(rendered, "<span class='bullet'>3</span>");
});

test("RenderTemplate_AnUnknownPlaceholder_IsLeftVisibleRatherThanBlanked", () => {
    // A typo that silently disappears is a typo nobody finds.
    assert.equal(renderTemplate("{{index}} of {{ttoal}}", { index: 1 }), "1 of {{ttoal}}");
});

test("FormatFractionNumber_APaddingWidth_ZeroPadsTheNumber", () => {
    assert.equal(formatFractionNumber(3, 2), "03");
    assert.equal(formatFractionNumber(12, 2), "12");
});

test("FormatFractionNumber_NoPaddingAsked_LeavesTheNumberAsItWas", () => {
    // Swiper keeps its own formatting rather than being handed a formatter that pads to nothing.
    assert.equal(formatFractionNumber(3, null), 3);
    assert.equal(formatFractionNumber(3, 1), 3);
});

test("VirtualExternalOptions_NoRenderer_LeavesSwiperToItsOwnRendering", () => {
    // Arrange - the module is on, but nobody handles OnVirtualRender
    const virtual = { enabled: true, slideCount: 40 };

    // Act
    const result = virtualExternalOptions(virtual, null);

    // Assert - unchanged, so the plain renderSlide path stays exactly as Swiper ships it
    assert.equal(result, virtual);
});

test("VirtualExternalOptions_AHostRenderer_IsInstalledAsRenderExternal", () => {
    // Arrange
    const renderExternal = () => { };

    // Act
    const result = virtualExternalOptions({ enabled: true, slideCount: 3 }, renderExternal);

    // Assert
    assert.equal(result.renderExternal, renderExternal);
});

test("VirtualExternalOptions_AHostRenderer_TurnsOffSwipersOwnPostRenderPass", () => {
    // Act
    const result = virtualExternalOptions({ enabled: true, slideCount: 3 }, () => { });

    // Assert - Swiper's pass would measure a window Blazor has not rendered yet, because the call
    // announcing it only starts a render
    assert.equal(result.renderExternalUpdate, false);
});

test("VirtualExternalOptions_ASlideCount_BecomesTheArraySwiperMeasuresAgainst", () => {
    // Act
    const result = virtualExternalOptions({ enabled: true, slideCount: 4 }, () => { });

    // Assert - Swiper reads the length to know where the collection ends
    assert.deepEqual(result.slides, [0, 1, 2, 3]);
});

test("VirtualExternalOptions_ASlideCount_IsNotForwardedToSwiper", () => {
    // Act
    const result = virtualExternalOptions({ enabled: true, slideCount: 4 }, () => { });

    // Assert - slideCount is the wrapper's own spelling; Swiper has no such parameter
    assert.equal("slideCount" in result, false);
});

test("VirtualExternalOptions_NoSlideCount_IsAnEmptyCollectionRatherThanACrash", () => {
    // Act
    const result = virtualExternalOptions({ enabled: true }, () => { });

    // Assert
    assert.deepEqual(result.slides, []);
});

test("VirtualExternalOptions_TheCallersOwnMembers_Survive", () => {
    // Act
    const result = virtualExternalOptions({ enabled: true, cache: false, addSlidesBefore: 2, slideCount: 1 }, () => { });

    // Assert
    assert.equal(result.enabled, true);
    assert.equal(result.cache, false);
    assert.equal(result.addSlidesBefore, 2);
});
