// S0 spike (PLAN §2): chunked LittleJS 3D terrain, a Kenney ship, third-person camera,
// bloom, DualSense stick + rumble. Replaced piece by piece by the real renderer in M1.
import './dev/claudeRestore.ts' // (Q609, local runs: ?restore=<stem> puts a "send to Claude" drop's saves back; FIRST, before any module reads a save)
import {
  Color, EngineObject3D, drawCircle, drawLine, drawPoly, drawRect, mainCanvasSize, mainContext, HeightMap, Render3DPlugin, ThirdPersonCamera3D, averageFPS, drawTextScreen, engineInit,
  gamepadConnected, gamepadIsDown, gamepadStick, gamepadWasPressed, hsl, keyDirection, keyIsDown, keyWasPressed, mouseDeltaScreen, mouseIsDown, mousePosScreen, mouseWasPressed, mouseWheel,
  setGamepadDirectionEmulateStick, setTouchInputEnable, gamepadPrimary, render3D, vec2, vec3, setShowSplashScreen, setLoadingScreen, setDebugWatermark, setDebugKey, setCanvasPixelRatio, type TileInfo,
} from 'littlejsengine'
import { TUNING } from './sim/tuning.ts'
import { mouseLookTurn } from './input/mouseLook.ts'
import { gradientAt, newShip, settleAttitude, speedOf, stepShip, throttleTop, forward, right, type ShipState } from './sim/shipPhysics.ts'
import { dockFrame, feasibilityJob, blockingBerths, lanePoint, offerDock, type DockFrame, planDocking, planMakeWay, planUndocking, poseClear, poseClearOfShips, yieldBlocked, type DockOffer } from './sim/autodock.ts'
import { abortDock, canQueue, cinematic, dockAt, interactOffer, kinematic, nearVillage, newDock, savePose, speedWindow, startDocking, startUndock, stepBars, stepDock, type DockEvent, type InteractOffer } from './sim/dockFlow.ts'
import { BUILD, buildCaptionStage, buildLength, newDockBuild, piecePose, stepDockBuild, type DockBuild } from './sim/dockBuild.ts'
import { applyAvailability, dockHint, newFeasibility, feasibleStaged, trainHint } from './sim/dockHint.ts'
import { dockText, holdTo, TOUCH_LABEL, touchLabel } from './content/dock.ts'
import { drawLoading, loadingMark, loadingMarks, loadingPart, loadingStep, loadingYield } from './ui/loading.ts'
import { blendCam, CUT_MIN, dockCamTarget, dockShot, planProgress, trainCamTarget, yawGap, type CamPose, type TrainCamPhase } from './sim/dockCamera.ts'
import { adjustAt, heldValueInset, hireRowIndex, menuRowRects, scrollGutterW, scrollMarkRects, statusLines, tierOfRow, villageListRects, villageListAt, visitCompact, visitPlaces, villageMenuLayout, villageMenuPick, type VillageInfo, type VillageRowId } from './sim/villageMenu.ts'
import { abortTrainDock, beginApproach, beginCatch, catchBlackStep, beginCouple, switchRide, beginUncouple, beginUndock, boatFit, lockAt, resumeRide, newTrainDock, stepTrainDock, canCatch, toWorld, trainCatchLapseDone, trainCinematic, trainFrozen, trainKinematic, trainLapsing, trainOffer, trainRiding, trainSavePose, type TrainDockEvent, type TrainOffer } from './sim/trainDock.ts'
import { TRAIN_LIST_ROWS, trainRows, trainSpec, type TrainInfo, type TrainRow } from './sim/trainMenu.ts'
import { lookViewName, trainName, trainText } from './content/trains.ts'
import { LOOK_VIEWS, aerialEye, boatEye, clearShot, holdShare as lookHoldShare, groundLos, lookTarget, newLookHold, newLookState, relaxLook, resetLook, stepLookHold, stepTrackside, stepView, trainPath, tugEye, turnLook, wrapAngle, type ShotEnv, type EyePose } from './sim/lookAround.ts' // Q630: look around while riding a train
import { drawTrainMenu } from './ui/trainMenu.ts'
import { barHeight, jobColor, drawCaption, drawHoldRing, drawLetterbox, drawLookHint, drawSkipHint } from './ui/cinematic.ts'
import { drawHubMenu, drawVillageMenu } from './ui/villageMenu.ts'
import { setPointerHold } from './ui/holdList.ts'
import { bookText } from './content/book.ts'
import { glyphSlotOf } from './sim/inlineGlyphs.ts'
import { drawTalk } from './ui/conversation.ts'
import { talkLayout } from './sim/talkLayout.ts'
import { canShowAll, lineOf, newTalk, nodeOf, replySpec, stepTalk, type Talk, type TalkState } from './sim/conversation.ts'
import { askTalk, builderAskTalk, operatorAskTalk, choicesTestTalk, haroldAskTalk, haroldEdithTalk, haroldEdithThanksTalk, haroldThanksTalk, sailTipsButtons, sailTipsTalk, homeMessageTalk, ownHomeMessageTalk, stepOffMessageTalk, introTalk, newsTalk, timberRewardTalk, welcomeTalk } from './sim/talks.ts'
import { holdOff, holdShare, newHoldList } from './sim/holdList.ts'
import { focusRow, listIndex, menuView, newMenu as newMenuList, openMenu, revealRows, scrollMarks, shownRows, stepMenu as stepMenuList, windowOf, type MenuResult, type MenuSpec, type MenuState as MenuListState } from './sim/menuList.ts' // (aliased: the pause menu's newMenu / stepMenu / MenuState until Q591 S8)
import { newPointer, pointerStep, type PointerState } from './sim/menuPointer.ts'
import { armTimberReward, categoryEmpty, newTimberReward, parentScreen, screenChoices, SCREEN_ROLE, VISIT_CHOOSE, visitSpec, takeTimberReward, type Screen, type TimberReward } from './sim/visit.ts'
import { raceCourseOfRow, racesRows, BOOK_GOODS_ROW, BOOK_LETGO_ROW, villageOfRow, isBookHoldRow, BOOK_RESPEC_ROW, BOOK_SKILL_ROW, BOOK_SKILL_ADD_ROW, skillPageLines, canAddPoint, bookTabs, type BookTab, BOOK_TRAVEL_ROW, villagesRows, mateSpots, pruneMates, setMate, bookInfoRows, bookInfoStatus, bookTabAt, bookTabName, firstRowOf, stepBookTab, type BookInfo } from './sim/book.ts'
import { allLitBySavedStages, lampCaptionStage, lampLength, lampOffer, newLampScene, nightWatchSpot, stepLampScene, type LampScene, fallenCentre, newRepairScene, repairCaptionStage, repairJobOpen, repairLength, repairOffer, repairPiecePose, repairSpot, stepRepairScene, unloadCount, type RepairOffer, type RepairScene } from './sim/lighthouseRepair.ts'
import { allQuests, builderRows, operatorRows, haroldRows, questCap, questKey, questNextStep, questRows, questStatus, questStepOpen, removedQuestKey, type QuestRow, type QuestWorld } from './sim/quests.ts'
import { questText } from './content/quests.ts'
import { eventLine, eventRows, eventStatus, logEvent, openAfterAdd, OUTCOME_IDS, type LogEvent } from './sim/eventLog.ts'
import { OUTCOME_ONGOING, actText, addLanded, groupAddAct, groupAddShot, newGroup, newVolleys, packGroup, reportOfShot, shotText, takeVolleys, unpackGroup, type ActId, type FightGroup } from './sim/shotReport.ts'
import { eventPageText, eventToastText } from './content/events.ts'
import { TRAVELER_FALLBACK_NAME } from './content/people.ts'
import { newPortrait, portraitFrame, react, reactionFor } from './sim/portraitAnim.ts'
import { marinaKeeper, personName, speakerName, speakerOf, speakerTitle, type Speaker, type SpeakerRole } from './sim/speakers.ts'
import { type Job } from './sim/speakerTag.ts'
import { drawStormWall, setStormWall } from './render/stormWall.ts'
import { lanternNight, shadowsOffFor, wallBright } from './sim/stormLook.ts'
import { drawRiftFog } from './render/riftFog.ts'
import { newArrivalTour, introPhase, introPose, introTitleAlpha, stepIntro, villageReach, type ArrivalTour, type ShowOff, type ShowPose } from './sim/arrivalTour.ts'
import { newSightScene, type SightKind, type SightScene } from './sim/sightScene.ts'
import { courseTourPose, newCourseTour, type CourseTour } from './sim/courseTour.ts'
import { sightTitle, type SightTitle } from './content/sighting.ts'
import { newVignette, sceneShot, secondShot, stepVignette, vignetteBack, vignetteLine, type Vignette, type VignetteKind } from './sim/vignette.ts'
import { launchShow, newFireworks, stepFireworks } from './sim/fireworks.ts'
import { drawFireworks } from './render/fireworks.ts'
import { sceneText } from './content/scenes.ts'
import { gustAt, windField } from './sim/wind.ts'
import { MENU_SCENES, SCENES, baseStartSpot, sceneFight, scenePirates, sceneByName, sceneLineup, sceneRescue, raceSpot, sceneStart, sceneTime, sceneTraffic, sceneWind, sceneWorld, type Scene , sceneTrains } from './sim/testScenes.ts'
import { clockColor, daylightAt, lanternLevel, shadowBiasFor, formatClock, wrapDay, type Daylight } from './sim/daylight.ts'
import { isNight, timeWords } from './sim/clock.ts'
import { TIME_WORDS } from './content/clock.ts'
import { applyDaylight, baseDaylight, drawSky, setStormLight } from './render/sky.ts'
import { drawDustMotes, dustMoteCount, updateDustMotes } from './render/dustMotes.ts'
import { newWeather, stepWeather, type Weather } from './sim/dust.ts'
import { setupPostFx, updatePostFx } from './render/postFx.ts'
import { aoActive } from './sim/ambientOcclusion.ts'
import { CAPS, LADDER, PRESET_LEVEL, capsDiffer, capsFor, levelReduces, modeSwitch, pixelRatioFor, qualityHud, qualityLabel, qualityToast, savedQuality, type QualityMode } from './sim/quality.ts'
import { feed, likelyCause, newPerf, noteDiscontinuity, setMode, snapshot, windowStats, type FrameCtx, type FrameSample, type PerfEvent, type PerfState } from './sim/perf.ts'
import { burn, deviceInfo, hasGpuTimer, installProbeEnd, installProbeStart, lap, lapSkip, probe, probeAfter3D, updateBegin, updateEnd } from './render/perfProbe.ts'
import { torchesOn } from './render/torches.ts'
import { setForestInteriorKeep } from './sim/forests.ts'
import { holdCap, holdUsed, noRoomWhy, roomFor, timberCapFor, type HoldContents } from './sim/hold.ts'
import { tossOne } from './sim/toss.ts'
import { clearLogsAt, dropLog, fellOutcome, hulkLogSpots, logYaw, pickupRoom, pickUpLogs, type Log } from './sim/logs.ts'
import { timberGot, timberLeft } from './content/timber.ts'
import { maskWallTorches, setWallTorches } from './render/wallTorches.ts'
import { drawLanterns, lightsOn, updateLanterns, type LanternPoint } from './render/lanterns.ts'
import { drawHighlights, updateHighlights } from './render/highlights.ts'
import { buildHighlights, type Highlight } from './sim/highlights.ts'
import { WAYPOINT_REMOVE_R, setWaypoint, waypointHint, waypointReached, type Waypoint } from './sim/waypoint.ts'
import { CURSOR_TAP_R, clampCursor, cursorAt, cursorOnShip, followCursor, moveCursor, onCursor, type MapCursor } from './sim/mapCursor.ts'
import { drawLighthouses, lighthouseBeams, lighthouseLightOn, lighthouseSpin, spinLighthouses, updateLighthouses } from './render/lighthouses.ts'
import { LIGHTHOUSE_FIRE, beamAngle, beamOn, exploredLighthouses, getLighthouses, isFallen, lampPos, lighthouseTileKeys, setLighthouseRepairs, sightHidden, towerHeight, LIGHTHOUSE_PIECES, STANDING as LIGHTHOUSE_STANDING, type Lighthouse } from './sim/lighthouses.ts'
import { drawShipLanterns, resetShipLanterns, setShipFlamesOut, setShipLanternsHidden, shipLightsOn, updateShipLanterns } from './render/shipLanterns.ts'
import { nextLanternMode } from './sim/shipLanterns.ts'
import { LIGHT_SLOTS_LIGHTHOUSE, LIGHT_SLOTS_SHIP, LIGHT_SLOTS_VILLAGE, type LampVillage } from './sim/lanternLights.ts'
import { sandDriftAt, sandTime, setPads, setSandTime, setTerrainOverride } from './sim/terrain.ts'
import { addColliders, buildHash, chained, removeColliders, freeFraction, hullOf as playerHullOf, nearby, playerShipOffs, setPlayerTier, type Collider, type ColliderHash } from './sim/collision.ts'
import { newOcclusion, occludeCamera } from './sim/cameraOcclusion.ts'
import { findClearView, type ClearViewOpts } from './sim/clearView.ts'
import { sampleFrame, drawFpsGraph } from './ui/fpsGraph.ts'
import { drawCollisionCircles } from './render/debugCircles.ts'
import { islandAt } from './sim/islands.ts'
import { MODEL_FOOTPRINTS } from './sim/modelFootprints.ts'
import { PACK_PROP_MODELS, PROP_MODELS, dropTiles, newPropStream, solidPart, updatePropStreamAt, type PropPlacement, type PropStream } from './sim/props.ts'
import { farWakes, glassFocusPoint, type AgentPlace, newFocusState, stepFocus, streamAnchors, wantFocus, type FocusState } from './sim/viewFocus.ts'
import { planChunks } from './sim/chunkPlan.ts'
import { fell, isNightfall, nightfall, regrow, type Felled } from './sim/trees.ts'
import { explosion, palmDebris, stoneChips } from './render/debris.ts'
import { biomeWeightsAt, dominantBiome } from './sim/biomes.ts'
import { rimRise } from './sim/rim.ts'
import { getRifts, riftNear, riftTint } from './sim/rifts.ts'
import { getOutcrops, outcropGround, outcropWeight } from './sim/outcrops.ts'
import { armRace, stepRace, type Race, type RaceEvent } from './sim/race.ts'
import { courseDist, courseOf, getCourses, type RaceCourse } from './sim/raceCourses.ts'
import { raceRule, type Medal } from './sim/raceRule.ts'
import { acceptRequest, anyRaced, bestsText, emptyRaceBook, mayorKey, raceInfoFor, raceQuestRows, reportRequest, withRecord, wonRequests, type RaceBook, type RaceRequest } from './sim/raceRequests.ts'
import { raceArrowDir, raceGuidePoint, raceHudText, raceQuitStep, raceOffersOff, raceVoids, raceBroken, finishRun } from './sim/raceFlow.ts'
import { courseName, raceText } from './content/races.ts'
import { raceLine, type RaceLineView } from './sim/raceLine.ts'
import { bestSplits, formatDelta, keepSplits, splitDelta, withSplits } from './sim/raceSplits.ts'
import { raceCue, RACE_CUE_GAP, type RaceCueId } from './audio/raceSounds.ts'
import { loadRaces, saveRaces, clearRaces, loadPhotoRequests, savePhotoRequests, clearPhotoRequests, loadTrophies, saveTrophies, clearTrophies, loadNamed, saveNamed, clearNamed, loadBase, saveBase, clearBase } from './mapStore.ts'
import { acceptPhotoRequest, creditPhoto, currentPhotoRung, distinctDoable, emptyPhotoBook, HOMED, kindOfSubject, ladderOf, photoInfoFor, photoQuestRows, showPhotoRequest, withdrawKind, type Doable, type PhotoBook, type PhotoGiver, type PhotoKind, type PhotoPlace, type PhotoReqInfo } from './sim/photoRequests.ts' // Q342: the Mayors' photo requests
import { photoReqText, trophyText } from './content/photoRequests.ts'
import { cupMid, emptyTrophyBook, findTrophy, getTrophies, trophyHidden, payTrophies, unpaidTrophies, type TrophyBook } from './sim/trophies.ts' // Q802: the trophies found by photographing them
import { buildTrophyView, type TrophyView } from './render/trophies.ts'
import { shipPoint } from './sim/shipLanterns.ts'
import { exploredMarinas, getMarinas, marinaAtVi, marinaDockSource, marinaNear, marinaOfVi, marinaSourceAt, marinaVi, resetMarinaCache, toWorld as marinaPoint, type Marina } from './sim/marinas.ts'
import { marinaNewsLines, marinaNewsTalk, marinaSale, marinaSaleInfo, sellAtMarina } from './sim/marinaVisit.ts'
import { edgeRadius, forestTint, getForests } from './sim/forests.ts'
import { exploredForestPosts, folkCtxOf, folkPose, settleForest, stepForest, type FolkCtx } from './sim/forestFolk.ts'
import { marinaFolkCtxs, marinaPose, settleMarina, stepMarina, type MarinaFolkCtx } from './sim/marinaFolk.ts'
import { exploredOutcrops, inhCtxOf, inhabitantPose, settleOutcrop, stepOutcrop, walkGraphOf, type InhCtx } from './sim/inhabitants.ts'
import { activeVillagesAt, buildWorld, getWorld, resetWorldCache, setDockLevels, type World } from './sim/world.ts'
import { acceptTimberTask, deliverTimber, dockLevelOf, encodeDockProgress, loadTimber, markVisited, migrateVisited, flagLegacyVisited, savesFreeSailing, newDockProgress, type DockProgress } from './sim/dockProgress.ts'
import { SHOUT_RANGE, shoutFrame, shoutOffer, type ShoutOffer } from './sim/shout.ts'
import { shoutText } from './content/shout.ts'
import { discover, newDiscovery, type Discovery } from './sim/discovery.ts'
import { cellIndex, exploredCount, isExplored, newExplored, reveal, type Explored } from './sim/explored.ts'
import { getHomeLost, setHomeLost, aboardFor, stepOffAt, boardingPose, joinedCrew, landingPose, stepBoarding, stepLanding, strandedClip, strandedSites, tradesAt, villageProgress, type LandingHint, type LandingState, type RescueState, type StrandedSite } from './sim/stranded.ts'
import { cellColors, clampView, mapToWorld, newPauseState, openView, panView, scaleOf, toggleMap, togglePause, worldToMap, zoomView, type MapView } from './sim/mapView.ts'
import { drawWorldMap } from './ui/map.ts'
import { LEGEND_TOAST } from './content/legend.ts'
import { nextLegendStep, resolveLegend, type LegendPage } from './sim/mapLegend.ts'
import { inRect, mapLayout, toMap, type MapLayout } from './sim/mapLayout.ts'
import { drawMinimap, drawPosition, type MiniPoint } from './ui/minimap.ts'
import { drawIcon } from './ui/icons.ts'
import { ghostMarkStrength, nextMinimapMode, nextTapMode } from './sim/minimapView.ts'
import { stripMarks, type CompassPoint } from './sim/compassStrip.ts'
import { drawCompass } from './ui/compass.ts'
import { drawUiText, measure, setInlinePadFamily } from './ui/kit.ts'
import { titleFont } from './ui/fonts.ts'
import { ageNotices, extendHeld, extendNewest, holdNotice, messageLines, newMessageLog, newNoticeHold, noticeShowing, pushMessage, releaseNotice, stepMessages, trimMessages, type MessageLog } from './sim/messages.ts'
import { ALMANAC_ORDER, almanacLinesFit, almanacPictureLayout, almanacPagePick, almanacPageRects, almanacPages, almanacRows, almanacStatus, almanacTextMetrics, backfill, emptyAlmanac, firstNewInSight, markRead, unlock, type AlmanacId, type AlmanacState } from './sim/almanac.ts'
import { ALMANAC_TEXT, almanacText } from './content/almanac.ts'
import { PHOTO_SHORT, photoText } from './content/photos.ts'
import { ROLL_NEW, focusAfterDelete, shelfRows, withPhoto, withoutPhoto, type ShelfPhoto, type ShelfRow } from './sim/photoShelf.ts'
import { photoStore, type PhotoRec } from './photoStore.ts'
import { installPhotoCapture, requestPhotoCapture } from './photoCapture.ts'
import type { Rect } from './sim/uiKit.ts'
import { almanacPictureTile, preloadAlmanacPicture } from './ui/almanacPicture.ts'
import { fitSize, fitText, hudLayout, hullBar, speedBand, speedBar, messageSlot, textWidth, type HudLayout, type MessageSlot } from './sim/hudLayout.ts'
import { hasDockProgress, clearLogs, loadLogs, saveLogs, clearEvents, loadEvents, saveEvents, clearDockProgress, loadDockProgress, saveDockProgress, clearWaypoint, loadWaypoint, saveWaypoint, loadPerfSave, savePerfSave, clearFelled, clearProgress, clearRescue, clearTrails, loadAgents, saveAgents, clearAgents, loadFelled, loadRescue, saveRescue, loadOwed, saveOwed, loadMet, saveMet, loadProgress, loadRun, loadTraffic, clearRun, clearTraffic, saveFelled, saveProgress, saveRun, saveTraffic, loadTrails, saveTrails, loadWeather, saveWeather, clearWeather, loadTrains, saveTrains, clearTrains, loadPlayerLogo, savePlayerLogo, clearPlayerLogo, loadVessel, saveVessel, clearVessel, loadStory, saveStory, clearStory, loadAlmanac, saveAlmanac, clearAlmanac } from './mapStore.ts'
import { cameraFromSave, cameraToSave, freeSailingStart, shipFromRun, usableRun, type RideSave } from './sim/runState.ts'
import { DEFAULT_SETTINGS, loadSettings, resetSettings, saveSettings, type Settings } from './settings.ts'
import { ABOUT_SCROLL_STEP, MENU_TABS, reportOffered, followScroll, layoutRows, layoutTail, menuSpareRect, soundRows, shownControls, shownFamily, type DeviceMode, keepSelection, CONFIRM_ROWS, menuBounds, menuHover, menuItems, menuLayout, menuPanel, menuPick, newMenu, stepMenu, type MenuInput } from './sim/pauseMenu.ts'
import { THIS_CHANNEL, aboutTextMetrics, drawPauseMenu, menuArrowAt, menuSliderAt } from './ui/pauseMenu.ts'
import { hasSavedWorld, loadUi, saveUi } from './mapStore.ts'
import { newTitle, resumeVillages, seenTrains, showTitle, stepResumeChoice, stepRideChoice, storyFinished, titleLayout, titleRows, titleSpec, TITLE_ORBIT, type TitleRowId } from './sim/titleMenu.ts'
import { drawTitle } from './ui/title.ts'
import { LANTERN_MODE_TEXT, MINIMAP_MODE_TEXT, toastText } from './content/toasts.ts'
import { CHANNEL_TEXT, PAUSE_VALUE_TEXT, TITLE_TEXT, TRAVEL_TEXT } from './content/menu.ts'
import { stepMapHold, stepTravelChoice, travelPlaces, travelRows, type MapHold, type TravelWorld } from './sim/fastTravel.ts'
import { userPaused, type UiState } from './sim/uiRestore.ts'
import { drawNowPlaying } from './ui/nowPlaying.ts'
import { channelUrl, otherChannel } from './sim/channel.ts'
import { ABOUT_SECTIONS, ABOUT_TEXT, DIARY_URL, fightTrackOf, SOURCE_URL, MUSIC_AREA_NAME, MUSIC_INSTRUMENT_TEXT, TRACKS, fillAbout } from './content/about.ts'
import { formatReport } from './sim/perfReport.ts'
import type { Wind } from './sim/wind.ts'
import { drawControlsPanel, drawGlyph } from './ui/controlsOverlay.ts'
import { registerTweakables, updateTweakables } from './dev/tweakables.ts'
import { makeShipRig, type ShipRig } from './render/shipView.ts'
import { attachPlayerLogo, buildFleetLogos, loadLogoAtlas, logoColor, type FleetLogoItem, type FleetLogoView, type LogoAtlas, type PlayerLogoView } from './render/logos.ts'
import { SAIL_RIGS, makeSailRigs } from './render/sailRig.ts'
import { LOGO_COLOURS, LOGO_ICONS, cycleLogo, defaultPlayerLogo, fixPlayerLogo, villageLogos, type Logo } from './sim/logos.ts'
import { loadCatalog, loadShipModel, type Catalog } from './render/modelCatalog.ts'
import { buildPropSets, type PropSets } from './render/propSets.ts'
import { buildPirateBaseView, type PirateBaseView } from './render/pirateBaseView.ts'
import { BASE_MODELS, baseColliders, basePieces, fallenPose } from './sim/baseLayout.ts'
import { crumble, gunTowers, silencedGuns } from './sim/baseCrumble.ts'
import { newFalls, startFall as startPieceFall, stepFalls, type Falls } from './sim/pieceFall.ts'
import { ENDING_PHASES, endingWorldRuns, tourPath, groundWithTall, newTallWarm, stepTallWarm, tallWarmDone, tourTileKeys, warmTallOf, type TallWarm, blastPlan, creditsU, endCardAlpha, phaseLength, tourCaptionAt, endingOn, endingPending, endingPiano, endingPose, fallStagger, newEnding, newEndingCtx, phaseU, savesEnding, stepEnding, type BaseEnding, type Blast, type EndingCtx, type EndingPhase } from './sim/baseEnding.ts'
import { creditsOf } from './sim/creditsLayout.ts'
import { cardAt } from './sim/openingCards.ts'
import { drawOpeningCard, preloadOpeningCards } from './ui/openingCards.ts'
import { blackAt, coverColor, newOpening, openingOn, openingPose, phaseU as openingU, planShots, groundFree, pickTrader, seekOpening, stepOpening, openingDarkness, openingRumble, stormCenter, stormDirection, stormEnd, stormPose, switchDue, shotAt, type FollowTarget, type Opening, type OpeningPhase, type OpeningShot, type OpeningSite } from './sim/opening.ts'
import { ENDING_TEXT } from './content/ending.ts'
import { drawCredits } from './ui/credits.ts'
import { baseSpot } from './sim/baseSpot.ts'
import { baseFightsVessel, baseFoePose, baseRig, baseShouldFire, baseUnbreakable, baseVolleyHitsDinghy } from './sim/baseFight.ts'
import { hashString } from './sim/rng.ts'
import { newBaseState, type BaseState } from './sim/baseSave.ts'
import { baseQuestRows } from './sim/baseQuest.ts'
import { buildTrafficView, setNightLevel, setStormToss, type FleetItem, type TrafficView } from './render/traffic.ts'
import { buildGhostView, type GhostView } from './render/ghost.ts'
import { buildVesselLights, type VesselLights } from './render/vesselLights.ts'
import { buildCharacterView, loadCharacterModels, type CharacterRequest, type CharacterView } from './render/characters.ts'
import { ANIMAL_MODELS, animalMarks, animalPoses, animalStats, animalsValid, newAnimals, sceneAnimals, stepAnimals } from './sim/animals.ts'
import { getPastures } from './sim/pastures.ts'
import { fishPoses, newSchoolState, spawnSchool, stepSchool, type SchoolState } from './sim/sandfish.ts'
import { buildAnimalView, loadAnimalModels, type AnimalView } from './render/animals.ts'
import { buildSandFishView, type SandFishView } from './render/sandfish.ts'
import { blockedAt, makeTrainCtx, solidsNear, type TrainCtx } from './sim/trainWorld.ts'
import { placeTrain, trainSpeed, CONSISTS, TRAIN_MODELS, census, newTrains, nearestTrain, slotFrame, personPoses, runnerPoses, trainColliders, RUNNER_HULL, stepTrains, trainVessels, trainMarks, trainStats, planDots, bodyPoint, carFrame, carPoseOf, trainDiscs, type TrainDisc, type TrainsState } from './sim/trains.ts'
import { buildTrainView, drawTrainGlows, trainLightOn, updateTrainGlows, type TrainHide, type TrainView } from './render/trains.ts'
import type { GLTFModel } from 'littlejsengine'
import { SPEAR, PLAYER_CREW, crewAnimation, crewOf, crewPlacement, type CrewMember } from './sim/crew.ts'
import { linerIdle, lifeShare, servedVillages, skiffCount, tradersPerRoute, type VillageDocks } from './sim/worldLife.ts'
import { baseDown, firstSeen, introLost, introPendingFor, tradeStarts, type StoryFlags } from './sim/story.ts'
import { VESSELS, hasHull, isShipTier, migratedFrom, parseVessel, shipLanternMounts, startVessel, vesselClass, type TierVessel, type Vessel as PlayerVessel, type VesselClass } from './sim/vessel.ts'
import { fleetAfterLoss, fleetStart, fleetSwitch, owns, shipOffers, shipPrice, switchBlock, wantsLargeBand, type Fleet } from './sim/shipSwitch.ts'
import { vesselText } from './content/vessel.ts'
import { ghostView as ghostRead, stepGhost, type Ghost } from './sim/ghost.ts'
import { agentPose, agentsLayoutKey, callOut, encodeAgents, newWorldAgents, nightOf, settleVillage, stepVillage, type WorldAgents } from './sim/agents.ts'
import { groundAt, ofKind, standsOf, villagersOf, type Villager } from './sim/villagers.ts'
import { newPets, petMarks, petPoses, petsValid, petVillages, stepPets } from './sim/pets.ts'
import { cropPlacements, stageOf } from './sim/gardens.ts'
import { DOCK_MODELS, DOCK_SLOTS, nearestDock, nearestPier, type Placed, type Village } from './sim/village.ts'
import type { SizeClass } from './sim/villageSpec.ts'
import { defenceOf, guardFlame, guardsOf } from './sim/villageDefence.ts'
import { SPEAR_MODEL } from './sim/villageSpots.ts'
import { DRESSING_MODELS } from './sim/villageDressing.ts'
import { fillSkiffs, moorAtKeeper, moorAtMarina, newSkiffs, skiffColliders, skiffPlacements, stepSkiffs, type BigShip, type SkiffCtx, type Skiffs } from './sim/skiffs.ts'
import type { Vessel } from './sim/vesselLights.ts'
import { makeShipFx, type ShipFx, type ShipFxState } from './render/shipFx.ts'
import { makeSandTrailsView, type SandTrailsView } from './render/sandTrails.ts'
import { devModesLabel } from './sim/devModes.ts'
import { freezeToast, newFreeze, toggleFreeze, worldDt } from './sim/timeFreeze.ts'
import { afkPiratesCalm, afkShouldPause, idleFor, newAfk, noteActive, padsActive } from './sim/afk.ts'
import { advanceTrails, erodeTrails, newTrails, paintAnimalTrails, paintTrails, resetTrails, trailAt, trailErosion, trailSpotOk, type TrailAnimal } from './sim/sandTrails.ts'
import { restoreTrails } from './sim/sandTrailSave.ts'
import { FLEET_MODELS, HULLS, type HullKind } from './sim/hulls.ts'
import { describeEntry } from './sim/aimDescribe.ts'
import { newAimUi, outcomeRows, pickUi, reopenUi, stepOutcomeList, stepUi as stepAimUi, stripOf, type AimCtx, type AimUi, type StripId, type UiInput, type UiResult } from './sim/aimUi.ts'
import { newShow, showPose, showSide, shownLooks, stepShow, viewRate, type FightShow } from './sim/fightShow.ts'
import { NO_DEV, type DevOverrides } from './sim/devOverrides.ts'
import { damageLook, lookOf, type ShipLook } from './sim/damageLook.ts'
import { attachDamageMarks, makeDamageTextures, type DamageMarks, type DamageTextures } from './render/damageMarks.ts'
import { aimLayout, listRowAt, listRows, pickAim, rowAt, type AimLayout } from './sim/aimLayout.ts'
import { buildGrid, shipBoxOf, type GridSlot } from './sim/aimGrid.ts'
import { act as doFightAction, endOf, fightSecs, landNow, strikeNow, baseShip, newFight, outcomeId, pirateShip, playerShip, saveDue, sailMulOf, shipOf, skillMuls, speedMulOf, stepFight, turnMulOf, type Fight, type FightAction, type FightEvent, type Poses, type Skills } from './sim/fight.ts'
import { PLAYER_TEAM, endingOfFight, lossReplays, settleAll, type SavedFight } from './sim/fightSave.ts'
import { aimTakesInput, beginResolve, hullKept, mayDo, otherPiratesMayHunt } from './sim/fightFlow.ts'
import { aimTarget, fightTrigger } from './sim/fightSteer.ts'
import { targetsOf } from './sim/fightRules.ts'
import { buildBattleView, type BattleView } from './render/battleView.ts'
import { clearCannonZones, drawCannonZones } from './render/cannonZones.ts'
import type { ShipPose } from './sim/shipLanterns.ts'
import type { Part } from './sim/battle.ts'
import { drawAim, drawFightHud, fightHudRect } from './ui/aim.ts'
import { buildShipGuns, type ShipGuns } from './render/shipGuns.ts'
import { buildRaceGates, type RaceGates } from './render/raceGates.ts'
import { buildWreckView, type WreckView } from './render/wrecks.ts'
import { buildEdithView, type EdithView } from './render/edith.ts'
import { edithShown, edithSite, nextPeak, swellPeriod, firstPeak, type EdithSite } from './sim/edith.ts'
import { inRegion, isLineBand, nearestOnLine } from './sim/pirateLine.ts'
import { allNamedDown, bountyInfo, crewOfBand, emptyNamedBook, namedHaunts, namedOn, namedQuestRows, payBounty, seeNamed, syncAfter, syncNamed, takeOut, type NamedBook } from './sim/namedPirates.ts'
import { BASE_SHIP_ID, NAMED_BASE, isBaseShipId, isAfterBand, isNamedBand, namedK } from './sim/namedIds.ts'
import { namedName } from './content/pirates.ts'
import { WRECK_R, wreckLie, lineOfSight, canSee, battleSeedOf, beginEngage, endEngage, pirateColliders, pirateMarks, pirateHull, salvageWreck, stripHulk, repairedHull, spawnPirates, withBands, withLine, syncLargeBand, stepPirates, updateSight, inSight, wreckNear, type Pirate, type PirateCtx, type Pirates } from './sim/pirates.ts'
import { stormEta, type StormView } from './sim/stormShelter.ts'
import { stormRadius, newStorms, sceneStorms, stormsInSight, withRegion, liftRegion, dieRegion, regionLevel, regionK, spawnStormComing, spawnStormOnTop, stepStorms, stormMarks, stormArrival, stormGale, zoneGale, stormStrengthAt, stormToWarn, stormWallPuffs, newStormHide, prepareStormHide, hiddenByStorm, stormHideActive, dropStormHidden, newStormHideClock, stormHideDue, stormHideDone, stormHideReset, furyCoreAt, stormStrengthOf, type Gale, type Puff, type Storm, type Storms } from './sim/storms.ts'
import { TIER_ORDER, type StormTier } from './sim/stormTiers.ts'
import { drawLightning, setLightning, BOLT_LIFE, type BoltShape, type RingShape } from './render/lightning.ts'
import { stormText } from './content/storms.ts'
import { newLightning, stepLightning, lightningRand, stormHull } from './sim/lightning.ts'
import { fallPose, lipPose, startFall, stepFall, swallowAllowed, swallowHull, wakeCandidates, type Fall, type FallPose } from './sim/riftFall.ts'
import { carryPose, dropCheck, pickChance, startCarry, stepCarry, type Carry, type CarryPose } from './sim/furyCarry.ts'
import { strikeLevel } from './audio/lightningSound.ts'
import { stormApproach } from './audio/stormDrums.ts'
import { isClear, layoutTile, type PropTile } from './sim/props.ts'
import { describeAt } from './sim/mapDescribe.ts'
import { describeText } from './content/mapDescribe.ts'
import { findSightRange, markSeen, allFinds, findAction, findColliders, findLie, findNear, findSink, type Lie, sceneFinds, takeFind, uncoverAfterStorm, emptyFinds, type Find, type FindsState } from './sim/finds.ts'
import { digFindPose, digWalkerPose, newDig, stepDig, type DigRun } from './sim/digScene.ts'
import { buildFindView, type FindView } from './render/finds.ts'
import { findText } from './content/finds.ts'
import { canSleep, wakeTime } from './sim/sleep.ts'
import { sleepText } from './content/sleep.ts'
import { lossWakeVillage, LOSS_VESSEL, wakeSlot, clampHull, fadeAlpha, fadeLength, fadeSwitchAt, hullMax, needsRepair, timberAfterLoss, type Choice } from './sim/encounter.ts'
import { battleText, repairText } from './content/battle.ts'
import { clearFinds, clearStorms, loadFinds, loadStorms, saveFinds, saveStorms } from './mapStore.ts'
import { loadCargo, saveCargo, clearCargo, clearSkills, loadSkills, saveSkills, clearPurse, loadPurse, savePurse, clearFight, clearLossPending, loadLossPending, clearPirates, loadFight, loadPirates, saveFight, savePirates, clearScatter, loadScatter, saveScatter, clearCharacters, loadCharacters, saveCharacters, clearRepairPile, loadRepairPile, saveRepairPile } from './mapStore.ts'
import { BASE_SKILLS, SKILL_IDS, addPoint, crewSkills, cutOf, effectiveSkills, engineerCargo, incomeFx, personSkills, pirateSkills, pirateTraits, pointsLeft, pointsSpent, repairPointPrice, type SkillId, type SkillSet, type SkillSource } from './sim/skills.ts'
import { SKILL_NAMES, TRAIT_NAMES, breakdownText, skillSay, skillsText, type SkillSay } from './content/skills.ts'
import { crewBreakdown, crewDelta, type CrewPerson, type SkillBreakdown } from './sim/skillView.ts'
import { CHARACTER_WORDS, characterText } from './content/characters.ts'
import { builderOf, builderStage, builderStep, withBuilderStage, operatorOf, operatorStage, operatorStep, withOperatorStage, charactersOf, characterNames, characterOfHire, characterSources, CHARACTERS, fullCastOf, hasCamera, haroldOf, HAROLD_LAST, haroldStage, haroldStep, nextAt, type Perk, stateFor, withHaroldStage, type CharState, type CharacterId, type HaroldStage, type SubjectKey } from './sim/characters.ts'
import { PHOTO_FLASH, decidePhoto, decideShutter, flashAlpha, ownNamed, photoNames, shutterReady } from './sim/photoUi.ts'
import { drawFlash, drawRetakeLabel } from './ui/photo.ts'
import { aimAt, centredSubject, easeFov, endGlass, glassEye, glassLayout, glassTurn, groundHit, newGlass, pickCone, pinchZoom, startGlass, stepZoom, turnGlass, viewDir, type GlassCand } from './sim/spyglass.ts' // Q677: the spyglass
import { drawSpyglass } from './ui/spyglass.ts'
import { centreDepth, installCentreDepth, wantCentreDepth } from './render/centreDepth.ts'
import { focusTarget, glassFxValues, newGlassFx, stepGlassFx } from './sim/glassFx.ts' // Q814 / Q815: the glass's hand-held sway and depth of field
import { blendPose, boatHidden, flyDone, flyK, startFly, type CamPose as FlyPose, type GlassFly } from './sim/glassFly.ts'
import { glassCrewLine, glassText } from './content/spyglass.ts'
import { addHire, freeSpots, validHires, hireCandidates, hireCut, hireKey, hireSkills, hiresAfterSwitch, mateSpotsFor, type HireCandidate } from './sim/hiring.ts'
import type { Hire } from './sim/purse.ts'
import { earn, emptyPurse, fullRepairCost, loseCoins, yieldCoins, repairQuote, sellTrade, spend, type IncomeKind, type Purse } from './sim/purse.ts'
import { COIN, HULL, LUMBER, moneyText } from './content/money.ts'
import { addLot, afterBack, afterSale, backQuote, buyQuote, canTradeAt, emptyCargo, goodsCount, saleQuote, stepBuyQty, tossLot, type Cargo } from './sim/goods.ts'
import { tradeText } from './content/trade.ts'
import { nextHop, riderSpot, stepRiders } from './sim/ownWayHome.ts'
import { markMoving, stepFolk, syncFolk } from './sim/folk.ts'
import { oweOwnWay, payOwed, scatterHome } from './sim/ownReward.ts'
import { applyScatter, emptyScatter, scatterPeople, strayedSite, waitingAt, type ScatterResult, type ScatterState } from './sim/scatter.ts'
import { beatAlpha, lossBeats, lossDarkBeats, newOutScene, sceneBlack, sceneKindOf, stepOutcome, swallowBeats, winBeats, type OutScene, type SceneSkip } from './sim/outcomeScene.ts'
import { drawOutcome, outcomeSkipRect } from './ui/outcome.ts'
import { createJumpWatch } from './sim/jumpWatch.ts'
import { consumeRelocation, noteRelocation } from './sim/relocations.ts'
import { ShipSmoother } from './sim/shipSmooth.ts'
import { type Trader, anchoredLiners, berthClaims, berthedAt, clearBerths, deckLoaded, encodeTraffic, hullColliders, dormantRoute, hullOf, leavingLane, originOf, placementAt, shipCount, shipIds, spawnTraffic, steppedInFull, stepTraffic, takeHail, trafficKey, waitsForPlayer, type ShipPlacement, type Traffic } from './sim/traffic.ts'
import { directionAt, isOpen, legDashes, pointAt, worldSeedFor, type Route } from './sim/routes.ts'
import { fovForSpeed, smoothFov } from './sim/fov.ts'
import { crunchPulse, hitPulse, shipFeel, shipMotion } from './input/shipHaptics.ts'
import { createAudio } from './audio/engine.ts'
import { AREA_HOME, areaKindAt, instrumentFor, newMusicAreaState, seedMusicArea, stepMusicArea } from './sim/musicArea.ts'
import { menuSound, newUiSoundState, uiGain, uiSoundFor, type UiSound } from './audio/uiSounds.ts'
import { audioMix, crunchFor, masterGain, musicGain, quietShip, quietWorld, stepQuiet, thumpFor, type AudioMix } from './audio/mix.ts'
import { createHaptics, type Actuator } from './input/haptics.ts'
import { padFamilyOf } from './input/padLayouts.ts'
import { FOOTER_WORDS, padButtonName, padStickClickName, questsFooter, retakeFooter, type PadSlot } from './input/bindings.ts'
import { CONTROLS_TEXT } from './content/controls.ts'
import { PAD_BUTTON, PHYSICAL, decide, menuRepeat, newMenuRepeat, triggerValue, type Actions, type Ctl, type Frame } from './input/controlMode.ts'
import { glyphUrls, padGlyphId } from './ui/glyphs.ts'
import { uiSpriteUrls } from './ui/uiSprites.ts'
import { preloadPortrait, type SpeakerView } from './ui/portrait.ts'
import { TOUCH, consumeTouch, menuButtons, menuSafe, newTouch, releaseAll, setTouchMode, spendMenuFingers, touchView, type TouchOut } from './input/touch.ts'
import { newTilt, tiltCalibrate, tiltSteer } from './input/tilt.ts'
import { goFullscreen, installTilt, isFullscreen, toggleFullscreen } from './input/tiltDom.ts'
import { vibrationMs } from './input/vibrate.ts'
import { isGameKey, mergeControls, newDevices, newPadWatch, padActive, touchDown, touchShown, useDevice } from './input/devices.ts'
import { installTouchDom, type TouchDom } from './input/touchDom.ts'
import { drawTouchOverlay } from './ui/touchOverlay.ts'
import { MAX_HEIGHT, duneProfile, heightAt, heightAtRest, heightParts, plainDunes, sandPhaseAt } from './sim/terrain.ts'
import { chunkSand, sandHeightsInto, slopePen, snapSand, type ChunkSand } from './sim/sandMesh.ts'
import { GroundChunk } from './render/groundChunk.ts'
import { claudeShotWanted, installClaudeShot, requestClaudeShot } from './dev/claudeDev.ts'
import { consumeSendPress, padSend } from './dev/claudeShot.ts' // (Q609 / Q614, local runs: F8, or a pad's L1 + Share: the picture + the state to screenshots/inbox/)
import { updateReady } from './dev/updateNotice.ts' // (dev server only: a "New version ready" banner instead of automatic reloads; Q495: the pause menu's Reload row only while it is true)

/** ?pad=playstation|xbox|nintendo shows that family's controller picture (for checking the layouts without that pad). */
const FORCE_PAD = new URLSearchParams(location.search).get('pad')
const PARAMS = new URLSearchParams(location.search)
/** Q378 (Pavel, 2026-11-17: "add a main menu button of 'free sail - utopia' and have it only be enabled on local runs"): `?utopia` on the dev server = free sailing in the PERFECT world (every dock built, as the test scenes), in the sand ship, with NOTHING saved and nothing of the saved world touched. The main menu's row reloads with `?utopia&vessel=ship&notitle`. */
const UTOPIA_URL = import.meta.env.DEV && PARAMS.has('utopia')
/** Q773: the world-setup mode now. It starts as the URL says (`UTOPIA_URL`: the dev URL, the debug label, the title row, the boot's intro flag, the dev story notices), and the OPENING of a new game (src/sim/opening.ts) sets it for its establishing shots (the whole home village, the busy traffic, nothing saved) and back to `UTOPIA_URL` when the world is switched to the real start under the dust. */
let UTOPIA = UTOPIA_URL
/** Q681, local runs only: `?sand=<s>` starts the dunes at that sand time (seconds of drift), for screenshots of the shifting dunes. */
const SAND_PARAM = ((): number | undefined => { const q = import.meta.env.DEV ? Number(PARAMS.get('sand') ?? NaN) : NaN; return Number.isFinite(q) && q >= 0 ? q : undefined })()
if (SAND_PARAM !== undefined) setSandTime(SAND_PARAM)
/** Q681 slice 4: the sand time runs with the world (free sailing, beside the day clock: frames, world ticks of a sleep or a catch-up) and with the debug forward scrub; it is saved with the run. A scene's dunes stand still. */
const advanceSand = (dt: number): void => { if (dt > 0) setSandTime(sandTime() + dt) }
/** Debug mode (L1 / ` held) exists only in local runs (the dev server); the published sites have none (Pavel, 2026-11-18, 0.2.1). */
const DEBUG_OK = import.meta.env.DEV
/** Q586 seam: the developer overrides now (src/sim/devOverrides.ts). Q593 fills this in (e.g. DEBUG_OK && l1Raw for Q592's "hold L1"); until then nothing is overridden, in every build. */
const devNow = (): DevOverrides => DEBUG_OK && debugAttack ? { ...NO_DEV, attack: true } : NO_DEV // (Q790: the debug attack toggle; a published build never has it)
/** Q385: `?shot` (store screenshots, tools/store-shots.mjs from marketing/shots.json): no test-scene description line and no toasts. */
const SHOT = PARAMS.has('shot')
/** `?shot=clean`: nothing at all over the 3D world (the store capsules' backgrounds). */
const SHOT_CLEAN = PARAMS.get('shot') === 'clean'
/** ?touch forces touch mode on a desktop (the mouse acts as one finger; for previews and screenshots), like ?pad= for the controller picture. */
const FORCE_TOUCH = PARAMS.has('touch')
/** ?scene=<name> stages a test scene (src/sim/testScenes.ts); &auto runs its scripted input. */
let SCENE: Scene | undefined = sceneByName(PARAMS.get('scene') ?? '')
const AUTO = PARAMS.has('auto')
/** The world played in free sailing: `?seed=` (default 1), rerolled when it fails the world checks (Q623, `worldSeedFor`: every village has a trade route and all are joined). Test scenes keep their own seeds. */
const ASKED_SEED = ((n: number): number => (Number.isFinite(n) ? Math.floor(n) >>> 0 : 1))(Number(PARAMS.get('seed') ?? 1)) // (review: ?seed=1.5 / -1 / abc become a whole seed in 0..2^32, abc the default 1)
const BASE_SEED = worldSeedFor(ASKED_SEED)
if (SCENE) setTerrainOverride(SCENE.terrain) // laid over TUNING.terrain (the tuning panel's values stay untouched); before any terrain is built
let SEED = SCENE ? SCENE.seed : BASE_SEED

/** The villages: free sailing has the whole bounded world, `village-home` only the home village, the scenes near the origin none.
 *  The villages' collision hash and pads are built for all of them at once; their models (instanced sets) only while the ship is near. */
let world: World | undefined
/** The performance monitor (Q294, src/sim/perf.ts), made below once the devices exist; setVillage (a world change) tells it about the discontinuity. */
let perf: PerfState | undefined
let colliders: ColliderHash | undefined
let catalog: Catalog | undefined
const villageSets = new Map<number, PropSets>()
let aliveVillages: Set<number> = new Set()
/** The trade ships (Q213, Q259, src/sim/traffic.ts): each steers itself (`stepTraffic`, once per tick before the player's step, not while paused); one instanced set draws them; the hull circles of those within TUNING.traffic.collideRange of the player sit in `npcHash`, searched with the world's and the props' hashes. */
let trafficView: TrafficView | undefined
const npcHash: ColliderHash = buildHash([])
let traffic: Traffic = { ships: [], tick: 0 }
/** The skiffs (Q214, src/sim/skiffs.ts): a bubble of small boats round the player in free sailing and in the scenes that ask for them (`skiffs`); not saved. They are drawn by `trafficView` too and sit in the same collision hash as the traders. */
let skiffs: Skiffs = newSkiffs()
let skiffsOn = false
let skiffsPending = false
/** The parked vessels of a scene's `lineup` (src/sim/testScenes.ts), set with the world. */
let lineup: ReturnType<typeof sceneLineup> = []
/** The ghost ship (Q267, src/sim/ghost.ts): on in free sailing and in scenes with `ghost`. Its haunting state lives in `agents.ghost`. */
let ghostView: GhostView | undefined
let ghostOn = false
/** The simulated villagers and the ghost (Q293, src/sim/agents.ts): the agents of each village (made when the village first comes within TUNING.agents.simRange of the player, or loaded), the people they belong to and the layout key of the save. Saved in free sailing. */
let agents: WorldAgents = newWorldAgents(0)
let agentPeople: Villager[][] = []
/** Q657 S3: every village's FULL roster (hired people included: the speakers and the agents' save key come from all of it); `agentPeople` is the same without the people who are hired (they are aboard), so the agents step and draw only whom the village still has. Keys stay the same; the agents' list is spliced, never re-numbered. */
let rosterPeople: Villager[][] = []
/** Rebuilds `agentPeople` from the roster less the hired hands (after a hire, a let-go, a load). */
function refreshAgentPeople(): void { const gone = new Set([...purse.hires.map(hireKey), ...keeperKeys()]); agentPeople = gone.size ? rosterPeople.map((l) => l.filter((p) => !gone.has(p.key))) : rosterPeople }
/** Q800 (Pavel 2026-11-29: "let's make otto also stay in the rebuilt lighthouse"): the keys of the people who live at their lighthouse now, Otto once he has rebuilt his (the builder's stage 3), Walter once he has lit the Night Watch (the operator's stage 3): they are no longer villagers of their villages (not drawn walking about them, not counted; `keepersNow` draws them at the tower). Keys only: this runs while the world is set up. */
function keeperKeys(): string[] {
  const b = world && builderStage(charStates) === 3 ? builderOf(world) : undefined, o = world && operatorStage(charStates) === 3 ? operatorOf(world) : undefined
  return [...(b ? [b.key] : []), ...(o ? [o.key] : [])]
}
/** Q800: a keeper's village has lost (or got back) a villager: its agents settle afresh on the new roster (the garden kept) and the agents are saved. */
function keepersChanged(vis: number[]): void {
  refreshAgentPeople()
  for (const vi of new Set(vis)) { const sv = agents.villages[vi]; if (sv) sv.agents = [] }
  saveAgentsNow()
}
let agentsKey = ''
/** The people of the rock villages (Q286 slice C, src/sim/inhabitants.ts), one entry per outcrop (empty without props): the roster and the walk graph; their simulation state is `agents.outcrops`. */
let outcropFolk: InhCtx[] = []
/** The lighthouses of this scene's world (Q268, src/sim/lighthouses.ts; empty without props, like the outcrops and the spires they stand on). */
let lighthouseList: readonly Lighthouse[] = []
/** The people on the forests' posts (Q289 slice C, src/sim/forestFolk.ts), one entry per forest (empty without props); their simulation state is `agents.forests`. */
let forestFolk: FolkCtx[] = []
/** The people of the houseboat villages (Q238 slice 3, src/sim/marinaFolk.ts), one entry per marina (empty without props): the roster and the walk graph; their simulation state is `agents.marinas`. */
let marinaFolk: MarinaFolkCtx[] = []
/** The crews (Q274, src/sim/crew.ts, src/render/characters.ts): the little people on the vessels near the camera and on the player's ship. Built once the character models have loaded (they load in the background). */
let characterView: CharacterView | undefined
let charactersBanned = false
/** The animals (Q261, src/sim/animals.ts, src/sim/sandfish.ts): on in free sailing and in the scenes that ask for them (`animals`); the herds, big cats and the pastures' grass are `agents.animals` (saved with the agents in free sailing), the view is built per world once the animal models and the catalog are in. The sand fish school is a bubble round the ship (not saved). */
let animalsOn = false
/** Q660 S2: the house cats (free sailing, and the scenes that ask for them: `pets`). */
let petsOn = false
/** The villages' shapes, in the world's order (the house cats steer by them, src/sim/pets.ts). */
let villageShapes: readonly Village[] = []
let animalModels: Map<string, GLTFModel> | undefined
let animalView: AnimalView | undefined
let schoolState: SchoolState = newSchoolState(0)
let schoolView: SandFishView | undefined
/** The trains (Q260, src/sim/trains.ts, src/sim/trainWorld.ts): the obstacle context they steer by (none without a second village, none in the home-only and dunes-override scenes), the trains, runners and people (on in free sailing and in the scenes that ask for them: `trains`; saved in free sailing) and the trains' view (built per world once the catalog is in). */
let trainCtx: TrainCtx | undefined
let trainsState: TrainsState | undefined
let trainView: TrainView | undefined
let schoolPending = false // a `fish` scene: the school is made at the first step (the ship's start is known then)
/** The night lights of the NPC vessels (traders, liners, skiffs): glows and the one real light (src/render/vesselLights.ts). */
let vesselLights: VesselLights | undefined
let fleetItems: (FleetItem | undefined)[] = []
/** Q374 / Q403: the player's dinghy or sailboat as a fleet item (the row boat the skiffs use, or the sailboat's own hull), at the sim's pose and tilt. It is not in `fleetItems`: the map, the debug list and the crews' loop never see it as a trader. */
const dinghyItem = (): FleetItem => {
  const pose = shownPose(heightAt(SEED, sim.x, sim.z) - sinkNow() + (poseOff()?.lift ?? 0))
  if (fight && battleView) { const k = battleView.sinkOf('you:0'); pose.y -= k.drop; pose.roll += k.roll; pose.pitch += k.pitch } // (Q750: the sailboat is drawn by this item, not the mounted ship: when a line ship sinks it, it goes down like any hull in a fight)
  return { id: 'player', hull: vesselCls().hull ?? 'row', loaded: false, p: { ...pose, vx: sim.vx, vz: sim.vz } }
}
let staticColliders: ColliderHash | undefined // the villages' and the props' hashes without the ships: what the ships steer round
let npcPlacements: (ShipPlacement | undefined)[] = []
/** Q819: the render-only smoother for the traders stepped coarsely (src/sim/shipSmooth.ts): it only reads the ships, never writes them. */
const shipSmooth = new ShipSmoother({ period: TUNING.traffic.coarseTicks / 60, blend: 0.5, snap: 40 })
/** The dotted routes of the world map (computed when first wanted). */
let mapRoutes: { from: number; to: number; dashes: [number, number, number, number][] }[] | undefined
/** The lanterns of the villages whose models are alive (lit at dusk and night). */
let lanternPoints: LanternPoint[] = []
let lanternVillages: LampVillage[] = []
/** Biome props (rocks, palms, grass): free sailing and the scenes that opt in. Laid out and streamed per tile (src/sim/props.ts); one instanced set per model per tile while the tile is alive. */
let propStream: PropStream | undefined
const propSets = new Map<string, PropSets>()
/** Q473: per tile, the small set of the forest trees' revealed stumps (a felled forest tree rebuilds only this, not the tile's big set). */
const stumpSets = new Map<string, PropSets>()
const dropTileSets = (key: string): void => { propSets.get(key)?.destroy(); propSets.delete(key); stumpSets.get(key)?.destroy(); stumpSets.delete(key); riders.delete(key) }
/** Q681 slice 4 (Pavel 2026-11-25: palms and other light things ride the surface): per prop tile, its light props on drifting ground (palms, grass, patches, decoration; never rocks or mounds) and the sand
 *  time they were last lifted for. Laid out on the ground at rest (props.ts), each is drawn `heightAt - heightAtRest` higher (lower) where it stands; `rideSand` re-poses a tile once the dunes have moved
 *  `TUNING.sand.remeshStep` m. A felled palm leaves the list (its stump joins it). */
/** A rider: the placement, and the ground's parts at its foot (a palm's trunk foot, not the model's middle), so lifting it costs one sawtooth: dy = ground(t) - ground(0). */
interface Rider { p: Placed; stat: number; gm: number; ph: number }
interface Riders { ps: PropSets; list: Rider[]; t: number }
const riders = new Map<string, Riders>()
const RIGID: ReadonlySet<string> = new Set(['rocks', 'rocksSand', 'kitRock', 'kitSolid']) // (a rock's mound patches are in the tile's `mounds`, never here; scattered sand patches ride)
/** The rider for `p`, or undefined when it stays put (a rock, or still ground). */
function riderOf(p: Placed): Rider | undefined {
  if (RIGID.has((p as PropPlacement).kind)) return undefined
  const sp = (p as PropPlacement).kind === 'palm' ? solidPart(p.model, p.scale ?? 1) : undefined, k = p.scale ?? 1
  const fx = sp ? p.x + sp.ox * Math.cos(p.yaw) * k : p.x, fz = sp ? p.z - sp.ox * Math.sin(p.yaw) * k : p.z // (props.ts commit: the trunk's foot)
  const q = heightParts(SEED, fx, fz)
  if (q.gainMove <= 1e-4) return undefined
  return { p, stat: q.base + (q.gainStill > 0 ? q.gainStill * duneProfile(q.phase0) : 0), gm: q.gainMove, ph: q.phase0 }
}
const riderDy = (r: Rider, dp: number): number => Math.min(MAX_HEIGHT, r.stat + r.gm * duneProfile(r.ph - dp)) - Math.min(MAX_HEIGHT, r.stat + r.gm * duneProfile(r.ph))
const poseRiders = (r: Riders, t: number): void => { const dp = sandPhaseAt(t); for (const q of r.list) r.ps.pose(q.p, 1, riderDy(q, dp)); r.t = t }
/** The logs and the tiles' riders that lag the sand by a step (all of them after a jump, else `remeshPerFrame` x 2 tiles a frame), and the logs. */
function rideSand(scrubbing: boolean): void {
  const S = TUNING.sand, t = sandTime(), now = sandDriftAt(t), lagOf = (u: number): number => Math.abs(now - sandDriftAt(u))
  let budget = 2 * (scrubbing ? S.remeshPerFrameScrub : S.remeshPerFrame)
  for (const r of riders.values()) {
    const lag = lagOf(r.t)
    if (lag < S.remeshStep) continue
    if ((scrubbing || lag < S.remeshJump * S.remeshStep) && budget-- <= 0) continue // (a jump re-poses every tile at once, not while scrubbing)
    poseRiders(r, t)
  }
  if (logsDrift && lagOf(logsSand) >= S.remeshStep) refreshLogView()
}
/** Palms the ship has torn down (Q222): key -> waiting (> 0) or due at nightfall (0; Q784, sim/trees.ts), saved per seed in free sailing (separate from the map). */
let felled: Felled = new Map()
let felledDirty = false
let felledSaveT = 0
/** Q473: the lumber logs lying about (src/sim/logs.ts; saved per seed in free sailing) and their drawn set, rebuilt when the list changes. */
let logs: Log[] = []
let logSets: PropSets | undefined
/** Q772 S1: the pirate base (src/sim/baseLayout.ts): its view (built once with the world: free sailing, or a scene that asks for it, never Utopia), the solid circles in their own hash (chained into the ships' colliders; emptied once the base is destroyed), whether they are in it now, and the base's saved damage (src/sim/baseSave.ts: S1 only reads it). */
let baseView: PirateBaseView | undefined
let baseHash: ColliderHash | undefined
let baseSolid = false
let baseCircles: Collider[] = []
let baseState: BaseState = newBaseState()
/** Q772 S4: the base's pieces in the air (falling, src/sim/pieceFall.ts) and the damage the PICTURE has shown so far (hull points left, working guns): a volley is final in the rules at once, its landings come on the show's clock. */
let baseFalls: Falls = newFalls()
let baseSeen: { hull: number; guns: number } | undefined
let logsSand = 0, logsDrift = false
let felledClockT = 0
let discovery: Discovery = newDiscovery()
/** The stranded travellers (Q274 slice 3, src/sim/stranded.ts): this world's camps (none without props), the site ids aboard the player's ship in order (`rescued`) and those already taken home (`homeList`; saved per seed in free sailing, scenes keep them in memory), `rescuedSet` = both (no longer at a camp), `campList` = the sites not yet home (what boarding looks at), the one walking to the hull now, the one walking to the pier now (`landing`, Q280) and what Interact would do right now (HUD hints, touch ABOARD / HOME button). */
let strandedList: readonly StrandedSite[] = []
let rescued: number[] = []
/** Q636: the Mates' working spots (after the captain's): the traveller id at each, or -1; saved with the rescues; a traveller who leaves frees theirs (`applyRescue`). */
let mates: readonly number[] = []
/** Q403: for each traveller aboard, the village they came aboard at (absent: a camp in the desert); they do not step off where they boarded. */
const rescuedAt = new Map<number, number>()
let homeList: number[] = []
/** Q621: travellers (in `homeList`) who got home on their own: their reward is paid at the next docking at their village (src/sim/ownReward.ts). Saved with the rescue state. */
let owedList: number[] = []
/** Q621: who the player has been told of at which village ([traveller, village]; saved), and who Q550's traders put ashore at a village since the player last docked there (traveller * 1000 + village; not saved). */
let metList: [number, number][] = []
const arrivedHere = new Set<number>()
let rescuedSet = new Set<number>()
let campList: readonly StrandedSite[] = []
let boarding: { id: number; t: number } | undefined
let boardHint: 'ok' | 'tooFast' | undefined
/** Q474 / Q608: a traveller stands in reach but there is no free seat and no hold unit left: the HUD says why (`boardWhy`), nothing is offered. */
let boardFull = false
/** Q607 / Q608: why nobody can board (while `boardFull`): lumber in the hold (tossing helps) or simply every seat and the hold taken. */
let boardWhy: 'lumber' | 'goods' | 'full' = 'full'
/** Q374: seconds until the dinghy may say again that it is too small to take anyone aboard. */
let dinghyNoteT = 0
let landing: (LandingState & { vi: number }) | undefined
let landHint: LandingHint | undefined
/** Auto-dock (Q302, src/sim/dockFlow.ts): the state machine, the player's own camera while the ship docks (restored at the hand-over), the cinematic's clock, the dock offer this tick, what Interact means now, the menu's Bring home row running (the landings one after another) and the 'Hold to dock' flash. */
const dock = newDock()
let dockCam: CamPose | undefined
/** Q497, the real-time fight (src/sim/fight.ts): `fight` from the moment the targeting panel opens on a pirate or a fight starts. `on` = the fight is on (a stalker closed to the trigger, or the first action was done: until then the pirate patrols or stalks as before and closing the panel drops the fight). While it is on the world runs and the pirate steers itself (src/sim/fightSteer.ts); `aim` = the panel is open (Square / F / the AIM button; the only way out is its last row, Back to the helm): the world stands still (freeze.battle; controlMode 'battle'); `show` = an action's show (Q585; Q586: the world frozen the whole time). `over` ends in the outcome panel (aim.mode 'outcome') or, for an escape, in a toast. The picture is src/render/battleView.ts, the panel src/ui/aim.ts. A scene with `battle` opens one on its first tick (`fightStarted` once per load). */
interface AimState { ui: AimUi; layout: AimLayout; /** The labels' grid (src/sim/aimGrid.ts): worked out from every frame's picture (the camera is cut, so it only moves with a ship or a resize). */ grid: GridSlot[]; own: CamPose; mode: 'aim' | 'outcome'; ending: 'continue' | 'loot' | 'again'; /** Whether the focused strip row is held by the mouse / a finger now (its ring fills; Q591 slice 5: the pointer itself is `aimStripPointer`). */ doDown: boolean }
/** Q585 / Q586 (Pavel 2026-11-21 / 22): `show` = an action just done is being SHOWN (src/sim/fightShow.ts) with the WORLD FROZEN the whole time (freeze.battle stays on: nothing moves, no clock): a pause, our volley in slow motion on the show's own clock, the result text in the letterbox; the panel comes back after it: `ui` / `own` = what to reopen it with (the first opening's camera). While it is on `aim` is undefined. */
/** Q772 S2 (the foe seam): who the fight is against: a pirate ship (the world's agent, steered by src/sim/pirates.ts) or the pirate base (fixed, no sails or crew; nothing starts a fight with it yet: S3b). */
type Foe = { kind: 'pirate'; p: Pirate } | { kind: 'base' }
let fight: { f: Fight; foe: Foe; on: boolean; aim?: AimState; show?: { s: FightShow; ui: AimUi; own: CamPose }; resolving: boolean; outcomeShown?: boolean } | undefined
let fightStarted = false
/** The pirate Square can aim at now (in sight within TUNING.battle.aimRange: src/sim/fightSteer.ts aimTarget), set every tick. */
let aimNow: Pirate | undefined
/** Q772 S3b: Square would aim at the pirate base (it stands within `TUNING.battle.aimRange` m, or its fight is on). */
let aimBase = false
/** Q772 S3b: seconds the pirate base still holds its fire (after a fight with it ended: `TUNING.base.hold`). */
let baseHoldT = 0
/** Q772 S3b: seconds until the base's one volley at a dinghy (0 = none coming). */
let baseDinghyT = 0
let battleView: BattleView | undefined
/** Q376 slice 2, the pirates in the world (src/sim/pirates.ts: simulated agents on the trade routes, hunting by SIGHT), the player's hull points (a persistent stat: hit in fights, repaired at a dock for coins; saved with the run), the fight in progress and the fight to resume after a reload, the fade of a loss. */
let pirates: Pirates = { ships: [], warned: [], tick: 0 }
let piratesOn = false
/** Q771: what the player has done with the three named pirate ships (seen / sunk / paid; src/sim/namedPirates.ts); their ships are in `pirates`. Saved in its own key in free sailing. */
let namedBook: NamedBook = emptyNamedBook()
/** Q439: the moving dust storms (src/sim/storms.ts): free sailing and Utopia have them; a scene only the one it asks for (built at the first tick, when the ship's start is known). stormHere = the storm strength 0..1 at the ship. */
let storms: Storms = newStorms(0)
let stormsOn = false
let stormsPending: 'coming' | 'inside' | 'region' | 'region-light' | 'wall' | undefined
const galeNow: Gale = { s: 0, dx: 0, dz: 0 } // Q558 S4: the stormwind at the ship (reused)
const zoneGaleNow: Gale = { s: 0, dx: 0, dz: 0 } // Q750: the merged one for the sailboat in the cut-off zone (reused)
/** Q558 S4 / Q750: the stormwind for the player's ship this step: the moving storms' (none while docked, building a dock, in a race, in a fight or with the time frozen), and for the SAILBOAT alone the zone's perpetual storm on top (`zoneGale`: it also slows it in a fight, where the line ship is firing: the line stays unpassable); never in a race, docked or frozen either. */
const shipGaleNow = (): Gale | undefined => {
  if (!stormsOn || vig || buildScene() || dock.phase === 'waiting' || race || freeze.frozen) return undefined
  return zoneGale(storms, sim.x, sim.z, playerVessel, fight?.on ? undefined : stormGale(storms, sim.x, sim.z, galeNow), zoneGaleNow)
}
/** Q760: what lies inside a moving storm is not drawn while the wall is seen from outside (src/sim/storms.ts StormHide; src/render/propSets.ts stormMask). Prepared once a frame from the camera and the ship; the masks are refreshed every TUNING.storms.hideEvery frames, or at once when the set of storms hiding changes, and on every fresh build of a set (so a new tile never flashes). */
const stormHide = newStormHide()
const stormClock = newStormHideClock()
let stormHideOn = true // (the test hook __spike.stormHide(false) draws everything as before Q760)
let stormHideMs = 0, stormHideMsMax = 0 // (the last and the longest refresh, ms, for __spike.stormHideStats)
const maskedBuf: PropSets[] = [] // (reused: the sets' list is rebuilt on every refresh)
const maskedSets = (): PropSets[] => { maskedBuf.length = 0; for (const p of propSets.values()) maskedBuf.push(p); for (const p of stumpSets.values()) maskedBuf.push(p); for (const p of villageSets.values()) maskedBuf.push(p); for (const c of cropState.values()) maskedBuf.push(c.ps); if (logSets) maskedBuf.push(logSets); if (baseView) maskedBuf.push(baseView.ps); return maskedBuf }
function stormMask(ps: PropSets | undefined): void { if (ps && (stormHide.n || stormHide.region || ps.maskedCount())) ps.stormMask(stormHide) }
/** The village wall torches hang on the walls: they are hidden with the places they stand at. */
const maskTorches = (): number => maskWallTorches((x, z) => hiddenByStorm(stormHide, x, z))
/** Q760 slice 2: is (x, z) where a storm hides things this frame? (Rendering only: the simulation, colliders and maps never ask.) The ship, its crew, lanterns and logo, the battle view, the maps and the lighthouses never go through it. */
const hiddenAt = (x: number, z: number): boolean => stormHideActive(stormHide) && hiddenByStorm(stormHide, x, z)
/** The trains' cars and lamps hide, but never the one the player is boarding, riding or leaving (every train-dock phase that moves the boat with it). */
const trainHidden: TrainHide = (tr, x, z) => hiddenAt(x, z) && !(trainKinematic(trainDock) && trainDock.train === tr)
/** Draw requests decided before the position test: the people on a ship's deck go with their hull (filled by updateCharacters, cleared every frame). */
const deckKeys = new Set<string>()
/** Draw requests that stay: the player's own crew, everything in a battle, and the deck people already decided by their hull. */
const keepRequest = (r: { key: string }): boolean => r.key.startsWith('player:') || r.key.startsWith('pirate:') || deckKeys.has(r.key)
const stormDrawn: (FleetItem | undefined)[] = [] // (reused: the fleet list the traffic view draws, a hidden ship's slot left empty)
const stormLamps: LanternPoint[] = [], stormVillages: LampVillage[] = [] // (reused: the lamps and villages whose lights are lit)
let findHideSig = 0, findHideBump = 0 // (the finds' view re-poses when the set of hidden finds changes)
function refreshStormHide(): void {
  const c = render3D.camera.pos
  const sig = stormsOn && stormHideOn ? prepareStormHide(stormHide, storms, c.x, c.z, sim.x, sim.z) : (stormHide.n = 0, stormHide.region = undefined, 0)
  if (!stormHideDue(stormClock, sig, stormHide.n > 0 || !!stormHide.region, TUNING.storms.hideEvery)) return
  const t0 = performance.now()
  let masked = 0
  for (const ps of maskedSets()) { stormMask(ps); masked += ps.maskedCount() }
  masked += maskTorches()
  stormHideDone(stormClock, sig, masked > 0)
  stormHideMs = performance.now() - t0; stormHideMsMax = Math.max(stormHideMsMax, stormHideMs)
}
let stormHere = 0, stormNear = 0, stormNearT = 0, stormWarnT = 0, stormKeyT = 0, stormKeyFired = false
let stormsPendingTier: StormTier = 'dust' // Q558 S5: the tier a scene's storm has
let debugTier: StormTier = 'dust' // Q558 S5: the tier the debug storm key makes (L1 + D-pad up / ` + I cycles it)
/** Q558 S5 / Q452 the Fury: the lightning schedule (src/sim/lightning.ts; not saved), the bolts falling (drawn for BOLT_LIFE s), the screen flash (0..1, fades over TUNING.fury.flash s) and the pick-up in progress (src/sim/furyCarry.ts; the ship is carried to its drop spot, a save mid-carry keeps the drop spot). */
let lightning = newLightning()
const bolts: BoltShape[] = [], ringViews: RingShape[] = []
let flashK = 0, flashT = 0
let carry: Carry | undefined
const carryPoseNow: CarryPose = { x: 0, z: 0, vx: 0, vz: 0, lift: 0, yaw: 0, pitch: 0, roll: 0 }
/** Q758: the ship falling into a rift (src/sim/riftFall.ts; not saved: the swallow's save is the wake berth), the pose it is shown in (the carry's shape: `lift` is below the ground here, `pitch` nose down) and the scratch for the fall's own pose. */
let fall: Fall | undefined
const fallShown: CarryPose = { x: 0, z: 0, vx: 0, vz: 0, lift: 0, yaw: 0, pitch: 0, roll: 0 }
const fallScratch: FallPose = { x: 0, z: 0, drop: 0, pitch: 0, roll: 0 }
/** The offset a Fury's carry or a rift's fall puts on the shown ship (height above the ground, yaw, pitch, roll), or undefined. */
const poseOff = (): CarryPose | undefined => (carry ? carryPoseNow : fall ? fallShown : undefined)
const stormPuffs: Puff[] = []
const wallView = { camY: 0, shell: 0 } // (reused every frame)
const wallGround = (x: number, z: number): number => heightAtRest(SEED, x, z) // Q831: the wall's base is the smoothed rest ground (src/sim/storms.ts smoothGround): never the moving dunes, never per puff
let stormShadowsOff = false
/** Q440: the half-buried finds (src/sim/finds.ts): the seed's fixed scatter plus what storms uncovered, minus the taken. findList is rebuilt (and findsVersion bumped) whenever that changes; findCols = their colliders (rebuilt with the list). digRun = the dig / search scene playing. */
let finds: FindsState = emptyFinds()
let findsOn = false
let findsPending: 'after' | 'chest' | 'wreck' | undefined
let findList: Find[] = [], findCols: Collider[] = [], findsVersion = 0
let findOfferNow: { find: Find; state: 'ok' | 'tooFast' } | undefined
let digRun: DigRun | undefined, digToast = ''
let findView: FindView | undefined
let findSeenT = 0
/** Pavel, 2026-11-18: the 1 s hold of the out-sailing actions (take aboard, bring home, salvage, dig / search): how long held, for which offer, done this tick, and the latch (release before the next). */
let actHoldT = 0, actHoldKind = '', actDone = false, actLatch = false
/** Q440: the seen finds' places for the maps (rebuilt with the list or when one is seen). */
let findMarks: { x: number; z: number }[] = []
/** Q681 slice 3: how each listed find lies in the drifting sand (src/sim/finds.ts findLie), worked out with the list and again when the sand time has moved (checked once a second: `stepFindLies`). A buried
 *  chest or wreck is not offered, not seen and off the maps (Pavel 2026-11-25) and its colliders' tops let a ship cross it. */
const findLies = new Map<number, Lie>()
let findLieSand = -1, findLieT = 0
const lieOfFind = (f: Find): Lie => findLies.get(f.id) ?? findLie(SEED, f)
const findExposed = (f: Find): boolean => lieOfFind(f).exposed
/** Q760 slice 2: the lie the view draws: a find inside a storm is put away (scale 0) like one under the sand. */
const lieOfFindShown = (f: Find): Lie => { const l = lieOfFind(f); return hiddenAt(f.x, f.z) ? { ...l, hidden: true } : l }
const rebuildFindMarks = (): void => { findMarks = findList.filter((f) => finds.seen.includes(f.id) && findExposed(f)).map((f) => ({ x: f.x, z: f.z })) }
/** The lies, the colliders' tops (findCols are in findList's order: a wreck has two) and the marks for the sand time now; the view re-poses on the version bump. */
function relieFinds(): void {
  findLies.clear(); findLieSand = sandTime()
  let i = 0
  for (const f of findList) { const l = findLie(SEED, f); findLies.set(f.id, l); for (let k = f.kind === 'wreck' ? 2 : 1; k > 0; k--) { const c = findCols[i++]; if (c) { if (l.exposed) delete c.top; else c.top = l.top } } } // (as finds.ts colTop: no top while exposed)
  rebuildFindMarks()
  findsVersion++
}
function stepFindLies(): void {
  if (!findsOn || (findLieT -= 1 / 60) > 0) return
  findLieT = 1
  if (sandTime() !== findLieSand) relieFinds()
}
/** Q440: twice a second, finds within sight (a short range: they are half buried; shorter in dust) with a clear line over the ground are SEEN: on the maps until taken. */
function seeFinds(): void {
  if (!findsOn || (findSeenT -= 1 / 60) > 0) return
  findSeenT = 0.5
  const R = findSightRange(localDust()), eye = groundHere(sim.x, sim.z) + 6
  let any = false
  for (const f of findList) {
    if (finds.seen.includes(f.id) || Math.hypot(f.x - sim.x, f.z - sim.z) > R || !findExposed(f)) continue // (Q681: a buried one is not seen)
    if (lineOfSight(groundHere, sim.x, sim.z, eye, f.x, f.z, groundHere(f.x, f.z) + (f.kind === 'wreck' ? 3 : 0.5)) && markSeen(finds, f.id)) any = true
  }
  if (any) { rebuildFindMarks(); saveFindsNow(); unlockAlmanac('finds', true) }
}
const groundHere = (x: number, z: number): number => heightAt(SEED, x, z)
let playerHull = hullMax()
/** Seconds Interact has been held on a shout offer (Pavel, 2026-11-18: shouting takes the same hold as docking, TUNING.dock.holdSeconds). */
let shoutHoldT = 0
let wreckOfferNow: Pirate | undefined
let pendingFight: SavedFight | undefined
/** Q518: a loss with no fight behind it was under its black scene when the page went (a line ship caught an unarmed boat): it begins again once the world is up. */
let pendingLoss = false
/** The loss, or sleeping at a dock (Q400, `sleep`): a black fade (src/sim/encounter.ts fadeAlpha); `done` = the world already changed under it. */
/** Q400: the morning a sleep runs to and the clock it started at (set at the black's middle; module-level near `blackout` so endBattle can clear it at any time). */
let sleepTarget: number | undefined, sleepFrom = 0
let blackout: { t: number; done: boolean; sleep?: boolean; /** Q395: a loss: the black is the outcome scene's (src/sim/outcomeScene.ts sceneBlack), not the timed fade. */ loss?: boolean } | undefined
/** Q395 (src/sim/scatter.ts): the people a lost fight scattered (saved per seed in free sailing), the outcome scene playing (a win or draw over the world, a loss over the black and then at the village), and for a loss what the wake does (decided when the fight ended: the same dice after a reload). */
let scatter: ScatterState = emptyScatter()
/** Q405 (src/sim/purse.ts): the player's coins, hired hands and ledger; saved with the world in free sailing (never in a scene or Utopia). */
let purse: Purse = emptyPurse()
/** Q239 (Pavel 2026-11-26): the race records and the race requests taken on (saved per world, src/sim/raceSave.ts; never in Utopia or a scene), the race in progress (NOT saved: a reload loses it), the village whose course the Mayor's row asked to arm at the next undocking, and the quit hold (s held, `raceQuitLatch` = Cross must be released first). */
let raceBook: RaceBook = emptyRaceBook()
/** Q342: the Mayors' photo requests taken on (src/sim/photoRequests.ts; saved per world seed, never in Utopia or a scene). */
let photoBook: PhotoBook = emptyPhotoBook()
/** Q802: the trophies found (photographed) and paid (src/sim/trophies.ts; saved per world seed, never in Utopia or a scene). */
let trophyBook: TrophyBook = emptyTrophyBook()
let trophyView: TrophyView | undefined
let race: Race | undefined
let raceWant: number | undefined
/** Q239: the course whose fly-over waits until AFTER this tick's scene step (`armWantedRace`; the start sits below `stepTour_` in the update, so the undocking's Skip of this tick never reaches it); dropped if anything else is up then, or the race is no longer armed (then it plays at the next arming). */
let courseWant: number | undefined
/** Q239: true only while the Race row (or the first-sail tips it opened) undocks: any other Sail on drops `raceWant`. */
let raceKeep = false
let raceSceneGold = false // (the finish scene: the clock is set to a Gold run on the first tick, when the vessel is known)
let raceQuitT = 0, raceQuitLatch = true
/** Q662: the Supplies aboard (src/sim/goods.ts), saved per world seed under its own key; a sunk or yielded ship loses them like lumber. */
let cargo: Cargo = emptyCargo()
/** Q669: the quantity the Store's Buy row will buy (not saved): the most there is, until Left / Right lower it; reset to the new most whenever that changes (coins, room) and after a buy. `max` = the most it was set for. */
let buyQty = { n: 0, max: 0 }
const buyMaxNow = (): number => buyQuote(purse.coins, roomFor('goods', holdNow(), playerVessel, cargoExtra())).n
function buyQtyNow(): number { const m = buyMaxNow(); if (m !== buyQty.max) buyQty = { n: m, max: m }; return Math.min(buyQty.n, m) }
/** Q657 (src/sim/skills.ts): the player's own skills (the point-buy; the Logbook's Crew tab); saved per world under its own key, never in a scene or Utopia. No gameplay effect yet (S1). */
let playerSkills: SkillSet = BASE_SKILLS
/** Q660: the characters' progress (src/sim/characters.ts; saved under its own key; S1a only reads it: the jobs that raise it are S1b). */
let charStates: ReadonlyMap<CharacterId, CharState> = new Map()
/** Q678: the shutter's flash: `photoFlash` = seconds since the shutter (-1: no flash). Photos are taken in the spyglass (src/sim/photoUi.ts decides what a shot is). */
let photoFlash = -1
let photoFlashHold = false // (screenshots: keeps the flash on screen)
let outScene: { s: OutScene; loss?: ScatterResult; /** Q750: the coins a ship of the pirate line takes at the wake (the price of a full repair of the sunk hull). */ fine?: number; /** Q758: the scene of a ship swallowed by a rift: the village it wakes at (undefined: on the lip), its berth and the pose the run is saved at until the wake. */ swallow?: { vi: number | undefined; slot: number; /** The berth chosen at the swallow (the wake and the saved run agree on it); undefined: no village, on the lip. */ frame?: ReturnType<typeof dockFrame>; pose: { x: number; z: number; heading: number } } } | undefined
let shipGuns: ShipGuns | undefined
/** Q239 (gates redesign): the race gates' view (src/render/raceGates.ts). */
let raceGates: RaceGates | undefined
let wreckView: WreckView | undefined
let edithView: EdithView | undefined
/** Q715: Edith's collider (a rock circle as high as her head: `buried` lets the ship over her while the sand covers her), made once per seed. */
let edithCol: { site: EdithSite; c: Collider } | undefined
/** Q715: Edith now, or undefined (none on this seed, or a scene's plain dunes: no swell there, so she would poke out of the flat ground). */
const edithNow = (): EdithSite | undefined => (plainDunes() ? undefined : edithSite(SEED))
const edithCollider = (): Collider | undefined => {
  const e = edithNow()
  if (!e) return undefined
  if (edithCol?.site !== e) edithCol = { site: e, c: { x: e.x, z: e.z, r: TUNING.edith.collider, kind: 'rock', top: e.top } }
  return edithCol.c
}
/** Q715: Harold's stage as his Store rows see it: with Chubs paid but no Edith on this world (none placed, or a scene's plain dunes) his story row never shows (as if all were done). */
const haroldStoreStage = (): HaroldStage => { const st = haroldStage(charStates); return st === 3 && !edithNow() ? HAROLD_LAST : st }
/** Q715: Edith's mark on the maps, once Harold has told her story (stage 4 on; it stays after). */
const edithMark = (): { x: number; z: number } | undefined => { const e = haroldStage(charStates) >= 4 ? edithNow() : undefined; return e ? { x: e.x, z: e.z } : undefined }
/** Q772 S1: the pirate base on the maps: once the player has seen it (or in a scene that shows it), its ruin once it is destroyed. */
const pirateBaseMark = (): { x: number; z: number; down: boolean } | undefined => { const sp = baseView && world ? baseSpot(world.seed) : undefined; return sp && (!!storyFlags.baseSeen || baseDown(storyFlags) || !!SCENE?.base) ? { x: sp.x, z: sp.z, down: baseDown(storyFlags) && !SCENE } : undefined }
/** Q715: how much of Edith stands out of the sand now (0..1), and the ground under her. */
const edithShowing = (e: EdithSite): { shown: number; ground: number } => { const ground = heightAt(SEED, e.x, e.z); return { shown: edithShown(e, ground), ground } }
let edithSeenT = 0
/** Q715: twice a second while Harold waits for her photo and her head has not been seen yet (stage 4): her head out of the sand (at least `peekShow` of her), within the finds' sight range, with a clear line
 *  to it over the ground = seen: the quest's Logbook note becomes the clue (stage 5) and a notice says so. */
function seeEdith(): void {
  if ((edithSeenT -= 1 / 60) > 0) return
  edithSeenT = 0.5
  const e = haroldStage(charStates) === 4 ? edithNow() : undefined
  if (!e || Math.hypot(e.x - sim.x, e.z - sim.z) > findSightRange(localDust())) return
  const { shown } = edithShowing(e)
  if (shown < TUNING.edith.peekShow || !lineOfSight(groundHere, sim.x, sim.z, groundHere(sim.x, sim.z) + 6, e.x, e.z, e.top - 0.1)) return
  const r = haroldStep(haroldStage(charStates), 'peek')
  if (!r.changed) return
  charStates = withHaroldStage(charStates, r.stage); saveCharsNow()
  notify(characterText('toastEdithPeek'), 4)
}
let dockLife = 0
// Q436 camera cuts (src/sim/dockCamera.ts dockShot): `camCut` = the next dock / train camera update CUTS to its target (no glide: a scene's start, a scene cut short); `ownCut` = the next free-sailing
// update cuts behind the ship (an undocking cut short). Both act after the ship's object was moved to its new pose this frame (a snap in the event itself saw the OLD place: the jump Pavel saw).
// `camShot` = the shot shown last ('docking:0', 'tapproach:1', ...): a new shot within the same phase is a cut too; `camFrom` = the progress when the closing shot began; `camAlt` = the docked / locked view's mirror.
let camCut = false, ownCut = false, camShot = '', camFrom = 0, camAlt = false
let dockOfferNow: DockOffer | undefined
/** Q343: the village with no dock the ship can shout to (Interact), if any. */
let shoutOfferNow: ShoutOffer | undefined
/** Locking onto a train (Q312, src/sim/trainDock.ts): the state machine, the offer this tick, and the test / screenshot hook that keeps the ship in a car's frame while no lock runs (a pilot who matches the train perfectly). */
const freeze = newFreeze() // debug time freeze (L1 + Cross / ` + B): the world clock holds still, the ship does not (src/sim/timeFreeze.ts)
const trainDock = newTrainDock()
let trainOfferNow: TrainOffer | undefined
let captionKept = '' // the letterbox caption of the last cinematic (kept while the bars fade out)
let trainPilot: { train: number; car: number; u: number; w: number; psi: number } | undefined
/** The autopilot (village dock or train lock) has the ship: no physics, no input. */
/** Q347: the dock-build scene after a timber delivery (src/sim/dockBuild.ts), `buildCam` = the player's camera to give back after the docking that follows. */
let dockBuild: DockBuild<Placed> | undefined, buildCam: CamPose | undefined, buildFocus = { x: 0, z: 0 }
/** Q347 slice 2: the action scene running (src/sim/vignette.ts) and the logs it swings onto the deck (timber). `buildRoutes` = the trade routes a dock build opened (their far ends' names; fireworks and a caption at the end of the build scene). */
let vig: Vignette | undefined
let buildRoutes: string[] = [], buildFired = false
/** Q769 slice 3: the lumber piled at the fallen lighthouse (loads; its own save per seed, src/sim/lighthouseRepair.ts; a scene keeps its own in memory), the rebuild cinematic (src/sim/lighthouseRepair.ts) with its lighthouse and the player's camera to give back, and what the Interact button means at the work spot now. */
let repairPile = 0
let repairScene: RepairScene | undefined, repairLh: Lighthouse | undefined, repairCam: CamPose | undefined
let repairOfferNow: RepairOffer | undefined
/** Q770: the lighting scene of the Night Watch (src/sim/lighthouseRepair.ts `LampScene`), its lighthouse and the player's camera to give back. */
let lampScene: LampScene | undefined, lampLh: Lighthouse | undefined, lampCam: CamPose | undefined
/** Q347 / Q769: a build scene is on (the dock build or the lighthouse rebuild): the ship is not driven, the camera is the scene's, nothing else starts. Every generic gate reads this, not `dockBuild` (which stays for what is the dock's own). */
const buildScene = (): boolean => !!dockBuild || !!repairScene || !!lampScene
/** Q367: the dock the ship lay at when it handed over timber for ANOTHER dock of the same village (-1 when it shouted): the build scene ends with the ship still there. */
let buildFromSlot = -1
/** Q347: the fireworks over the villages (src/sim/fireworks.ts), stepped by world time. */
let fireworks = newFireworks()
/** For the screenshot hook: Interact is pressed for this many more ticks. */
let forceInteract = 0
const takeForceInteract = (): boolean => (forceInteract > 0 ? (forceInteract--, true) : false)
const shipKin = (): boolean => kinematic(dock) || trainKinematic(trainDock) || buildScene() || !!vig || !!tour || !!sight || !!endingRun || !!openingRun || !!carry || !!fall // (Q772 S5: the ending too; Q536: a tour or a sighting scene owns the camera: no interact hold, shout or dock offer starts under it)
/** A cinematic plays (docking, leaving, coming alongside, leaving the train): the letterbox, Skip and Pause only. */
const anyCine = (): boolean => cinematic(dock) || trainCinematic(trainDock) || buildScene() || !!vig || !!tour || !!sight || !!endingRun || !!openingRun
/** A hub menu is up: the village menu (docked) or the train menu (locked). */
const anyMenu = (): boolean => dock.phase === 'docked' || trainDock.phase === 'locked'
/** Q630 (Pavel 2026-11-22: "look around" while riding a train; src/sim/lookAround.ts, docs/look-around-plan.md): the look-around camera. `lookS` = what it is doing (on, the view, the turn); `lookH` = the Circle / Backspace hold; `lookBars` = its thin letterbox (0..1; NOT in `barsNow`:
 *  the scenes' captions and the Skip hint read that); `lookPose` = the eye and the point it looks at this tick (undefined = the orbit camera: the cam.placeCamera wrapper puts the camera there). The orbit state (cam.yaw / pitch / distance) is never touched. */
let lookS = newLookState()
let lookH = newLookHold()
let lookBars = 0
let lookRel = 0 // the orbit camera's yaw relative to the boat's heading when look-around began
let lookPose: { eye: EyePose; at: { x: number; y: number; z: number } } | undefined
/** Pavel 2026-11-25: the spyglass's camera flight up to the masthead and back (src/sim/glassFly.ts); `camPoseNow` = the camera's pose as last placed (a flight starts from it). */
let glassFly: GlassFly | undefined
let camPoseNow: FlyPose | undefined
let fovShownNow: number | undefined // the field of view drawn (deg): fovNow, or during a flight the blend toward it (never fed back into fovNow's low-pass)
/** Is the player's own boat (its hull, crew, guns) hidden now? While the spyglass is up (Q678), and during its flight only near the masthead. */
const ownBoatHidden = (): boolean => (glassFly ? boatHidden(glassFly) : glass.on)
/** Can look-around be on now? The boat rides a train and nothing else owns the screen (a fight, a scene, a village, a conversation, the sleep fade). The pause menu, the map and the Logbook are NOT here: look-around stays on behind them and resumes in the same view when they close (Pavel, answer 4). */
const lookAllowed = (): boolean => trainRiding(trainDock) && !fight && !outScene && !anyCine() && !anyMenu() && !talk && !blackout && !tour && !sight && !titleUp
/** Is the look-around picture up (on, and no menu over it)? */
/** Q630 slice 2: what the trackside planner asks of the world: the ground, a spot the camera may stand on (blockedAt: inside the world, not steep, nothing solid within 3 m, props included) and a line of sight (the ground, then the big solids: freeFraction over the world's and the props' colliders). */
const lookEnv: ShotEnv = {
  ground: (x, z) => heightAt(SEED, x, z),
  ok: (x, z) => !trainCtx || !blockedAt(trainCtx, x, z, 3),
  prepare: (x, z) => { if (trainCtx) solidsNear(trainCtx, x, z, 60) }, // (builds the prop tiles round the foot: a rock spire the renderer draws must be a solid the line of sight sees)
  los: (a, b) => groundLos(lookEnv.ground, a, b) && (!trainCtx || (freeFraction(trainCtx.world.hash, a.x, a.y, a.z, b.x, b.y, b.z, 2, 0.5) >= 0.999 && freeFraction(trainCtx.tileHash, a.x, a.y, a.z, b.x, b.y, b.z, 2, 0.5) >= 0.999)),
}
const lookShown = (): boolean => lookS.on && !glass.on && !pause.paused && !pause.map && !questsOpen // (Q697: the spyglass opened while riding hides the view's bars and hint)
function startLook(): void {
  if (lookS.on) return
  lookRel = cam.yaw - sim.heading // (the orbit camera's angle to the boat, kept while looking around: the boat turns with the train, the orbit comes back at the same angle TO THE BOAT)
  lookS.on = true; lookS.cutT = 0; lookS.eyeY = undefined; clearShot(lookS); resetLook(lookS) // (the view is kept from the last use this session; its turn starts at the view's first yaw)
  uiPlay('select')
}
function endLook(): void { // back to the riding orbit camera, exactly as it was (the orbit state was never touched)
  const was = lookS.on || !!lookPose
  if (was && cam) cam.yaw = sim.heading + lookRel
  lookS.on = false; lookS.eyeY = undefined; lookPose = undefined; fovNow = undefined
  if (was && cam) cutCamera({ yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance })
}
/** A new world, a reset, a scene: look-around starts over (off, bars gone, the hold needs a release). */
function resetLookNow(): void { lookS = newLookState(); lookH = newLookHold(); lookBars = 0; lookPose = undefined; fovNow = undefined }
const barsNow = (): number => Math.max(dock.bars, trainDock.bars, dockBuild?.bars ?? 0, repairScene?.bars ?? 0, lampScene?.bars ?? 0, vig?.bars ?? 0, introBars, fight?.show?.s.bars ?? 0)
let interactNow: InteractOffer
/** Q469 / Q470: the conversation on screen (the docking welcome; the village menu waits behind it), and a docking that must not open the welcome (the ship stayed at its dock while a new one was built). */
let talk: TalkState | undefined
let noWelcome = false
/** The conversation is up: its controls, drawing and the touch Skip button (only while the ship lies at a dock). */
const talkUp = (): boolean => !!talk && dock.phase === 'docked' && !pause.map
/** Q591 slice 8: the reply hold list of a node with 2..4 choices (focus and hold), the talk and node it was opened for (a new node opens it afresh, latched: the Cross that ended the last line does nothing), its mouse / finger. */
const talkList: MenuListState = newMenuList()
let talkListFor: { talk: TalkState; node: string } | undefined
const talkPointer = newPointer()
/** The reply list of the talk now (undefined: no reply list up), opened afresh (focus on the first usable reply, latched) when the talk or its node changed since. */
function syncTalkList(): ReturnType<typeof replySpec> {
  const spec = talk ? replySpec(talk) : undefined
  if (talk && spec && (talkListFor?.talk !== talk || talkListFor.node !== talk.node)) { Object.assign(talkList, newMenuList(spec)); Object.assign(talkPointer, newPointer()); talkListFor = { talk, node: talk.node } }
  return spec
}
/** Where the conversation screen's parts are now (the drawing and the reply list's pointer use the same layout). */
function talkLayoutNow(t: TalkState): ReturnType<typeof talkLayout> {
  const n = nodeOf(t), withSpeaker = !n.message && !!speakerViewNow(n.speaker.role, n.speaker.vi)
  return talkLayout(mainCanvasSize.x, mainCanvasSize.y, touchWidgets(), touchDom?.layout().scale ?? 1, touchWidgets() && touchDom ? menuSafe(touchDom.layout()) : undefined, withSpeaker, n.choices.length)
}
/** Q471 / Q472: a visit to a village. `visitScreen` = the village list's screen (top, or a category); `pendingTalks` = conversations waiting for the current one to end (the rewards); `visitList` = the village list's focus and hold (src/sim/holdList.ts, Q583), `listScreen` = the screen its focus was set for, the mouse / finger on it = `listPointer` (Q591). */
let visitScreen: Screen = 'top'
let pendingTalks: Talk[] = []
let timberReward: TimberReward | undefined
const visitList: MenuListState = newMenuList()
let listScreen: Screen | undefined
/** Q591: the mouse / finger on the hub's hold lists (the village list, the train menu; one is on screen at a time): the row a held mouse button / finger started on and whether a finger is down (src/sim/menuPointer.ts). */
const listPointer = newPointer()
/** The hub's hold lists are not on screen (paused, the map, a scene, a talk): both latched (a Cross still held does nothing until released), the pointer's press forgotten. One place, so a new list cannot be missed (it was a hand-kept fan-out, Q585 review). */
function listsOff(): void { holdOff(visitList); holdOff(trainList); Object.assign(listPointer, newPointer()) }
/** The list is not (or no longer) up for this visit: latches the hold (a Cross still held from the docking, a talk or the last screen does nothing until released) and forgets the focus and the press. */
function resetVisitList(): void { holdOff(visitList); listScreen = undefined; Object.assign(listPointer, newPointer()) }
/** Q584: the train menu's hold list (focus and hold), and whether its focus was set for the lock now up (a new lock focuses the first row that can be chosen: Undock, or Repair while the hull is damaged). */
const trainList: MenuListState = newMenuList()
let trainListOpen = false
/** The visit has something to run before the list: a conversation waiting, travellers walking ashore. (A talk on screen is not "pending": it has the controls.) */
const visitPending = (): boolean => dock.phase === 'docked' && (pendingTalks.length > 0 || !!landing)
/** The village list is up: docked, nothing on screen before it, no scene or sleep fade (a paused game never reaches the input block that uses it). */
const visitListUp = (): boolean => dock.phase === 'docked' && !talk && !visitPending() && !vig && !dockBuild && !blackout
/** Sail logos (Q366): the icon atlas, each village's logo (by world village index), the player's logo (saved per world in free sailing), the player's sail decals, the fleet's sail boat decals, and whether the dock menu shows the logo screen. */
let logoAtlas: LogoAtlas | undefined
let villageLogoList: Logo[] = []
let playerLogo: Logo = { icon: 0, colour: 0 }
let playerLogoView: PlayerLogoView | undefined
/** Q497: the player's ship objects, one per ship tier (ship-small, ship-medium, ship-large), built once the models are in; `ship` / `rig` / `playerLogoView` follow the one the player sails (applyVessel). */
const shipSet: Partial<Record<'shipSmall' | 'ship' | 'shipLarge', { obj: EngineObject3D; rig: ShipRig; logo: PlayerLogoView; /** Q586: its scorch marks / rips (src/render/damageMarks.ts). */ marks: DamageMarks }>> = {}
/** Q586: the damage marks' texture (drawn in code once). */
let damageTex: DamageTextures | undefined
let fleetLogos: FleetLogoView | undefined
const fleetLogoItems: FleetLogoItem[] = []
const portrait = newPortrait(0) // the village menu's speaker portrait animation (Q327): idle, with a nod / head shake on a choice
/** The mayor beside the village menu (Q327): the town person's model, the frame now, the title and the name. */
const NO_PEOPLE: readonly never[] = [] // (one shared empty list: speakers are cached per people-array identity, a fresh [] each frame would fill that cache)
/** The person who speaks for place `vi`: a village's mayor / shopkeeper / mechanic, or a houseboat village's keeper (Q238 slice 2: whatever the role, the keeper speaks there; none for a place the world does not have). */
const speakerForNow = (vi: number, role: SpeakerRole): Speaker | undefined => (!world ? undefined : marinaOfVi(vi) !== undefined ? (marinaAtVi(SEED, vi) ? marinaKeeper(world.seed, vi) : undefined) : speakerOf(world.seed, vi, rosterPeople[vi] ?? NO_PEOPLE, role))
const speakerViewNow = (role: SpeakerRole = 'mayor', vi = dock.vi): SpeakerView | undefined => { const sp = speakerForNow(vi, role); return sp ? { model: sp.model, frame: portraitFrame(portrait, performance.now() / 1000), title: speakerTitle(sp.role), name: (world && characterNames(charactersOf(world)).get(sp.key)?.name) || speakerName(sp), color: jobColor(ROLE_JOB[sp.role]), logo: captionLogo(vi) } : undefined } // (Q377: the job colour and the village logo)
let holdHintT = 0
const dockFeas = newFeasibility() // is there a docking plan from here? cached (src/sim/dockHint.ts)
/** Q238 slice 2: what the dock flow reads of place `vi`: a village's (docks, harbor) or a houseboat village's one dock (place ids from MARINA_VI up, src/sim/marinas.ts). */
const dockSourceOf = (vi: number): Pick<Village, 'harbor' | 'docks'> | undefined => (world ? world.villages[vi]?.village ?? marinaSourceAt(SEED, vi) : undefined)
const dockFrameOf = (vi: number, slot: number): DockFrame | undefined => { const src = dockSourceOf(vi); return src ? dockFrame(src, vi, slot) : undefined }
/** The name of place `vi` (a village or a houseboat village), for the prompts and toasts. */
const placeNameOf = (vi: number): string | undefined => world?.villages[vi]?.name ?? marinaAtVi(SEED, vi)?.name
const NO_CLAIMS: ReadonlySet<number> = new Set()
/** The trade berths of place `vi` a trader holds: none at a houseboat village (no route ends there). */
const claimsOf = (vi: number): ReadonlySet<number> => (!world || marinaOfVi(vi) !== undefined ? NO_CLAIMS : berthClaims(traffic, world.routes, vi))
/** The plan for the offered dock from the ship's pose now, or the failure (the hold's start and end, and the availability check). */
function dockPlanFor(vi: number, slot: number): ReturnType<typeof planDocking> { const f = dockFrameOf(vi, slot); return f ? planDocking({ x: sim.x, z: sim.z, heading: sim.heading, speed: speedOf(sim) }, f, staticColliders, SEED) : 'blocked' }
const dockFeasibleStart = (vi: number, slot: number): ReturnType<typeof feasibilityJob> => { const f = dockFrameOf(vi, slot); return f ? feasibilityJob({ x: sim.x, z: sim.z, heading: sim.heading, speed: speedOf(sim) }, f, staticColliders, SEED) : { step: () => false } }
const dockFeasible = (o: DockOffer): boolean => feasibleStaged(dockFeas, sim, o.vi, o.slot, 1 / 60, dockFeasibleStart, 2) // at most 2 units of planning per frame (a failing check used to cost up to 10 ms in one)
const fireGlows: LanternPoint[] = []
/** Q483: the flames of the village guards' spears this frame (made by updateCharacters, lit with the village lanterns). */
const guardFlames: LanternPoint[] = []
/** The fire points of this frame, in one reused buffer: the villages' (less a new dock's torch spears the build scene has not raised yet: no flame in the air before its holder lands), the camps' fires and the guards' torches. */
const fireAll: LanternPoint[] = []
const lampsNow = (): LanternPoint[] => {
  const b = dockBuild
  if (!b && !fireGlows.length && !guardFlames.length) return lanternPoints
  fireAll.length = 0
  for (const l of lanternPoints) if (!b || !b.pieces.some((q) => q.piece.model === SPEAR_MODEL && b.t < q.at + BUILD.pop && Math.hypot(q.piece.x - l.x, q.piece.z - l.z) < 0.01)) fireAll.push(l)
  for (const f of fireGlows) fireAll.push(f)
  for (const g of guardFlames) fireAll.push(g)
  return fireAll
}
const guardPicks: { key: string; flame: LanternPoint }[] = []
/** Per village: the guards at the defence they were made for (the sim's lists are rebuilt only when the village object or its defence changes, not every frame). */
const guardCache = new Map<number, { v: Village; def: number; seed: number; list: { key: string; model: string; post: { x: number; y: number; z: number; face: number }; flame: LanternPoint }[] }>()
const guardsNow = (vi: number, v: Village): { key: string; model: string; post: { x: number; y: number; z: number; face: number }; flame: LanternPoint }[] => {
  const def = defenceNow(vi), seed = world!.seed, hit = guardCache.get(vi)
  if (hit && hit.v === v && hit.def === def && hit.seed === seed) return hit.list
  const list = guardsOf(seed, vi, v, def).map((g) => ({ ...g, flame: guardFlame(g.post) }))
  guardCache.set(vi, { v, def, seed, list })
  return list
}
/** Q483: village `vi`'s defence (src/sim/villageDefence.ts): a scene forces its own (`Scene.defence`, or the test hook), the perfect world (Utopia, the debug view) mans every tower, free sailing counts the docks the player built there and the people brought home. */
let defenceForce: number | undefined
const defenceCache = new Map<number, { sig: string; def: number }>()
const defenceNow = (vi: number): number => {
  if (defenceForce !== undefined) return defenceForce
  if (SCENE?.defence !== undefined) return SCENE.defence
  if (dockProg.perfect) return 99
  const sig = `${dockProg.built[vi] ?? ''}|${homeList.length}|${world?.seed ?? 0}`, hit = defenceCache.get(vi) // (the rescue count is looked up only when the docks or the people home changed)
  if (hit && hit.sig === sig) return hit.def
  const def = defenceOf(vi, dockProg.built[vi], world ? villageProgress(world.seed, vi, { home: homeList }).home : 0)
  defenceCache.set(vi, { sig, def })
  return def
}
/** Fog of war for the world map. Free sailing saves and restores it (with `discovery`) in localStorage per world seed (src/mapStore.ts); test scenes start fresh and never save. */
let explored: Explored = newExplored()
let weather: Weather = newWeather(1) // the dust weather (Q235): saved per seed in free sailing; a scene uses its own fixed `dust` (default 0)
let dustOverride: number | undefined // test hook (__spike.setDust): undefined = live; else a fixed level, not saved
/** The waypoint (src/sim/waypoint.ts; null = none) and the highlight list it feeds (src/sim/highlights.ts; the light column is src/render/highlights.ts). The map cursor lives only while the map is open. */
let waypoint: Waypoint | null = null
let highlightList: Highlight[] = []
let mapCursor: MapCursor = { x: 0, z: 0 }
let persistent = false
let progressDirty = false
let trailsDirty = false // a furrow was laid since the sand trails were last saved (Q285)
let trailsSeed: number | undefined // the world seed whose trails the in-memory ones are (undefined: a scene or clean sand): a rebuild of the same world keeps them, no save and reload
let trailSaveT = 0 // play seconds since the trails were last saved
/** Bumped whenever cells were revealed or the world / its map was replaced: the minimap rebuilds its fog picture and snapshot on a change (src/ui/minimap.ts). */
let fogVersion = 0
let saveT = 0
/** The run (ship, clock, and the orbit camera: Q313b, only while no dock scene drives it) in localStorage. */
let camSaved = ''
/** Q597: the ride to keep across a reload: riding, or coupling into, train 0 / 1 (undefined otherwise). */
const rideNowSave = (): RideSave | undefined => (trainRiding(trainDock) || (trainDock.phase === 'coupling' && !!trainDock.slot)) && (trainDock.train === 0 || trainDock.train === 1) ? { train: trainDock.train, side: trainDock.side } : undefined
function saveRunNow(): void {
  if (!persistent || !world || titleUp || introPending) return // (Q475: nor before the intro's reply: a reload replays it) (Q373: nothing is written while the main menu is up: a first visit that is closed there stays a first visit)
  const swallowing = outScene?.swallow && outScene.s.woke === undefined ? outScene.swallow : undefined // (Q758: swallowed and not woken yet: the run is saved at the wake berth, the hull already reduced: a reload mid-card puts the ship stopped there with the dock phase idle (no visit, no step-off) and the card is not played again)
  const sp = savePose(dock, sim), tp = trainsState ? trainSavePose(trainDock, trainsState) : undefined // (Q312: a lock on a train saves the ship beside the car at the train's speed: a reload never lands in the cinematic or the menu)
  const riding = trainRiding(trainDock), camera = sp.still || (tp && !riding) || (shipKin() && !riding) || tour || sight || !cam ? undefined : cameraToSave(cam, sim.heading) // (Q597 review: riding, the camera is the player's: kept like free sailing's)
  camSaved = camera ? `${camera.yawRel.toFixed(3)}|${camera.pitch.toFixed(3)}|${camera.distance.toFixed(1)}` : ''
  const ride = rideNowSave() ?? pendingRide // (Q597, Pavel 2026-11-22: a reload puts the boat back in the train it rides; a save before the ride is resumed keeps it)
  saveRun(world.seed, swallowing ? { ...sim, x: swallowing.pose.x, z: swallowing.pose.z, heading: swallowing.pose.heading, vx: 0, vz: 0 } : tp ? { ...sim, x: tp.x, z: tp.z, heading: tp.heading, vx: tp.vx, vz: tp.vz } : sp.still ? { ...sim, x: sp.x, z: sp.z, heading: sp.heading, vx: 0, vz: 0 } : carry ? { ...sim, x: carry.x1, z: carry.z1, vx: 0, vz: 0 } : sim, dayTime, camera, playerHull, ride, sandTime())
}
/** The run saved at most once a second while the camera has changed since (the 5 s periodic save is too slow for an orbit). */
let camSaveT = 0
function saveCameraSoon(): void {
  camSaveT += 1 / 60
  if (camSaveT < 1 || !persistent || !cam || (shipKin() && !trainRiding(trainDock))) return
  camSaveT = 0
  const c = cameraToSave(cam, sim.heading)
  if (`${c.yawRel.toFixed(3)}|${c.pitch.toFixed(3)}|${c.distance.toFixed(1)}` !== camSaved) saveRunNow()
}
/** Saves the map progress, and the felled palms when `withFelled` (the periodic call leaves those to saveFelledNow's own debounce, so a hit never writes storage on its frame). */
function saveMap(withFelled = true, forceTrails = withFelled): void {
  if (introPending) return // (Q475: nothing of the world is written before the intro's reply: a reload is a brand-new game again)
  saveRunNow()
  // (Q302: docking or docked saves the moor, undocking the lead-out point: a reload never lands inside the scene)
  if (persistent && world && traffic.ships.length) saveTraffic(world.seed, encodeTraffic(traffic, trafficKeyNow(world.routes, dormantNow())))
  if (persistent && world && progressDirty) { if (saveProgress(world.seed, { found: discovery.found, explored })) progressDirty = false } // a failed save keeps the data dirty
  if (persistent && world) saveAgents(world.seed, encodeAgents(agents, agentsKey)) // the villagers' agents and the ghost's haunting
  if (persistent && world) saveWeather(world.seed, weather)
  if (persistent && world && trainsState) saveTrains(world.seed, trainsState)
  if (persistent && world && stormsOn) saveStorms(world.seed, storms) // (Q439)
  if (persistent && world && piratesOn) { savePirates(world.seed, pirates); saveNamed(world.seed, namedBook, pirates) } // (Q376 slice 2: the bands, their routes and what became of them; Q771: and the named ships, in their own key)
  saveTrailsNow(forceTrails) // the periodic call saves the trails only when a furrow was laid since and TUNING.fx.trailSaveInterval has passed
  if (withFelled) saveFelledNow()
}
/** The sand trails (Q285): saved when `force` (the world is left or the page hidden: the fading must not be lost) or when a furrow was laid since the last save. */
function saveTrailsNow(force: boolean): void {
  if (trailsSeed === undefined || introPending) return // (Q773: nothing of a brand-new world is written before the intro's reply, as saveMap: the opening rebuilds the world twice and a reload in it must find nothing)
  if (!force && !(trailsDirty && trailSaveT >= TUNING.fx.trailSaveInterval)) return
  if (saveTrails(trailsSeed, trails)) { trailsDirty = false; trailSaveT = 0 }
}
function saveFelledNow(): void {
  if (persistent && world && felledDirty) { if (saveFelled(world.seed, felled)) felledDirty = false; felledSaveT = 0 }
}
/** Q338: how many docks each village of free sailing has built (localStorage per seed; loaded by `setVillage`). */
let dockProg: DockProgress = newDockProgress()
/** Writes the dock progression (never in Utopia, Q378: its progress lives in memory only). True when written or nothing to write. */
const saveDockProgressNow = (): boolean => !savesFreeSailing(!!SCENE, UTOPIA) || saveDockProgress(BASE_SEED, dockProg) // (a scene's in-memory progression is never written over the real save)
let dockProgLoaded: number | undefined
/** Q338 dev route (screenshot tools via __spike.perfectDocks, local runs only): the perfect world on / off; the world is rebuilt round the ship (it stays where it is). */
function devPerfectDocks(): void {
  if (SCENE || !world) { notify('Docks: free sailing only', 2); return }
  dockProg.perfect = !dockProg.perfect
  if (!saveDockProgressNow()) notify('Docks changed for now, but could not be saved', 2.5)
  else notify(dockProg.perfect ? 'Perfect world: every dock built (debug)' : 'Docks: story progress (debug)', 2.5)
  setVillage(undefined)
}
/** Q794 groundwork dev route (L1 + R1 / ` + J, and `__spike.setBaseDestroyed`; local runs only): flips the saved story flag `baseDestroyed`. Free sailing only. */
function devToggleBase(): void { setBaseDestroyed(!baseDown(storyFlags)) }
function setBaseDestroyed(on: boolean): void {
  if (!DEBUG_OK) return
  if (SCENE || UTOPIA_URL || !world) { notify('Pirate base: free sailing only', 2); return } // ?utopia saves nothing, so the flag could not stick (Q773: the URL's Utopia, not the opening's)
  if (baseDown(storyFlags) === on) return
  if (endingRun) abortEnding()
  endingWant = undefined // (Q772 S5 review: a waiting ending is dropped whichever way the toggle goes)
  if (on) storyFlags = { ...storyFlags, ending: true } // (the dev toggle shows the ruins at once: the ending is counted as played)
  else { if (persistent) clearBase(world.seed); baseState = newBaseState(); baseFalls = newFalls() } // (back to a standing, undamaged base; its ending is to play again: `setBaseFlag` drops the flag)
  setBaseFlag(on)
  notify(on ? 'Pirate base destroyed (debug)' : 'Pirate base standing (debug)', 2.5)
}
/** The story flag `baseDestroyed` set (saved AT ONCE) and what follows from it: the storm goes with the base (Q772 S0; back, it is light or full by the flags), the pirates and the traffic stage (Q794), the base's ruins (Q772 S1). The one place both the debug toggle and the real fall (`baseFell`) go through. */
function setBaseFlag(on: boolean): void {
  storyFlags = { ...storyFlags, baseDestroyed: on || undefined, ...(on ? {} : { ending: undefined }) }
  saveStoryNow()
  applyRegionLevel()
  applyStoryStage()
  applyBase()
}
/**
 * Q772 S3b debug ("Base ready"; L1 + R3 / ` + H, local runs only; Pavel 2026-11-30: a way to test the base fight): the storm has lifted, the three named ships are sunk (the base's walls are breakable) and the ship stands ~120 m from the base, facing it, with the base's rest dropped.
 * Free sailing only; the base's damage is kept (that is the point of the save). A fight in hand ends first.
 */
function devBaseReady(): void {
  if (!DEBUG_OK) return
  if (SCENE || UTOPIA_URL || !world) { notify('Base ready: free sailing only', 2); return }
  if (!baseSpot(world.seed) || baseDown(storyFlags)) { notify('Base ready: the base is not standing', 2); return }
  if (fight) { if (persistent) clearFight(world.seed); endBattle() }
  if (!storyFlags.stormLifted) { storyFlags = { ...storyFlags, stormLifted: true }; saveStoryNow(); applyRegionLevel() }
  namedBook = { ...namedBook, seen: [0, 1, 2], taken: [0, 1, 2] }; savePiratesNow()
  const at = baseStartSpot({ seed: world.seed, base: { ahead: 120 } } as Scene)
  jumpWatch.respawn('player'); applyDockPose({ ...at, vx: 0, vz: 0 })
  ship.pos3D = vec3(sim.x, heightAt(SEED, sim.x, sim.z) - sinkNow(), sim.z); ship.rotation3D = vec3(-sim.pitch, sim.heading + Math.PI, sim.roll)
  cam.snap(); baseHoldT = 0
  notify('Base ready (debug): 120 m off, walls breakable', 2.5)
}
/** Q794: is there no pirate line any more (the storm has lifted, or Utopia / the perfect world with both lamps lit, or the pirate base is down)? */
const lineGoneNow = (): boolean => !!storyFlags.stormLifted || baseDown(storyFlags) || (allLitNow() && (UTOPIA || dockProg.perfect))
/** Q793 S5: the traffic as the story stage says (3 traders a route once the pirate base has fallen, 2 again if the dev toggle brings it back): when the ship count no longer fits, the traders are spawned afresh in place (the same respawn a dock built does, without rebuilding the world). Riders aboard are put ashore where their ship was bound (`stepRiders`); the skiffs fill up to the new count by themselves. */
function respawnTrafficForLife(): void {
  if (SCENE || !world || !world.routes?.length) return
  const dormant = dormantNow(), perRoute = lifeNow()?.perRoute
  const ids = shipIds(world.routes, dormant, perRoute)
  if (ids.length === traffic.ships.length && ids.every((id, i) => id === traffic.ships[i]!.id)) return // (the ids, not the count: with every trade route dormant the liners' ids shift when the per-route count does)
  traffic = spawnTraffic(world.seed, world.routes, dormant, perRoute)
  shipSmooth.clear() // (Q819: the ids restart at 0)
}
/**
 * Q794: the world as the story flags say it is. With the pirate base down the pirates step on their own (`updatePirates`: every pirate but the south-west pair retires, out of view; the pair is placed out of view; the traffic slices come later). The dev toggle back (base standing again) brings the route bands back,
 * the line (only while the storm has not lifted) and, through `syncNamed` / `syncLargeBand`, the named ships (only once the storm has lifted) and the large band: they may pop in (debug only). The pair leaves. Saved at once.
 */
function applyStoryStage(): void {
  if (SCENE || UTOPIA || !world) return
  respawnTrafficForLife()
  if (!piratesOn) return
  if (!baseDown(storyFlags)) { withBands(pirates, world.seed, world.routes); if (!lineGoneNow()) withLine(pirates, world.seed) }
  savePiratesNow()
}
function setVillage(sc: Scene | undefined, buildSets = true): void {
  if (perf) noteDiscontinuity(perf, performance.now() / 1000) // a world change builds a lot at once: those frames decide nothing
  saveMap(true, false) // the world being left (a rebuild or a scene switch); its trails are saved below only if the next world is another one
  for (const ps of villageSets.values()) ps.destroy()
  for (const st of cropState.values()) st.ps.destroy()
  cropState.clear()
  villageSets.clear()
  aliveVillages = new Set()
  lanternPoints = []
  setWallTorches([])
  stormHide.n = 0; stormHide.region = undefined; stormHideReset(stormClock) // (Q760: a rebuilt world starts with no masks; the next frame works them out again)
  lanternVillages = []
  for (const ps of propSets.values()) ps.destroy()
  propSets.clear()
  for (const ps of stumpSets.values()) ps.destroy()
  stumpSets.clear()
  riders.clear() // (Q681: their sets are gone)
  trafficView?.destroy()
  trafficView = undefined
  ghostView?.destroy()
  ghostView = undefined
  mapRoutes = undefined
  resetWorldCache() // TUNING.village (the panel) changes the layout heights
  resetMarinaCache() // (and the houseboat villages' ground and clearances)
  if (sc) { dockProg = { ...newDockProgress(), timber: sc.timber ?? 0 }; dockProgLoaded = undefined } // (Q473: a scene fells trees and fills the hold in memory, never in the real progression: free sailing reads its own save again afterwards)
  if (!sc && UTOPIA && dockProgLoaded !== BASE_SEED) { dockProg = { ...newDockProgress(), perfect: true }; dockProgLoaded = BASE_SEED } // (Q378: Utopia keeps its own progress in memory: the real save is never read or written)
  else if (!sc && dockProgLoaded !== BASE_SEED) { const hadDock = hasDockProgress(BASE_SEED); dockProg = loadDockProgress(BASE_SEED); dockProgLoaded = BASE_SEED; flagLegacyVisited(dockProg, hadDock, hasSavedWorld(BASE_SEED, TUNING.world.size / 2)) } // (Q338: free sailing is built from the saved dock progression, read once; test scenes are the perfect world)
  setDockLevels(sc || UTOPIA ? undefined : (vi) => dockLevelOf(dockProg, vi, DOCK_SLOTS), encodeDockProgress(dockProg))
  setHomeLost(sc || UTOPIA ? TUNING.rescue.homeLost : storyFlags.homeLost ?? (introPending ? TUNING.rescue.homeLost : 0)) // (Q821: a new game's camps hold the home village's people; a world saved before Q821 keeps the camps' homes it had: 0)
  world = sc ? sceneWorld(sc) : getWorld(BASE_SEED)
  shelfNow = undefined; refreshShelf() // (Q676: the photo shelf's cache is read as the world loads, so the first shutter knows it)
  void world?.routes // plan the trade routes now (65-165 ms), not on the first tile of props
  if (world && !plainDunes()) edithSite(world.seed, true) // Q715: find Edith's place now (~0.3 s, once per seed and world build), not inside a later height read once the sand moves
  propStream = world && (!sc || sc.props) ? newPropStream(world.seed, world.villages.map((v) => v.village)) : undefined
  baseView?.destroy(); baseView = undefined // (Q772 S1: the base's view is built again at the end of this function; its circles stand in the ships' colliders beside the props')
  baseHash = world && baseOnNow(sc) ? buildHash([]) : undefined; baseSolid = false; baseCircles = baseHash && world ? baseColliders(world.seed) : []
  colliders = chained(world?.hash, propStream?.hash, baseHash, npcHash)
  staticColliders = chained(world?.hash, propStream?.hash, baseHash)
  npcHash.cells.clear(); npcHash.all.length = 0 // no ships near a new world's start
  setPads(world ? world.pads : [])
  discovery = newDiscovery(world ? [0] : []) // the voyage starts at the home village: it is already found
  explored = newExplored()
  persistent = !sc && world !== undefined && !UTOPIA // only free sailing keeps its map (not Utopia: Q378, nothing of it is saved)
  charStates = persistent && world ? loadCharacters(world.seed) : new Map() // (Q660; Q769: read BEFORE the props are laid out: the builder's stage 3 = the lighthouse is repaired, a scene or Utopia starts with none, nothing leaks from the last world)
  if (sc?.operator?.stage !== undefined) charStates = withOperatorStage(charStates, sc.operator.stage) // (Q770: a scene starts the keeper's job at its stage, in memory)
  if (sc?.builder?.stage !== undefined) charStates = withBuilderStage(charStates, sc.builder.stage) // (Q769: a scene starts the builder's job at its stage, in memory)
  repairPile = persistent && world ? loadRepairPile(world.seed) : sc?.builder?.pile ?? 0
  if (world) setLighthouseRepairs(world.seed, repairedLighthouseIds(), litLighthouseIds())
  villageLogoList = world ? villageLogos(world.seed, world.villages.length) : []
  playerLogo = fixPlayerLogo((persistent && world ? loadPlayerLogo(world.seed) : undefined) ?? defaultPlayerLogo(world?.seed ?? BASE_SEED, villageLogoList), villageLogoList) // Q366: a saved logo that now clashes with a village's is moved to an allowed one
  playerLogoView?.set(playerLogo)
  const savedWp = !sc && persistent && world ? loadWaypoint(world.seed) : null, staleWp = removedQuestKey(savedWp?.quest ?? undefined) // (Q608: a waypoint of a removed crew quest is dropped silently)
  setWaypointNow(sc ? sc.waypoint ?? null : staleWp ? null : savedWp, staleWp) // free sailing keeps the player's waypoint; a scene shows its own (in memory)
  eventLog = persistent && world ? loadEvents(world.seed, world.villages.length) : [] // Q354: free sailing keeps its event log; a scene starts an empty one (in memory)
  weather = (persistent && world ? loadWeather(world.seed) : undefined) ?? newWeather(world?.seed ?? BASE_SEED) // the dust weather carries on in free sailing; a new world starts thick
  progressDirty = false
  traffic = newTraffic(sc)
  shipSmooth.clear() // (Q819: the new ships reuse the ids)
  skiffsOn = !!world && (sc ? !!sc.traffic?.skiffs : true)
  ghostOn = !!world && (sc ? !!sc.ghost : true)
  rosterPeople = world ? world.villages.map((w, vi) => villagersOf(world!.seed, vi, w.village)) : []
  agentPeople = rosterPeople
  agentsKey = world ? agentsLayoutKey(world.seed, rosterPeople, world.villages.map((w) => w.village)) : ''
  agents = (persistent && world ? loadAgents(world.seed, agentsKey) : undefined) ?? newWorldAgents(world?.villages.length ?? 0) // free sailing carries on; a scene starts fresh
  outcropFolk = world && propStream && sc?.terrain?.biome !== 'dunes' ? getOutcrops(world.seed).map(inhCtxOf) : [] // (an outcrop is drawn only with props)
  if (agents.outcrops) agents.outcrops.length = outcropFolk.length
  lighthouseList = world && propStream && sc?.terrain?.biome !== 'dunes' ? getLighthouses(world.seed) : []
  forestFolk = world && propStream && sc?.terrain?.biome !== 'dunes' ? getForests(world.seed).map(folkCtxOf) : [] // (a forest is drawn only with props)
  if (agents.forests) agents.forests.length = forestFolk.length
  marinaFolk = world && propStream && sc?.terrain?.biome !== 'dunes' ? marinaFolkCtxs(world.seed) : [] // (a houseboat village is drawn only with props)
  if (agents.marinas) agents.marinas.length = marinaFolk.length
  animalView?.destroy(); animalView = undefined
  schoolView?.destroy(); schoolView = undefined
  trainView?.destroy(); trainView = undefined
  animalsOn = !!world && (sc ? !!sc.animals : true)
  if (animalsOn && world) { // free sailing carries on from the save (when it still fits the world's pastures), a scene forces its own state
    const forced = sc?.animals && sc.animals.kind !== 'fish' ? sceneAnimals(sc.seed, sc.animals.kind) : undefined
    agents.animals = forced ? forced.sim : sc ? newAnimals(world.seed) : agents.animals && animalsValid(agents.animals, world.seed) ? agents.animals : newAnimals(world.seed)
  } else delete agents.animals
  villageShapes = world ? world.villages.map((w) => w.village) : []
  petsOn = !!world && (sc ? !!sc.pets : true)
  if (petsOn && world) { // Q660 S2: the house cats (like the animals: free sailing carries on from the save when it still fits the world, a scene starts them afresh)
    const hv = haroldOf(world)?.vi
    agents.pets = !sc && agents.pets && petsValid(agents.pets, world.seed, villageShapes, hv) ? agents.pets : newPets(world.seed, villageShapes, hv)
  } else delete agents.pets
  schoolState = newSchoolState(world?.seed ?? 0)
  schoolPending = !!sc?.animals && sc.animals.kind === 'fish'
  ensureAnimalViews()
  trainCtx = world && world.villages.length > 1 && sc?.terrain?.biome !== 'dunes' ? makeTrainCtx(world) : undefined // (the obstacle tiles the trains steer by are built on demand)
  trainsState = undefined
  if (trainCtx) trainCtx.served = lifeNow()?.served // (Q793: runners work only at villages with a dock)
  if (trainCtx && world && (sc ? !!sc.trains : true)) trainsState = (sc ? sceneTrains(sc) : persistent ? loadTrains(world.seed, trainCtx) : undefined) ?? newTrains(trainCtx) // free sailing carries on from the save, a scene forces its own state
  ensureTrainViews()
  piratesOn = !!world && (sc ? !!sc.pirates || (!!sc.line && !sc.line.quiet) || !!sc.named : true) // Q376 slice 2: free sailing and Utopia have pirates; a scene only the one it asks for
  const baseGone = !sc && !!world && persistent && !!loadStory(world.seed)?.baseDestroyed // (Q794: the pirate base is destroyed: the route bands, the large band and the named ships are gone, the south-west pair has its place)
  const lineGone = baseGone || !sc && !!world && ((persistent && !!loadStory(world.seed)?.stormLifted) || (allLitNow() && (UTOPIA || dockProg.perfect))) // (the storm's own condition, below: also Utopia and the perfect world, which have no region storm) // (Q771: the storm has lifted: there is no pirate line any more, an old save's line ships are dropped)
  if (lineGone && world && piratesOn) namedHaunts(world.seed) // (the haunts' search takes about 0.7 s: at load, not in play)
  pirates = !piratesOn || !world ? { ships: [], warned: [], tick: 0 } : sc ? scenePirates(sc, world.routes) : (persistent ? loadPirates(world.seed, world.routes, TUNING.world.size / 2, world.seed, !lineGone, !baseGone) : undefined) ?? spawnPirates(world.seed, world.routes, !lineGone, !baseGone) // free sailing carries on from the save; Utopia and the scenes keep theirs in memory only
  namedBook = emptyNamedBook() // (Q771: the named pirate ships: a scene brings its own; free sailing carries on from the save, before the saved fight is looked for)
  baseHoldT = 0; baseDinghyT = 0 // (Q772 S3b)
  if (sc?.base?.named === 'down') namedBook = { seen: [0, 1, 2], taken: [0, 1, 2], paid: [] } // (the scene's base has its walls breakable)
  if (piratesOn && world && !sc && persistent) { const nm = loadNamed(world.seed, TUNING.world.size / 2, baseGone); namedBook = nm.book; for (const p of nm.ships) if (!pirates.ships.some((q) => q.id === p.id)) pirates.ships.push(p) }
  stormsOn = !!world && TUNING.storms.enabled && (sc ? !!sc.storm : true)
  storms = !world ? newStorms(0) : sc ? newStorms(world.seed) : (persistent ? loadStorms(world.seed) : undefined) ?? newStorms(world.seed) // free sailing carries on from the save; Utopia and scenes start fresh and are never saved
  liftWant = false
  const stormLiftedSaved = persistent && !!world && !!loadStory(world.seed)?.stormLifted // (Q768 review: the lift scene has played or been skipped before the reload)
  const savedStory = !world || sc || !persistent ? { intro: true } : loadStory(world.seed) ?? { intro: true }, regionLvl = !world || sc ? 1 : regionLevel(endingPending(savedStory) ? { ...savedStory, baseDestroyed: undefined } : savedStory, allLitNow(), UTOPIA || dockProg.perfect) // (Q772 S5: a destroyed base whose ending has not finished still has its storm: the ending kills it) // (Q772 S0: 0 = gone (the pirate base is down; Utopia / the perfect world with both lamps lit), the light level once the lighthouse scene has played, else 1)
  if (world && stormsOn && !sc && regionLvl > 0) { withRegion(storms, world.seed); if (regionLvl < 1) storms.regionFade = regionLvl } // Q768 / Q772 S0: a reload between the last lamp and the lift scene keeps the full storm, and the scene then plays; after it, a LIGHT storm stays until the pirate base falls. Q518: the perpetual storm over the pirate line's cut-off region (free sailing and Utopia; a scene asks for it with storm.at 'region')
  if (persistent && allLitNow() && !stormLiftedSaved && !dockProg.perfect && storms.region) liftWant = true // (Q768 review: lit but not yet lifted: the scene plays now)
  stormsPending = sc?.storm?.at; stormsPendingTier = sc?.storm?.tier ?? 'dust'; stormHere = 0; stormNear = 0; setStormLight(0); stormWarnT = 0
  lightning = newLightning(); carry = undefined; dropFall(); bolts.length = 0; ringViews.length = 0; flashK = 0 // (Q558 S5)
  findsOn = !!world && TUNING.finds.enabled && (sc ? !!sc.finds : true)
  finds = persistent && world && !sc ? loadFinds(world.seed) : emptyFinds(); findsPending = sc?.finds
  digRun = undefined; findOfferNow = undefined; findView?.clearPose()
  refreshFinds()
  wreckOfferNow = undefined
  lineup = sc ? sceneLineup(sc) : []
  skiffs = newSkiffs()
  skiffsPending = skiffsOn // filled at the first tick (the ship's start is known then)
  felled = persistent && world ? loadFelled(world.seed) : new Map() // test scenes start with every palm standing
  felledDirty = false
  felledSaveT = 0
  felledClockT = 0
  regrowNight = undefined // (Q784: the first tick only notes whether it is night)
  logs = persistent && world ? loadLogs(world.seed) : [] // (a scene starts with none lying about)
  trailView?.reset() // the furrows' textures go back before the height maps below are destroyed (they are made again from the held trails)
  const nextTrails = persistent && world ? world.seed : undefined
  if (nextTrails === undefined || nextTrails !== trailsSeed) { // another world, a scene, or the first load: save the old trails, then clean sand or the saved furrows of the new seed
    saveTrailsNow(true)
    resetTrails(trails)
    if (nextTrails !== undefined) restoreTrails(trails, loadTrails(nextTrails)) // free sailing brings back its furrows
    trailsSeed = nextTrails
    trailsDirty = false
    trailSaveT = 0
  } // else the same world rebuilt: the held trails are exact and newer than any saved copy
  if (persistent && world) {
    const saved = loadProgress(world.seed, world.villages.length)
    if (saved) { discovery = newDiscovery([...new Set([0, ...saved.found])]); explored = saved.explored }
    if (migrateVisited(dockProg, discovery.found)) saveDockProgressNow() // (an older dock save had no visited list: what is discovered counts as visited)
  }
  // (Q832, Pavel 2026-11-30: the home village's lost camps are NOT on the map at the start: no cell is uncovered, no dot, and the Quests row says 'none seen yet' with no waypoint until the player has explored a camp's cell by sailing)
  strandedList = propStream && world && sc?.terrain?.biome !== 'dunes' ? strandedSites(world.seed) : [] // computed (and cached) now, not on the first frame
  scatter = persistent && world ? loadScatter(world.seed, strandedList.length, world.villages.length, TUNING.world.size / 2) : emptyScatter() // (Q395)
  purse = persistent && world && !UTOPIA ? loadPurse(world.seed, world.villages.length) : emptyPurse() // (Q405)
  { const ok = validHires(world?.seed ?? 0, rosterPeople, purse.hires); if (ok.length !== purse.hires.length) { purse = { ...purse, hires: ok }; savePurseNow() } } // (Q657 S3: a saved hire who is no longer a villager of theirs goes home silently)
  cargo = persistent && world && !UTOPIA ? loadCargo(world.seed) : emptyCargo() // (Q662)
  refreshAgentPeople() // (Q657 S3: the hired hands are not in their village)
  playerSkills = persistent && world && !UTOPIA ? loadSkills(world.seed) : BASE_SKILLS // (Q657)
  raceBook = persistent && world && !UTOPIA ? loadRaces(world.seed, world.villages.length) : emptyRaceBook() // (Q239: a scene or Utopia starts with no records; a race in progress is never saved)
  photoBook = persistent && world && !UTOPIA ? loadPhotoRequests(world.seed) : emptyPhotoBook() // (Q342: a scene or Utopia starts with none)
  trophyBook = persistent && world && !UTOPIA ? loadTrophies(world.seed) : emptyTrophyBook() // (Q802)
  if (persistent && builderStage(charStates) === 3) withdrawRuinsPhotos() // (Q769: a repaired lighthouse is no photo job: idempotent, saved only when a row was withdrawn)
  race = undefined; raceWant = undefined; courseWant = undefined; raceQuitT = 0; raceQuitLatch = true; raceSceneGold = false; raceSplit = undefined
  if (world && sc?.terrain?.biome !== 'dunes') getCourses(world.seed) // (Q239: the race courses are placed now, behind the loading, not at the first tile: about a second)
  if (sc?.race && world) sceneRaceSetup(sc)
  if (sc?.photoReq && world) scenePhotoSetup(sc)
  if (sc?.operator && world) { const l = getLighthouses(world.seed).find((x) => !x.broken); if (l) { reveal(explored, l.x, l.z, 40); fogVersion++ } } // (Q770: the keeper scene: the Night Watch's map cell is explored, in memory)
  if (sc?.builder && world) { const l = getLighthouses(world.seed).find((x) => x.broken); if (l) { reveal(explored, l.x, l.z, 40); fogVersion++ } } // (Q769: the builder scene: the fallen lighthouse's map cell is explored, in memory)
  if (trainsState) markMoving(trainsState.pass, scatter.waiting) // (Q621: who of the pool is on the move, from the pool itself)
  owedList = persistent && world ? loadOwed(world.seed, strandedList.length) : []; arrivedHere.clear(); metList = persistent && world ? loadMet(world.seed, strandedList.length, world.villages.length) : []
  applyRescue(persistent && world ? loadRescue(world.seed, strandedList.length) : (sc && sceneRescue(sc)) || { aboard: [], home: [] })
  boarding = undefined
  boardHint = undefined
  landing = undefined
  landHint = undefined
  almanacView = undefined; almanacPending = []; almanacNotice = undefined; almanacPollT = 0 // Q544: the Almanac of this world: free sailing loads its own (an older world is filled in from its records, quietly), a scene starts empty (or full: the Almanac scenes)
  almanac = persistent && world ? loadAlmanac(world.seed) ?? emptyAlmanac() : emptyAlmanac()
  if (persistent && world) {
    const had = almanac.unlocked.length, filled = backfill(almanac, { village: discovery.found.length > 0, pirate: !!storyFlags.pirate || eventLog.some((e) => e.kind === 'pirateSighted'), train: !!storyFlags.trains?.length, find: finds.seen.length + finds.taken.length > 0, race: anyRaced(raceBook) })
    almanac = filled
    if (filled.unlocked.length !== had) saveAlmanacNow()
  }
  if (sc?.almanac === 'all') almanac = { unlocked: [...ALMANAC_ORDER], unread: ['storms', 'cats'] }
  if (sc?.almanac === 'notice') { almanac = { unlocked: ['villages', 'pirates', 'trains'], unread: [] }; unlockAlmanac('cats', true) }
  resetDock()
  fogVersion++
  cellColors(sc ? sc.seed : BASE_SEED, sc?.terrain?.biome === 'dunes', explored.size, explored.cell) // the minimap's ground (and the world map's) is cached from here on, not built on the first frame
  if (buildSets) { updateVillageSets(); updatePropSets(Infinity); refreshLogView(); buildBaseNow() }
}
/** Q772 S1: does this world have the pirate base standing in it? Free sailing (not Utopia: the perfect world has no pirates) and a scene that asks for it (`base`); never the flat-dunes scenes. */
const baseOnNow = (sc: Scene | undefined): boolean => !!world && baseSpot(world.seed) !== undefined && (sc ? !!sc.base : !UTOPIA) && sc?.terrain?.biome !== 'dunes'
/** Q772 S1: (re)builds the base's view and its saved damage; `applyBase` then sets the solid circles and the ruin by the story flags. */
function buildBaseNow(): void {
  baseView?.destroy(); baseView = undefined
  if (!world || !baseHash || !catalog) return
  baseState = persistent && !SCENE ? loadBase(world.seed, basePieces(world.seed).length) ?? newBaseState() : newBaseState()
  const dmg = SCENE?.base?.damage
  if (dmg) baseState = { ...baseState, hull: dmg.hull, guns: [dmg.guns[0], dmg.guns[1]] }
  baseFalls = newFalls(); baseSeen = undefined
  syncBaseCrumble(baseState.hull, baseState.guns[0] + baseState.guns[1], undefined, false) // (the pieces lying are the damage's: an old save, a scene's damage, a volley a reload cut short)
  sceneBaseDown = !!SCENE?.base?.ruins
  baseView = buildPirateBaseView(catalog, world.seed, (baseDown(storyFlags) && !SCENE && !endingOpen()) || sceneBaseDown ? 'all' : baseState.fallen) // (Q772 S5: a destroyed base whose ending has not finished stands again: the ending collapses it)
  stormMask(baseView?.ps)
  applyBase()
  if (SCENE?.base?.ending) endingWant = SCENE.base.ending // (a scene that plays the ending: it starts when nothing else is up)
  else if (endingOpen() && baseView) endingWant = 'fall' // (a reload with the base destroyed and the ending unfinished: the whole ending again, from the collapse)
}
/** Q772 S5: the base is destroyed but its ending has not finished (the story flag `ending` unset): the base is shown standing, the storm is still up, and the ending plays or waits to (a reload restarts it). Free sailing only. */
function endingOpen(): boolean { return !SCENE && !UTOPIA && baseDown(storyFlags) && endingPending(storyFlags) }
/** Q772 S1: the base as the story flags say: standing (its circles solid, its pieces as saved) or, once it is destroyed, ruins (every piece lying, nothing solid). */
/** Q772 S5: in a TEST SCENE (the story flags are not used there) the base is in ruins: from the scene's start (`base.ruins`) or once its ending has begun. No fire, nothing solid. */
let sceneBaseDown = false
function applyBase(): void {
  if (!world || !baseHash) return
  const down = (baseDown(storyFlags) && !SCENE) || sceneBaseDown
  if (down && baseSolid) { removeColliders(baseHash, baseCircles); baseSolid = false }
  else if (!down && !baseSolid) { addColliders(baseHash, baseCircles); baseSolid = true }
  if (down && (endingOpen() || endingRun || endingWant)) return // (Q772 S5: the ending shows the base: standing, then falling; also a world that saves nothing, whose flag is set before the ending starts)
  if (down) baseFalls = newFalls() // (the ruins: every piece lies)
  baseView?.setFallen(down ? 'all' : baseState.fallen)
}
/**
 * Q772 S4: brings the base's fallen pieces in line with its damage (`hull` points of walls left, `guns` guns working; src/sim/baseCrumble.ts `crumble`): the new ones are added to the base's save (damage stays, never repairs) and FALL (`dropBasePieces`), or lie at once
 * with `instant` (a load, a resumed fight, a scene's damage). `shooter` = where the ball came from. Nothing in the ruins' time (the base down), a scene or without a view.
 */
function syncBaseCrumble(hull: number, guns: number, shooter: { x: number; z: number } | undefined, animate: boolean): void {
  if (!world || !baseSpot(world.seed) || (baseDown(storyFlags) && !SCENE)) return
  const ids = crumble(world.seed, baseState.fallen, { hull, guns }, shooter)
  if (!ids.length) return
  baseState = { ...baseState, fallen: [...baseState.fallen, ...ids] }
  if (persistent && !SCENE && baseView) saveBase(world.seed, baseState)
  if (baseView) dropBasePieces(ids, 0, !animate)
}
/**
 * Q772 S4 (also what S5's collapse calls: every piece, `stagger` s apart): the pieces `ids` fall from where they stand to where they lie (`fallenPose`), at most `FALL.max` in the air at once (the rest wait), with dust, stone chips, a knock and a rumble as each lands;
 * `instant` lays them down at once. The pieces' ids are the base's `basePieces` ids; the save is the caller's.
 */
function dropBasePieces(ids: readonly number[], stagger: number | ((k: number, n: number) => number) = 0, instant = false): void {
  if (!world || !baseView) return
  const pieces = basePieces(world.seed)
  ids.forEach((id, k) => {
    const p = pieces[id], rest = fallenPose(world!.seed, id)
    if (!p || !rest) return
    if (instant) baseView!.restPiece(id)
    else startPieceFall(baseFalls, id, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, tilt: 0 }, rest, typeof stagger === 'function' ? stagger(k, ids.length) : k * stagger)
  })
}
/** Q772 S4: one tick of the pieces in the air (every frame, even while a fight's panel or show holds the world): posed in the view, and each landing throws dust and stone chips, knocks and (near enough) rumbles the pad (`rumblePulse` honors the rumble setting). */
function stepBaseFalls(): void {
  if (!baseView || (!baseFalls.active.length && !baseFalls.queue.length)) return
  const r = stepFalls(baseFalls, 1 / 60, endingRun ? TUNING.ending.fallMax : undefined), pieces = world ? basePieces(world.seed) : []
  for (const q of r.poses) baseView.placePiece(q.id, q.pose)
  for (const l of r.landed) {
    baseView.restPiece(l.id)
    const p = pieces[l.id], big = p && (p.kind === 'wall' || p.kind === 'window' || p.kind === 'keep' || p.kind === 'barracks'), near = Math.hypot(l.pose.x - sim.x, l.pose.z - sim.z)
    shipFx?.puff(l.pose.x, l.pose.y + 0.3, l.pose.z, big ? 10 : 5)
    stoneChips(l.pose.x, l.pose.y, l.pose.z, big ? 1.4 : 0.7)
    if (near < 220) audio.thump({ gain: TUNING.audio.thump * (big ? 0.7 : 0.4) * Math.max(0.15, 1 - near / 220), f0: big ? 85 : 130, f1: 40, ms: big ? 320 : 200 })
    if (near < 160) rumblePulse(big ? 0.35 : 0.2, big ? 0.45 : 0.3, big ? 160 : 90)
  }
}
/** Q772 S4: a ball of OUR volley landed on the base (a cue on the show's clock, or a live event): the walls or a gun were hit, so the PICTURE's damage steps (`baseSeen`) and the pieces that follow from it fall. The shooter is the player's ship. */
function baseLanded(events: readonly FightEvent[]): void {
  if (!world || fight?.foe.kind !== 'base') return
  for (const e of events) {
    if (e.kind !== 'landed' || !isBaseShipId(e.shot.to) || !e.shot.hit) continue
    const b = shipOf(fight.f, BASE_SHIP_ID), seen = baseSeen ??= { hull: baseState.hull, guns: baseState.guns[0] + baseState.guns[1] }
    if (e.shot.part === 'hull') seen.hull = Math.min(seen.hull, e.after)
    else if (e.shot.part === 'gun') seen.guns = Math.min(seen.guns, e.after) // (the guns still working after this ball, both sides: a debug wipe-out silences several at once)
    else continue
    if (seen.hull <= 0 || b?.status === 'sunk') continue // (the walls are down: the ruins are the fall's, `baseFell`)
    syncBaseCrumble(seen.hull, seen.guns, { x: sim.x, z: sim.z }, true)
  }
}
/** Q769: which lighthouses are repaired: the broken one(s) once the builder is at stage 3 (src/sim/characters.ts BuilderStage, in the characters save), or in the perfect world. `__spike.setLighthouseRepaired` sets the stage in memory (never saved by itself). */
const repairedLighthouseIds = (): number[] => ((builderStage(charStates) === 3 || (!SCENE && (UTOPIA || dockProg.perfect))) && world ? getLighthouses(world.seed).filter((l) => l.broken).map((l) => l.id) : []) // (item 6: the perfect world, Utopia and the debug view, shows the tower whole and lit; a scene shows its own state)
/** Q768 S0: which WHOLE lighthouses are lit (a broken one is lit by being rebuilt, above): every one in the perfect world; otherwise only once the retired keeper has lit the Night Watch (Q770: the operator's stage 3, in the characters save). */
const litLighthouseIds = (): number[] => ((nightWatchLit || operatorStage(charStates) === 3 || !SCENE && (UTOPIA || dockProg.perfect)) && world ? getLighthouses(world.seed).filter((l) => !l.broken).map((l) => l.id) : [])
/** Q768 S1: the whole lighthouse lit by the dev hook `__spike.setNightWatchLit` (in memory only, never saved; the operator's stage 3 is the real, saved lighting). */
let nightWatchLit = false
/** Q768 (Pavel 2026-11-28: "once both lighthouses are on, the permanent dust storm stops"; 2026-11-29: no gate, "the storm can be dissipated at any moment"): every lighthouse of the world is lit. */
const allLitNow = (): boolean => { const list = world ? getLighthouses(world.seed) : []; return list.length > 0 && list.every((l) => l.lit) }
/** Q768: the storm-lift scene is waiting for a quiet moment (set when the last lighthouse lights while the region storm is still up; `updateSights` starts it). */
let liftWant = false
/** Q769: applies the repair state NOW: the registry, then the prop tiles holding the towers' pieces (dropped with their render sets, their colliders gone) are laid out again at once with the new state. */
function applyRepairNow(): void {
  if (!world) return
  const was = getLighthouses(world.seed).map((l) => `${l.repaired}${l.lit}`)
  if (!setLighthouseRepairs(world.seed, repairedLighthouseIds(), litLighthouseIds())) return
  if (storms.region && allLitNow() && !storyFlags.stormLifted && regionK(storms) > liftTarget()) liftWant = true // (Q768: the last one lit: the storm eases in its own scene, after the rebuild scene; Q772 S0: only once, the light storm stays)
  const list = getLighthouses(world.seed)
  if (propStream) {
    const keys = [...new Set(list.flatMap((l, i) => (`${l.repaired}${l.lit}` !== was[i] ? lighthouseTileKeys(l) : [])))]
    for (const t of dropTiles(propStream, keys)) dropTileSets(t.key)
    updatePropSets(Infinity)
  }
}
/** Q769: a repaired lighthouse is no photo job any more: the unpaid rows asking for one are withdrawn silently (saved), and the waypoint goes if it pointed at one of them. */
function withdrawRuinsPhotos(): void {
  const r = withdrawKind(photoBook, 'lh')
  if (!r.keys.length) return
  photoBook = r.book; savePhotoReqNow()
  if (waypoint?.quest && r.keys.includes(waypoint.quest)) setWaypointNow(null)
}
/** Q818 (Pavel 2026-11-30: "when a camera moves to show the player something, that something can be far away ... change it so the rendering isn't tied to the player vessel, but rather to the camera"): the far view anchor (src/sim/viewFocus.ts). The world streams in round the ship (solid) AND round it: the ending's flight (`streamFocus`), a sight scene's target, the point the camera looks at. Nothing round the ship is released while the camera is away; gameplay stays on the ship. `?viewfocus=off` (dev only) = no far anchor but the ending's: the old, ship-only streaming, for A/B shots. */
let focusState: FocusState = newFocusState()
let focusLastMs = 0
const VIEWFOCUS_OFF = import.meta.env.DEV && PARAMS.get('viewfocus') === 'off'
/** Q819 (local runs only): `?smooth=off` = the traders are drawn only while stepped in full, as before (for A/B shots). */
const SMOOTH_OFF = import.meta.env.DEV && PARAMS.get('smooth') === 'off'
let glassPoint: { x: number; z: number } | undefined // (S3: where the zoomed spyglass looks on the ground, found once a frame in updateViewFocus)
const farAwake = new Set<string>() // (S4: the places only the far anchor covers that it has woken and keeps stepping)
const resetViewFocus = (): void => { focusState = newFocusState(); focusLastMs = 0; glassPoint = undefined; farAwake.clear() }
/** The stream anchors now: the ship's place (sim, not the smoothed ship object) and the far view anchor, if any. */
const anchorsNow = () => streamAnchors({ x: sim.x, z: sim.z }, focusState.far)
/** Q818 S2 (Pavel 2026-11-30: "change it so the rendering isn't tied to the player vessel, but rather to the camera"): the RENDER CENTRE, the point the detail follows (lantern and vessel lights, lighthouse pool, fire glows, traffic and find views, fleet logos, vessel dust, dune remesh order, regrowth, camp fade). The camera's live look-at (the eased pivot in normal play, so nothing changes there); the ship before the first camera placement; and with `?viewfocus=off` (dev only) always the ship, for the A/B shots. Gameplay (stepping, colliders, audio, rumble, the jump watch) stays on `sim`. While the spyglass is zoomed on the ground, its ground point (S3, `glassPoint`) comes first. */
const viewCentre = (): { x: number; z: number } => VIEWFOCUS_OFF ? { x: sim.x, z: sim.z } : glassPoint ?? (camPoseNow ? { x: camPoseNow.ax, z: camPoseNow.az } : { x: sim.x, z: sim.z }) // (S3: while the glass is zoomed on the ground, the point it looks at comes first)
/** Q820 (review of the ending, 2026-11-30): where the storms are READ from. The ending's flight shows far places while the ship stays parked at the base, so for its whole length the storm strength (fog, light, dust motes, drums, lanterns) is the one under the camera's look-at, not under the parked ship; outside the ending it is the ship, exactly as before. */
/** Q820: the camera's view point as a SECOND "is anyone looking here" point for the trains, the traders and the skiffs (their out-of-view spawns and jumps); undefined outside the ending, so normal play passes nothing. */
const endingEye = (): { x: number; z: number } | undefined => (endingRun ? viewCentre() : undefined)
const stormEye = (): { x: number; z: number } => (endingRun ? viewCentre() : sim)
/** Once a frame, BEFORE the chunk, village and prop updaters: where the camera wants the world (priority: the ending's stream focus, the sight's target, the glass's ground point at zoom 2 and up, where the camera looks). */
function updateViewFocus(): void {
  const now = performance.now(), dt = focusLastMs ? Math.min(0.25, (now - focusLastMs) / 1000) : 0 // (real seconds: a sight freezes the world's time)
  focusLastMs = now
  const sightAt = !VIEWFOCUS_OFF && sight ? sightTarget(sight.kind, sight.id) ?? sight.gone : undefined
  const look = !VIEWFOCUS_OFF && camPoseNow ? { x: camPoseNow.ax, z: camPoseNow.az } : undefined
  glassPoint = !VIEWFOCUS_OFF && glass.on ? glassFocusPoint(glass, glassViewEye(), (x, z) => heightAt(SEED, x, z)) : undefined
  focusState = stepFocus(focusState, wantFocus({ stream: streamFocus, sight: sightAt, glass: glassPoint, look }, { x: sim.x, z: sim.z }), { x: sim.x, z: sim.z }, dt)
}
/** Streams the props with the stream anchors (the ship, and a far view anchor: Q818): builds the tiles within TUNING.props.loadRange (at most `budget` per call, nearest first) and releases those beyond releaseRange of every anchor. The tiles' colliders come and go in the stream's hash; the instanced sets here. */
function updatePropSets(budget = TUNING.props.tilesPerFrame): void {
  if (!propStream || !catalog) return
  const VF = TUNING.viewFocus, all = budget === Infinity // (an unbudgeted call = a scene start: all the ship's tiles at once; a far anchor's still come at its own pace)
  const { built, released } = updatePropStreamAt(propStream, anchorsNow(), budget, (all ? TUNING.props.tilesPerFrame : budget) * VF.tilesPerFrame, felled, CAPS.propLoadRange, all || !focusState.far ? Infinity : VF.releaseTiles) // (Q818: the ship's tiles are built at the normal pace, a far view anchor's faster: the flight round the world, a sight of a far place)
  for (const t of released) dropTileSets(t.key)
  for (const t of built) buildTileSets(t)
}
/** Builds (or rebuilds) the instanced sets of one prop tile, leaving out the camp props of travellers who have gone (`campGone`). */
function buildStumpSet(t: { key: string; revealed: readonly Placed[] }): void {
  stumpSets.get(t.key)?.destroy(); stumpSets.delete(t.key)
  if (catalog && t.revealed.length) { const ps = buildPropSets(catalog, t.revealed); stumpSets.set(t.key, ps); stormMask(ps) }
}
function buildTileSets(t: { key: string; props: readonly Placed[]; mounds: readonly Placed[]; stumps: ReadonlyMap<unknown, Placed>; revealed: readonly Placed[] }): void {
  if (!catalog) return
  const props = campGoneKeys.size ? t.props.filter((p) => !campGoneKeys.has(`${p.model}|${p.x}|${p.z}`)) : t.props
  dropTileSets(t.key)
  const own = t.revealed.length ? [...t.stumps.values()].filter((p) => !t.revealed.includes(p)) : [...t.stumps.values()]
  if (props.length || own.length) { const ps = buildPropSets(catalog, [...props, ...t.mounds, ...own]); propSets.set(t.key, ps); stormMask(ps) }
  const ps = propSets.get(t.key), list = ps ? [...props, ...own.filter((s) => !s.hidden)].map(riderOf).filter((r): r is Rider => !!r) : [] // (the tile's shown stumps ride too; a hidden one would be shown by a pose)
  if (ps && list.length) { const r = { ps, list, t: 0 }; riders.set(t.key, r); if (sandTime() !== 0) poseRiders(r, sandTime()) } // (Q681: on the live sand from the start)
  buildStumpSet(t)
}
/** CAMPS GO (Pavel 2026-11-14: once a person is picked up, their boat, fire and pennant eventually disappear too): a rescued traveller's camp props are removed `TUNING.stranded.campFade` s after the pickup, and only when the ship is more than `campFadeRange` m away (nothing vanishes in front of the player); a rescue loaded from a save is gone at once. `campFadeAt` = site id -> time (simTime); `campGone` = the sites already cleared; `campGoneKeys` = their props' `model|x|z`. */
const campFadeAt = new Map<number, number>()
let campGone = new Set<number>()
let campGoneKeys = new Set<string>()
function setCampGone(ids: Set<number>): void {
  const changed = ids.size !== campGone.size || [...ids].some((i) => !campGone.has(i))
  if (!changed) return
  const before = new Set(campGone)
  campGone = ids
  campGoneKeys = new Set(strandedList.filter((st) => ids.has(st.id)).flatMap((st) => st.camp.map((c) => `${c.model}|${c.x}|${c.z}`)))
  if (!propStream) return
  const T = TUNING.props.tile, touched = new Set<string>()
  for (const st of strandedList) if (ids.has(st.id) !== before.has(st.id)) for (const c of st.camp) touched.add(`${Math.floor(c.x / T)},${Math.floor(c.z / T)}`)
  for (const k of touched) { const t = propStream.tiles.get(k); if (t) buildTileSets(t) }
}
function updateCamps(): void {
  if (!campFadeAt.size) return
  let next: Set<number> | undefined
  const vc = viewCentre()
  for (const [id, at] of campFadeAt) {
    const st = strandedList[id]
    if (!st || simTime < at || Math.hypot(st.x - sim.x, st.z - sim.z) <= TUNING.stranded.campFadeRange || Math.hypot(st.x - vc.x, st.z - vc.z) <= TUNING.stranded.campFadeRange) continue // (Q818 S2: nor in front of the camera)
    ;(next ??= new Set(campGone)).add(id)
    campFadeAt.delete(id)
  }
  if (next) setCampGone(next)
}
/**
 * Q793 (Pavel 2026-11-29): how busy the world is, from the docks built (`dockLevelOf`, so the perfect world has them all) and the story stage. `safe` = the pirate base has fallen (Q793 S5), or Utopia / the perfect world (they show the endgame's full traffic): 12 skiffs, 3 traders a route.
 * A scene gets none of it (`undefined`: every scene, and the soak's baselines, keep their old draws). Cached by the dock levels and the stage.
 */
interface WorldLife { served: Set<number>; skiffs: number; perRoute: number | undefined; idle: (r: Route) => boolean; key: string }
let lifeCache: WorldLife | undefined, lifeCachePre = ''
function lifeNow(): WorldLife | undefined {
  if (SCENE || !world) return undefined
  const pre = `${world.seed}|${dockProg.perfect ? 1 : 0}|${dockProg.built.join('.')}|${baseDown(storyFlags) || UTOPIA ? 1 : 0}`
  if (lifeCache && lifeCachePre === pre) return lifeCache // (cheap key first: called several times per traffic sub-step)
  lifeCachePre = pre
  const docks: VillageDocks[] = world.villages.map((w, vi) => ({ level: Math.min(w.village.dockMax, dockLevelOf(dockProg, vi, DOCK_SLOTS)), max: w.village.dockMax }))
  const safe = baseDown(storyFlags) || UTOPIA || dockProg.perfect
  const key = `${docks.map((d) => d.level).join('.')}|${safe ? 1 : 0}`
  if (lifeCache?.key === key) return lifeCache
  const served = servedVillages(docks)
  return (lifeCache = { served, skiffs: skiffCount(lifeShare(docks), safe), perRoute: tradersPerRoute(safe), idle: linerIdle(served), key })
}
/** The key of the saved traffic (Q793: the number of traders a route is part of it, so the pirate base's fall spawns the busier traffic afresh). */
const trafficKeyNow = (routes: readonly Route[], dormant: (r: Route) => boolean): string => trafficKey(world!.seed, routes, dormant, lifeNow()?.perRoute)
/** The ships of a new world: a scene's own one, else those saved in free sailing (the same world, routes and count), else a fresh spawn from the seed. */
function newTraffic(sc: Scene | undefined): Traffic {
  const routes = world?.routes ?? []
  if (!world || !routes.length) return { ships: [], tick: 0 }
  if (sc?.traffic) return sceneTraffic(routes, sc)
  if (sc?.noTraffic) return { ships: [], tick: 0 } // (the battle scenes: nothing in front of the fight)
  const dormant = dormantNow()
  const perRoute = lifeNow()?.perRoute
  return (persistent ? loadTraffic(world.seed, trafficKeyNow(routes, dormant), routes, dormant, perRoute) : undefined) ?? spawnTraffic(world.seed, routes, dormant, perRoute)
}
/** Q338: the trade routes with no built dock at one end (no traders on them), for the current world. */
const dormantNow = (): ((r: Route) => boolean) => dormantRoute((vi) => world?.villages[vi]?.village.dockLevel ?? 0)
/** Steps the trade ships one tick and puts the hull circles of the ones near the player into the collision hash (called once per tick, before the player's step). */
/** Any world change, scene switch or reset: the auto-dock state goes back to idle at once (no pose change; the camera's auto-swing comes back in the next tick). */
/** The village just undocked from (or shouted to and sailed on from): with TUNING.dock.undockLock on (OFF since Q687: cleared at once) it offers nothing until the ship is out of reach of its offers (nearVillage, TUNING.dock.rearmMargin) and comes back; -1 = none (Pavel, 2026-11-18). */
let undockLock = -1
function resetDock(): void { talk = undefined; pendingTalks = []; timberReward = undefined; visitScreen = 'top'; resetVisitList(); undockLock = -1; abortDock(dock); abortTrainDock(trainDock, trainsState); freeze.menu = false; freeze.village = false; villageExtra = 0; trainOfferNow = undefined; shoutOfferNow = undefined; trainPilot = undefined; dockCam = undefined; dockOfferNow = undefined; interactNow = undefined; holdHintT = 0; camCut = ownCut = camAlt = false; camShot = ''; camFrom = 0; sceneShotNow = 0 } // (Q436: no shot state from an earlier scene)
/** The train cars' moving discs this tick (Q332), shared by the trade ships and the skiffs. */
let trainDiscsNow: TrainDisc[] = []
/** The Ridge Line's runners this tick (Q368): the trade ships and the skiffs steer round them. */
let runnersNow: ReturnType<typeof runnerPoses> = []
/** The runners within the full-step range of the player (the same array every tick), and the circles of the vessels near the player for the runners (Q368 review: no per-tick rebuild from every trader in the world). */
const runnersNear: ReturnType<typeof runnerPoses> = []
const vesselCircles: Collider[] = []
const anchoredCircles: Collider[] = [] // (Q316: the liners at anchor, which the trains steer round)
const playerCircle: Collider = { x: 0, z: 0, r: 5, kind: 'ship', vx: 0, vz: 0 }
function updateTraffic(dt = 1 / 60): void { // dt 0 = time frozen: nobody moves, but the placements and views are still rebuilt
  const T = TUNING.traffic
  if (!trafficView && catalog && (traffic.ships.length || skiffsOn || trainsState || !isShipTier(playerVessel))) trafficView = buildTrafficView(catalog, shipCount(world?.routes ?? [], Math.max(TUNING.traffic.shipsPerRoute, TUNING.traffic.shipsPerRouteSafe)) + Math.max(TUNING.skiffs.count, TUNING.skiffs.countSafe) + 8) // (Q793: room for the busy world after the base)
  trainDiscsNow = dt > 0 && trainsState ? trainDiscs(trainsState, sim.x, sim.z, T.fullRange + 150) : [] // (Q332: the trade ships and the skiffs steer round the train cars and are pushed out of them; +150 m: a ship stepped in full at the edge looks about 130 m out)
  runnersNow = trainsState ? runnerPoses(trainsState) : []
  runnersNear.length = 0
  for (const r of runnersNow) if (Math.hypot(r.x - sim.x, r.z - sim.z) <= T.fullRange + 150) runnersNear.push(r)
  const ph = playerHullOf(sim), trafficPlayer = { x: sim.x, z: sim.z, vx: sim.vx, vz: sim.vz, heading: sim.heading, circles: carry || fall ? [] : ph.offs.map((off) => ({ off, r: ph.radius })) } // (Q443: the real hull, not a cover circle)
  const subN = Math.max(1, Math.round(dt * 60)) // (Q400: a sleep tick is longer than a frame: the traders and skiffs are still stepped in frame-sized steps, so they cover the whole night at their own speed)
  if (dt > 0) for (let k = 0; k < subN; k++) { stepTraffic(traffic, { seed: SEED, routes: world?.routes ?? [], player: trafficPlayer, hash: staticColliders, skiffs: piratesOn && pirates.ships.length ? [...(skiffsOn ? skiffs.skiffs : []), ...pirates.ships.filter((q) => q.state !== 'beaten')] : skiffsOn ? skiffs.skiffs : undefined, runners: runnersNear, trains: piratesOn ? [...trainDiscsNow, ...pirates.ships.filter((q) => q.state === 'beaten').map((q) => ({ x: q.x, z: q.z, vx: 0, vz: 0, r: WRECK_R }))] : trainDiscsNow, dockLevel: (vi) => world?.villages[vi]?.village.docks.length ?? 3, ...(lifeNow() ? { idleLiner: lifeNow()!.idle } : {}), playerDock: world && (kinematic(dock) || dock.phase === 'waiting') && world.villages[dock.vi] ? { village: dock.vi, berths: blockingBerths(world.villages[dock.vi]!.village, dock.slot), queued: dock.phase === 'waiting' } : undefined, storm: stormView(), ...(endingRun ? { eye: endingEye() } : {}) }, dt / subN); stepRidersNow() } // (Q550: the people finding their own way home look at the berths after every step)
  if (skiffsPending) { skiffsPending = false; skiffs = fillSkiffs(SEED, skiffCtx()) }
  if (skiffsOn && dt > 0) for (let k = 0; k < subN; k++) stepSkiffs(skiffs, skiffCtx(), dt / subN)
  if (piratesOn) updatePirates(dt)
  updateBase(dt)
  const near: Collider[] = []
  npcPlacements = traffic.ships.map((t) => {
    const p = placementAt(SEED, t, t.hull)
    if (Math.hypot(p.x - sim.x, p.z - sim.z) < T.collideRange) near.push(...hullColliders(p, t.hull, dt > 0)) // frozen: a static object (no velocity)
    return p
  })
  if (skiffsOn) near.push(...skiffColliders(skiffs, sim.x, sim.z, dt > 0))
  if (findsOn) for (const c of findCols) if (Math.hypot(c.x - sim.x, c.z - sim.z) < T.collideRange) near.push(c) // Q440: a half-buried wreck or chest is solid
  { const ec = edithCollider(); if (ec && Math.hypot(ec.x - sim.x, ec.z - sim.z) < T.collideRange) near.push(ec) } // Q715: Edith is solid while she stands out of the sand
  if (piratesOn) near.push(...pirateColliders(pirates, sim.x, sim.z, dt > 0, undefined, SEED)) // (the pirates are solid: a wreck too)
  if (trainsState) trainColliders(trainsState, sim.x, sim.z, near, dt > 0) // the trains are solid for the ship (moving circles per car; they never yield)
  const runners = runnersNow
  if (trainCtx) { // (Q368: the runners steer round the vessels within the full-step range of the player, and the player's own hull)
    vesselCircles.length = 0
    for (const t of traffic.ships) if (Math.hypot(t.x - sim.x, t.z - sim.z) <= T.fullRange + 150) vesselCircles.push(...hullColliders(t, t.hull))
    if (skiffsOn) for (const k of skiffs.skiffs) vesselCircles.push(...hullColliders(k, k.hull))
    if (piratesOn) for (const q of pirates.ships) if (Math.hypot(q.x - sim.x, q.z - sim.z) <= T.fullRange + 150) { if (q.state === 'beaten') vesselCircles.push({ x: q.x, z: q.z, r: WRECK_R, kind: 'rock' }); else vesselCircles.push(...hullColliders(q, q.hull)) } // (a wreck is its one solid circle)
    playerCircle.x = sim.x; playerCircle.z = sim.z; playerCircle.vx = sim.vx; playerCircle.vz = sim.vz
    trainCtx.ships = vesselCircles; trainCtx.player = playerCircle; trainCtx.anchored = anchoredLiners(traffic, world?.routes ?? [], anchoredCircles)
  }
  for (const r of runners) if (Math.hypot(r.x - sim.x, r.z - sim.z) < T.collideRange) near.push(...hullColliders(r, RUNNER_HULL, dt > 0)) // the runners are ships like the skiffs: solid, with their velocity
  if (near.length || npcHash.all.length) { npcHash.cells.clear(); npcHash.all.length = 0; addColliders(npcHash, near) }
  { // (Q819: a trader is drawn within the draw range of the render centre or of the ship, smoothed: the far ones are stepped in 0.5 s lumps and glide between them; the ones stepped in full are drawn exactly. Render only: the sim and npcPlacements are untouched)
    const vcT = viewCentre(), drawR = Math.min(T.viewRange, CAPS.trafficViewRange) + 30, rts = world?.routes ?? []
    fleetItems = npcPlacements.map((p, i) => {
      const t = traffic.ships[i]
      if (!p || !t) return undefined
      const full = steppedInFull(t, sim)
      if (SMOOTH_OFF && !full) return undefined
      const sp = shipSmooth.update(t.id, t, full, dt)
      if (!full && Math.hypot(sp.x - vcT.x, sp.z - vcT.z) > drawR) return undefined // (a coarse ship is beyond fullRange of the ship, which is more than drawR: only the render centre can bring it into range)
      return { id: t.id, hull: t.hull, loaded: deckLoaded(t, rts), p: full && sp.x === t.x && sp.z === t.z && sp.heading === t.heading ? p : placementAt(SEED, { x: sp.x, z: sp.z, heading: sp.heading, vx: t.vx, vz: t.vz }, t.hull) }
    })
  }
  if (skiffsOn) for (const k of skiffPlacements(skiffs, SEED)) fleetItems.push({ id: `s${k.id}`, hull: k.hull, loaded: false, p: k.p })
  if (piratesOn) for (const q of pirates.ships) if (q.state !== 'beaten' && !(fight?.foe.kind === 'pirate' && fight.foe.p === q)) fleetItems.push({ id: `p${q.id}`, hull: q.hull, loaded: false, p: placementAt(SEED, q, q.hull) }) // (a pirate in a fight is the battle view's own object; a wreck is drawn by the wreck view)
  { // Q760 slice 2: a find lying inside a storm is not drawn (the view re-poses when the set changes: a bump of the version)
    let sig = 0
    if (stormHideActive(stormHide)) for (let i = 0; i < findList.length; i++) if (hiddenByStorm(stormHide, findList[i]!.x, findList[i]!.z)) sig = (Math.imul(sig, 31) + findList[i]!.id + 1) | 0
    if (sig !== findHideSig) { findHideSig = sig; findHideBump++ }
  }
  const vcFinds = viewCentre()
  findView?.sync(findList, findsVersion + findHideBump, vcFinds.x, vcFinds.z, lieOfFindShown) // Q440 (Q681: settled into the sand, hidden under it)
  wreckView?.update(piratesOn ? pirates.ships.filter((q) => q.state === 'beaten' && !hiddenAt(q.x, q.z)) : [], (q) => wreckLie(SEED, q))
  trophyView?.update(trophyPlacesNow(), simTime, cam ? cam.pos3D.x : sim.x, cam ? cam.pos3D.z : sim.z) // Q802: the trophies (a cup within range of the camera, turning slowly; a liner's rides on the liner)
  { const e0 = edithNow(), e = e0 && !hiddenAt(e0.x, e0.z) ? e0 : undefined; edithView?.update(e, e ? edithShown(e, heightAt(SEED, e.x, e.z)) : 0, cam ? cam.pos3D.x : sim.x, cam ? cam.pos3D.z : sim.z) } // Q715 (drawn only while she shows, within range of the camera: the spyglass flies it)
  for (const r of runners) fleetItems.push({ id: r.id, hull: RUNNER_HULL, loaded: false, p: placementAt(SEED, r, RUNNER_HULL) }) // the Ridge Line's runners (Q260)
  if (SCENE?.lineup) for (const l of lineup) fleetItems.push({ id: l.id, hull: l.hull, loaded: false, p: placementAt(SEED, { x: l.x, z: l.z, heading: l.heading, vx: 0, vz: 0 }, l.hull) })
  const drawn = !isShipTier(playerVessel) && !ownBoatHidden() ? [...fleetItems, dinghyItem()] : fleetItems // (Q374 / Q403: the player's dinghy or sailboat is drawn like any hull; Q678: not while the spyglass is open)
  // Q416: every sail boat's sails swing to the wind and flap in irons or lying still (src/render/sailRig.ts); the logos ride on them.
  for (const it of drawn) if (it && SAIL_RIGS[HULLS[it.hull].model]) sailRigs.step(it.id, it.p.heading, sceneWindFixed ?? windField(SEED, it.p.x, it.p.z, simTime), Math.hypot(it.p.vx, it.p.vz) > 0.5, simTime, dt)
  sailRigs.sweep()
  updateFleetLogos()
  let shown = drawn
  if (stormHideActive(stormHide)) { // Q760 slice 2: the ships inside a storm are not drawn (the player's own dinghy or sailboat, the last of `drawn` when it is there, never)
    stormDrawn.length = 0
    const own = drawn === fleetItems ? -1 : drawn.length - 1
    for (let i = 0; i < drawn.length; i++) { const it = drawn[i]; stormDrawn.push(it && i !== own && hiddenByStorm(stormHide, it.p.x, it.p.z) ? undefined : it) }
    shown = stormDrawn
  }
  const vcTraffic = viewCentre()
  trafficView?.update(shown, vcTraffic.x, vcTraffic.z, (it) => sailRigs.angle(it.id))
}
const sailRigs = makeSailRigs()
/** Q376 slice 2: one tick of the pirates (src/sim/pirates.ts): they steer round the player, the traders, the skiffs, the runners, each other and the train cars; the sight rule decides what the maps show and when a band is first reported (the News tab); a stalker at the trigger range starts the fight (other pirates do not hunt while one is on). `dt` 0 = time frozen (nobody moves; the sight still runs). */
let sightedToast = ''
/** Q441: the last moment of any input (src/sim/afk.ts), and the debug switch "pirates leave you alone" (L1 + Options / ` + O; Q508: kept across reloads and scene changes, PEACE_KEY below). */
const afk = newAfk(performance.now() / 1000)
/** Q508 (Pavel, 2026-11-20: "if i set 'pirates don't bug me', please have that propagate despite reloads or scene changes"): kept in localStorage (a dev setting, never in the published game's saves; Reset everything leaves it). */
const ATTACK_KEY = 'shifting-sands:dev:attack'
/** Q790 (Pavel 2026-11-29): the debug attack toggle (L1 + L2 / ` + K, local runs only; kept across reloads like the pirate peace): the player's ship is indestructible (fight shots at it miss, no fire, no storm / Fury / rift-swallow hull loss) and every player shot hits. Read through `devNow`. */
let debugAttack = ((): boolean => { try { return import.meta.env.DEV && localStorage.getItem(ATTACK_KEY) === '1' } catch { return false } })()
const PEACE_KEY = 'shifting-sands:dev:piratePeace'
let piratePeace = ((): boolean => { try { return import.meta.env.DEV && localStorage.getItem(PEACE_KEY) === '1' } catch { return false } })()
for (const ev of ['keydown', 'pointerdown', 'pointermove', 'wheel', 'touchstart'] as const) window.addEventListener(ev, () => noteActive(afk, performance.now() / 1000), { passive: true, capture: true })
const afkIdle = (): number => idleFor(afk, performance.now() / 1000)
/** Pirates leave the player alone: the debug switch, or (free sailing only) the player has been away for TUNING.afk.pirateIdle s. */
const piratesCalm = (): boolean => piratePeace || (!SCENE && afkStill() && afkPiratesCalm(afkIdle()))
/** Q441: the AFK rules apply only while the ship is (nearly) still: a touch player cruising on the sticky lever or tilt steering makes no input events but is not away. */
const afkStill = (): boolean => speedOf(sim) < TUNING.afk.stillSpeed && !trainRiding(trainDock) // (Q597, Pavel 2026-11-22: "walking away: disable auto-pause for now": no auto-pause while riding a train)
/** The index of the village nearest (x, z). */
function nearestVillageIndex(x: number, z: number): number {
  let vi = 0, bd = Infinity
  world?.villages.forEach((v, i) => { const d = Math.hypot(v.village.cx - x, v.village.cz - z); if (d < bd) { bd = d; vi = i } })
  return vi
}
/**
 * Q771 (Pavel 2026-11-29: "the player learns of a ship ONLY by SEEING it"): a named pirate ship `q` comes into sight. The first time, in any vessel (they attack any vessel near their base, the sailboat too): the book says it is seen (saved), a Log line is added, the Quests tab gets its 'Sink <name>' row (a waypoint to its haunt),
 * and the title scene "You've just seen / <name>" is wanted (`sightWant`); without a scene (a test scene, Utopia, the opening, another scene waiting) the Log line is the toast. 
 */
function seeNamedShip(q: Pirate): void {
  if (!world) return
  const k = namedK(q.id), nb = seeNamed(namedBook, k)
  if (!nb) return // (known already)
  // (Q771, Pavel 2026-11-29: they attack ANY vessel near their base, the sailboat too, so a sighting counts in any vessel: no Q535 gate here)
  namedBook = nb; savePiratesNow()
  unlockAlmanac('pirates', false)
  const e: LogEvent = { kind: 'namedSeen', v: nearestVillageIndex(q.x, q.z), n: k }
  addEvent(e)
  if (!SCENE && !UTOPIA && TUNING.arrival.tour && !introPending && !sightWant && (!sight || sight.kind === 'storm')) sightWant = { kind: 'named', id: q.id, age: 0 }
  else notify(eventLine(e, world.villages.map((v) => v.name)), 4)
}
/** The player's hull bounding radius (hull radius + the largest circle offset), cached per vessel kind so the per-tick pirate step allocates nothing (Q829). */
let hullReachKey: { dinghy?: boolean; sailboat?: boolean; tier?: string } | undefined, hullReachVal = 0
const playerHullReach = (v: { dinghy?: boolean; sailboat?: boolean; tier?: 'shipSmall' | 'shipLarge' }): number => {
  const k = hullReachKey
  if (!k || k.dinghy !== v.dinghy || k.sailboat !== v.sailboat || k.tier !== v.tier) {
    const ph = playerHullOf(v); let m = 0
    for (const o of ph.offs) m = Math.max(m, Math.abs(o))
    hullReachVal = ph.radius + m; hullReachKey = { dinghy: v.dinghy, sailboat: v.sailboat, tier: v.tier }
  }
  return hullReachVal
}
const pirateOthers: ({ x: number; z: number; heading: number; vx: number; vz: number; hull: HullKind })[] = []
function updatePirates(dt: number): void {
  if (!world) return
  if (dt > 0) {
    pirateOthers.length = 0
    for (const t of traffic.ships) pirateOthers.push(t)
    if (skiffsOn) for (const k of skiffs.skiffs) pirateOthers.push(k)
    for (const r of runnersNear) pirateOthers.push(r)
    const after = !SCENE && !UTOPIA && baseDown(storyFlags) // (Q794: the pirate base is destroyed)
    if (!SCENE && !UTOPIA && !after) syncLargeBand(pirates, world.seed, world.routes, wantsLargeBand(playerVessel), sim) // (Q505: the large band is out only while the player sails a T4)
    if (!SCENE && !UTOPIA) { if (!after) syncNamed(pirates, world.seed, namedBook, namedOn(storyFlags), sim); syncAfter(pirates, world.seed, after, sim) } // (Q794: with the base down a living named ship leaves like the others, `retireOthers`, not at once; the pair is placed out of view) // (Q771: Romulus, Little Horn and Ursula appear on their haunts once the storm has lifted, never in view; gone with the base)
    stepPirates(pirates, { noLine: !SCENE && (!!storyFlags.stormLifted || after || (allLitNow() && (UTOPIA || dockProg.perfect))), after, seed: SEED, routes: world.routes, player: { x: sim.x, z: sim.z, vx: sim.vx, vz: sim.vz, r: playerHullReach(sim) }, hunt: otherPiratesMayHunt(canFight(), piratesCalm() || race?.phase === 'running', !!fight), huntLine: otherPiratesMayHunt(canMeet() && hasHull(playerVessel), piratesCalm() || race?.phase === 'running', !!fight), hash: staticColliders, ships: pirateOthers, trains: trainDiscsNow, fight: pirateFightCtx() }, dt)
  }
  const res = updateSight(pirates, sim, (x, z) => heightAt(SEED, x, z), localDust(), dt, (x, z) => (stormsOn ? stormStrengthAt(storms, x, z) : 0)) // (Q558 S2: a pirate hiding in a storm sees the player first)
  for (const q of res.fresh) {
    if (isNamedBand(q.id)) { if (!baseDown(storyFlags)) seeNamedShip(q); continue } // (Q771: a named ship has its own first sight)
    if (baseDown(storyFlags) && !isAfterBand(q.id)) continue // (Q794: a pirate that is leaving after the base's fall is not news)
    const catches = isLineBand(q.id) || (isAfterBand(q.id) && hasHull(playerVessel)) // (the line catches any vessel; the pair any with a hull, not the dinghy)
    const reported = vesselCls().guns || catches, quiet = reported && !SCENE && !UTOPIA && TUNING.arrival.tour && !storyFlags.pirate && !introPending // (Q547: the first pirate ever seen has its scene: no notice; an unarmed boat sees pirates ignore it: a notice, the entry says why)
    unlockAlmanac('pirates', !quiet)
    if (isLineBand(q.id)) unlockAlmanac('pirateLine', !quiet)
    if (!vesselCls().guns && !catches) { q.sighted = false; continue } // (Q535, Pavel 2026-11-21: in a vessel the band ignores, a sighting means nothing yet: no message, no News entry; it is reported when you first see it in a ship it would fight. The pirate line catches any vessel: always reported)
    let vi = 0, bd = Infinity
    world.villages.forEach((v, i) => { const d = Math.hypot(v.village.cx - q.x, v.village.cz - q.z); if (d < bd) { bd = d; vi = i } })
    const e: LogEvent = { kind: 'pirateSighted', v: vi }
    addEvent(e)
    const text = eventLine(e, world.villages.map((v) => v.name))
    if (!SCENE && !UTOPIA && TUNING.arrival.tour && !storyFlags.pirate && !introPending) { // (Q536: the very first pirate ever seen gets its scene and title instead of the toast: the scene says it. The toast of every pirate of the band is held back while the scene is wanted or on; if the scene is dropped (a fight, a timeout) the toast is shown then, so the sighting is never silently lost)
      if (!sightWant && (!sight || sight.kind === 'storm')) sightWant = { kind: 'pirate', id: q.id, age: 0, toast: text } // (review Q768: line ships come out of the lifting storm: the first one's scene waits for the lift scene's end, its toast held)
      if (sightWant?.kind === 'pirate' || sight?.kind === 'pirate') continue
    }
    notify(sightedToast = text, 4)
  }
  if (dt > 0 && !fight && canFight() && !piratesCalm()) { const t = fightTrigger(pirates, sim)[0]; if (t) { makeFight(t, battleSeedOf(SEED, t)); beginFight() } } // (Q497: a stalker in sight within 70 m starts a real-time fight; nothing freezes)
  else if (dt > 0 && !fight && canMeet() && !canFight() && hasHull(playerVessel) && !piratesCalm()) { const t = fightTrigger(pirates, sim).find((q) => isLineBand(q.id) || isNamedBand(q.id) || isAfterBand(q.id)); if (t) { unlockAlmanac('pirates'); if (isLineBand(t.id)) unlockAlmanac('pirateLine', true); makeFight(t, battleSeedOf(SEED, t)); beginFight(); if (battleView) notify(meetsFireText(t), 3) } } // (Q518 / Q750: a line ship that closes on the sailboat opens the real-time fight and fires on it: the sailboat has a hull but no guns and no actions, it can only sail away)
}
/** Q772 S3b: is the pirate base standing and in this world (free sailing, or a scene that has it)? Not in Utopia or the flat scenes (no base view there), not once it is destroyed. */
const baseStandingNow = (): boolean => !!world && !!baseView && baseSpot(world.seed) !== undefined && !(baseDown(storyFlags) && !SCENE) && !sceneBaseDown
const baseDistNow = (): number => { const sp = world ? baseSpot(world.seed) : undefined; return sp ? Math.hypot(sim.x - sp.x, sim.z - sp.z) : Infinity }
/**
 * Q772 S3b (Pavel 2026-11-30): the pirate base fires on ANY non-pirate vessel within `TUNING.base.trigger` m of its middle (the sand ships, the sailboat and the dinghy), unbreakable or not, unless it is holding its fire (`TUNING.base.hold` s after a fight with it) or the
 * pirates are told to leave the player alone. The armed ships get the real-time fight (the panel by Square); the sailboat gets the same fight and the toast (it can only sail away); the dinghy has no hull to hurt: it is only warned. Free of docks, menus, scenes and the map (`canMeetAny`).
 */
function updateBase(dt: number): void {
  if (dt <= 0) return
  baseHoldT = Math.max(0, baseHoldT - dt)
  stepBaseDinghy(dt)
  if (fight || !baseStandingNow() || !canMeetAny() || piratesCalm() || !baseShouldFire({ standing: true, fight: false, hold: baseHoldT, dist: baseDistNow(), guns: baseState.guns[0] + baseState.guns[1] })) return
  if (!baseFightsVessel(playerVessel) || !hasHull(playerVessel)) { notify(battleText('baseFires'), 3); baseDinghyT = TUNING.base.dinghyDelay; baseHoldT = TUNING.base.hold + TUNING.base.dinghyDelay; return } // (the dinghy: the toast, then ONE volley a moment later: `stepBaseDinghy`)
  makeBaseFight()
  if (!fight) return
  beginFight()
  if (!vesselCls().guns) notify(battleText('baseFires'), 3)
}
/** Q772 S3b (Pavel 2026-11-30: "a hit sinks it, you wake up"): the dinghy has no hull for a fight, so after the toast the base fires ONE volley (`TUNING.base.gunsPerSide` balls, each `TUNING.base.dinghyHit`): a hit is the usual loss (startLoss: the wake at the first village, no coins), a miss and the base holds its fire for the 60 s. Skipped if the player is no longer in reach or something took over. */
function stepBaseDinghy(dt: number): void {
  if (baseDinghyT <= 0) return
  baseDinghyT -= dt
  if (baseDinghyT > 0) return
  baseDinghyT = 0
  if (fight || !world || !baseStandingNow() || !canMeetAny() || baseDistNow() > TUNING.base.trigger || baseFightsVessel(playerVessel)) return
  baseState = { ...baseState, fights: (baseState.fights ?? 0) + 1 }; if (persistent && !SCENE) saveBase(world.seed, baseState)
  if (baseVolleyHitsDinghy(world.seed, baseState.fights ?? 0, TUNING.base.gunsPerSide)) startLoss(0)
}
/** Q366: the fleet's sail boats carry their village's logo (a skiff's village: the one it set out from, else the one it is going to; none: a blank sail). In a scene's line-up every sail boat gets a village logo in turn, to show them. */
function updateFleetLogos(): void {
  fleetLogoItems.length = 0
  if (!logoAtlas || !villageLogoList.length) { fleetLogos?.update(fleetLogoItems); return }
  const range = Math.min(TUNING.traffic.viewRange, CAPS.trafficViewRange), scale = HULLS.sail.scale, vc = viewCentre() // (Q818 S2: the logos draw within the range of the render centre, as the hulls do)
  const add = (id: string | number, p: { x: number; y: number; z: number; pitch: number; heading: number; roll: number }, logo: Logo | undefined, sc = scale): void => { if (logo && (id === 'player' || Math.hypot(p.x - vc.x, p.z - vc.z) <= range && !hiddenAt(p.x, p.z))) fleetLogoItems.push({ x: p.x, y: p.y, z: p.z, pitch: p.pitch, heading: p.heading, roll: p.roll, scale: sc, logo, sail: sailRigs.angle(id) }) }
  if (skiffsOn) for (const k of skiffs.skiffs) if (k.hull === 'sail') { const v = k.va >= 0 ? k.va : k.vb; if (v >= 0) add(`s${k.id}`, placementAt(SEED, k, 'sail'), villageLogoList[v]) }
  if (SCENE?.lineup) lineup.forEach((l, i) => { if (l.hull === 'sail') add(l.id, placementAt(SEED, { x: l.x, z: l.z, heading: l.heading, vx: 0, vz: 0 }, 'sail'), villageLogoList[i % villageLogoList.length]) })
  if (playerVessel === 'sailboat' && !ownBoatHidden()) add('player', dinghyItem().p as { x: number; y: number; z: number; pitch: number; heading: number; roll: number }, playerLogo, HULLS.sailboat.scale) // (Q403: the player's own sail)
  if (!fleetLogos && fleetLogoItems.length) fleetLogos = buildFleetLogos(logoAtlas, Math.max(TUNING.skiffs.count, TUNING.skiffs.countSafe) + 8, TUNING.world.size * Math.SQRT1_2 + 30)
  fleetLogos?.update(fleetLogoItems)
}
/** Sets the rescue state (loaded, from a scene, or after a delivery) and what follows from it: who is still at a camp, and each village's people (the base roster plus those of its own who came home, in the order they came: villagers.ts). The agents (agents.ts) take the newcomers in at their next step. */
function applyRescue(r: RescueState): void {
  const fromSelf = r.aboard === rescued
  rescued = [...r.aboard]
  if (r.at) { rescuedAt.clear(); r.aboard.forEach((id, k) => rescuedAt.set(id, r.at![k] ?? -1)) }
  else if (!fromSelf) rescuedAt.clear() // (a fresh list from a save or a scene with no `at`: nobody boarded at a village; a list re-applied from main.ts itself is `rescued`, keep what is known)
  for (const id of [...rescuedAt.keys()]) if (!rescued.includes(id)) rescuedAt.delete(id)
  mates = pruneMates(fromSelf ? mates : r.mates ?? [], rescued, 16) // (Q636: loaded / a scene: its spots; re-applied: ours; anyone no longer aboard leaves their spot (the vessel's own count is cut in applyVessel))
  homeList = [...r.home]
  if (r.owed) owedList = [...new Set([...owedList, ...r.owed])] // (Q621: an `owed` read from the rescue key (an earlier build wrote it there) or a scene's joins the list; main.ts's own re-applications carry none and keep it)
  owedList = owedList.filter((id) => homeList.includes(id)) // (Q621: only people who are home are owed: a test hook or a scene that puts somebody back on the road, or a reset, drops theirs)
  rescuedSet = new Set([...rescued, ...homeList])
  for (const id of [...campFadeAt.keys()]) if (!rescuedSet.has(id)) campFadeAt.delete(id) // (a reset un-rescues)
  const apart = new Set([...scatter.strays.map((x) => x.id), ...scatter.waiting.map((x) => x.id), ...scatter.riding.map((x) => x.id)]) // (Q395: scattered again: their old camp stays gone)
  setCampGone(new Set([...rescuedSet, ...apart].filter((id) => !campFadeAt.has(id)))) // loaded or delivered: anything not still waiting to fade is gone
  const homeSet = new Set(homeList), waitSet = new Set([...scatter.waiting, ...scatter.riding].map((x) => x.id)), strayOf = new Map(scatter.strays.map((x) => [x.id, x]))
  campList = [...strandedList.filter((s) => !homeSet.has(s.id) && !waitSet.has(s.id)).map((s) => { const y = strayOf.get(s.id); return y ? strayedSite(world?.seed ?? SEED, s, y) : s })] // (Q395: a stranded traveller keeps their id at a new place)
  if (!world) return
  const w = world
  rosterPeople = w.villages.map((v, vi) => villagersOf(w.seed, vi, v.village, homeList.map((id) => strandedList[id]).filter((s): s is StrandedSite => !!s && s.home === vi)))
  refreshAgentPeople()
}
/** The village whose pier the ship is at with one of its people aboard (the nearest dock within reach), or -1. */
function homecomingVillage(): number {
  if (!world) return -1
  let best = -1, bd = Infinity
  for (let vi = 1; vi < world.villages.length; vi++) {
    if (!aboardFor(strandedList, rescued, vi).length || !world.villages[vi]!.village.docks.length) continue // (Q338: no dock, no stopping: their people go home once it has one)
    const d = nearestDock(world.villages[vi]!.village, sim.x, sim.z), dist = Math.hypot(d.x - sim.x, d.z - sim.z) // (the nearest built dock of the village)
    if (dist < bd) { bd = dist; best = vi }
  }
  return best
}
const savePurseNow = (): void => { if (persistent && world && !UTOPIA) savePurse(world.seed, purse) }
const saveCargoNow = (): void => { if (persistent && world && !UTOPIA) saveCargo(world.seed, cargo) } // (Q662)
const saveSkillsNow = (): void => { if (persistent && world && !UTOPIA) saveSkills(world.seed, playerSkills) } // (Q657)
/** Q405: coins come in (a job's pay): the hired hands take their cuts, the purse and its ledger are saved at once. Returns the text for the toast ('+25 coins'). */
function earnCoins(kind: IncomeKind, gross: number, v = -1, fx = incomeFxNow()): { text: string; kept: number } {
  const r = earn(purse, kind, gross, v, fx.grossMul, fx.cuts.map((cut) => ({ cut })))
  purse = r.purse
  savePurseNow()
  return { kept: r.kept, text: r.payouts.some((p) => p.amount > 0) ? moneyText('earnedShared', { kept: r.kept, gross: r.gross }) : moneyText('earned', { kept: r.kept }) }
}
const saveRescueNow = (): void => { if (persistent && world) { saveRescue(world.seed, { aboard: rescued, home: homeList, at: rescued.map((id) => rescuedAt.get(id) ?? -1), mates: [...mates] }); saveOwed(world.seed, owedList); saveScatter(world.seed, scatter) } }
/** The stranded travellers, once per tick: a boarding in progress walks on and finishes (saved, toast, a pulse); otherwise the nearest one in reach is offered (HUD hint, touch button) and Interact starts the boarding. At a village's pier with one of its people aboard (Q280) the same Interact brings them home: they walk from the deck to the pier in landSeconds, then count as home (saved, toast), and a new villager moves in. */
/** Where a traveller put ashore walks to (Q302): the seaward end of the pier of the dock the ship lies at (the pier-end spot of the home pier, moved over to that pier). */
function landingStand(v: Village): { x: number; y: number; z: number } | undefined {
  const pier = ofKind(v, 'pierEnd')[0], st = pier ? standsOf(v, pier)[0] : undefined, p = nearestPier(v, sim.x, sim.z)
  if (!st || !p) return st
  const site = v.sites.find((k) => Math.hypot(k.quay.x - p.x, k.quay.z - p.z) < 3), [ox, oz] = site?.out ?? v.harbor // (Q338: 0.4 m in from the quay's ship-side edge, toward that dock's own wall)
  return { x: p.x - ox * 0.4, y: st.y, z: p.z - oz * 0.4 }
}
/** Q608: who works the vessel: the captain (the fixed crew were removed; travellers put at the other working spots in the Crew tab (Q636) have no effect on play yet, Q403 phase 6). */
const aboardCrew = (): readonly CrewMember[] => vesselCls().crew
/** A traveller's name for the toasts and the quests (src/sim/speakers.ts personName). */
function travellerName(id: number): string { const st = strandedList[id], n = st && world ? personName(world.seed, `v${st.home}:r${st.id}`, st.model) : undefined; return n ? n.name : TRAVELER_FALLBACK_NAME }
/** Shows `msg` (a message box) before everything else of the visit: the welcome already up waits behind it. */
function messageFirst(msg: Talk, first: boolean): void {
  if (first && talk) { pendingTalks.unshift(talk.talk); talk = newTalk(msg) }
  else pendingTalks.unshift(msg)
}
/** Q621 (Pavel 2026-11-23: "they might learn of it, might even encounter that person while they are traveling"): docking at village `vi`, each traveller the player rescued who waits here on the way home is told once per person per village (`metList`, saved: a line in the log and a toast): those in the travelling pool, and those Q550's traders put ashore here since the player last docked (`arrivedHere`). Never somebody the player stepped off here (`stepOffHere` marks them met), and no toast (only the log) while a step-off or back-home message is opening (`quiet`). They can be taken aboard from the Inn's pick-up row like anybody waiting here (`pickUpHere`; the delivery reward is then the usual one). Called before `stepOffHere`. */
function learnOfTravellers(vi: number, quiet: boolean): void {
  if (!world) return
  let told = false
  for (const w of scatter.waiting) {
    const home = strandedList[w.id]?.home
    if (w.vi !== vi || w.mv || home === undefined || home === vi || !(w.tv || arrivedHere.has(w.id * 1000 + vi)) || metList.some((m) => m[0] === w.id && m[1] === vi)) continue
    metList.push([w.id, vi]); told = true
    addEvent({ kind: 'passedThrough', v: vi, n: w.id, to: home })
    if (!quiet) notify(vesselText('passedThrough', { name: travellerName(w.id), village: world.villages[home]!.name }), 4)
  }
  for (const k of [...arrivedHere]) if (k % 1000 === vi) arrivedHere.delete(k) // (the player has docked here: whoever came since is dealt with)
  if (told && persistent) saveMet(world.seed, metList)
}
/** Q403 / Q550: docking at village `vi`: the travellers aboard whose home is not this village and who did not come aboard here step off and wait here (src/sim/stranded.ts stepOffAt); a MESSAGE says they will find their own way home (the world takes them: src/sim/ownWayHome.ts). Travellers waiting here come aboard again by the menu's "Take travellers aboard" row (pickUpHere). */
function stepOffHere(vi: number, first = false): void {
  if (!rescued.length || !world) return
  const off = stepOffAt(strandedList, rescued, rescued.map((id) => rescuedAt.get(id) ?? -1), vi)
  if (!off.length) return
  rescued = rescued.filter((id) => !off.includes(id))
  scatter = { ...scatter, waiting: [...scatter.waiting.filter((x) => !off.includes(x.id)), ...off.map((id) => ({ id, vi }))] }
  for (const id of off) if (!metList.some((m) => m[0] === id && m[1] === vi)) metList.push([id, vi]) // (Q621: put ashore here by the player: never "came through" for them here)
  if (persistent && world) saveMet(world.seed, metList)
  applyRescue({ aboard: rescued, home: homeList })
  saveRescueNow()
  addEvent({ kind: 'steppedOff', v: vi, n: off.length })
  messageFirst(stepOffMessageTalk(vi, world.villages[vi]!.name, off.map(travellerName)), first)
  rumblePulse(0.2, 0.3, 90)
}
/** Q550: once per traffic sub-step, the people finding their own way home board berthed traders, change ships and arrive (src/sim/ownWayHome.ts). Nobody pays coins on the spot (Q621: the reward is OWED and paid at the next docking at their village, `ownWayArrived`, `payOwedAt`); the player is told by the News and a toast wherever they are. Scenes keep their people where the scene put them (`force`: the test hook). */
function stepRidersNow(force = false): void {
  if ((SCENE && !force) || !world) return
  stepFolkNow()
  if (!scatter.waiting.length && !scatter.riding.length) return
  const apart = new Set([...scatter.waiting, ...scatter.riding].map((x) => x.id)) // (Q621: everybody on these lists was rescued by the player at some time)
  const r = stepRiders(scatter.waiting, scatter.riding, traffic.ships, world.routes ?? [], dormantNow(), (id) => strandedList[id]?.home ?? 0)
  if (!r.events.length) return
  scatter = { ...scatter, waiting: r.waiting, riding: r.riding }
  let homeNow = false
  for (const e of r.events) { if (e.type === 'home' && ownWayArrived(e.id, e.vi, apart.has(e.id))) homeNow = true; if (e.type === 'arrived') arrivedHere.add(e.id * 1000 + e.vi) }
  if (homeNow) applyRescue({ aboard: rescued, home: homeList })
  saveRescueNow()
}
/** Q550 / Q621: somebody the player rescued got home without the player (on the traders, or on the runners and trains of the pool): the lists, the News, a toast, and the reward the village owes (paid at the next docking: src/sim/ownReward.ts). False when they were home already. */
function ownWayArrived(id: number, vi: number, rescuedByPlayer = true): boolean {
  if (!world) return false
  const st = strandedList[id]
  if (!st || homeList.includes(id)) return false
  homeList.push(id)
  owedList = [...oweOwnWay(owedList, id, rescuedByPlayer)]
  const p = villageProgress(world.seed, vi, { home: homeList })
  addEvent({ kind: 'ownWayHome', v: vi, n: p.home, of: p.lost })
  if (p.restored) addEvent({ kind: 'restored', v: vi })
  notify(vesselText('ownWayHome', { name: travellerName(id), village: world.villages[vi]!.name }), 4)
  return true
}
/** Q621: once per traffic sub-step, the travelling pool (src/sim/folk.ts): its people board and leave the trade ships, the travellers with no trade route home are handed to it (and back), and those who got home leave it. Scenes keep their people. */
function stepFolkNow(): void {
  if (!world || !trainsState || (!trainsState.pass.length && !scatter.waiting.length)) return
  const routes = world.routes ?? [], dormant = dormantNow(), hops = new Map<number, boolean>()
  stepFolk(trainsState.pass, traffic.ships, routes, dormant, world.villages.length)
  const sync = syncFolk(trainsState.pass, scatter.waiting, {
    homeOf: (id) => strandedList[id]?.home ?? 0,
    modelOf: (id) => strandedList[id]?.model,
    hasHop: (vi, home) => { const k = vi * 1000 + home; let h = hops.get(k); if (h === undefined) { h = nextHop(routes, dormant, vi, home) !== undefined; hops.set(k, h) } return h },
  })
  if (!sync.changed) return
  scatter = { ...scatter, waiting: sync.waiting }
  for (const h of sync.home) ownWayArrived(h.id, h.vi)
  applyRescue({ aboard: rescued, home: homeList })
  saveRescueNow()
}
/** Q403: the village menu's "Take travellers aboard (n)" row: the travellers waiting at this village come aboard again (as many as there is room for: Q608, the free seats, then the hold). */
function pickUpHere(vi: number): void {
  const all = waitingAt(scatter, vi).travellers, dup = all.filter((id) => rescued.includes(id) || homeList.includes(id)) // (already aboard or home, e.g. after the stable build re-boarded them at their camp: drop them from the waiting list, never board twice)
  const take = all.filter((id) => !dup.includes(id)).slice(0, roomFor('traveller', holdNow(), playerVessel, cargoExtra()))
  if (!take.length && !dup.length) return
  scatter = { ...scatter, waiting: scatter.waiting.filter((x) => !take.includes(x.id) && !dup.includes(x.id)) }
  if (!take.length) { saveRescueNow(); return }
  for (const id of take) { rescued.push(id); rescuedAt.set(id, vi); const st = strandedList[id]; if (st) addEvent({ kind: 'boarded', v: st.home }) }
  applyRescue({ aboard: rescued, home: homeList })
  saveRescueNow()
  notify(take.length === 1 ? vesselText('tookAboard', { name: travellerName(take[0]!) }) : vesselText('tookAboardMany', { n: take.length }), 3)
  rumblePulse(0.3, 0.5, 120)
}
/** A hired hand's name (their villager's own). */
const hireNameOf = (h: Hire): string => { const p = rosterPeople[h.vi]?.find((x) => x.key === hireKey(h)); return p && world ? characterNames(charactersOf(world)).get(p.key)?.name ?? personName(world.seed, p.key, p.model).name : 'A hand' } // (Q660: a character has their own name)
/** Q660: what a character gives at their level now, for the Inn's description, from their perks' own words (the Pilot points, the camera, the longer photo range) and whether they give jobs. */
function hirePerkLine(key: string): string {
  const id = world ? charactersOf(world).get(key) : undefined, def = id ? CHARACTERS[id] : undefined
  if (!id || !def) return ''
  const perks = def.perks[Math.min(def.perks.length, Math.max(1, stateFor(charStates, id).level)) - 1] ?? []
  return [...perks.map((x) => perkWords([x])), ...(CHARACTER_WORDS[id]?.jobs ? [characterText('perkJobs')] : [])].filter(Boolean).join(', ')
}
/** Q660: a hire who is a character: their title, level and jobs (the Crew tab's row); nothing for anybody else. */
function hireCharacter(h: Hire): { character?: { title: string; level: number; done: number; next?: number } } {
  const id = world ? characterOfHire(charactersOf(world), h) : undefined, def = id ? CHARACTERS[id] : undefined, title = id && world ? characterNames(charactersOf(world)).get(hireKey(h))?.title : undefined
  if (!id || !def || title === undefined) return {}
  const st = stateFor(charStates, id), next = nextAt(def, st.done)
  return { character: { title, level: st.level, done: st.done, ...(next !== undefined ? { next } : {}) } }
}
/** Q657 S3 (Q406): the villagers of the docked village the Inn offers now (src/sim/hiring.ts). */
/** Q769 / Q770: the lighthouse builder and the retired keeper are never on the Inn's list (each has his own job: the Mayor's row). */
const builderNotForHire = (): ReadonlySet<string> => { const b = world ? builderOf(world) : undefined, o = world ? operatorOf(world) : undefined; return new Set([...(b ? [b.key] : []), ...(o ? [o.key] : [])]) }
const hireOffersNow = (): HireCandidate[] => (world && dock.slot >= 0 && !sim.dinghy ? hireCandidates(world.seed, dock.vi, rosterPeople[dock.vi] ?? NO_PEOPLE, purse.hires, undefined, fullCastOf(world), characterNames(charactersOf(world)), builderNotForHire()) : [])
/** Q662: the straight-line distance (m) between the centres of villages `a` and `b`. */
const villageDist = (a: number, b: number): number => { const va = world?.villages[a]?.village, vb = world?.villages[b]?.village; return va && vb ? Math.hypot(va.cx - vb.cx, va.cz - vb.cz) : NaN }
/** Q662: this village trades (its lost home AND a built dock; the ship lies at a real dock then). */
const tradesHere = (): boolean => !!world && canTradeAt(tradesAt(strandedList, world.seed, dock.vi, { home: homeList }), world.villages[dock.vi]?.village.docks.length ?? 0)
const saleHere = (): ReturnType<typeof saleQuote> => saleQuote(cargo, dock.vi, (from) => villageDist(from, dock.vi), crewNow().trader)
/** Q662: the Store's numbers for the village list (the Store row (Q720: on the top, beside the Inn) and screen): undefined in the shout form and the dinghy (the caller leaves it out). */
function tradeInfoNow(w: NonNullable<typeof world>['villages'][number], p: ReturnType<typeof villageProgress>, trading: boolean): VillageInfo['trade'] {
  if (dock.slot < 0 || sim.dinghy) return undefined
  const sale = saleHere(), back = backQuote(cargo, dock.vi), open = canTradeAt(trading, w.village.docks.length)
  return { open, missing: strandedList.length ? Math.max(0, p.lost - p.home) : 0, buy: buyQuote(purse.coins, roomFor('goods', holdNow(), playerVessel, cargoExtra()), undefined, buyQtyNow()), buyMax: buyMaxNow(), coins: purse.coins, sale: { n: sale.lines.reduce((a, l) => a + l.n, 0), gross: sale.capital + sale.profit, profit: sale.profit, pct: sale.capital > 0 ? Math.round(sale.profit / sale.capital * 100) : 0, say: saysOf('trader') }, back, aboard: goodsCount(cargo), used: holdUsed(holdNow(), playerVessel), cap: holdCap(playerVessel, cargoExtra()), editing: visitScreen === 'store' }
}
/** Q662: Buy supplies, held to the end: fills the free hold with Supplies at the price each (as many as fit and the purse pays). The purse is saved BEFORE the cargo: a crash between loses the goods, it can never give them twice. */
function buySupplies(): void {
  if (!world || dock.slot < 0 || sim.dinghy || !tradesHere()) { uiPlay('back'); return }
  const q = buyQuote(purse.coins, roomFor('goods', holdNow(), playerVessel, cargoExtra()), undefined, buyQtyNow())
  if (q.n <= 0) { uiPlay('back'); return } // (the row is greyed with its reason; a stray call does nothing)
  purse = spend(purse, 'goods', q.cost, dock.vi).purse; savePurseNow()
  cargo = addLot(cargo, 'supplies', dock.vi, q.n, q.cost); saveCargoNow()
  buyQty = { n: 0, max: -1 } // (reset to the new most at the next look)
  notify(tradeText('bought', { n: q.n }), 2.5)
  uiPlay('select'); rumblePulse(0.2, 0.3, 90)
}
/** Q662: Sell supplies / Sell back, held to the end. `back`: what was bought HERE, returned at what was paid (no profit, no cuts); else everything bought elsewhere, the price back plus the profit, the crew's cuts taking from the PROFIT only. The cargo is saved BEFORE the purse: a crash between loses the pay, it can never pay twice. */
function sellSupplies(back: boolean): void {
  if (!world || dock.slot < 0 || sim.dinghy || !tradesHere()) { uiPlay('back'); return }
  const sale = saleHere(), bq = backQuote(cargo, dock.vi), capital = back ? bq.capital : sale.capital, profit = back ? 0 : sale.profit
  if (back ? bq.n <= 0 : sale.lines.length === 0) { uiPlay('back'); return }
  cargo = back ? afterBack(cargo, dock.vi) : afterSale(cargo, dock.vi); saveCargoNow()
  const r = sellTrade(purse, capital, profit, dock.vi, back ? [] : incomeFxNow().cuts.map((cut) => ({ cut })))
  purse = r.purse; savePurseNow()
  const kept = capital + r.kept
  notify(r.payouts.some((x) => x.amount > 0) ? moneyText('earnedShared', { kept, gross: r.gross }) : moneyText('earned', { kept }), 2.5)
  uiPlay('select'); rumblePulse(0.2, 0.3, 90)
}
/** Q657 S3: the Inn's hire screen, row `k` held to the end: that villager joins at the lowest free Mate spot for the cut they were shown (haggled by the crew's best Trader), leaves the village's agents (keys stay, the others carry on) and is saved at once. */
function hireHere(k: number): void {
  const c = hireOffersNow()[k]
  if (!c || !world) return
  if (!tradesAt(strandedList, world.seed, dock.vi, { home: homeList })) return // (Pavel 2026-11-24: hiring only unlocks once the village's lost are back home = the village is restored, the trading rule: a world without camps is whole from the start; the rows are greyed, this guards any other route)
  const before = agentPeople[dock.vi] ?? [], ai = before.findIndex((p) => p.key === c.key), hires = addHire(purse.hires, c, mateSpots(playerVessel), mates, hireCut(c.skills, crewNow().trader))
  if (hires.length === purse.hires.length) { uiPlay('back'); return } // (no free spot: the row was greyed; nobody is pushed out)
  purse = { ...purse, hires }; savePurseNow()
  const sv = agents.villages[dock.vi]
  if (sv && ai >= 0 && sv.agents.length === before.length) sv.agents.splice(ai, 1) // (the others keep their walks)
  refreshAgentPeople()
  saveAgentsNow()
  notify(skillsText('hired', { name: c.name }), 4)
  uiPlay('select'); rumblePulse(0.2, 0.3, 90)
}
/** Q657 S3: these hired hands go home (let go in the Logbook, no working spot on the new ship, a lost fight): they leave the crew and the village has them again (its agents settle afresh, the garden kept); one toast says where. `say` = false: silently (a load). */
/** Writes the villagers' agents now (after a hire's splice or a let-go: the list must match the roster on disk too, a crash before the periodic save must not leave one agent fewer than people). */
const saveAgentsNow = (): void => { if (persistent && world) saveAgents(world.seed, encodeAgents(agents, agentsKey)) }
function sendHiresHome(gone: readonly Hire[], say = true): void {
  if (!gone.length) return
  const keys = new Set(gone.map(hireKey))
  purse = { ...purse, hires: purse.hires.filter((h) => !keys.has(hireKey(h))) }; savePurseNow()
  refreshAgentPeople()
  for (const vi of new Set(gone.map((h) => h.vi))) { const sv = agents.villages[vi]; if (sv) sv.agents = [] } // (a different roster length: stepVillage settles the village afresh, its garden kept)
  saveAgentsNow()
  if (say) notify(gone.length === 1 ? vesselText('letGo', { village: world?.villages[gone[0]!.vi]?.name }) : vesselText('letGoMany', { n: gone.length }), 4)
}
function updateStranded(interact: boolean): void {
  updateCamps()
  boardHint = undefined
  boardFull = false
  landHint = undefined
  if (!strandedList.length) return
  if (vesselCls().seats === 0) { // Q374: the dinghy takes nobody aboard (no offer, no rescue): near a camp it says why, now and then
    dinghyNoteT = Math.max(0, dinghyNoteT - 1 / 60)
    if (dinghyNoteT <= 0 && stepBoarding(undefined, false, sim, 1 / 60, rescued, campList).hint) { notify(vesselText('tooSmallBoard'), 3); dinghyNoteT = 12 }
    return
  }
  const r = stepBoarding(boarding, interact, sim, 1 / 60, rescued, campList, rescued.length + roomFor('traveller', holdNow(), playerVessel, cargoExtra()))
  boarding = r.state
  boardHint = r.hint
  boardFull = !!r.full
  if (r.full) boardWhy = noRoomWhy(holdNow())
  for (const e of r.events) {
    if (e.type === 'started') { // Q347: the camera close on the camp and the ship, the traveller's line
      const st = campList.find((c) => c.id === e.id) ?? strandedList[e.id]
      if (st && world) startVig('board', { length: TUNING.stranded.boardSeconds + 1.8, focus: { x: (st.x + sim.x) / 2, z: (st.z + sim.z) / 2 }, distance: 18, pitch: 0.3, swing: 1.35, lines: [] }) // (Q542, Pavel 2026-11-21: no spoken lines in scenes; people talk in conversations)
    } else if (e.type === 'finished') {
      rescued.push(e.id)
      rescuedSet.add(e.id)
      campFadeAt.set(e.id, simTime + TUNING.stranded.campFade)
      if (scatter.strays.some((x) => x.id === e.id)) { scatter = { ...scatter, strays: scatter.strays.filter((x) => x.id !== e.id) }; applyRescue({ aboard: rescued, home: homeList }) } // (Q395: found again)
      saveRescueNow()
      { const st = strandedList[e.id]; if (st) addEvent({ kind: 'boarded', v: st.home }) } // (Q354)
      notify(rescued.length + homeList.length >= strandedList.length ? vesselText('allAboard') : holdNow().travellers > vesselCls().seats ? vesselText('rescuedHold') : vesselText('rescued', { n: rescued.length }), 3.5) // (Q608: past the seats they ride in the hold)
      rumblePulse(0.3, 0.5, 120)
    } else if (e.type === 'cancelled') { notify(toastText('tooFastBehind'), 2.5); if (vig?.kind === 'board') endVig() }
  }
  if (!world) return
  const vi = landing ? landing.vi : homecomingVillage()
  if (vi < 0) { landing = undefined; return }
  const l = stepLanding(landing, interact && !boarding && !boardHint, sim, 1 / 60, rescued, strandedList, vi, nearestDock(world.villages[vi]!.village, sim.x, sim.z))
  landing = l.state ? { ...l.state, vi } : undefined
  landHint = l.hint
  for (const e of l.events) {
    if (e.type === 'started') { // Q347: the camera on the pier, the mayor's welcome, then the village cheers
      const v = world.villages[vi]!, d = nearestDock(v.village, sim.x, sim.z), name = v.name
      startVig('home', { length: TUNING.rescue.landSeconds + 2.8, focus: { x: d.x, z: d.z }, away: { x: v.village.cx, z: v.village.cz }, distance: 34, pitch: 0.16, vi, lines: [{ at: TUNING.rescue.landSeconds + 0.3, text: sceneText('homeCheer', { village: name }) }] }) // (Q542: the mayor's line is gone: conversations carry it)
    } else if (e.type === 'finished') {
      const { p, paid } = arriveHome(e.id, vi), name = world.villages[vi]!.name
      notify(`${p.restored ? eventToastText('restored', { village: name }) : eventToastText('home', { village: name, n: p.home, of: p.lost })}  ${paid.text}`, 4)
      rumblePulse(0.3, 0.5, 120)
    } else if (e.type === 'cancelled') { notify(toastText('tooFastAboard'), 2.5); if (vig?.kind === 'home') endVig() }
  }
}
/** A traveller of village `vi` is home (the walk ashore when sailing past, or Q549's message at a dock): the lists, the News, the village's reward, the villagers coming out and the fireworks. */
function arriveHome(id: number, vi: number, fx = incomeFxNow()): { p: ReturnType<typeof villageProgress>; paid: ReturnType<typeof earnCoins> } {
  rescued = rescued.filter((x) => x !== id)
  homeList.push(id)
  applyRescue({ aboard: rescued, home: homeList })
  saveRescueNow()
  const p = villageProgress(world!.seed, vi, { home: homeList })
  addEvent({ kind: 'home', v: vi, n: p.home, of: p.lost }) // (Q354)
  if (p.restored) addEvent({ kind: 'restored', v: vi })
  const paid = earnCoins('bounty', TUNING.money.bounty, vi, fx) // (Q405: the village's reward)
  { const v = world!.villages[vi]!.village, sv = agents.villages[vi] // Q347: villagers come out to meet them, fireworks over the village (a big show when everyone is home: trading resumes)
    if (sv) callOut(sv, { v, people: agentPeople[vi] ?? [] }, 'pierEnd', 4, 25)
    fireworksAt(vi, p.restored) }
  return { p, paid }
}
/** Q549 (Pavel 2026-11-21): docked at village `vi`, its people aboard are home at once: no walk ashore, no mayor's reward; one MESSAGE pops up FIRST (before the welcome and any other conversation) with who is back, the coins and whether the village is whole. `owed` (Q621, Pavel 2026-11-23: "only when you dock at their village"): a REAL docking (openVisit: the 'docked' arrival, fast travel's resumeAtVillage) also pays the people of this village who got home on their own (`payOwedAt`, its message AFTER the delivery's); the shout form at a dockless village, the Inn's pick-up row and the wake-up after a lost fight are not dockings and pay nothing: it waits for the next one. */
function homeAtDock(vi: number, first = false, owed = false): void {
  const w = world?.villages[vi]
  if (!w) return
  if (owed) payOwedAt(vi, first) // (Q621: first, so the delivery's message below comes before it)
  if (vesselCls().seats === 0) return
  const ids = aboardFor(strandedList, rescued, vi).map((st) => st.id)
  if (!ids.length) return
  const names = ids.map(travellerName)
  let coins = 0, restored = false
  const fx = incomeFxNow() // (Q657 S2: once, before the batch: each arrival drops a Mate from the crew, and the cuts and the Trader bonus must not depend on the order)
  for (const id of ids) { const r = arriveHome(id, vi, fx); coins += r.paid.kept; restored ||= r.p.restored }
  const msg = homeMessageTalk(vi, w.name, names, moneyText('coinsNote', { n: coins }), restored)
  messageFirst(msg, first)
  rumblePulse(0.3, 0.5, 120)
}
/** Q621 (Pavel 2026-11-23): docking at village `vi`: each rescued person of the village who got home on their own since the last time is paid for now, the same bounty a delivery pays (a ledger entry like it), once; one message says who and how many coins. */
function payOwedAt(vi: number, first: boolean): void {
  const w = world?.villages[vi]
  if (!w) return
  const paid = payOwed(purse, owedList, strandedList, vi, { grossMul: incomeFxNow().grossMul, mates: incomeFxNow().cuts.map((cut) => ({ cut })) })
  if (!paid.ids.length) return
  purse = paid.purse; savePurseNow()
  owedList = paid.owed
  saveRescueNow()
  messageFirst(ownHomeMessageTalk(vi, w.name, paid.ids.map(travellerName), moneyText('coinsNote', { n: paid.kept })), first)
  rumblePulse(0.2, 0.4, 100)
}
/** The found villages, for the dock offer (Q302). */
const foundVillages = (): { vi: number; found: boolean; village: Village }[] => (world ? world.villages.map((w, vi) => ({ vi, found: discovery.found.includes(vi), village: w.village })) : [])
/** Q238 slice 2: the houseboat villages the ship may dock at, as dock-offer places (found = the fog cell of its middle is explored, as the maps' marks (`exploredMarinas`); place id MARINA_VI + index). */
const foundMarinas = (): { vi: number; found: boolean; village: Pick<Village, 'harbor' | 'docks'> }[] => {
  if (!world || TERRAIN_DUNES()) return []
  return getMarinas(SEED).filter((m) => explored.bits[cellIndex(explored, m.cx, m.cz)] === 1).map((m) => ({ vi: marinaVi(m.index), found: true, village: marinaDockSource(m) }))
}
/** Every place a dock can be offered at: the found villages and the found houseboat villages. */
const dockPlaces = (): { vi: number; found: boolean; village: Pick<Village, 'harbor' | 'docks'> }[] => [...foundVillages(), ...foundMarinas()]
/** Metres from village `from` to houseboat village `m` (the trade price grows with it; a village the world lacks: 0). */
const marinaFromVillage = (m: Marina, from: number): number => { const v = world?.villages[from]?.village; return v ? Math.hypot(v.cx - m.cx, v.cz - m.cz) : 0 }
/** What the houseboat village's menu says (Q238 slice 2, src/sim/marinaVisit.ts): the keeper buys the supplies aboard, the news is how the villages found are doing. */
function marinaInfoNow(): VillageInfo | undefined {
  const m = world ? marinaAtVi(SEED, dock.vi) : undefined
  if (!world || !m) return undefined
  const news = marinaNewsLines(discovery.found.filter((vi) => world!.villages[vi]).map((vi) => { const p = villageProgress(world!.seed, vi, { home: homeList }); return { name: world!.villages[vi]!.name, lost: p.lost, home: p.home } }))
  return { marina: { sleepOk: canSleep(dayTime), sale: { ...marinaSaleInfo(marinaSale(cargo, (from) => marinaFromVillage(m, from), crewNow().trader)), say: saysOf('trader') }, news, supplies: goodsCount(cargo) }, name: m.name, slot: dock.slot, slots: 1, people: 0, lost: 0, home: 0, trading: false, aboardHere: 0 }
}
/** Q238 slice 2: Sell supplies at a houseboat village, held to the end: the keeper buys every unit aboard (the ledger line has v = the place id). The cargo is saved BEFORE the purse: a crash between loses the pay, it can never pay twice. */
function sellAtMarinaNow(): void {
  const m = world ? marinaAtVi(SEED, dock.vi) : undefined
  const r = m && dock.slot >= 0 && !sim.dinghy ? sellAtMarina(purse, cargo, (from) => marinaFromVillage(m, from), crewNow().trader, incomeFxNow().cuts.map((cut) => ({ cut })), dock.vi) : undefined
  if (!r) { uiPlay('back'); return }
  cargo = r.cargo; saveCargoNow()
  purse = r.purse; savePurseNow()
  notify(r.payouts.some((x) => x.amount > 0) ? moneyText('earnedShared', { kept: r.kept, gross: r.gross }) : moneyText('earned', { kept: r.kept }), 2.5)
  uiPlay('select'); rumblePulse(0.2, 0.3, 90)
}
/** What the village menu says about the village the ship lies at (a houseboat village: its own flat menu). */
function villageInfoNow(): VillageInfo | undefined {
  const i = villageInfoBase(), r = i && !i.marina && !i.shout ? raceInfoNow(dock.vi) : undefined // (Q239: the Mayor's race rows: a real dock only)
  const p = i && !i.marina && !i.shout ? photoInfoNow(dock.vi) : undefined // (Q342: and the Mayor's photo request, with the camera)
  const t = i && !i.marina && !i.shout ? trophyInfoNow() : undefined // (Q802: and the trophies waiting to be shown, at any Mayor)
  const b = i && !i.marina && !i.shout ? bountyInfo(namedBook, TUNING.named.bounty) : undefined // (Q771: and the bounty on the named pirate ships sunk, at any Mayor)
  return i && (r || p || t || b) ? { ...i, ...(r ? { race: r } : {}), ...(p ? { photo: p } : {}), ...(t ? { trophy: t } : {}), ...(b ? { bounty: b } : {}) } : i
}
function villageInfoBase(): VillageInfo | undefined {
  if (marinaOfVi(dock.vi) !== undefined) return marinaInfoNow()
  const w = world?.villages[dock.vi]
  if (!world || !w) return undefined
  const p = villageProgress(world.seed, dock.vi, { home: homeList })
  return { sleep: dock.slot >= 0 ? { ok: canSleep(dayTime) } : undefined, hull: hasHull(playerVessel) ? { now: playerHull, max: hullMax(playerVessel), coins: purse.coins, per: repairPointNow(), say: saysOf('engineer'), ...(dock.vi === 0 ? { free: true } : {}) } : undefined, name: w.name, slot: dock.slot, slots: w.village.docks.length, people: agentPeople[dock.vi]?.length ?? 0, lost: p.lost, home: p.home, trading: tradesAt(strandedList.length ? strandedList : [], world.seed, dock.vi, { home: homeList }), aboardHere: aboardFor(strandedList, rescued, dock.vi).length, pickUp: dock.slot >= 0 ? { n: waitingAt(scatter, dock.vi).travellers.length, room: roomFor('traveller', holdNow(), playerVessel, cargoExtra()) } : undefined, timber: { aboard: dockProg.timber, asked: dockProg.tasks.includes(dock.vi) }, ...(sim.dinghy ? { dinghy: true as const } : {}), ...(dock.slot < 0 ? { shout: true } : { moreDocks: !dockProg.perfect && w.village.docks.length < w.village.dockMax, logo: { icon: LOGO_ICONS[playerLogo.icon]!.id, colour: LOGO_COLOURS[playerLogo.colour]!.id, editing: visitScreen === 'logo' }, ships: { current: playerVessel, offers: shipOffers(playerVessel, holdNow(), undefined, cargoExtraOn, { fleet: playerFleet, coins: purse.coins }).map((o) => { const gone = hiresAfterSwitch(purse.hires, mateSpots(o.id)).letGo; return gone.length ? { ...o, goHome: gone.map(hireNameOf) } : o }), coins: purse.coins, travellers: holdNow().travellers, used: holdUsed(holdNow(), playerVessel), cap: holdCap(playerVessel, cargoExtra()), editing: visitScreen === 'ships' }, ...(sim.dinghy ? {} : { ...(world && haroldOf(world)?.vi === dock.vi ? { harold: { stage: haroldStoreStage() } } : {}), ...(builderOfferNow() ? { builder: builderOfferNow()! } : {}), ...(operatorOfferNow() ? { operator: operatorOfferNow()! } : {}), trade: tradeInfoNow(w, p, tradesAt(strandedList.length ? strandedList : [], world.seed, dock.vi, { home: homeList })), hire: { offers: hireOffersNow().map((c) => ({ name: c.name, ...(c.title !== undefined ? { title: c.title, perk: hirePerkLine(c.key) } : {}), traits: c.traits.map((t) => TRAIT_NAMES[t.id]), skills: c.skills, cut: hireCut(c.skills, crewNow().trader), raw: cutOf(c.skills), raise: crewDelta(crewMemoNow().people, crewMemoNow().sources, c.skills) })), free: freeSpots(mateSpots(playerVessel), mates, purse.hires), missing: strandedList.length ? Math.max(0, p.lost - p.home) : 0, editing: visitScreen === 'hire' } }) }) }
}
/** Q505: takes ship `to` at this dock. Q783 (Pavel 2026-11-29: "ships cost money"): one not owned yet is BOUGHT (TUNING.money.shipPrice, a "A ship bought" ledger line) and stays the player's; one owned is free and comes back with the hull it was parked with (a new one is whole); the ship left behind is parked with its hull. It carries the sail logo; hired hands without a working spot on it are let go and head home. Refused (nothing happens) when it is the one sailed, what is aboard does not fit, or the purse cannot pay (the row is greyed then). */
function switchShip(to: TierVessel): void {
  if (dock.phase !== 'docked' || dock.slot < 0 || switchBlock(playerVessel, to, holdNow(), cargoExtraOn(to), { fleet: playerFleet, coins: purse.coins })) return
  if (!owns(playerFleet, to)) { purse = spend(purse, 'ship', shipPrice(to), dock.vi).purse; savePurseNow() }
  const sw = fleetSwitch(playerFleet, playerVessel, playerHull, to, hullMax(to))
  playerFleet = sw.fleet
  playerVessel = to // (the hired hands without a working spot on it are let go and head home, in applyVessel)
  applyVessel()
  playerHull = sw.hull
  if (dockCam) dockCam.distance = vesselCamDistance() // (the camera free sailing returns to after the undocking: the NEW ship's pole, as a reload would give)
  saveVesselNow(); saveRunNow()
}
/** Q380: left / right (or a tap on a row's arrows) on a value row of the village menu: the logo's Emblem / Colour step back or on. */
function adjustDockRow(id: VillageRowId, dir: -1 | 1): void {
  if (id === 'buyGoods') { const m = buyMaxNow(); buyQty = { n: stepBuyQty(buyQtyNow(), m, dir), max: m }; uiPlay('move'); return } // (Q669: the Store's quantity)
  if (id === 'logoIcon' || id === 'logoColour') { playerLogo = cycleLogo(playerLogo, id === 'logoIcon' ? 'icon' : 'colour', dir, villageLogoList); playerLogoView?.set(playerLogo); if (persistent && world) savePlayerLogo(world.seed, playerLogo); uiPlay('move') }
}
/** Q583 / Q584 / Q591: one tick of a menu on the shared core (the village list, the train menu; since slice 7 also the Logbook and the main menu) with the player's input: the D-pad / arrow keys / the wheel step the focus, Cross / Enter / Space chooses (held on a hold row,
 *  as it goes down on a press row); desktop: hover focuses an enabled row, a mouse press that STARTS on a row focuses it and holding it there fills it (a camera drag that slides over a row does not); touch: a finger that goes down on a row focuses and holds it while it stays there.
 *  The pointer goes through src/sim/menuPointer.ts, the step through src/sim/menuList.ts. `rects` = where the rows are drawn (or `opt.at` picks them). Plays the focus sound and sets the cursor. */
function runMenu(list: MenuListState, spec: MenuSpec, rects: { rows: readonly Rect[]; /** Q627: the scroll markers' cells (only while the list scrolls). */ marks?: { up: Rect; down: Rect }; /** Q670: the desktop panel's shrink (villageListRects), times the scale for the arrows' inset as drawn. */ fit?: number }, m: { move: -1 | 0 | 1; hold?: boolean; adjust?: -1 | 0 | 1; /** Circle / Esc / Backspace (a `circle: 'back'` menu answers 'back'; an armed press-twice row is taken back). */ back?: boolean }, opt: { /** The row on screen under (x, y), -1 none (default: the one of `rects.rows`). */ at?: (x: number, y: number) => number; /** Default: the hub lists' `listPointer` (Q591 slice 7: the Logbook has its own). */ pointer?: PointerState } = {}): MenuResult {
  const touchOn = touchWidgets(), held = touchOn ? touchOut.menuHold : undefined
  const at = opt.at ?? ((x: number, y: number) => villageListAt(rects, Math.min(windowOf(list, spec).count, rects.rows.length), x, y)) // (the rows ON SCREEN: a hidden row has no place, a long list shows a window)
  const o = pointerStep(opt.pointer ?? listPointer, touchOn ? { touch: true, down: !!held, over: held ? at(held.x, held.y) : -1 } : { touch: false, down: mouseIsDown(0), pressed: mouseWasPressed(0), moved: mouseMoved(), over: at(mousePosScreen.x, mousePosScreen.y) })
  if (o.swallow) mouseSwallow = true // (the click is on a row: the camera must not orbit)
  if (o.pointerRow !== undefined && o.pointerRow >= 0) setPointerHold(true) // (Q680: the hold is the pointer's: the drawers fill the row's border)
  const rows = shownRows(spec), w = windowOf(list, spec), first = w.first // (the rows as stepMenu sees them, and the window clamped as it will be: Q592's dev view may add rows)
  const sm = scrollMarks(list, spec), inRect = (r: Rect | undefined, x: number, y: number): boolean => !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y < r.y + r.h
  let scroll: -1 | 1 | undefined // (Q627, Pavel 2026-11-23: a tap / click on a marker scrolls ONE PAGE; only the shown markers, only the direction with more rows)
  if (sm && rects.marks) {
    const hit = (x: number, y: number): -1 | 1 | undefined => (sm.up && inRect(rects.marks!.up, x, y) ? -1 : sm.down && inRect(rects.marks!.down, x, y) ? 1 : undefined)
    if (touchOn) { if (touchOut.menuTap) scroll = hit(touchOut.menuTap.x, touchOut.menuTap.y) }
    else { const h = hit(mousePosScreen.x, mousePosScreen.y); if (h !== undefined && mouseWasPressed(0)) { scroll = h; mouseSwallow = true } }
  }
  if (!touchOn) cursorWant = o.over >= 0 && rows[listIndex(w, o.over)]?.enabled ? 'pointer' : sm && rects.marks && (sm.up && inRect(rects.marks.up, mousePosScreen.x, mousePosScreen.y) || sm.down && inRect(rects.marks.down, mousePosScreen.x, mousePosScreen.y)) ? 'pointer' : ''
  if (o.press !== undefined) { // (Q380 / Q591: a press on a value row's arrow steps it that way at once; elsewhere on the row it steps forward, like Cross)
    const k = listIndex(w, o.press), row = rows[k], slot = rects.rows[o.press], px = touchOn ? held?.x : mousePosScreen.x
    const dir = row?.value && row.enabled && slot && px !== undefined ? adjustAt(slot, px, touchOn ? 0.6 : 0.25, (row as { choose?: string }).choose === 'hold' ? heldValueInset(slot, (touchDom?.layout().scale ?? 1) * (rects.fit ?? 1), touchOn) : 0) : 0
    if (dir !== 0 && row) { const moved = list.focus !== k; list.first = first; list.focus = k; list.focusId = row.id; list.hold = 0; list.latch = true; return { kind: 'adjust', row, dir, moved } } // (latched: the press held on the arrow does not step it again)
  }
  const move = ((!touchOn ? wheelStep() : 0) || m.move) as -1 | 0 | 1
  const r = stepMenuList(list, spec, { move, hold: !!m.hold, adjust: m.adjust, back: m.back, press: o.press, pointerRow: o.pointerRow, hover: o.hover, ...(scroll ? { scroll } : {}) }, 1 / 60)
  if (r.moved && r.kind === 'none') uiPlay('move')
  return r
}
/** Q584: where the train menu's hold list rows and description are (the village list's layout with six row places and no speaker). */
const trainListRectsNow = () => villageListRects(mainCanvasSize.x, mainCanvasSize.y, touchWidgets(), touchDom?.layout().scale ?? 1, false, touchWidgets() && touchDom ? menuSafe(touchDom.layout()) : undefined, touchWidgets() && touchDom ? menuButtons(touchDom.layout()) : [], TRAIN_LIST_ROWS, scrollMarks(trainList, trainSpec(trainRowsNow())))
/** Q591: the village list's screen as a menu now (src/sim/visit.ts `visitSpec`). */
const visitSpecNow = (): ReturnType<typeof visitSpec> => { const i = villageInfoNow(); return i ? visitSpec(visitScreen, i) : { id: 'visit', rows: [], ...VISIT_CHOOSE } }
/** Q471 / Q583: the village list's rows now, as the player sees them (hidden rows dropped: Q591 slice 4, the Ships screen's current tier). */
const visitRowsNow = () => shownRows(visitSpecNow()) as ReturnType<typeof screenChoices>
/** Q591 slice 4: where the village list's rows (on screen) and its description are: the panel has `visitPlaces` row places (Q723 / Q746: 5 on desktop and touch, up to 6). */
const visitRectsNow = (speaker: boolean) => villageListRects(mainCanvasSize.x, mainCanvasSize.y, touchWidgets(), touchDom?.layout().scale ?? 1, speaker, touchWidgets() && touchDom ? menuSafe(touchDom.layout()) : undefined, touchWidgets() && touchDom ? menuButtons(touchDom.layout()) : [], visitPlaces(visitRowsNow().length, touchWidgets()), scrollMarks(visitList, visitSpecNow()), visitCompact(touchWidgets(), visitPlaces(visitRowsNow().length, touchWidgets())))
/** The solid ships round the ship (traders, skiffs, runners, train cars): the autopilot waits for them. */
function dockBlocked(): boolean {
  const run = dock.run, plan = dock.plan
  if (!run || !plan || run.wait > 0) return false
  const leg = plan.legs[run.leg]
  if (!leg) return false
  return yieldBlocked(leg.pose, run.s, leg.length, nearby(npcHash, sim.x, sim.z, 40).filter((c) => c.kind === 'ship'))
}
/** The solid ships within reach of the moor (the U-turn's water): the undocking plan avoids them, and the end pose is not entered while one lies there. */
const shipsNear = (x: number, z: number) => nearby(npcHash, x, z, 60).filter((c) => c.kind === 'ship')
const planUndockingNow = (f: DockFrame) => planUndocking(f, staticColliders, SEED, shipsNear(f.moor.x, f.moor.z))
/** What the game does with the state machine's events (toasts, the camera, the jump watch, the village menu's rows). */
/** Undocking may start jumped along the lane (TUNING.cine.last) only where no ship lies. */
const undockClear = (p: { x: number; z: number; heading: number }): boolean => poseClearOfShips(p, shipsNear(p.x, p.z))
/** Q365, getting in line: the camera from before the line (restored after the undocking) (Q737: no Skip while waiting). */
let queueCam: CamPose | undefined, wasWaiting = false
/** Q639: the hidden lapse of a catch-up (the world runs under a black screen): was it running last frame (the perf monitor ignores those frames), and the black's alpha now (0..1; it fades in over TUNING.trainDock.catchFade s before the lapse and out after the cut). */
let wasLapsing = false, catchBlack = 0
/** Q365: is the dock the player waits for free? No trader berthed in its blocking berths, leaving them or coming in (the ones out at the hold point wait for the player: it holds the dock, see updateTraffic's playerDock; the ones already inside go first). */
function queueFreeNow(): boolean {
  const v = world?.villages[dock.vi]
  if (!world || !v) return false
  const c = berthClaims(traffic, world.routes, dock.vi)
  return !blockingBerths(v.village, dock.slot).some((j) => c.has(j))
}
/** Q365: the time-lapse while in line: extra world ticks this update (queueSpeed x in all, but stopping after queueBudgetMs once one has run; `rush`: at least `min`, then on until queueSkipMs or `done`; Q737: waiting in line never rushes). Returns the world seconds they advanced. Q639: the same loop runs the hidden lapse of a catch-up with a busy train (`rush` always, `min` 0, `done` = the train is free). */
function lapseTicks(rush: boolean, done: () => boolean, min: number): number {
  const D = TUNING.dock, t0 = performance.now(), max = rush ? 60 * 60 : min
  let n = 0, secs = 0
  while (n < max) {
    const ms = performance.now() - t0
    if (n > 0 && (rush ? n >= min && ms > D.queueSkipMs : ms > D.queueBudgetMs)) break
    if (rush && n >= min && done()) break
    const dt = worldDt(freeze, 1 / 60)
    secs += dt
    worldTick(dt)
    n++
  }
  return secs
}
/** Q639: the ship rides along with the train while its catch-up runs the world ahead (every lapse tick, so the world sees a boat moving at the train's speed, not a jump): at the chase's end place beside the car. */
function carryCatchShip(): void {
  const c = trainDock.catch, t = trainsState?.trains[trainDock.train]
  if (!c || !t) return
  const p = toWorld(carFrame(t, trainDock.car), c.chase.to)
  sim.x = p.x; sim.z = p.z; sim.heading = p.heading
}
/** Q639: is the offered train busy and worth catching up with (a hold of Interact does it)? Not under the debug time freeze. */
const catchNow = (): boolean => interactNow?.kind === 'train' && canCatch(trainOfferNow) && !freeze.frozen
/** Q639: the catch-up's hidden lapse: ticks the world, the ship carried each one, until the scene is free (or its cap, `trainCatchLapseDone`); returns the world seconds run. */
function catchLapseTicks(): number {
  let ticks = 0
  return lapseTicks(true, () => { carryCatchShip(); return trainCatchLapseDone(trainDock, trainsState!, ticks++ / 60) }, 0)
}
const queueTicks = (): number => lapseTicks(false, queueFreeNow, Math.max(0, Math.round(TUNING.dock.queueSpeed) - 1))
/** One extra world tick of `dt` s beyond the frame's own (Q365's time-lapse in line, Q400's night of sleep): the clock and the dust weather (free sailing), the traders, skiffs and pirates, the villagers and animals, the trains, the ghost, the jump watch, the regrowth. The player's ship is not stepped (it waits in line or lies docked). */
/** Q439: one tick of the dust storms: born upwind, carried by the wind, grown and died (src/sim/storms.ts); `dt` 0 = time frozen. Also during sleep and the dock time-lapse (worldTick). */
function stepDustStorms(dt: number, live = true): void {
  if (findsPending && world) { finds = sceneFinds(world.seed, findsPending, { x: sim.x, z: sim.z, heading: sim.heading }); findsPending = undefined; refreshFinds() }
  if (!stormsOn || !world) { stormHere = 0; stormNear = 0; setStormLight(0); return }
  if (stormsPending) { storms = sceneStorms(world.seed, stormsPending, sim, windNow(), stormsPendingTier); stormsPending = undefined }
  if (dt > 0) { const ev = stepStorms(storms, { wind: windNow(), player: sim, spawn: !SCENE && !openingRun && !endingRun /* (Q820: no new storm is born round the parked ship while the ending's flight shows far places; the storm of the story is dead by then) */ }, dt); if (ev.died) onStormDied(ev.died) }
  if (dt > 0) stepFuryLightning(dt, live)
  const eye = stormEye()
  stormHere = stormStrengthAt(storms, eye.x, eye.z)
  if (openingRun) stormHere = Math.max(stormHere, openingDarkness(openingRun.o)) // (Q826: the opening's wall never reaches the camera, so its dark brown light, fog and lit lanterns are scripted)
  if (!live) { stormNear = 0; stormNearT = 0 } // (Q589: no drums in a sleep or a dock / train time-lapse: a storm sweeps through the minute in a fraction of a second there)
  else if ((stormNearT -= dt) <= 0) { stormNearT = 0.25; stormNear = stormApproach(stormArrival(storms, eye.x, eye.z, TUNING.stormLook.drumLead)) } // (Q589: how near a moving storm on its way is, for the drums; four times a game second at normal speed, the look-ahead walks the storms' paths)
  setStormLight(stormHere) // Q558 S1: the storm's own light and fog (src/sim/stormLook.ts), on top of the dust
}
/** Q558 S5: may a Fury lift or strike the player's ship now? The stormwind's exclusions (docked, in line, in a vignette, building a dock, in a fight, on a train, in a race, the debug time-freeze) and every scene, menu, map and blackout. */
const furyOk = (): boolean => !!world && stormsOn && !blackout && !outScene && !titleUp && !pause.paused && !pause.map && !questsOpen && !shipKin() && !vig && !tour && !buildScene() && !boarding && !landing && !anyCine() && !anyMenu() && !fight && !race && !freeze.frozen && !glass.on && !glassFly
  && (dock.phase === 'idle' || dock.phase === 'prompt' || dock.phase === 'holding') && (trainDock.phase === 'idle' || trainDock.phase === 'prompt' || trainDock.phase === 'holding')
/** Q558 S5: the lightning of a Fury (src/sim/lightning.ts): a ring and its crackle when a strike is scheduled, the bolt, thunder and flash when it falls; a bolt over the ship's ring costs 1 hull (never below 1). `live` = the world is really being watched: false in the sleep and the dock / train time-lapses (worldTick), where the schedule still runs but nothing is heard, drawn or flashed, and nothing can hit the ship (furyOk is false there anyway). */
function stepFuryLightning(dt: number, live: boolean): void {
  const ev = stepLightning(lightning, storms, dt, live && furyOk() ? sim : undefined)
  for (const w of ev.warned) if (live) audio.strike('crackle', strikeLevel(Math.hypot(w.x - sim.x, w.z - sim.z)))
  for (const b of ev.struck) {
    const d = Math.hypot(b.x - sim.x, b.z - sim.z)
    if (!live) continue
    audio.strike('thunder', strikeLevel(d))
    bolts.push({ x: b.x, z: b.z, y: heightAt(SEED, b.x, b.z), age: 0, id: b.id })
    if (d < TUNING.fury.seen) { flashK = Math.max(flashK, 1 - d / TUNING.fury.seen); flashT = TUNING.fury.flash }
  }
  if (ev.hit) { if (hasHull(playerVessel) && !devNow().attack) playerHull = stormHull(playerHull, TUNING.fury.strikeHit); rumblePulse(1, 1, 300); saveRunNow() }
}
/** Q558 S5: how hard a Fury shakes a vessel at (x, z), 0..1: its strength there (the NPC ships' extra roll and heave, src/render/traffic.ts; visual only, nothing is damaged). */
let furyShaking: Storm | undefined
const furyShakeAt = (x: number, z: number): number => (furyShaking ? stormStrengthOf(furyShaking, x, z) : 0) // (one closure: nothing allocated per frame)
/** Q558 S5: the drop check for a carry from (x, z), built ONCE per carry: `dropClear` m clear (src/sim/props.ts isClear: rim, rifts, rock and houseboat villages, forests, islands, village pads), clear of the villages' solids, of EVERY prop tile's solids whether loaded or not (an unloaded tile is laid out on the spot and cached: `layoutTile` is deterministic), of NPC ships, pirates and train cars (npcHash), and on the same side of the pirate line as the lift spot (a carry never hops it). Rails are not checked. */
function carryDropCheck(x0: number, z0: number): (x: number, z: number) => boolean {
  if (!world) return () => true
  const w = world, pads = w.pads.map((p) => ({ cx: p.x, cz: p.z, padExtra: p.extra })), T = TUNING.props.tile, cache = new Map<string, PropTile>()
  const tileOf = (tx: number, tz: number): PropTile | undefined => {
    const k = `${tx},${tz}`, live = propStream?.tiles.get(k)
    if (live) return live
    if (!propStream) return undefined
    let t = cache.get(k)
    if (!t) { t = layoutTile(w.seed, tx, tz, propStream.centres); cache.set(k, t) }
    return t
  }
  const hits = (cs: readonly { x: number; z: number; r: number }[], x: number, z: number, r: number): boolean => cs.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r)
  const reg = storms.region
  return dropCheck({
    from: { x: x0, z: z0 },
    clear: (x, z, r) => isClear(x, z, r, pads, w.islands, plainDunes() ? undefined : w.seed),
    solid: (x, z, r) => {
      if (hits(nearby(w.hash, x, z, r + 8), x, z, r) || hits(nearby(npcHash, x, z, r + 8), x, z, r + 8)) return true
      for (let tx = Math.floor((x - r - 8) / T); tx <= Math.floor((x + r + 8) / T); tx++) for (let tz = Math.floor((z - r - 8) / T); tz <= Math.floor((z + r + 8) / T); tz++) { const t = tileOf(tx, tz); if (t && hits(t.colliders, x, z, r)) return true }
      return false
    },
    ...(reg ? { region: (x: number, z: number) => inRegion(reg, x, z) } : {}),
  })
}
/** Q558 S5: a Fury lifts the ship (once per Fury): the hull takes TUNING.fury.hullHit points (never below 1) now, so a save mid-carry is already right; cargo, coins and people are untouched. The drop spot is saved at once. */
function beginCarry(f: Storm): void {
  carry = startCarry(sim.x, sim.z, f.dx, f.dz, lightningRand(lightning), carryDropCheck(sim.x, sim.z))
  f.carried = true
  if (hasHull(playerVessel) && !devNow().attack) playerHull = stormHull(playerHull, TUNING.fury.hullHit)
  rumblePulse(0.6, 1, 500)
  if (persistent && world) { saveStorms(world.seed, storms); saveRunNow() }
}
/** Q558 S5: one tick of the carry (input is off, the ship does not sail): the pose along the path; at the end the ship stands on the drop spot, stopped. */
function stepCarryNow(dt: number): void {
  if (!carry) return
  const done = stepCarry(carry, dt), p = carryPose(carry, carryPoseNow)
  sim.x = p.x; sim.z = p.z; sim.vx = 0; sim.vz = 0; sim.impact = 0 // (the ship is carried, not sailing: no speed for the wake, the trail, the sound, the fish or the traders)
  settleAttitude(sim, SEED, 1 / 60)
  jumpWatch.respawn('player')
  if (done) { sim.vx = 0; sim.vz = 0; carry = undefined; carryPoseNow.lift = carryPoseNow.yaw = carryPoseNow.pitch = carryPoseNow.roll = 0; rumblePulse(0.8, 1, 250); audio.thump({ gain: TUNING.audio.thump, f0: 90, f1: 38, ms: 400 }); jumpWatch.respawn('player') }
}
/** Q439 / Q440: a storm blew itself out: the sand it moved uncovers finds along its path (no time limit on them). */
function onStormDied(s: Storm): void {
  if (!findsOn || !world) return
  const got = uncoverAfterStorm(world.seed, finds, s, (x, z) => marinaNear(world!.seed, x, z, 15)).length // (it notes the storm: one that comes back after a crash uncovers nothing twice)
  saveFindsNow()
  if (persistent && stormsOn) saveStorms(world.seed, storms) // (the dead storm off the save at once, with the finds)
  if (got) refreshFinds()
}
/** Q440: the finds list (untaken scatter + storm finds), its colliders and the view's version. */
function refreshFinds(): void {
  findList = findsOn && world ? allFinds(world.seed, finds) : []
  findCols = findColliders(findList, 0, 0, Infinity)
  relieFinds() // (the lies, the tops, the marks, the version)
}
const saveFindsNow = (): void => { if (persistent && world && findsOn) saveFinds(world.seed, finds) }
/** Q440: Interact at a find: the reward now (saved at once, so a Skip never loses it), then the crew climb down to dig it out / search the wreck. */
function startFind(f: Find): void {
  if (!takeFind(finds, f)) return
  saveFindsNow()
  let t = 0
  const cap = timberCapNow(), storeOk = persistent || UTOPIA // (a test scene never touches the real dock progression)
  if (storeOk) { while (t < f.timber && loadTimber(dockProg, cap)) t++; if (t > 0) saveDockProgressNow() }
  const coins = f.coins > 0 ? earnCoins('find', f.coins).text : ''
  const what = f.kind === 'chest' ? findText('gotChest') : findText(t > 0 ? (f.kind === 'crate' ? 'gotCrate' : 'gotWreck') : f.kind === 'crate' ? 'gotCrateNoTimber' : 'gotWreckNoTimber', { n: f.coins, t })
  const why = t >= f.timber || !storeOk ? '' : holdCap(playerVessel, cargoExtra()) <= 0 ? findText('tooSmallTimber') : findText('holdFull')
  digToast = `${what}${coins ? `  ${coins}` : ''}${why ? `  ${why}` : ''}`
  digRun = newDig(f, shipPoseNow(), aboardCrew())
  startVig(digRun.kind, { length: digRun.length, focus: { x: (f.x + sim.x) / 2, z: (f.z + sim.z) / 2 }, distance: 26, pitch: 0.35, swing: 1.3, lines: [{ at: 0.3, text: findText(digRun.kind === 'dig' ? 'digSay' : 'searchSay') }] })
  if (vig?.kind !== digRun.kind) { endDig(); return } // (no scene could start, e.g. during the dock build: the reward stands)
  uiPlay('select')
}
/** Q440: the dig / search scene is over (or skipped / replaced): the toast, the find gone from the sand. */
function endDig(): void {
  if (!digRun) return
  const id = digRun.find.id
  digRun = undefined
  notify(digToast, 4)
  findView?.clearPose(id)
  refreshFinds()
}
function worldTick(dt: number): void {
  if (!SCENE) { dayTime += dt; advanceSand(dt); stepWeather(weather, dt) }
  updateTraffic(dt)
  stepDustStorms(dt, false) // (worldTick = the lapses: no lightning sound, bolt or flash)
  stepAgents(ghostClock())
  stepAnimalsNow(ghostClock()); stepPetsNow(ghostClock())
  if (trainsState && trainCtx) { trainCtx.viewer = { x: sim.x, z: sim.z }; trainCtx.eye = endingEye(); trainCtx.served = lifeNow()?.served; trainCtx.slowFor = trainSlowFor(); trainCtx.holdTrain = trainHold(); stepTrains(trainsState, trainCtx, dt) }
  updateGhost(dt)
  watchJumps(dt)
  simTime += dt
  tickRegrow(dt)
}
/** Q365: the camera while in line: pulled back above the ship, looking past it at the dock. */
function updateQueueCamera(): void {
  const v = world?.villages[dock.vi], d = v?.village.docks.find((k) => k.slot === dock.slot)
  if (!d) return
  const dx = d.x - sim.x, dz = d.z - sim.z
  const c = blendCam({ yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }, { yaw: Math.atan2(-dx, -dz), pitch: 0.55, distance: Math.min(TUNING.camera.distanceMax, Math.max(30, Math.hypot(dx, dz))) }, 1 / 60)
  cam.yaw = c.yaw; cam.pitch = c.pitch; cam.distance = c.distance
}
/** Q471 / Q472: a visit begins (the docking ended, or the ship hove to for a shout): the village list starts on its top screen; the welcome (docking only), the reward for timber just handed over and the one-off events (travellers brought home; Q546: timber is handed over only from the Mayor's screen) run first, each as a conversation or a scene. */
function openVisit(vi: number, welcome: boolean, events = true): void {
  visitScreen = 'top'; pendingTalks = []; resetVisitList(); buyQty = { n: 0, max: -1 } // (Q669: the Store's quantity starts at the max at every arrival)
  if (welcome) openWelcome(vi)
  if (events && dock.slot >= 0 && marinaOfVi(vi) === undefined) { learnOfTravellers(vi, aboardFor(strandedList, rescued, vi).length > 0 || stepOffAt(strandedList, rescued, rescued.map((id) => rescuedAt.get(id) ?? -1), vi).length > 0); stepOffHere(vi, true); homeAtDock(vi, true, true) } // (Q550: the step-off message, then Q549: its message goes FIRST, before the welcome)
  const w = world?.villages[vi]
  const tr = takeTimberReward(timberReward, vi, simTime)
  if (tr.talk && w) queueTalk(vi, timberRewardTalk(vi, w.name, moneyText('coinsNote', { n: tr.talk.coins })))
  else if (tr.stale) notify(moneyText('earned', { kept: tr.stale.coins }), 3) // (the docking that should have followed the build never came: the coins are said as the old toast)
  timberReward = undefined
}
/** Queues a conversation of the visit; a village with nobody to speak (no people) cannot show one, so its words go out as a toast instead (the coins must not be paid in silence). */
function queueTalk(vi: number, t: Talk): void {
  const n = t.nodes[t.start]!
  if (n.message || speakerViewNow(n.speaker.role, vi)) pendingTalks.push(t)
  else notify(n.lines.join(' '), 5)
}
/** One tick of the visit's script: the conversations waiting go up one after another, once nothing is on screen (Q546: timber is handed over only from the Mayor's screen; Q549: the travellers home are a message, not a landing). */
function stepVisit(): void {
  if (dock.phase !== 'docked' || talk || vig || dockBuild || landing || blackout || pause.paused || pause.map) return
  if (pendingTalks.length) talk = newTalk(pendingTalks.shift()!)
}
/** Q470: the mayor's welcome after the docking scene (two lines the first time at a village, one after): a conversation, then the village menu. */
function openWelcome(vi: number): void {
  if (noWelcome) { noWelcome = false; return }
  const w = world?.villages[vi]
  if (!w || !speakerViewNow('mayor', vi)) return
  const first = SCENE ? true : markVisited(dockProg, vi) // (a test scene never touches the free-sailing progress)
  if (first && persistent) saveDockProgressNow()
  talk = newTalk(welcomeTalk(vi, w.name, first))
}
/** Q545: the buttons the first-sail tips name, on the device the player uses now. */
const sailTipsButtonsNow = (): ReturnType<typeof sailTipsButtons> => { const fam = currentPadFamily(); return touchWidgets() ? sailTipsButtons({ touch: true }) : (devices.last === 'pad' || !!FORCE_PAD) && fam ? sailTipsButtons({ pad: fam }) : sailTipsButtons({}) }
/** One tick of the conversation: the controls in, the typing blips and the portrait's nod out; a finished talk closes (its act, later phases, is handled here). */
function stepTalkNow(inp: { confirm: boolean; skip: boolean; pick?: number }): void {
  if (!talk) return
  if (dock.phase !== 'docked') { dropTalk(); return }
  const r = stepTalk(talk, inp, 1 / 60)
  if (r.typed > 0 && Math.floor((talkBlip + r.typed) / TUNING.talk.blipEvery) > Math.floor(talkBlip / TUNING.talk.blipEvery)) uiPlay('move')
  talkBlip = (talkBlip + r.typed) % (TUNING.talk.blipEvery * 1000)
  if (r.refused) { react(portrait, 'no', performance.now() / 1000); uiPlay('back') }
  const sailNow = r.done?.act === 'sailTips' // (Q545: the tips' reply sets sail)
  if (sailNow) { storyFlags = { ...storyFlags, sailTips: true, skillsTip: true }; saveStoryNow() } // (Q657: the tips' skills line tells where the skills are)
  if (r.done) { if (r.done.act === 'introDone') finishIntro(); react(portrait, 'yes', performance.now() / 1000); uiPlay('select'); talk = pendingTalks.length ? newTalk(pendingTalks.shift()!) : undefined } // (a reward waiting goes up at once: no frame without a conversation between two)
  if (sailNow && !talk) { raceKeep = true; try { onDockEvent({ type: 'row', row: 'undock' }) } finally { raceKeep = false } } // (Q239: the tips a Race row opened still arm that race)
}
let talkBlip = 0
/** A conversation that goes away without its reply (no speaker to show, the dock flow left 'docked'): the intro must not stay pending for the whole session (nothing would ever be saved), so it counts as done. */
function dropTalk(): void { if (talk && introLost(talk.talk.start)) finishIntro(); talk = undefined }
/** Q475: the player chose the intro's reply: the story flag is saved (a reload from here on does not replay it), the home village counts as visited (its welcome is the short one) and the run is saved from now on. */
function finishIntro(): void {
  if (!introPending) return
  introPending = false
  if (SCENE) return
  saveVesselNow()
  if (!SCENE && storyFlags.homeLost === undefined) storyFlags = { ...storyFlags, homeLost: getHomeLost() } // (Q821: the new game's camps keep the home village's people from now on, whatever a later build says)
  if (persistent && world) { saveStory(world.seed, { ...storyFlags, intro: true }); markVisited(dockProg, 0); saveDockProgressNow(); saveRunNow() }
}
function onDockEvent(e: DockEvent): void {
  switch (e.type) {
    case 'planFail': notify(dockText('noPath'), 3); break
    case 'queueStart': queueCam = { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }; releaseAll(touch); break // Q365: in line (the player's own camera is kept for after the undocking)
    case 'queueGiveUp': notify(dockText('lineGiveUp'), 3); if (queueCam) { cam.distance = queueCam.distance; cam.pitch = queueCam.pitch } queueCam = undefined; break
    case 'dockStart': dockCam = queueCam ?? { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }; queueCam = undefined; dockLife = 0; releaseAll(touch)
      camCut = true // (Q436: the scene opens on its first shot)
      if (e.jumped) { jumpWatch.respawn('player'); applyDockPose({ ...e.jumped, vx: 0, vz: 0 }) } // (the scene shows only its last TUNING.cine.last: the ship jumps there under a camera cut, a declared relocation)
      break // (the sticky touch throttle goes to 0: the ship must not drive off at the hand-over)
    case 'docked': raceWant = undefined; rumblePulse(0.2, 0.3, 90); Object.assign(portrait, newPortrait(performance.now() / 1000)); { const quiet = noWelcome; openVisit(e.vi, !quiet); if (quiet) noWelcome = false } break
    case 'refused': react(portrait, reactionFor(e.row, 'refused'), performance.now() / 1000); break // a row that cannot be chosen: she shakes her head
    case 'makeWay': jumpWatch.respawn('player'); break // (Q443: the line is a time-lapse: the boat moves aside several metres a frame, a declared relocation)
    case 'skipped': case 'yieldTimeout': case 'timeUp': jumpWatch.respawn('player'); camCut = true; if (queueCam) { dockCam = queueCam; queueCam = undefined; dockLife = 0 } break // a declared relocation (timeUp: TUNING.cine.max)
    case 'undockStart': undockLock = dock.vi; camCut = true; if (e.jumped) { jumpWatch.respawn('player'); applyDockPose({ ...e.jumped, vx: 0, vz: 0 }) } break // (only the last TUNING.cine.last seconds of the leaving are shown)
    case 'queueForce': if (world?.villages[dock.vi]) clearBerths(traffic, world.routes, dock.vi, blockingBerths(world.villages[dock.vi]!.village, dock.slot), { x: sim.x, z: sim.z }); break // (Pavel, 2026-11-17: the line took too long: the ships at the dock are moved off, the ship docks)
    case 'row':
      if (e.row === 'undock' && !raceKeep) raceWant = undefined // (Q239 review: a plain Sail on never arms a race a Race row once asked for, e.g. when the first-sail tips kept the ship docked)
      react(portrait, reactionFor(e.row, 'row'), performance.now() / 1000)
      if (e.row === 'mayor' || e.row === 'harbour' || e.row === 'inn' || e.row === 'ships' || e.row === 'logo') visitScreen = e.row // Q471: a category of the village list; Q584: the Harbour master's Ships screen (Q505; Q783: bought, then owned); Q591: the sail logo screen (Q366)
      else if (e.row === 'hireCrew') visitScreen = 'hire' // Q657 S3: the Inn's hire screen
      else if (e.row === 'store') { visitScreen = 'store'; buyQty = { n: 0, max: -1 } } // Q662: the Store (Q720: a top-level row)
      else if (e.row === 'haroldAsk') haroldAsk()
      else if (e.row === 'builderAsk') builderRow('ask')
      else if (e.row === 'builderBoard') builderRow('board')
      else if (e.row === 'operatorAsk') operatorRow('ask')
      else if (e.row === 'operatorBoard') operatorRow('board')
      else if (e.row === 'race') raceRow() // Q239: set sail at once, the race armed
      else if (e.row === 'raceAsk') raceAskRow()
      else if (e.row === 'raceReport') raceReportRow()
      else if (e.row === 'photoAsk') photoAskRow()
      else if (e.row === 'photoShow') photoShowRow()
      else if (e.row === 'trophyShow') trophyShowRow()
      else if (e.row === 'bountyShow') bountyShowRow()
      else if (e.row === 'haroldShow') haroldShow()
      else if (e.row === 'haroldEdith') haroldTellEdith()
      else if (e.row === 'haroldShowEdith') haroldShowEdith()
      else if (e.row === 'buyGoods') buySupplies()
      else if (e.row === 'sellGoods') { if (marinaOfVi(dock.vi) !== undefined) sellAtMarinaNow(); else sellSupplies(false) }
      else if (e.row === 'sellBack') sellSupplies(true)
      else if (hireRowIndex(e.row) >= 0) hireHere(hireRowIndex(e.row))
      else if (e.row === 'back') visitScreen = parentScreen(visitScreen) ?? 'top' // (Q583: the list's last row Back on a sub-screen, the only way up since Q591; Q584: from Ships back to the Harbour master)
      else if (e.row === 'logoIcon' || e.row === 'logoColour') adjustDockRow(e.row, 1) // (a value row picked as a row: one step forward, as Cross does; `__spike.dockRow`)
      else if (e.row === 'news' && marinaOfVi(dock.vi) !== undefined) { const m = marinaAtVi(SEED, dock.vi), i = marinaInfoNow(); if (m && i?.marina) queueTalk(dock.vi, marinaNewsTalk(dock.vi, m.name, i.marina.news)) } // Q238 slice 2: the keeper reads out how the villages found are doing
      else if (e.row === 'news') { const w = world?.villages[dock.vi], i = villageInfoNow(); if (w && i) queueTalk(dock.vi, newsTalk(dock.vi, w.name, statusLines({ ...i, logo: undefined, timber: undefined }))) } // Q472: the mayor reads out today's status lines (Q489, Pavel 2026-11-20: not the timber in the player's hold: that is not village news)
      else if (e.row === 'undock' && dock.slot < 0) endShout() // (Q343: Sail on: the ship was only hove to)
      else if (e.row === 'undock' && dock.frame && !SCENE && !storyFlags.sailTips && !introPending && !talk) talk = newTalk(sailTipsTalk(dock.vi, sailTipsButtonsNow(), pointsLeft(playerSkills))) // Q545: the first time the player sets sail, the tips come first; their reply sets sail
      else if (e.row === 'undock' && dock.frame) { onDockEvent(startUndock(dock, planUndockingNow(dock.frame), undockClear)); dockLife = 0 }
      else if (e.row === 'task') timberRow('task')
      else if (e.row === 'handOver') timberRow('deliver') // (Q546: the player says "I've got your lumber right here")
      else if (e.row === 'pickUp') { pickUpHere(dock.vi); homeAtDock(dock.vi) } // (Q549: travellers of THIS village taken aboard here are home at once, with the message)
      else if (e.row === 'sleep') { if (!blackout && canSleep(dayTime)) blackout = { t: 0, done: false, sleep: true } } // Q400: the fade starts; the night passes under the black (sleepNow)
      else if (e.row === 'repair') repairHull(dock.vi === 0) // (Q782: free at the starting village) Q376 slice 2: at any dock, for coins (Pavel 2026-11-20)
      else { const to = tierOfRow(e.row); if (to) switchShip(to) }
      break
    case 'undocked': armWantedRace(); sim.vx = e.vx; sim.vz = e.vz; if (camCut || dockShot('undocking', dockLife) === 0) { camCut = false; ownCut = true } if (dockCam) { cam.distance = dockCam.distance; cam.pitch = dockCam.pitch } dockCam = undefined; fovNow = undefined; break
    default: break
  }
}
/** Q343: opens the shout form of the village menu: the ship heaves to where it is (a dock frame of its own pose, slot -1) and the menu shows the timber job. */
function startShout(vi: number): void {
  const w = world?.villages[vi]
  if (!w) return
  dockCam = { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }; dockLife = 0; releaseAll(touch)
  dockAt(dock, shoutFrame(vi, w.village, sim))
  openVisit(vi, false) // (Q471: the shout form is the village list's top screen with Mayor and Sail on; timber asked for and aboard is handed over first)
  sim.vx = sim.vz = 0
  Object.assign(portrait, newPortrait(performance.now() / 1000))
  rumblePulse(0.15, 0.25, 70)
  // Q347: the camera on the wall, the people come out to the gate and cheer, the mayor calls down; the shout menu shows when the scene ends
  const site = w.village.sites.find((st) => !st.built) ?? w.village.sites[0], sv = agents.villages[vi]
  if (sv) callOut(sv, { v: w.village, people: agentPeople[vi] ?? [] }, 'gate', 5, 20)
  if (site) startVig('shout', { length: 4.2, focus: { x: (site.root.x + site.quay.x) / 2, z: (site.root.z + site.quay.z) / 2 }, away: { x: w.village.cx, z: w.village.cz }, distance: 40, pitch: 0.36, vi, lines: [{ at: 0.2, text: sceneText('shoutCheer', { village: w.name }) }] }) // (Q542: the mayor's line is gone: conversations carry it)
}
/** Q343: leaves the shout menu: back to sailing, still, where the ship lay; the player's camera distance and pitch come back. */
function endShout(): void {
  undockLock = dock.vi // (Sail on: the village asks to be left and come back to, like an undock)
  abortDock(dock); dock.latch = true
  if (dockCam) { cam.distance = dockCam.distance; cam.pitch = dockCam.pitch }
  dockCam = undefined; fovNow = undefined
}
/** Test hook body (window.__spike.shoutAt / deliverAt): the ship hove to on village `vi`'s dock lane, 45 m short of its next site's quay, with the given timber job state; the shout list opens. */
function w_shoutAt(vi: number, tasks: number[], timber: number): boolean {
  const w = world?.villages[vi], site = w?.village.sites.find((st) => !st.built)
  if (!w || !site) return false
  const x = site.quay.x + site.out[0] * 8 - site.along[0] * 45, z = site.quay.z + site.out[1] * 8 - site.along[1] * 45 // (on the dock lane, 45 m short of the quay: where a shout happens)
  resetDock(); sim.x = x; sim.z = z; sim.heading = Math.atan2(-site.along[0], -site.along[1]); sim.vx = sim.vz = 0; cam.yaw = sim.heading; cam.snap()
  dockProg.tasks = [...tasks]; dockProg.timber = timber
  if (!discovery.found.includes(vi)) discovery.found.push(vi)
  startShout(vi); if (vig) endVig()
  return true
}
/** Q769: the fallen lighthouse (the broken one that is not repaired), if the world has one. */
const fallenNow = (): Lighthouse | undefined => lighthouseList.find(isFallen)
/** Q769: the builder's name (placeholder in src/content/text/en/characters.yaml). */
const builderNameNow = (): string => CHARACTER_WORDS.builder?.name ?? ''
/** Q769: what the Mayor's screen of the builder's village offers now (src/sim/villageMenu.ts `VillageInfo.builder`): a real dock only (never the dinghy or a houseboat village), while the job is open (`repairJobOpen`, the Q768 hook) and a lighthouse lies fallen, at stage 0 or 1 (aboard and rebuilt: nothing). */
function builderOfferNow(): VillageInfo['builder'] {
  const b = world ? builderOf(world) : undefined, st = builderStage(charStates)
  if (!world || !b || b.vi !== dock.vi || dock.slot < 0 || sim.dinghy || marinaOfVi(dock.vi) !== undefined || !repairJobOpen() || !fallenNow() || st > 1) return undefined
  return { name: builderNameNow(), stage: st as 0 | 1, seat: roomFor('traveller', holdNow(), playerVessel, cargoExtra()) > 0 }
}
/** Q769: the Mayor's builder row, held: 'ask' (stage 0 -> 2: his talk, he comes aboard, the quest's waypoint goes to the fallen lighthouse) or 'board' (stage 1 -> 2, after a lost fight). Without a free seat nothing happens (the row is greyed). Saved at once. */
function builderRow(event: 'ask' | 'board'): void {
  const o = builderOfferNow()
  if (!o || !o.seat) return
  const r = builderStep(builderStage(charStates), event)
  if (!r.changed) return
  charStates = withBuilderStage(charStates, r.stage); saveCharsNow()
  if (event === 'ask') queueTalk(dock.vi, builderAskTalk(dock.vi, o.name, TUNING.lighthouses.repairLumber))
  activateQuest('builder:', '', true) // (the talk / the row says it: no toast; the lumber row, or taking him to the site once the pile is full)
}
/** Q769: a lost fight sends the builder home (stage 2 -> 1; he is a villager again, 'Take him aboard' at the Mayor's). Saved. */
function builderHome(): void {
  const r = builderStep(builderStage(charStates), 'home')
  if (!r.changed) return
  charStates = withBuilderStage(charStates, r.stage); saveCharsNow()
}
/** Q770: the whole lighthouse (the Night Watch), if the world has one. */
const nightWatchNow = (): Lighthouse | undefined => lighthouseList.find((l) => !l.broken)
/** Q770: the keeper's name (placeholder in src/content/text/en/characters.yaml). */
const operatorNameNow = (): string => CHARACTER_WORDS.operator?.name ?? ''
/** Q770: what the Mayor's screen of the keeper's village offers now (src/sim/villageMenu.ts `VillageInfo.operator`): a real dock only (never the dinghy or a houseboat village), while the Night Watch is still dark, at stage 0 or 1. No gate otherwise (Pavel 2026-11-29: any time, in any order with the builder's job). */
function operatorOfferNow(): VillageInfo['operator'] {
  const o = world ? operatorOf(world) : undefined, st = operatorStage(charStates), nw = nightWatchNow()
  if (!world || !o || o.vi !== dock.vi || dock.slot < 0 || sim.dinghy || marinaOfVi(dock.vi) !== undefined || !nw || nw.lit || st > 1) return undefined
  return { name: operatorNameNow(), stage: st as 0 | 1, seat: roomFor('traveller', holdNow(), playerVessel, cargoExtra()) > 0 }
}
/** Q770: the Mayor's keeper row, held: 'ask' (stage 0 -> 2: his talk, he comes aboard, the quest's waypoint goes to the Night Watch) or 'board' (stage 1 -> 2, after a lost fight). Without a free seat nothing happens (the row is greyed). Saved at once. */
function operatorRow(event: 'ask' | 'board'): void {
  const o = operatorOfferNow()
  if (!o || !o.seat) return
  const r = operatorStep(operatorStage(charStates), event)
  if (!r.changed) return
  charStates = withOperatorStage(charStates, r.stage); saveCharsNow()
  if (event === 'ask') queueTalk(dock.vi, operatorAskTalk(dock.vi, o.name))
  activateQuest('operator:', '', true) // (the talk / the row says it: no toast)
}
/** Q770: a lost fight sends the keeper home too (stage 2 -> 1; 'Take him aboard' at the Mayor's). Saved. */
function operatorHome(): void {
  const r = operatorStep(operatorStage(charStates), 'home')
  if (!r.changed) return
  charStates = withOperatorStage(charStates, r.stage); saveCharsNow()
}
/** Q769 / Q770: the characters aboard who go home after a lost fight (name and village), in the order they are listed. */
function goneHomeNow(): { name: string; village: string }[] {
  if (!world) return []
  const w = world, at = (vi: number | undefined): string => w.villages[vi ?? 0]?.name ?? ''
  return [...(builderStage(charStates) === 2 ? [{ name: builderNameNow(), village: at(builderOf(w)?.vi) }] : []), ...(operatorStage(charStates) === 2 ? [{ name: operatorNameNow(), village: at(operatorOf(w)?.vi) }] : [])]
}
/** Q660 S2: Harold's first row on the Store screen: he asks for a photo of Chubs and hands the player his camera (stage 1, saved at once); his talk follows. */
function haroldAsk(): void {
  const h = world ? haroldOf(world) : undefined
  const r = world && h && h.vi === dock.vi ? haroldStep(haroldStage(charStates), 'ask') : undefined
  if (!r?.changed) return
  charStates = withHaroldStage(charStates, r.stage); saveCharsNow()
  queueTalk(dock.vi, haroldAskTalk(dock.vi, glassButtonName()))
  activateQuest('harold:chubs|') // (the camera is his gift: the quest's waypoint is set and the Quests hint says so, like a timber job)
}
/** Q660 S2: 'Show Harold': the photo of Chubs is taken (stage 2): he pays (the Trader's bonus and the cuts: `earn`), the quest is over (stage 3). Nothing completes by itself at the village (Q546). */
function haroldShow(): void {
  const h = world ? haroldOf(world) : undefined
  const r = world && h && h.vi === dock.vi ? haroldStep(haroldStage(charStates), 'show') : undefined
  if (!r?.changed) return
  charStates = withHaroldStage(charStates, r.stage); saveCharsNow()
  const e = earnCoins('harold', TUNING.characterRoles.harold.pay)
  queueTalk(dock.vi, haroldThanksTalk(dock.vi, e.kept))
}
/** Q715: Harold's row once Chubs is paid (stage 3): he tells Edith's story; her place goes on the maps and the quest's waypoint is set (stage 4, saved at once). */
function haroldTellEdith(): void {
  const h = world ? haroldOf(world) : undefined
  const r = world && h && h.vi === dock.vi && edithNow() ? haroldStep(haroldStage(charStates), 'askEdith') : undefined
  if (!r?.changed) return
  charStates = withHaroldStage(charStates, r.stage); saveCharsNow()
  queueTalk(dock.vi, haroldEdithTalk(dock.vi, TUNING.characterRoles.harold.edithPay))
  activateQuest('harold:edith|')
}
/** Q715: 'Show Harold' with Edith photographed (stage 6): he pays (`earn`, as for Chubs), the quest is over (stage 7). */
function haroldShowEdith(): void {
  const h = world ? haroldOf(world) : undefined
  const r = world && h && h.vi === dock.vi ? haroldStep(haroldStage(charStates), 'showEdith') : undefined
  if (!r?.changed) return
  charStates = withHaroldStage(charStates, r.stage); saveCharsNow()
  const e = earnCoins('harold', TUNING.characterRoles.harold.edithPay)
  queueTalk(dock.vi, haroldEdithThanksTalk(dock.vi, e.kept))
}
/** Q239: the accepted race requests as Quests rows (the start gate while open, the village once the medal is won). */
const raceQuestRowsNow = (): QuestRow[] => (world ? raceQuestRows(raceBook, world.villages.flatMap((w, vi) => { const c = courseOf(world!.seed, vi); return c ? [{ vi, name: w.name, gate: c.marks[0]!, village: { x: w.village.cx, z: w.village.cz } }] : [] })) : [])
/** Q239: a race scene's state (src/sim/testScenes.ts raceSpot): the race armed / running as the scene says (the finish scene's clock set to a Gold run), or the Mayor's Gold request won (the report scene); held in memory, nothing is saved. */
function sceneRaceSetup(sc: Scene): void {
  const vi = sc.race!.village, c = world ? courseOf(world.seed, vi) : undefined, sp = raceSpot(sc)
  if (!c) return
  if (sc.race!.at === 'report') {
    const req = (medal: Medal, state: RaceRequest['state']): RaceRequest => ({ giver: mayorKey(vi), vi, medal, state })
    raceBook = { records: { [vi]: { medal: 3, runs: 3, best: { ship: 61.2 } } }, requests: [req(1, 'paid'), req(2, 'paid'), req(3, 'won')] }
    return
  }
  if (!sp.race) return
  race = { ...armRace(vi, 'ship'), phase: sp.race.phase, next: sp.race.next, t: sp.race.t } // (the vessel is the player's from the first tick: `playerVessel` is not set yet while a scene loads)
  raceSceneGold = sc.race!.at === 'finish'
}
/** Q239: the course the race in progress is on. */
const raceCourseNow = (): RaceCourse | undefined => (race && world ? courseOf(world.seed, race.vi) : undefined)
const saveRacesNow = (): void => { if (persistent && world && !UTOPIA && !SCENE) saveRaces(world.seed, raceBook) }
/** Q239: the Mayor's 'Race the <course>' row: the ship sets sail at once (the undocking), and the race is armed when it is out (`raceWant`, taken at the 'undocked' event). */
function raceRow(): void {
  if (!world || SCENE && !SCENE.race || !courseOf(world.seed, dock.vi) || marinaOfVi(dock.vi) !== undefined || dock.slot < 0) return
  raceWant = dock.vi
  raceKeep = true
  try { onDockEvent({ type: 'row', row: 'undock' }) } finally { raceKeep = false }
}
/** The undocking is over: a race the Mayor's row asked for is armed (the flying start: the clock runs from the start gate). */
function armWantedRace(): void {
  const vi = raceWant
  raceWant = undefined
  if (vi === undefined || !world || !courseOf(world.seed, vi)) return
  race = armRace(vi, playerVessel); raceQuitT = 0; raceQuitLatch = true
  courseWant = vi // (the fly-over starts later in this tick, AFTER the scene step (review): the undocking's Skip of this tick must not skip it too, and the 'undocked' case restores the player's camera first, which the scene then keeps and gives back)
}
/** Q239: the course fly-over (src/sim/courseTour.ts), the first time village `vi`'s course is armed (saved in the story flags when it starts: a Skip or a reload during it does not bring it back); not in scenes, Utopia, or with the tours off. */
function startCourseTour(vi: number, force = false): void {
  const c = world ? courseOf(world.seed, vi) : undefined
  if (!c || tour || sight || !force && (SCENE || UTOPIA || !TUNING.races.tour.on || !TUNING.arrival.tour || storyFlags.courses?.includes(vi))) return // (force: the test hook and screenshots)
  if (!force) { storyFlags = { ...storyFlags, courses: [...(storyFlags.courses ?? []), vi] }; saveStoryNow() }
  const from = playerView()
  beginIntro()
  const ct = newCourseTour(c, from)
  tour = { vi, name: c.name, show: ct.show, course: ct }
}
/** Q239: accepts the Mayor's open rung for this village's course; its quest row points at the start gate. */
function raceAskRow(): void {
  if (!world) return
  const b = acceptRequest(raceBook, mayorKey(dock.vi), dock.vi)
  if (b === raceBook) return
  raceBook = b; saveRacesNow()
  activateQuest(`race:win:${mayorKey(dock.vi)}:`, '', true)
}
/** Q239: reports the won rung: the Mayor pays (crew cuts apply: `earnCoins`), the next rung opens. */
function raceReportRow(): void {
  const r = reportRequest(raceBook, mayorKey(dock.vi), dock.vi)
  if (!r) return
  raceBook = r.book; saveRacesNow()
  notify(earnCoins('race', r.pay, dock.vi).text, 3.5)
}
// ---- Q342: the Mayors' photo requests (src/sim/photoRequests.ts; Pavel 2026-11-27: a ladder like the race requests, any photo of the right subject counts)
const savePhotoReqNow = (): void => { if (persistent && world && !UTOPIA && !SCENE) savePhotoRequests(world.seed, photoBook) }
let photoKindsMemo: { world: NonNullable<typeof world>; kinds: ReadonlySet<PhotoKind> } | undefined
/** The kinds of subject this world HAS, from the seed alone (never from live state: a ladder must not drift between loads): a lighthouse, a trade ship (a trade route), a train (two villages), a herd / big cats (the animals the seed places), house cats, pirates (the bands the seed spawns); the ghost ship and the sand fish are in every world. */
function photoKindsNow(): ReadonlySet<PhotoKind> {
  if (!world) return new Set()
  if (photoKindsMemo?.world === world) return photoKindsMemo.kinds
  const w = world, an = newAnimals(w.seed), kinds = new Set<PhotoKind>(['sandfish', 'ghost'])
  if (getLighthouses(w.seed).some((l) => l.broken)) kinds.add('lh') // (Q785: the request is a photo of the fallen lighthouse)
  if (w.routes.some((r) => r.kind === 'trade')) kinds.add('ship')
  if (w.villages.length > 1) kinds.add('train')
  if (an.herds.length > 0) kinds.add('herd')
  if (an.cats.length > 0) kinds.add('bigcat')
  if (petVillages(w.seed, w.villages.length, haroldOf(w)?.vi).length > 0) kinds.add('pet')
  if (spawnPirates(w.seed, w.routes).ships.length > 0) kinds.add('pirate')
  if (!plainDunes()) { // (Q801: the places a Mayor can ask to see photographed: houseboat villages, rock villages, the treehouses and lookouts of the forests)
    if (getMarinas(w.seed).length > 0) kinds.add('marina')
    if (getOutcrops(w.seed).length > 0) kinds.add('rock')
    if (getForests(w.seed).some((f) => f.posts.some((q) => q.kind !== 'ledge'))) kinds.add('treehouse')
  }
  photoKindsMemo = { world: w, kinds }
  return kinds
}
const photoLadderNow = (vi: number): ReturnType<typeof ladderOf> => (!world ? [] : SCENE?.photoReq?.kind ? [{ kind: SCENE.photoReq.kind, night: false, pay: TUNING.photoRequests.pay[SCENE.photoReq.kind] ?? 0 }] : ladderOf(world.seed, vi, photoKindsNow())) // (a scene with `photoReq.kind`: that one kind, Q801)
/** Q789: the Mayors who compete for photo kinds, in village order: no two of them ask for the same kind (`photoOffers`). Pavel 2026-11-29 ("Found villages only"): only villages the player has FOUND (and the one docked at, or last docked at: found anyway), so a village not found yet holds no kind and fewer Mayors are left without a job; a request in play always counts (`photoOffers` keeps it). The photo-mayor / photo-show scenes show ONE Mayor's ladder: only that Mayor takes part there. */
const photoGiversNow = (): PhotoGiver[] => (world ? world.villages.flatMap((_, i) => ((SCENE?.photoReq && SCENE.photoReq.at !== 'ruins' ? i === SCENE.photoReq.village : discovery.found.includes(i) || dock.vi === i || photoBook.requests.some((r) => r.giver === mayorKey(i) && r.state !== 'paid')) ? [{ giver: mayorKey(i), ladder: photoLadderNow(i) }] : [])) : [])
/** Q789: what Mayor `vi` may offer now: doable, and no other Mayor asks for it. */
const photoDoableFor = (vi: number): Doable => distinctDoable(photoBook, mayorKey(vi), photoGiversNow(), photoDoableNow)
/** The Mayor's open photo request at village `vi`, or none: not without Harold's camera, not at a houseboat village. */
function photoInfoNow(vi: number): PhotoReqInfo | undefined {
  if (!world || !cameraNow() || marinaOfVi(vi) !== undefined) return undefined
  return photoInfoFor(photoBook, mayorKey(vi), photoLadderNow(vi), photoDoableFor(vi))
}
/** Q342 (Pavel 2026-11-27: "if a quest can't be completed yet, it should probably not appear"): can a photo of `kind` be taken in the world NOW? A trade ship is sailing, a train runs, a pirate ship is out, the ghost is haunting this world, the herds / big cats / house cats exist, the fallen lighthouse exists (Q785); the sand fish follow any fast ship, so always. The ladder is seed-fixed; this only decides which rung the Mayor offers. */
const photoDoableNow = (kind: PhotoKind): boolean => {
  switch (kind) {
    case 'lh': return lighthouseList.some(isFallen) // (Q769: a repaired lighthouse is no photo request any more)
    case 'ship': return traffic.ships.some((t) => !/^(pirate|ghost)/.test(t.hull))
    case 'train': return !!trainsState && trainsState.trains.length > 0
    case 'pirate': return piratesOn && pirates.ships.some((q) => q.state !== 'beaten')
    case 'ghost': return ghostOn
    case 'herd': return (agents.animals?.herds.length ?? 0) > 0
    case 'bigcat': return (agents.animals?.cats.length ?? 0) > 0
    case 'pet': return (agents.pets?.groups.length ?? 0) > 0
    case 'sandfish': return true
    case 'marina': return seenMarinas().length > 0 // (Q801: found = its fog cell explored, as the maps' marks)
    case 'rock': return foundOutcrops().length > 0
    case 'treehouse': return foundTreehouses().length > 0
  }
}
/** Q801: the houseboat villages, rock villages and treehouse / lookout posts of the forests the player has found (the fog cell of their middle is explored): what a photo request can ask for and the spyglass can name. None in a scene with plain dunes (no props). */
const seenMarinas = (): Marina[] => (TERRAIN_DUNES() ? [] : getMarinas(SEED).filter((m) => explored.bits[cellIndex(explored, m.cx, m.cz)] === 1))
const foundOutcrops = (): ReturnType<typeof getOutcrops>[number][] => (outcropFolk.length ? getOutcrops(SEED).filter((o) => explored.bits[cellIndex(explored, o.x, o.z)] === 1) : [])
const foundTreehouses = (): { f: ReturnType<typeof getForests>[number]; p: ReturnType<typeof getForests>[number]['posts'][number] }[] => (forestFolk.length ? getForests(SEED).flatMap((f) => f.posts.filter((q) => q.kind !== 'ledge' && explored.bits[cellIndex(explored, q.x, q.z)] === 1).map((q) => ({ f, p: q }))) : [])
/** The village index a giver key stands for ('mayor:<vi>'), if it is one. */
const giverVillage = (giver: string): number | undefined => { const m = /^mayor:(\d+)$/.exec(giver); return m ? Number(m[1]) : undefined }
/** Q342: accepts the Mayor's open rung; its quest row points at where the subject is found. */
function photoAskRow(): void {
  if (!world) return
  const g = mayorKey(dock.vi), b = acceptPhotoRequest(photoBook, g, photoLadderNow(dock.vi), photoDoableFor(dock.vi))
  if (b === photoBook) return
  photoBook = b; savePhotoReqNow()
  const kind = currentPhotoRung(b, g, photoLadderNow(dock.vi), () => false)?.rung.kind // (the rung just accepted is in play)
  if (kind && HOMED.has(kind)) activateQuest(`pq:take:${g}:`, '', true) // (a roaming subject has no place to go to: no waypoint)
}
/** Q342: shows the taken photo: the Mayor pays (crew cuts apply: `earnCoins`), the next rung opens. */
function photoShowRow(): void {
  const r = showPhotoRequest(photoBook, mayorKey(dock.vi), photoLadderNow(dock.vi))
  if (!r) return
  photoBook = r.book; savePhotoReqNow()
  notify(earnCoins('photo', r.pay, dock.vi).text, 3.5)
}
/** Q342: a photo-request scene (src/sim/testScenes.ts `photoReq`): Harold's camera is the player's (in memory), the Mayor's ladder is in the stated state. A ruins scene picks the first village whose ladder has the fallen-lighthouse rung (Q785). */
function scenePhotoSetup(sc: Scene): void {
  const pr = sc.photoReq
  if (!world || !pr) return
  charStates = withHaroldStage(charStates, 3)
  if (sc.trophy?.at === 'mayor') trophyBook = { found: Array.from({ length: Math.min(sc.trophy.found ?? 0, getTrophies(world.seed).length) }, (_, i) => i), paid: [] } // (Q802: that many trophies photographed, none shown)
  if (pr.at === 'camera') return
  if (pr.kind) for (const m of getMarinas(world.seed)) reveal(explored, m.cx, m.cz) // (Q801: the places a request of that kind asks for are found)
  if (pr.kind) for (const o of getOutcrops(world.seed)) reveal(explored, o.x, o.z)
  if (pr.kind) for (const f of getForests(world.seed)) for (const q of f.posts) reveal(explored, q.x, q.z)
  if (pr.kind) fogVersion++
  const real = world.villages.map((_, i) => i).filter((i) => marinaOfVi(i) === undefined)
  const vi = pr.at === 'ruins' ? real.find((i) => photoLadderNow(i).some((r) => r.kind === 'lh')) ?? pr.village : pr.village
  if (pr.at === 'ruins' && !photoLadderNow(vi).some((r) => r.kind === 'lh')) console.warn('photo-ruins: no village of this world has a lighthouse rung; the scene shows rung 0') // (review: the screenshots would mislead)
  const g = mayorKey(vi), l = photoLadderNow(vi), idx = pr.at === 'ruins' ? Math.max(0, l.findIndex((r) => r.kind === 'lh')) : 0
  const row = (i: number, state: PhotoBook['requests'][number]['state']): PhotoBook['requests'][number] => ({ giver: g, rung: i, kind: l[i]!.kind, night: l[i]!.night, state })
  photoBook = pr.at === 'mayor' || !l.length ? emptyPhotoBook() : { requests: [...l.slice(0, idx).map((_, i) => row(i, 'paid')), row(idx, pr.at === 'show' ? 'taken' : 'accepted')] }
}
/** The point of `list` nearest (x, z), or undefined for an empty list. */
const nearestOf = <T extends { x: number; z: number }>(list: readonly T[], x: number, z: number): T | undefined => list.reduce<T | undefined>((best, o) => (!best || Math.hypot(o.x - x, o.z - z) < Math.hypot(best.x - x, best.z - z) ? o : best), undefined)
/** Where a photo request's subject is to be found, for its Quests row's waypoint, near village (x, z): the fallen lighthouse (Q785), the nearest big cats' and house cats' home, the nearest herd where it is now; the rest (ships, trains, pirates, the ghost, sand fish) roam: the village itself. */
function photoHomeNow(kind: PhotoKind, x: number, z: number): { x: number; z: number } | undefined {
  if (kind === 'lh') return nearestOf(lighthouseList.filter(isFallen), x, z) // (Q785: the fallen lighthouse)
  if (kind === 'bigcat') { const c = nearestOf((agents.animals?.cats ?? []).map((k) => ({ x: k.hx, z: k.hz })), x, z); return c }
  if (kind === 'pet') return nearestOf((agents.pets?.groups ?? []).map((g) => ({ x: g.hx, z: g.hz })), x, z)
  if (kind === 'herd') return nearestOf(agents.animals?.herds ?? [], x, z)
  if (kind === 'marina') return nearestOf(seenMarinas().map((m) => ({ x: m.cx, z: m.cz })), x, z)
  if (kind === 'rock') return nearestOf(foundOutcrops(), x, z)
  if (kind === 'treehouse') return nearestOf(foundTreehouses().map((q) => q.p), x, z)
  return undefined
}
const photoQuestRowsNow = (): QuestRow[] => !world || !photoBook.requests.length ? [] : photoQuestRows(photoBook, (giver): PhotoPlace | undefined => {
  const vi = giverVillage(giver), w = vi === undefined ? undefined : world!.villages[vi]
  return w ? { name: w.name, x: w.village.cx, z: w.village.cz, ladder: photoLadderNow(vi!), home: (k) => photoHomeNow(k, w.village.cx, w.village.cz) } : undefined
})
// ---- Q802: the TROPHIES (src/sim/trophies.ts; Pavel 2026-11-29: ten of them, found by photographing, paid once each by ANY Mayor)
const saveTrophiesNow = (): void => { if (persistent && world && !UTOPIA && !SCENE) saveTrophies(world.seed, trophyBook) }
/** Where each trophy is now: a fixed one at its spot, a liner's on the liner's upper deck (the liner's own pose, wherever it sails; none while no such liner exists or it lies in a storm). None in a scene with plain dunes or in Utopia (no props there: nothing stands at the spots). */
function trophyPlacesNow(): { id: number; x: number; y: number; z: number }[] {
  if (!world || UTOPIA || plainDunes() || !propStream) return []
  const out: { id: number; x: number; y: number; z: number }[] = []
  for (const t of getTrophies(world.seed)) {
    if (!t.deck) { if (!hiddenAt(t.x, t.z)) out.push({ id: t.id, x: t.x, y: t.y, z: t.z }); continue }
    const i = traffic.ships.findIndex((q) => q.route === t.deck!.route && q.hull === t.deck!.hull), pose = i >= 0 ? npcPlacements[i] : undefined // (the stepped pose, not the drawn one: the spyglass subject is gameplay-adjacent, so it never depends on the camera's smoothing)
    if (!pose || hiddenAt(pose.x, pose.z)) continue
    const m = shipPoint(pose, t.deck.bow, t.deck.side, t.deck.up)
    out.push({ id: t.id, x: m.x, y: m.y, z: m.z })
  }
  return out
}
/** A photo had trophy `id` in the middle: it is found (once; the notice says how many are). */
function creditTrophy(id: number): void {
  if (!world || !Number.isInteger(id) || !getTrophies(world.seed).some((t) => t.id === id)) return
  const b = findTrophy(trophyBook, id)
  if (b === trophyBook) return
  trophyBook = b; saveTrophiesNow()
  notify(trophyText('toastFound', { found: b.found.length, of: getTrophies(world.seed).length }), 4)
}
/** What the Mayor's screen shows about the trophies: how many are found and not shown yet (undefined: none, or no camera). */
function trophyInfoNow(): { n: number; pay: number } | undefined {
  const n = unpaidTrophies(trophyBook).length
  return n > 0 && cameraNow() ? { n, pay: TUNING.trophies.pay } : undefined
}
/** Any Mayor's held row: every photographed trophy not yet shown is paid, once each (crew cuts apply: `earnCoins`). */
function trophyShowRow(): void {
  const r = payTrophies(trophyBook)
  if (!r.n) return
  trophyBook = r.book; saveTrophiesNow()
  notify(earnCoins('photo', r.n * TUNING.trophies.pay, dock.vi).text, 3.5)
}
/** Q771: any Mayor's held bounty row: every named pirate ship sunk and not paid for yet is paid, once each (TUNING.named.bounty a ship; crew cuts apply: `earnCoins`). The book is saved before the purse, like the trophies: a crash between loses the pay, it can never pay twice. */
function bountyShowRow(): void {
  const r = payBounty(namedBook)
  if (!r.n) return
  namedBook = r.book; savePiratesNow()
  notify(earnCoins('wanted', r.n * TUNING.named.bounty, dock.vi).text, 3.5)
}
/** The Photos tab's trophy count ('Trophies: 3 of 10'). */
const trophyStatus = (): string => (world ? trophyText('status', { found: trophyBook.found.length, of: getTrophies(world.seed).length }) : '')
/** Q239: the race ends: it is dropped; `why` says the notice (the abandoned / lost ones are one line each; an armed race that is cancelled says nothing). */
function endRace(notice?: string): void {
  race = undefined; raceQuitT = 0; raceQuitLatch = true
  if (notice) notify(notice, 3.5)
}
let raceWrongAt = -1e9
/** Q239 slice 2: the split line under the race timer (a mark's time, its difference to your best run, 4 s; it outlives the run's HUD a little: `until` is performance.now() ms). */
let raceSplit: { text: string; delta?: string; ahead?: boolean; until: number } | undefined
const raceCueAt: Partial<Record<RaceCueId, number>> = {}
/** Q239 slice 2: a race cue (src/audio/raceSounds.ts: the menu clips at other pitches) on the menu bus, so the Sound settings apply; the same cue at most every RACE_CUE_GAP s. */
function raceSound(id: RaceCueId, medal = 0): void {
  const now = performance.now() / 1000
  if (now - (raceCueAt[id] ?? -1e9) < RACE_CUE_GAP) return
  raceCueAt[id] = now
  for (const n of raceCue(id, medal)) audio.ui(n.clip, n.rate, n.at)
}
/** Q239: what the race's steps said (src/sim/race.ts): a finish is judged by the rule and recorded, a loss is one notice, the start and the marks sound a note and a mark shows its split (the HUD timer shows the rest). */
function onRaceEvents(ev: RaceEvent[], c: RaceCourse): void {
  for (const e of ev) {
    if (e.k === 'lost') { raceSound('lost'); endRace(e.why === 'far' ? raceText('far') : (e.mark ?? 0) >= c.marks.length - 1 ? raceText('lostFinish') : raceText('lost', { n: e.mark ?? 0, k: c.marks.length - 2 })) }
    else if (e.k === 'wrongWay') { if (performance.now() - raceWrongAt > 4000) { raceWrongAt = performance.now(); raceSound('wrongWay'); notify(raceText('wrongWay'), 3) } } // (the gate looks the same from both sides: say so, but not on every wobble across the line)
    else if (e.k === 'started') raceSound('gate')
    else if (e.k === 'mark' && e.i < c.marks.length - 1 && race) { // (the finish has its own cue and notice)
      raceSound('gate')
      const d = splitDelta(bestSplits(raceBook, c.vi, race.vessel), e.i, e.t)
      raceSplit = { text: raceText('split', { n: e.i, k: c.marks.length - 2, time: e.t }), ...(d !== undefined ? { delta: formatDelta(d), ahead: d <= 0 } : {}), until: performance.now() + 4000 }
    }
    else if (e.k === 'finished' && race) {
      const run = race, v = finishRun(run, c, e.t, raceBook.records[c.vi])
      endRace()
      if (run.voided) { notify(raceText('abandoned'), 3.5); continue } // (the debug boost / time freeze: nothing recorded)
      raceSound(v.medal === 0 ? 'finishNone' : 'finish', v.medal)
      raceBook = wonRequests(withRecord(raceBook, c.vi, v), c.vi, v.medal)
      if (run.splits.length === c.marks.length - 1 && keepSplits(raceBook, c.vi, run.vessel, v.newBest, run.voided)) raceBook = /* (review: only a whole run's splits, one per mark and the finish: a scene started mid-race has fewer) */ withSplits(raceBook, c.vi, run.vessel, run.splits) // (the best run's splits are what the next run is compared with)
      saveRacesNow()
      unlockAlmanac('races', true) // (the first finish: the Almanac's Races entry)
      addEvent({ kind: 'race', v: c.vi, n: v.medal, of: Math.round(e.t * 10) })
      notify(raceText(v.medal === 0 ? 'finishedNone' : v.newBest ? 'finishedBest' : 'finished', { time: e.t, medal: v.medal }), 4.5)
    }
  }
}
/** Q239: one world tick of the race (after the ship's step): the boost or a frozen time voids it, the segment from `prev` to the ship now is followed, and a ship taken off by a dock, a train lock, a fight, a scene, a blackout or a fast travel breaks it (armed: silently; running: 'Race abandoned'). */
function stepRaceNow(prev: { x: number; z: number }, boost: number, dt: number): void {
  if (!race) return
  const busy = (dock.phase !== 'idle' && dock.phase !== 'prompt' && dock.phase !== 'holding') || trainDock.phase !== 'idle' && trainDock.phase !== 'prompt' && trainDock.phase !== 'holding' || !!fight || !!blackout || !!outScene || !!vig || buildScene()
  const c0 = raceCourseNow()
  const strayed = race.phase === 'armed' && !!c0 && courseDist(c0, sim.x, sim.z) > TUNING.races.armedLeave // (review: an armed race far from its course ends silently: it must not hang on, keeping its HUD line and gold column, for the whole session)
  const broken = raceBroken(race, busy || (race.phase === 'armed' && (actDone || strayed))) // (an armed race: taking a traveller aboard, bringing one home, salvaging, digging cancel it silently too)
  if (broken) { endRace(broken === 'abandoned' ? raceText('abandoned') : undefined); return }
  const c = raceCourseNow()
  if (!c) { race = undefined; return }
  if (raceSceneGold) { raceSceneGold = false; race.t = (raceRule().targets(c, playerVessel).find((x) => x.medal === 3)?.time ?? 60) * 0.93 - 4 } // (a Gold run: 40 m at 8 m/s is 5 s)
  race.vessel = playerVessel // (it cannot change mid-race: a ship is switched only at a dock, which ends the race; a scene sets its vessel after the race is staged)
  raceVoids(race, boost, freeze.frozen)
  onRaceEvents(stepRace(race, c, prev, { x: sim.x, z: sim.z }, dt), c)
}
/** Q239: Cross held while a race is running (or armed, with no other offer showing) quits it: the ring fills over TUNING.races.quitHold s; 'Race abandoned', nothing recorded. */
function stepRaceQuit(down: boolean, offerShowing: boolean): void {
  if (!race || (race.phase === 'armed' && offerShowing) || pause.paused || pause.map || questsOpen || glass.on || !!fight || anyMenu()) { raceQuitT = 0; raceQuitLatch = down; return } // (review: a Cross still down when the quit hold becomes live (a menu's Resume, an offer just taken) must be released first)
  if (!down) raceQuitLatch = false
  const r = raceQuitStep(raceQuitT, down, raceQuitLatch, 1 / 60)
  raceQuitT = r.t
  if (r.done) { raceQuitLatch = true; endRace(raceText('abandoned')); uiPlay('back') }
}
/** Q239: the HUD timer line and the next mark (the gold column). */
const raceHudNow = (): string | undefined => { const c = raceCourseNow(), m = raceGuideNow(); return race && c && m && race.phase !== 'over' ? raceHudText(race, c, Math.hypot(m.x - sim.x, m.z - sim.z)) : undefined }
/** Q239: the pieces of the race in progress: armed = its start gate and arrow, running = only the next gate, none otherwise (src/render/raceGates.ts, src/sim/raceGateSet.ts). */
function updateRaceGatesNow(): void {
  if (!raceGates) return
  raceGates.update(raceCourseNow(), race, groundHere, !!tour?.course && race?.vi === tour.vi)
}
/** Q239 (gates review): where the HUD arrow, its distance and the minimap flag lead: the next gate, or its approach side while the ship is past its line (src/sim/raceFlow.ts raceGuidePoint). The gold column stays on the gate itself (`raceMarkNow`). */
const raceGuideNow = (): { x: number; z: number } | undefined => { const c = raceCourseNow(), m = race && c && race.phase !== 'over' ? c.marks[race.phase === 'armed' ? 0 : race.next] : undefined; return m ? raceGuidePoint(m, sim.x, sim.z) : undefined }
/** Q239 slice 2: the course line of YOUR race for the maps (src/sim/raceLine.ts): only while it is armed or running, rebuilt only when the leg changes. */
let raceLineKey = '', raceLineCache: RaceLineView | undefined
function raceLineNow(): RaceLineView | undefined {
  const c = raceCourseNow(), key = race && c && race.phase !== 'over' ? `${SEED}:${race.vi}:${race.phase}:${race.next}` : '' // (review: the seed too: a scene switch on another seed keeps village, phase and leg)
  if (key !== raceLineKey) { raceLineKey = key; raceLineCache = key ? raceLine(c, race) : undefined }
  return raceLineCache
}
const raceMarkNow = (): { x: number; z: number } | undefined => { const c = raceCourseNow(), m = race && c && race.phase !== 'over' ? c.marks[race.phase === 'armed' ? 0 : race.next] : undefined; return m ? { x: m.x, z: m.z } : undefined }
/** Q239: the Mayor's race info for village `vi` (src/sim/raceRequests.ts), or none (no course, or a houseboat village). */
function raceInfoNow(vi: number): VillageInfo['race'] {
  const c = world && marinaOfVi(vi) === undefined ? courseOf(world.seed, vi) : undefined, w = world?.villages[vi]
  return c && w ? raceInfoFor(raceBook, c, w.name, playerVessel) : undefined
}
/** Q343: the timber job's rows: take it on, hand it over (Q546: the Mayor's 'handOver' choice; builds the village's first dock and rebuilds the world round the ship). */
function timberRow(row: 'task' | 'deliver'): void {
  const w = world?.villages[dock.vi]
  if (!w || SCENE) return
  const name = w.name
  if (row === 'task') { if (acceptTimberTask(dockProg, dock.vi)) { addEvent({ kind: 'timberTask', v: dock.vi }); activateQuest(`timber:${dock.vi}|`, '', true); queueTalk(dock.vi, askTalk(dock.vi, name, dock.slot < 0)) } } // Q472: the mayor answers in a conversation (no toast); Q546: lumber already aboard is NOT taken: the Mayor's screen then offers the hand-over
  else {
    const vi = dock.vi, slot = w.village.docks.length, before = new Set(w.village.placements.map(pieceKey)), wasDormant = dormantRoutesNow()
    if (!deliverTimber(dockProg, vi, w.village.dockMax)) return
    const opened = dormantRoutesNow(), routes = world?.routes ?? []
    saveDockProgressNow() // (before the pay: a delivery that is not saved must not have paid)
    const paid = earnCoins('timber', TUNING.money.timberPrice, vi) // (Q410: the village buys the load it builds the dock with; the only timber sale)
    timberReward = newTimberReward(vi, paid.kept) // (Q472: after the dock-build scene the ship docks again and the mayor thanks the player and says the coins: a conversation)
    addEvent({ kind: 'timberSold', v: vi, n: paid.kept })
    addEvent({ kind: 'dockBuilt', v: vi }) // (Q354; then every trade route this dock opened, to villages the player has found)
    for (const o of new Set(routes.filter((_r, k) => wasDormant[k] && !opened[k]).map((r) => r.from === vi ? r.to : r.from))) if (discovery.found.includes(o)) addEvent({ kind: 'routeOpen', v: vi, to: o })
    buildRoutes = [...new Set(routes.filter((_r, k) => wasDormant[k] && !opened[k]).map((r) => r.from === vi ? r.to : r.from).filter((o) => discovery.found.includes(o)).map((o) => world!.villages[o]?.name ?? ''))].filter(Boolean) // (only villages the player has found: no spoilers); buildFired = false
    saveDockProgressNow()
    const own = dockCam
    buildFromSlot = dock.slot // (docked at another dock of this village: after the build scene the ship stays there, no docking scene; shouting: -1)
    endShout()
    setVillage(undefined) // (the world is rebuilt with the new dock; the ship stays where it is)
    const nv = world?.villages[vi]?.village, site = nv?.sites.find((st) => st.slot === slot), pieces = nv && site ? nv.placements.filter((p) => DOCK_MODELS.includes(p.model) && !before.has(pieceKey(p)) && Math.hypot(p.x - (site.root.x + site.quay.x) / 2, p.z - (site.root.z + site.quay.z) / 2) < 20) : [] // (only the new dock's own pieces: a rebuild also nudges other placements)
    if (nv && site && pieces.length) { // Q347: the build scene, then the ship docks there (stepBuild)
      dockBuild = newDockBuild(vi, slot, pieces, site.root)
      sceneShotNow = 0
      buildFocus = { x: sim.x, z: sim.z }
      buildCam = own ?? { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }
      sim.vx = sim.vz = 0
      releaseAll(touch)
    } else { timberReward = undefined; notify(`${shoutText('built', { village: name })} ${paid.text}`, 4) }
    return
  }
  saveDockProgressNow()
}
/** Q347: the scene camera. Its pivot (`cam.target`) glides from where it is toward `focus` (toward the ship when `back`), and it looks at the focus from `dist` m, swung 0.6 rad off the line
 *  from the ship to the focus, on the side away from `away` (a village centre: the camera stays over the open sand). */
function framePivot(focus: { x: number; z: number }, away: { x: number; z: number } | undefined, dist: number, pitch: number, back: boolean, swing = 0.6, cut = false, pivotY?: number): void {
  const a = cut ? 1 : Math.min(1, 2.2 / 60), gx = back ? sim.x : focus.x, gz = back ? sim.z : focus.z
  buildFocus.x += (gx - buildFocus.x) * a; buildFocus.z += (gz - buildFocus.z) * a
  const baseY = heightAt(SEED, buildFocus.x, buildFocus.z) + 2, w = pivotY === undefined ? 0 : Math.min(1, Math.hypot(buildFocus.x - sim.x, buildFocus.z - sim.z) / Math.max(1, Math.hypot(focus.x - sim.x, focus.z - sim.z))) // (Q769: `pivotY` = the height the pivot rises to as it reaches the focus: a tower is looked at by its middle, the top stays in frame)
  cam.target = vec3(buildFocus.x, baseY + (pivotY === undefined ? 0 : (pivotY - baseY) * w), buildFocus.z)
  const dx = focus.x - sim.x, dz = focus.z - sim.z, base = Math.hypot(dx, dz) > 1 ? Math.atan2(-dx, -dz) : sim.heading + Math.PI / 2
  const camAt = (y: number): number => { if (!away) return 0; const [fx, fz] = forward(y); return Math.hypot(focus.x - fx * dist - away.x, focus.z - fz * dist - away.z) }
  const yaw = camAt(base + swing) >= camAt(base - swing) ? base + swing : base - swing
  moveCam({ yaw, pitch, distance: dist }, cut)
}
/** Q436: the shot an action scene / the dock-build scene showed last tick (a change is a cut). */
let sceneShotNow: 0 | 1 = 0
/** Q347 + Q436: frames a scene's shot `shot` (0: the scene's own framing; 1: secondShot of it), cutting when the shot changed since the last tick. */
function frameShot(shot: 0 | 1, focus: { x: number; z: number }, away: { x: number; z: number } | undefined, dist: number, pitch: number, back: boolean, swing = 0.6, pivotY?: number): void {
  const f = shot === 1 ? secondShot({ distance: dist, pitch, swing }) : { distance: dist, pitch, swing }, cut = shot !== sceneShotNow
  sceneShotNow = shot
  framePivot(focus, away, f.distance, f.pitch, back, f.swing, cut, pivotY)
}
/** Q377: the job colour each speaker role is drawn in. */
const ROLE_JOB: Record<SpeakerRole, Job> = { mayor: 'mayor', shopkeeper: 'merchant', mechanic: 'mechanic', keeper: 'merchant' }
/** Q377: a village's logo for a caption's speaker (none before the atlas is in or for vi -1). */
const captionLogo = (vi: number): { tile: TileInfo; color: Color } | undefined => { const l = villageLogoList[vi]; return logoAtlas && l ? { tile: logoAtlas.tile(l.icon), color: logoColor(l.colour) } : undefined }
/** Q375: the first-arrival tour of a village (src/sim/arrivalTour.ts); Q620: like every introduction scene, from the player's view with the time frozen: the camera flies to the village, circles it
 *  with its name in big white letters, and flies back. `tourWant` = a village found while another scene, a menu or the map was up: its tour starts as soon as nothing else is. `tourCam` = the
 *  player's camera, given back after. `introBars` = the letterbox of the introduction scenes: in while one plays, out after it (the time already runs again then, Pavel's order). */
let tour: (ArrivalTour & { course?: CourseTour }) | undefined // (Q239: `course` = the course fly-over, which runs as a tour: every check for a scene holds for it too)
let tourWant: number | undefined, tourCam: CamPose | undefined
let introBars = 0
/**
 * Q772 S5 (the ending after the pirate base falls, Pavel 2026-11-30; the phases and the camera are src/sim/baseEnding.ts): `e` = the phase and its clock, `ctx` = the camera's paths, `blasts` / `nextBlast` = the collapse's explosions and the next to fire, `had` = the pieces that already lay (a damaged base),
 * `left` = where the glide was left (the flight home starts there), `shown` = the camera pose of this tick, `credits` = the credits' text. While it runs it is a cinematic (`anyCine`): the world is frozen except in the flight round the world (`endingWorldRuns`), the bars are in, the controls are Skip and Pause only.
 * `endingWant` = an ending that waits for a quiet moment (a reload with the base destroyed but the ending not finished: `endingOpen`; a scene that plays it). `streamFocus` = where the world streams in round (the camera, in the flight round the world) instead of round the ship.
 */
interface EndingRun { e: BaseEnding; ctx: EndingCtx; blasts: Blast[]; nextBlast: number; had: Set<number>; left?: ShowPose; shown: ShowPose; credits: ReturnType<typeof creditsOf> }
let endingRun: EndingRun | undefined
let endingWant: EndingPhase | undefined
let endingHad: Set<number> | undefined // (the pieces that lay when a waiting ending was decided: a base saved at 0 walls whose fall a reload cut short)
let streamFocus: { x: number; z: number } | undefined
/** The player's view now, as a ShowOff pose (the camera's eased pivot less the engine's pivot offset, and its pole). */
function playerView(): ShowPose {
  const p = cam.pivot.subtract(cam.pivotOffset)
  return { x: p.x, y: p.y, z: p.z, yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }
}
/** Q620: the scene begins: the player's camera is kept, the world is frozen (the ship too: it goes on as it was afterwards). */
function beginIntro(): void {
  tourCam = { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }
  freeze.scene = true
  sim.impact = 0; sim.scrape = 0; sim.broken = undefined // (review: the ship is not stepped while frozen, so a hit of the last tick would rumble and thump the whole scene)
  captionKept = ''
  releaseAll(touch)
}
function startTour(vi: number): void {
  const v = world?.villages[vi]
  if (!v) return
  const from = playerView()
  beginIntro()
  tour = newArrivalTour(vi, v.name, v.village, villageReach(v.village.bounds), from)
}
function endTour(): void {
  tour = undefined
  restoreAfterScene()
}
/** The player's camera back after a first-arrival tour or a first-sighting scene (Q536), and the time runs again (Q620). */
function restoreAfterScene(): void {
  freeze.scene = false
  cam.target = ship
  if (tourCam) {
    cam.yaw = tourCam.yaw; cam.pitch = tourCam.pitch; cam.distance = tourCam.distance
    const pv = cam.pivot.copy() // (the flight back ends on the player's eased pivot: keep it, so the chase lag eases out instead of popping)
    cam.snap(); cam.pivot = pv; cam.placeCamera()
    tourCam = undefined
  }
}
/** Q620: one tick of an introduction scene's camera, the thing at (x, z): the pose now, put on the camera at once (the path is already smooth); Skip flies back from here. */
function stepShowCam(sh: ShowOff, x: number, z: number, skip: boolean, poseOf: () => ShowPose = () => introPose(sh, x, heightAt(SEED, x, z), z)): boolean {
  const now = poseOf()
  const done = stepIntro(sh, 1 / 60, skip, now).done
  const p = done ? now : poseOf()
  cam.target = vec3(p.x, p.y, p.z)
  cam.yaw = p.yaw; cam.pitch = p.pitch; cam.distance = Math.min(TUNING.camera.distanceMax, p.distance)
  cam.snap()
  return done
}
/** Q536 (Pavel, 2026-11-21): the first time the player sees a pirate ship, and the first time each train, a short letterboxed scene (src/sim/sightScene.ts) follows it with a big white title ("You've just seen a pirate ship" / "You've just discovered sand train ..."). `sightWant` = one noticed while another scene, a menu, a fight or the map was up: it starts as soon as nothing else is, and is dropped after `sightWantMax` s or when its target is gone or a fight is on. `storyFlags` = what was shown already (saved with the story flags: src/sim/story.ts). `sightSaw` = trains checked for sight (a tick counter). */
let sight: (SightScene & { title: SightTitle; gone?: { x: number; z: number } }) | undefined
let sightWant: { kind: SightKind; id: number; age: number; toast?: string } | undefined
let storyFlags: StoryFlags = loadStory(BASE_SEED) ?? { intro: false }
let sightCheckT = 0
const SIGHT_WANT_MAX = 20
/** Writes the story flags with a sighting. The stored `intro` flag is kept as it is (a sighting must not flip it: an older world with no story key counts as done, a new one as pending until the reply); with no stored flag it is what the intro says now, and `?nointro` (tools only) writes nothing. */
const saveStoryNow = (): void => {
  if (!persistent || !world || SCENE || UTOPIA) return
  const stored = loadStory(world.seed)
  if (!stored && NO_INTRO) return
  saveStory(world.seed, { ...storyFlags, intro: stored ? stored.intro : !introPending })
}
/** Q544 / Q547: the Almanac's entries (src/sim/almanac.ts), the list page shown, the opened entry (`almanacView`: id and text page), the unlocks waiting for their notice and the notice showing (its message id; it opens its entry while it shows). */
let almanac: AlmanacState = emptyAlmanac(), almanacView: { id: AlmanacId; page: number } | undefined, almanacPending: AlmanacId[] = [], almanacNotice: { id: AlmanacId; msg: number } | undefined, almanacPollT = 0
let titleReady = false // (set right after titleUp is declared: saveAlmanacNow runs before that, at the first setVillage)
let almanacDirty = false // (Q544 review: nothing is written while the main menu is up (Q373); the unlocks made meanwhile (the backfill at load) are written once play starts)
const saveAlmanacNow = (): void => { if (!persistent || !world || SCENE || UTOPIA) return; if (!titleReady || titleUp) { almanacDirty = true; return } almanacDirty = false; saveAlmanac(world.seed, almanac) }
/** An Almanac entry is found: it is kept (and saved), unread, and with `notice` a message tells the player when nothing else is up (`stepAlmanacNotice`). A scene shows no notice unless it is an Almanac scene. */
function unlockAlmanac(id: AlmanacId, notice = false): void {
  const n = unlock(almanac, id)
  if (!n) return
  almanac = n
  preloadAlmanacPicture(id) // (ready by the time its notice opens it)
  saveAlmanacNow()
  if (notice && (!SCENE || SCENE.almanac)) almanacPending.push(id)
}
/** Q547: when nothing else is up (no cinematic, scene, fight, menu but the village / train menu, conversation), ONE message for the newest unlock waiting ("Almanac, new entry: ..."); the older ones wait in the list as 'new'. Opening the Logbook while it shows opens that entry (openQuests). */
function stepAlmanacNotice(): void {
  if (!almanacPending.length || !world || glass.on || sight || tour || sightWant || tourWant !== undefined || anyCine() || fight || questsOpen || pause.paused || pause.map || titleUp || talk || blackout || outScene || boarding || landing || introPending || anyMenu()) return // (Q544 review: not over the village list or the train menu either: e.g. skiffs seen during the intro would pop up over the dial; it waits until you sail)
  if (almanacNotice && noticeShowing(msgs, almanacNotice.msg)) return // (one notice at a time: the next waits for this one to go)
  const id = almanacPending.filter((x) => almanac.unread.includes(x)).pop() // (the newest still unread: one opened from the list already needs no notice, and must not swallow the others)
  almanacPending = []
  if (!id) return
  const text = touchWidgets() ? almanacText('noticeTouch', { title: ALMANAC_TEXT[id].title }) : almanacText('notice', { title: ALMANAC_TEXT[id].title, button: sailTipsButtonsNow().logbook }) // (touch has its own short notice, 2026-11-21: the Book button is on screen)
  notify(text, 7)
  const m = msgs.list.find((x) => x.text === text.trim()) // (pushMessage merges the same text: the message is found by its text, not by the counter)
  almanacNotice = m ? { id, msg: m.id } : undefined
}
const ALMANAC_POLL: readonly AlmanacId[] = ['marinas', 'liners', 'traders', 'skiffs', 'ghost', 'cats', 'housecats', 'herds', 'trains'] // (trains: the sighting scene unlocks them quietly; the poll covers Utopia, scenes and a world with the tour off, Q544 review)
/** Q544: every `TUNING.almanac.pollTicks` ticks, the nearest still-locked kind of ship or animal in sight within `sightRange` unlocks (at most one a poll). */
function pollAlmanac(): void {
  if (!world || (SCENE && !SCENE.almanac) || (almanacPollT = (almanacPollT + 1) % TUNING.almanac.pollTicks) !== 0 || ALMANAC_POLL.every((id) => almanac.unlocked.includes(id))) return
  const c: { id: AlmanacId; x: number; z: number }[] = []
  for (const t of traffic.ships) if (!/^(pirate|ghost)/.test(t.hull)) c.push({ id: t.hull === 'liner' || t.hull === 'linerSmall' ? 'liners' : 'traders', x: t.x, z: t.z })
  if (skiffsOn) for (const k of skiffs.skiffs) c.push({ id: 'skiffs', x: k.x, z: k.z })
  if (!TERRAIN_DUNES()) for (const m of getMarinas(SEED)) c.push({ id: 'marinas', x: m.cx, z: m.cz }) // (Q238 slice 4: a houseboat village seen, within the sight range of its middle)
  if (ghostOn && ghostNow && ghostNow.alpha > 0.25) c.push({ id: 'ghost', x: ghostNow.x, z: ghostNow.z })
  for (const k of agents.animals?.cats ?? []) c.push({ id: 'cats', x: k.x, z: k.z })
  for (const h of agents.animals?.herds ?? []) c.push({ id: 'herds', x: h.x, z: h.z })
  for (const g of agents.pets?.groups ?? []) c.push({ id: 'housecats', x: g.x, z: g.z })
  if (SCENE || UTOPIA || !TUNING.arrival.tour) for (const t of trainsState?.trains ?? []) c.push({ id: 'trains', x: t.x, z: t.z }) // (otherwise their sighting scene unlocks them)
  const id = firstNewInSight(c, almanac, sim, TUNING.almanac.sightRange, canSeeAt)
  if (id) unlockAlmanac(id, true)
}
/** Q657: a game that was already past the first-sail tips never heard where the skills are: once, while points are unspent, a toast says so (then the flag is saved). */
function skillsTipPoll(): void {
  if (!world || !persistent || SCENE || UTOPIA || introPending || !storyFlags.sailTips || storyFlags.skillsTip || pointsLeft(playerSkills) <= 0) return
  if (glass.on || sight || tour || sightWant || tourWant !== undefined || anyCine() || fight || questsOpen || pause.paused || pause.map || titleUp || talk || blackout || outScene || boarding || landing || anyMenu()) return // (review: the same quiet moment as the Almanac notice, stepAlmanacNotice: not over the village list, a cinematic or a blackout)
  storyFlags = { ...storyFlags, skillsTip: true }; saveStoryNow()
  notify(skillsText('toast', { n: pointsLeft(playerSkills) }), 7)
}
/** Q662 slice 3: the first time a village can trade (all its lost home and a built dock), a toast says so, once (`StoryFlags.trade`, saved). The first check of a world records the villages that trade already (and home) without a word, so an older save is not told about villages it has long traded at. */
let tradePollT = 0
function tradeStartsPoll(): void {
  if (!world || !persistent || SCENE || UTOPIA || introPending) return
  if ((tradePollT -= 1 / 60) > 0) return; tradePollT = 0.5 // (twice a second is plenty)
  const w = world, r = tradeStarts(storyFlags, w.villages.map((v, vi) => canTradeAt(tradesAt(strandedList, w.seed, vi, { home: homeList }), v.village.docks.length)))
  if (r.flags === storyFlags) return
  if (r.fresh.length && (glass.on || sight || tour || sightWant || tourWant !== undefined || anyCine() || fight || questsOpen || pause.paused || pause.map || titleUp || talk || blackout || outScene || boarding || landing)) return // (not in the middle of something: the next quiet frame; review: a dock menu is fine, so the toast comes as the dock is built / the last lost person lands, not on undocking)
  storyFlags = r.flags; saveStoryNow()
  for (const vi of r.fresh) notify(tradeText('starts', { village: w.villages[vi]?.name ?? '' }), 5)
}
/** Where the thing a sight scene follows is now (and which way it heads), or undefined when it is gone (a pirate that left or was beaten). */
function sightTarget(k: SightKind, id: number): { x: number; z: number; h: number } | undefined {
  if (k === 'storm') { const r = storms.region; if (!r) return undefined; const n = nearestOnLine(r, sim.x, sim.z); return { x: n.x, z: n.z, h: 0 } } // (Q768: the point of the pirate line nearest the ship; the region stays, light, after the lighthouses: Q772 S0)
  if (k === 'base') { const sp = baseView && world ? baseSpot(world.seed) : undefined; return sp ? { x: sp.x, z: sp.z, h: sp.face } : undefined } // (Q772 S1: the base's middle)
  if (k === 'train') { const t = trainsState?.trains[id]; return t ? { x: t.x, z: t.z, h: t.h } : undefined }
  const q = pirates.ships.find((p) => p.id === id)
  return q && q.state !== 'beaten' ? { x: q.x, z: q.z, h: q.heading } : undefined
}
function startSight(kind: SightKind, id: number, mark = true): boolean {
  const tg = sightTarget(kind, id)
  if (!tg || !world) return false
  if (kind === 'storm') { if (world) namedHaunts(world.seed); liftWant = false; beginIntro(); sight = { ...newSightScene(kind, id, tg.x, tg.z, playerView()), title: sightTitle('storm'), gone: { x: tg.x, z: tg.z } }; return true } // (Q768: no flag; the region fades over the scene, stepSight_)
  if (mark && kind !== 'named' && kind !== 'base') { const n = firstSeen(storyFlags, kind as 'pirate' | 'train', id); if (n) { storyFlags = n; saveStoryNow() } } // (Q771: a named ship's first sight is in `namedBook`, written when it was seen)
  if (kind === 'train') unlockAlmanac('trains') // (Q547: its scene says it: no notice)
  if (kind === 'pirate' && sightedToast) { msgs = { ...msgs, list: msgs.list.filter((m) => m.text !== sightedToast) }; noticeHold = { ...noticeHold, list: noticeHold.list.filter((n) => n.text !== sightedToast) } } // (the scene's title says it: no "Pirate sighted" in the top bar)
  const from = playerView()
  beginIntro()
  sight = { ...newSightScene(kind, id, tg.x, tg.z, from), title: sightTitle(kind, kind === 'train' ? trainName(trainsState?.trains[id]?.kind ?? 'passenger') : kind === 'named' ? namedName(namedK(id)) : '') }
  return true
}
/** One tick of a sight scene: the camera on the thing's place (Q620: it holds still, the time is frozen), the end (Skip, the time, or the thing gone: then the camera flies back from where it is). */
function stepSight_(skip: boolean): void {
  const sc = sight
  if (!sc) return
  const tg = sightTarget(sc.kind, sc.id)
  if (!tg && !sc.gone) sc.gone = { x: cam.pivot.x, z: cam.pivot.z } // (gone: the flight back starts from the place it was)
  const at = tg ?? sc.gone!
  if (sc.kind === 'storm') { const ph = introPhase(sc.show), sh = sc.show, lo = liftTarget(); storms.regionFade = ph === 'out' ? lo : 1 - (1 - lo) * Math.max(0, Math.min(1, (sh.t - sh.hold - sh.fly) / sh.circle)) } // (Q768 / Q772 S0: the wall thins away while the camera circles, down to the light storm (nothing in Utopia / the perfect world); a Skip takes it at once)
  if (stepShowCam(sc.show, at.x, at.z, skip || (!tg && introPhase(sc.show) !== 'out'))) { sight = undefined; restoreAfterScene(); if (sc.kind === 'storm') { if (liftTarget() <= 0) liftRegion(storms); else storms.regionFade = liftTarget(); markStormLifted() } }
}
/** Q772 S0: the level the lighthouse scene eases the perpetual storm down to: the light storm, or nothing in Utopia / the perfect world (no storm there). */
const liftTarget = (): number => (UTOPIA || dockProg.perfect ? 0 : TUNING.storms.regionLight)
/** Q772 S0: sets the perpetual storm to the level the story flags give (the debug base toggle; the lighthouse scene and the load do their own): gone, light or full. */
function applyRegionLevel(): void {
  if (SCENE || !world || !stormsOn) return
  const lvl = regionLevel(endingOpen() ? { ...storyFlags, baseDestroyed: undefined } : storyFlags, allLitNow(), UTOPIA || dockProg.perfect) // (Q772 S5: the storm dies IN the ending, not at the flag)
  if (lvl <= 0) liftRegion(storms)
  else { if (!storms.region) withRegion(storms, world.seed); storms.regionFade = lvl < 1 ? lvl : undefined }
  stormHide.region = undefined; stormHideReset(stormClock) // (the masks are worked out again next frame)
}
/** Q768 review: the lift scene is over (played or skipped): the story flag says so, so a reload brings no storm back (only with both keepers done: the dev lights are never saved). */
function markStormLifted(): void {
  const lhs = world ? getLighthouses(world.seed) : []
  if (!persistent || !world || SCENE || UTOPIA || dockProg.perfect || !allLitBySavedStages(lhs.some((l) => l.broken), lhs.some((l) => !l.broken), builderStage(charStates), operatorStage(charStates))) return
  storyFlags = { ...storyFlags, stormLifted: true }; saveStoryNow()
}
/**
 * Q772 S1 (Pavel 2026-11-29: the player learns of the pirate base only by SEEING it): the first time the base is within `TUNING.base.sightRange` m and not hidden by a storm, in any vessel (its guns reach any ship), the story flag `baseSeen` is saved, a Log line is added (its Quests row 'Destroy the pirate base' and its map mark follow the flag) and the title scene
 * "You've just found / The pirate base" is wanted (`sightWant`; without a scene (Utopia, the opening, another scene waiting, the tour off) the Log line is the toast). Checked every 15th tick; free sailing only.
 */
let baseSeeT = 0
function seeBase(): void {
  const sp = baseView && world && !SCENE && !UTOPIA && persistent ? baseSpot(world.seed) : undefined
  if (!sp || storyFlags.baseSeen || baseDown(storyFlags) || introPending || (baseSeeT = (baseSeeT + 1) % 15) !== 0) return
  if (Math.hypot(sp.x - sim.x, sp.z - sim.z) > TUNING.base.sightRange || hiddenAt(sp.x, sp.z)) return
  storyFlags = { ...storyFlags, baseSeen: true }; saveStoryNow()
  const e: LogEvent = { kind: 'baseSeen', v: nearestVillageIndex(sp.x, sp.z) }
  addEvent(e)
  if (TUNING.arrival.tour && !sightWant && (!sight || sight.kind === 'storm')) sightWant = { kind: 'base', id: 0, age: 0 }
  else notify(eventLine(e, world!.villages.map((v) => v.name)), 4)
}
/** Each tick: looks for a first sighting (a train in sight: every 15th tick, one at a time) and starts a wanted scene as soon as nothing else is up. */
function updateSights(): void {
  seeBase()
  if (liftWant && (!storms.region || regionK(storms) <= liftTarget())) liftWant = false
  if (!world || introPending || (SCENE || UTOPIA || !TUNING.arrival.tour) && !liftWant) return
  const free = !glass.on && !sight && !tour && !anyCine() && !anyMenu() && dock.phase === 'idle' && trainDock.phase === 'idle' && !pause.paused && !pause.map && !questsOpen && !titleUp && !fight && !blackout && !outScene && !boarding && !landing && !talk && !tourWant
  if (liftWant) { if (free) startSight('storm', 0, false); return } // (Q768: before any sighting, and nothing else of this function runs for it in a scene or Utopia; it waits for nothing else to be up, e.g. the rebuild scene)
  if (sightWant && (fight || sightWant.age > SIGHT_WANT_MAX || !sightTarget(sightWant.kind, sightWant.id) || (sightWant.kind === 'pirate' && storyFlags.pirate))) { // (a fight introduces the pirate itself; a want that waited too long or whose target left is dropped: the pirate's held-back toast is shown now, the flag stays unset)
    if (sightWant.toast && !storyFlags.pirate) notify(sightedToast = sightWant.toast, 4)
    if (sightWant.kind === 'base' && world && baseView) notify(eventLine({ kind: 'baseSeen', v: nearestVillageIndex(baseSpot(world.seed)!.x, baseSpot(world.seed)!.z) }, world.villages.map((v) => v.name)), 4) // (Q772: a dropped base scene still says it once)
    sightWant = undefined
    return
  }
  if (free && trainsState && !sightWant && (sightCheckT = (sightCheckT + 1) % 15) === 0) { // (only when nothing else is up: a sighting while docked or in a menu waits for the next check, it is never lost)
    const i = trainsState.trains.findIndex((t, k) => !storyFlags.trains?.includes(k) && canSeeAt(t.x, t.z))
    if (i >= 0) sightWant = { kind: 'train', id: i, age: 0 }
  }
  if (!sightWant) return
  sightWant.age += 1 / 60
  if (free && startSight(sightWant.kind, sightWant.id)) sightWant = undefined
}
/** One tick of the tour: the camera (Q620: flies to the village, circles it, flies back), the end. Skip flies back at once. */
function stepTour_(skip: boolean): void {
  const t = tour
  if (t?.course) { const ct = t.course; if (stepShowCam(t.show, 0, 0, skip, () => courseTourPose(ct, (x, z) => heightAt(SEED, x, z)))) endTour(); return } // (Q239: the course fly-over)
  const v = t && world?.villages[t.vi]
  if (!t || !v) return
  if (stepShowCam(t.show, v.village.cx, v.village.cz, skip)) endTour()
}
/** Q347: starts an action scene (one at a time: a new one replaces a running one, whose end action still runs). */
function startVig(kind: VignetteKind, o: Parameters<typeof newVignette>[1]): void {
  if (buildScene()) return // (the build scene owns the camera; nothing starts during it)
  if (vig && vig.kind === 'home' && kind === 'home') { // landings one after another at the dock: one homecoming scene, made longer, the welcome said once
    vig.length = Math.min(TUNING.cine.max, Math.max(vig.length, vig.t + o.length)) // (TUNING.cine.max: a long chain of landings is cut short; the walks go on)
    for (const l of o.lines.slice(1)) vig.lines.push({ at: vig.t + l.at, text: l.text })
    return
  }
  if (vig) endVig(true) // (a scene replaced: the pivot and the player's saved camera stay)
  else { buildFocus = { x: sim.x, z: sim.z }; vigCam = kinematic(dock) || trainKinematic(trainDock) ? undefined : { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance } }
  vig = newVignette(kind, o)
  sceneShotNow = 0
  captionKept = '' // (no old caption from the last cinematic while the first line waits)
  sim.vx *= 0.3; sim.vz *= 0.3
  releaseAll(touch)
}
/** The player's own camera before a scene that started while sailing (given back at its end; a docked scene hands back to the dock camera). */
let vigCam: CamPose | undefined
function endVig(replaced = false, skipped = false): void {
  vig = undefined
  endDig() // (Q440: also on Skip and on a replaced scene)
  if (replaced) return
  cam.target = ship
  if (vigCam) { cam.distance = vigCam.distance; cam.pitch = vigCam.pitch; vigCam = undefined; if (skipped) cutCamera({ yaw: sim.heading, pitch: cam.pitch, distance: cam.distance }) } // (Q436: Skip cuts straight behind the ship, no glide back from the focus)
  else if (skipped) camCut = true // (docked: the dock camera cuts back to its view)
}
/** One tick of the action scene: the letterbox, the camera, the logs; the end. */
function stepVig(skip: boolean): void {
  const v = vig
  if (!v) return
  v.bars = stepBars(v.bars, true, 1 / 60)
  const early = skip && v.t < v.length - 1 / 60, done = stepVignette(v, 1 / 60, skip).done
  frameShot(skip ? sceneShotNow : sceneShot(v.t, v.length), v.focus, v.away, v.distance, v.pitch, vignetteBack(v), v.swing)
  if (digRun) { if (skip) stepDig(digRun, digRun.length); else stepDig(digRun, 1 / 60); const f = digRun.find, p = digFindPose(digRun, shipPoseNow(), (x, z) => x === f.x && z === f.z ? findLie(SEED, f).base + findSink(f.kind) : heightAt(SEED, x, z)); findView?.pose(digRun.find.id, p.x, p.y, p.z, p.yaw, p.scale) } // Q440
  if (done) endVig(false, early)
}
/** Q347: fireworks over village `vi` (a big show for a trade route or a village whole again). */
function fireworksAt(vi: number, big: boolean): void {
  const v = world?.villages[vi]?.village
  if (!v) return
  launchShow(fireworks, v.cx, heightAt(SEED, v.cx, v.cz), v.cz, big ? 16 : 6, big ? 0.3 : 0.55, Math.floor(simTime * 1000) + vi * 7919)
}
/** Q347: which trade routes are dormant now (per route index), from the dock progression. */
const dormantRoutesNow = (): boolean[] => { const routes = world?.routes ?? [], d = dormantRoute((vi) => dockLevelOf(dockProg, vi, DOCK_SLOTS)); return routes.map((r) => d(r)) }
/** Q347: the docking scene's caption: the place first, then the mayor's welcome (second half); leaving: the place, then the farewell. */
function dockCaption(name: string): string {
  if (dock.phase === 'waiting') return dockText(dock.makingWay ? 'lineMakeWay' : 'lineCaption', { village: name }) // Q365
  if (dock.phase === 'undocking') return dockText('leaving', { village: name }) // (Q542: no mayor's farewell line)
  return dockText(marinaOfVi(dock.vi) !== undefined ? 'dockingMarina' : 'docking', { village: name }) // (Q470: the mayor's welcome is a conversation after the scene; Q699: no dock number)
}
/** A placement's identity across a world rebuild (Q347: the pieces a new dock added). */
const pieceKey = (p: Placed): string => `${p.model}|${p.x.toFixed(2)}|${p.z.toFixed(2)}`
/** Q347: one tick of the dock-build scene: the letterbox, the camera turned toward the site, the pieces popping up (a knock each), and at the end the ship docks
 *  at the new dock (the normal docking scene; if no clear way is found it is put at the dock, a declared relocation). Skip jumps to the docking. */
function stepBuild(skip: boolean): void {
  const b = dockBuild, v = b && world?.villages[b.vi]?.village
  if (!b || !v) { dockBuild = undefined; return }
  b.bars = stepBars(b.bars, true, 1 / 60)
  const r = stepDockBuild(b, 1 / 60, skip)
  for (let i = 0; i < r.knocks; i++) rumblePulse(0.12, 0.2, 45)
  if (!buildFired && buildRoutes.length && buildCaptionStage(b) === 'built') { buildFired = true; fireworksAt(b.vi, true) } // Q347: a trade route opened: fireworks
  const ps = villageSets.get(b.vi)
  if (ps) for (const pc of b.pieces) { const q = piecePose(b.t, pc.at); ps.pose(pc.piece, q.k, q.dy) }
  const site = v.sites.find((st) => st.slot === b.slot)
  if (site) { // the camera's pivot glides from the ship to the site's middle (back to the ship for the last 0.8 s), looking from the open side (away from the village), swung 0.6 rad off the line from the ship
    const len = buildLength(b), shown = Math.min(len, TUNING.cine.max) // (a long build starts late: its shots split the part shown)
    frameShot(skip ? sceneShotNow : sceneShot(b.t - (len - shown), shown), { x: (site.root.x + site.quay.x) / 2, z: (site.root.z + site.quay.z) / 2 }, { x: v.cx, z: v.cz }, 42, 0.45, b.t > buildLength(b) - 0.8)
  }
  if (!r.done) return
  if (ps) for (const pc of b.pieces) ps.show(pc.piece)
  dockBuild = undefined
  if (timberReward) timberReward = armTimberReward(timberReward, simTime) // (the docking that follows has 30 s to reach 'docked' and say the mayor's thanks)
  cam.target = ship
  const own = buildCam
  if (buildFromSlot >= 0) { // (Pavel, 2026-11-16: the second dock was built while docked at the first, and a docking scene played with the ship standing still: it stays at its dock, the village menu opens again)
    const f = dockFrame(v, b.vi, buildFromSlot)
    buildFromSlot = -1
    if (f) { dockAt(dock, f); applyDockPose({ ...f.moor, vx: 0, vz: 0 }); noWelcome = true; onDockEvent({ type: 'docked', vi: b.vi, slot: f.slot }); noWelcome = false; dockCam = own; dockLife = 0; return }
  }
  const plan = dockPlanFor(b.vi, b.slot)
  if (typeof plan !== 'string') { onDockEvent(startDocking(dock, b.vi, b.slot, plan, 0)); dock.bars = b.bars }
  else { // no clear way from here: put the ship at the dock (a declared relocation)
    const f = dockFrame(v, b.vi, b.slot)
    if (!f) { timberReward = undefined; notify(shoutText('built', { village: world?.villages[b.vi]?.name }), 4); dockCam = own; restoreCamera(); return }
    jumpWatch.respawn('player'); dockAt(dock, f); applyDockPose({ ...f.moor, vx: 0, vz: 0 }); camCut = true // (Q436: the dock camera cuts to the moor next update)
    onDockEvent({ type: 'docked', vi: b.vi, slot: b.slot })
  }
  dockCam = own; dockLife = 0
}
// ---- Q769 slice 3: the lumber pile and the rebuild of the fallen lighthouse (src/sim/lighthouseRepair.ts) ----
const repairSpotCache = new Map<string, { x: number; z: number }>()
/** Where the ship works at fallen lighthouse `l` (src/sim/lighthouseRepair.ts `repairSpot`), worked out once per world. */
function repairSpotNow(l: Lighthouse): { x: number; z: number } {
  const key = `${world?.seed ?? 0}:${l.id}`
  let c = repairSpotCache.get(key)
  if (!c) { c = repairSpot(world?.seed ?? 0, l); repairSpotCache.set(key, c) }
  return c
}
/** Q800 / Q799: the keepers who live at their towers now (Otto at the rebuilt lighthouse, Walter at the Night Watch): the person's key and village, the tower, and the ship's work spot beside it (where the keeper stands, and the supply skiffs lie, see `keeperStand`). */
function keepersNow(): { key: string; vi: number; l: Lighthouse; spot: { x: number; z: number } }[] {
  if (!world) return []
  const out: { key: string; vi: number; l: Lighthouse; spot: { x: number; z: number } }[] = [], b = builderOf(world), o = operatorOf(world)
  const lb = lighthouseList.find((l) => l.broken), lw = lighthouseList.find((l) => !l.broken)
  if (b && lb && builderStage(charStates) === 3) out.push({ key: b.key, vi: b.vi, l: lb, spot: repairSpotNow(lb) })
  if (o && lw && operatorStage(charStates) === 3) out.push({ key: o.key, vi: o.vi, l: lw, spot: nightWatchSpotNow(lw) })
  return out
}
/** Q800: where a keeper stands: 14 m from the work spot toward the tower (at its foot on ground about as high as the spot and outside every static collider, falling back toward the spot in 2 m steps; clear of the ship that parks at the spot and of the supply skiff's mooring (18 m beside it); at least 6 m short of the tower), facing the tower. */
function keeperStand(k: { l: Lighthouse; spot: { x: number; z: number } }): { x: number; y: number; z: number; face: number } {
  const dx = k.l.x - k.spot.x, dz = k.l.z - k.spot.z, d = Math.hypot(dx, dz) || 1, gy = heightAt(SEED, k.spot.x, k.spot.z)
  for (let r = Math.max(0, Math.min(14, d - 6)); r >= 0; r -= 2) { // the first place along the line from 14 m in toward the spot that is on ground about as high as the spot (sand, not the rock's slope) and outside every static collider (a wall, a prop)
    const x = k.spot.x + dx / d * r, z = k.spot.z + dz / d * r, y = heightAt(SEED, x, z)
    if (Math.abs(y - gy) <= 1.5 && !(staticColliders ? nearby(staticColliders, x, z, 2) : []).some((c) => c.kind !== 'ship' && Math.hypot(c.x - x, c.z - z) < c.r + 0.6)) return { x, y, z, face: Math.atan2(dx, dz) }
  }
  return { x: k.spot.x, y: gy, z: k.spot.z, face: Math.atan2(dx, dz) }
}
/** Q770: where the ship works at the Night Watch `l` (src/sim/lighthouseRepair.ts `nightWatchSpot`), worked out once per world. */
function nightWatchSpotNow(l: Lighthouse): { x: number; z: number } {
  const key = `${world?.seed ?? 0}:${l.id}:nw`
  let c = repairSpotCache.get(key)
  if (!c) { c = nightWatchSpot(world?.seed ?? 0, l); repairSpotCache.set(key, c) }
  return c
}
/** Q770: the one Interact button at the Night Watch's work spot: hold to light the lamp (the keeper aboard, at night), 'Come back at night' by day. Undefined when the tower is lit already, the keeper is not aboard or the ship is too far. */
function lampOfferHere(): RepairOffer | undefined {
  const l = nightWatchNow()
  if (!l || !world || l.lit) return undefined
  const sp = nightWatchSpotNow(l)
  return lampOffer({ stage: operatorStage(charStates), night: beamOn(daylight.night), dist: Math.hypot(sim.x - sp.x, sim.z - sp.z), speed: speedOf(sim) })
}
/** The pile is saved in free sailing only (a scene's, and Utopia's, stay in memory). */
const saveRepairPileNow = (): void => { if (persistent && world && !UTOPIA) saveRepairPile(world.seed, repairPile) }
/** What the one Interact button means at the work spot of the fallen lighthouse now, or none (no fallen tower, the job closed or not taken, too far). */
function repairOfferHere(): RepairOffer | undefined {
  const l = fallenNow()
  if (!l || !world || !repairJobOpen()) return undefined
  const sp = repairSpotNow(l)
  return repairOffer({ stage: builderStage(charStates), pile: repairPile, aboard: dockProg.timber, dist: Math.hypot(sim.x - sp.x, sim.z - sp.z), speed: speedOf(sim) })
}
/** Hold, 'Unload lumber': the loads aboard (up to what is still needed) go onto the pile. Both are saved; no toast: the prompt and the Quests row already say the count. */
function unloadLumber(): void {
  const n = unloadCount(repairPile, dockProg.timber)
  if (n <= 0) return
  repairPile += n; dockProg.timber -= n
  saveRepairPileNow(); saveDockProgressNow()
  uiPlay('select')
}
/** The placement and its prop set of tower `l`'s lamp room (k 0) or roof (k 1) as the whole tower has it (the tile's own placement: `place` draws it elsewhere, `show` puts it back). */
function towerPieceOf(l: Lighthouse, k: number): { p: Placed; ps: PropSets } | undefined {
  const key = lighthouseTileKeys(l)[0]!, model = LIGHTHOUSE_PIECES[LIGHTHOUSE_STANDING + k]
  const p = propStream?.tiles.get(key)?.props.find((q) => q.model === model && q.x === l.x && q.z === l.z), ps = propSets.get(key)
  return p && ps ? { p, ps } : undefined
}
/** The lamp room's fire of the rebuilt tower `l` (lit, Pavel 2026-11-29), as the tile has it: hidden while the cinematic runs. */
function towerFireOf(l: Lighthouse): { p: Placed; ps: PropSets } | undefined {
  const key = lighthouseTileKeys(l)[0]!, p = propStream?.tiles.get(key)?.props.find((q) => q.model === LIGHTHOUSE_FIRE && q.x === l.x && q.z === l.z), ps = propSets.get(key)
  return p && ps ? { p, ps } : undefined
}
/** Draws the lamp room and the roof of `l` where the cinematic has them at scene time `t`. */
function poseRepairPieces(l: Lighthouse, t: number): void {
  for (let k = 0; k < 2; k++) {
    const q = towerPieceOf(l, k), pose = repairPiecePose(l, k, t)
    if (q && pose) q.ps.place(q.p, pose.x, pose.y, pose.z, pose.yaw, 1, pose.tilt)
  }
}
/** Hold, 'Rebuild the lighthouse': the builder goes to stage 3 and is SAVED first (a reload mid-scene finds the tower whole), the lumber is used up, the photo job is withdrawn, the world is laid out with the tower whole and both pieces are drawn lying on the sand AT ONCE (no frame with the whole tower), then the cinematic runs. The lamp lights when it ends (Pavel 2026-11-29). */
function startRepair(): void {
  const l = fallenNow(), b = world ? builderOf(world) : undefined
  if (!l || !b || !world || buildScene()) return
  const r = builderStep(builderStage(charStates), 'repair')
  if (!r.changed) return
  charStates = withBuilderStage(charStates, r.stage); saveCharsNow()
  keepersChanged([b.vi]) // (Q800: Otto lives at the lighthouse from now on)
  repairPile = 0; saveRepairPileNow()
  withdrawRuinsPhotos()
  if (waypoint?.quest?.startsWith('builder:')) setWaypointNow(null) // (review: the rebuild may start up to 40 m off, outside the 30 m that clears a waypoint: the job's waypoint goes now, silently, so no toast follows the scene)
  addEvent({ kind: 'lhRebuilt', v: b.vi })
  applyRepairNow()
  repairLh = l
  poseRepairPieces(l, 0)
  const fire = towerFireOf(l); if (fire) fire.ps.hide(fire.p) // (the lamp is lit once the scene ends: no fire floating above the stump, and no beam: updateLighthouses gets it unlit while the scene runs)
  repairScene = newRepairScene()
  sceneShotNow = 0
  buildFocus = { x: sim.x, z: sim.z }
  repairCam = { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }
  sim.vx = sim.vz = 0
  releaseAll(touch)
  updateLighthouses(lighthouseList.map((o) => (o === l ? { ...o, lit: false } : o)), sim.x, sim.z, daylight.night, 0, SEED, colliders) // (review 2026-11-29: this frame's lighthouse list was handed over before the repair lit the tower: no beam flash above the stump)
}
/** One tick of the rebuild cinematic: the letterbox, the knocks as the pieces land, the pieces' flight, the camera on the middle of the tower (the pivot lifted toward mid-tower so the top stays in frame); Circle skips. At its end the ship is where it was, the camera goes back to the player's distance and pitch, and the letterbox slides out. */
function stepRepair(skip: boolean): void {
  const s = repairScene, l = repairLh
  if (!s || !l) { repairScene = undefined; return }
  s.bars = stepBars(s.bars, true, 1 / 60)
  const len = repairLength(), early = skip && s.t < len - 1 / 60, r = stepRepairScene(s, 1 / 60, skip)
  for (let i = 0; i < r.knocks; i++) { rumblePulse(0.12, 0.2, 45); uiPlay('select') }
  poseRepairPieces(l, s.t)
  const c = fallenCentre(l)
  frameShot(skip ? sceneShotNow : sceneShot(s.t, len), { x: (l.x + c.x) / 2, z: (l.z + c.z) / 2 }, undefined, 52, 0.3, s.t > len - 0.8, 0.6, l.baseY + towerHeight() * 0.45)
  if (!r.done) return
  for (let k = 0; k < 2; k++) { const q = towerPieceOf(l, k); if (q) q.ps.show(q.p) } // (back to the tile's own placement: the whole tower)
  const fire = towerFireOf(l); if (fire) fire.ps.show(fire.p) // (and the lamp lights)
  repairScene = undefined; repairLh = undefined
  dock.bars = Math.max(dock.bars, s.bars) // (the letterbox slides out by the dock's own step)
  cam.target = ship
  const own = repairCam
  repairCam = undefined
  if (own) { cam.distance = own.distance; cam.pitch = own.pitch; if (early) cutCamera({ yaw: sim.heading, pitch: own.pitch, distance: own.distance }) }
}

/** Q770: hold, 'Light the lamp': the keeper goes to stage 3 and is SAVED first (a reload mid-scene finds the Night Watch lit), the event is logged, the world is laid out with the lamp lit (its fire is hidden and the beam kept off until the scene lights it), then the short scene runs. */
function startLamp(): void {
  const l = nightWatchNow(), o = world ? operatorOf(world) : undefined
  if (!l || !o || !world || buildScene()) return
  const r = operatorStep(operatorStage(charStates), 'light')
  if (!r.changed) return
  charStates = withOperatorStage(charStates, r.stage); saveCharsNow()
  keepersChanged([o.vi]) // (Q800: Walter stays at the Night Watch from now on)
  if (waypoint?.quest?.startsWith('operator:')) setWaypointNow(null) // (the job's waypoint goes now, silently: the spot may be up to 40 m off, outside the 30 m that clears a waypoint)
  addEvent({ kind: 'nwLit', v: o.vi })
  applyRepairNow()
  lampLh = l
  const fire = towerFireOf(l); if (fire) fire.ps.hide(fire.p) // (the lamp catches partway through the scene: no fire, and no beam: updateLighthouses gets it unlit until then)
  lampScene = newLampScene()
  sceneShotNow = 0
  buildFocus = { x: sim.x, z: sim.z }
  lampCam = { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }
  sim.vx = sim.vz = 0
  releaseAll(touch)
  updateLighthouses(lighthouseList.map((x) => (x === l ? { ...x, lit: false } : x)), sim.x, sim.z, daylight.night, 0, SEED, colliders)
}
/** One tick of the lighting scene: the letterbox, the camera on the middle of the tower, the lamp catching (the fire shows, a knock), Circle skips. At its end the camera goes back to the player's distance and pitch and the letterbox slides out. */
function stepLamp(skip: boolean): void {
  const s = lampScene, l = lampLh
  if (!s || !l) { lampScene = undefined; return }
  s.bars = stepBars(s.bars, true, 1 / 60)
  const len = lampLength(), early = skip && s.t < len - 1 / 60, was = s.lit, r = stepLampScene(s, 1 / 60, skip)
  if (r.caught) { rumblePulse(0.12, 0.2, 45); uiPlay('select') }
  if (s.lit && !was) { const fire = towerFireOf(l); if (fire) fire.ps.show(fire.p) } // (the lamp catches)
  frameShot(skip ? sceneShotNow : sceneShot(s.t, len), { x: l.x, z: l.z }, undefined, 52, 0.3, s.t > len - 0.8, 0.6, l.baseY + towerHeight() * 0.55)
  if (!r.done) return
  lampScene = undefined; lampLh = undefined
  dock.bars = Math.max(dock.bars, s.bars) // (the letterbox slides out by the dock's own step)
  cam.target = ship
  const own = lampCam
  lampCam = undefined
  if (own) { cam.distance = own.distance; cam.pitch = own.pitch; if (early) cutCamera({ yaw: sim.heading, pitch: own.pitch, distance: own.distance }) }
}

/** The autopilot's pose: position, heading and the path's velocity (the trails, the wake, the sound and the traders' avoidance see a normal moving ship). */
function applyDockPose(p: { x: number; z: number; heading: number; vx: number; vz: number }): void {
  sim.x = p.x; sim.z = p.z; sim.heading = p.heading; sim.vx = p.vx; sim.vz = p.vz
  settleAttitude(sim, SEED, 1 / 60)
  sim.impact = 0; sim.broken = undefined; sim.scrape = 0
}
let skipRequest = false // the skipDock hook (screenshots, tests)
const takeSkip = (): boolean => { const s = skipRequest; skipRequest = false; return s }
/** The train menu's rows (Q312) for the train the ship is locked to (the Express's until a lock is running). */
const trainKindNow = (): 'passenger' | 'cargo' => trainsState?.trains[trainDock.train]?.kind ?? 'passenger'
const trainRowsNow = (): TrainRow[] => trainRows({ kind: trainKindNow(), hull: hasHull(playerVessel) ? { now: playerHull, max: hullMax(playerVessel), coins: purse.coins, per: repairPointNow(), say: saysOf('engineer') } : undefined })
function trainInfoNow(): TrainInfo | undefined {
  const t = trainsState?.trains[trainDock.train]
  return trainsState && t ? { kind: t.kind, aboard: trainsState.pass.filter((p) => p.loc === 2 && p.tr === trainDock.train).length } : undefined
}
/** Gives the camera back to the player (the distance and pitch they had; the yaw swings behind the ship by itself). */
function restoreCamera(): void { if (dockCam) { cam.distance = dockCam.distance; cam.pitch = dockCam.pitch } dockCam = undefined; fovNow = undefined }
/** What the game does with the train flow's events (toasts, the camera, the jump watch). */
function onTrainEvent(e: TrainDockEvent): void {
  switch (e.type) {
    case 'planFail': notify(trainText('noRoom'), 3); break
    case 'catchStart': dockCam = { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }; dockLife = 0; releaseAll(touch); break // Q639: the chase: the camera behind the boat (updateDockCamera)
    case 'catchGiveUp': sim.vx = e.vx; sim.vz = e.vz; restoreCamera(); cam.snap(); notify(trainText('catchGiveUp'), 3); break // Q639: still busy at the cap: the ship goes on at the train's velocity, the camera is the player's again at once
    case 'approachStart': if (e.fromCatch) { dockLife = TUNING.cine.cut; camCut = true; releaseAll(touch); if (e.jumped) { jumpWatch.respawn('player'); sim.x = e.jumped.x; sim.z = e.jumped.z; sim.heading = e.jumped.heading } break } // (Q639: the camera is the catch-up's own already: straight to the approach's closing shot, under a cut)
      dockCam = { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }; dockLife = 0; camCut = true; releaseAll(touch); if (e.jumped) { jumpWatch.respawn('player'); sim.x = e.jumped.x; sim.z = e.jumped.z; sim.heading = e.jumped.heading } break // (jumped: only the last TUNING.cine.last seconds are shown: the ship jumps there now under a camera cut, a declared relocation)
    case 'locked': rumblePulse(0.2, 0.3, 90); break
    case 'row': if (e.row === 'repair') repairHull(); else if (e.row === 'ride') rideNow(); break // Q376 slice 2: the train menu's Repair row works on the ship's hull; Q597: Ride along couples the boat to the end of the train
    case 'coupleStart': dockLife = 0; releaseAll(touch); if (e.jumped) { jumpWatch.respawn('player'); applyDockPose({ ...e.jumped, vx: 0, vz: 0 }); camCut = true } break // (a long coupling shows only its end: a declared relocation under a camera cut)
    case 'coupled': rumblePulse(0.35, 0.5, 140); if (camCut) { camCut = false; ownCut = true } restoreCamera(); break // (Q597: riding: the player's own camera again, the world runs)
    case 'uncoupleStart': endLook(); dockCam = { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }; dockLife = 0; releaseAll(touch); break
    case 'rideEnded': sim.vx = 0; sim.vz = 0; endLook(); restoreCamera(); notify(trainText(e.why === 'sink' ? 'rideEnded' : 'aborted'), 3); break // (the train sank or jumped: the boat is left where it is, at rest)
    case 'undockStart': dockLife = 0; break
    case 'skipped': jumpWatch.respawn('player'); camCut = true; break // a declared relocation (Q436: under a camera cut)
    case 'undocked': sim.vx = e.vx; sim.vz = e.vz; if (camCut) { camCut = false; ownCut = true } restoreCamera(); break
    case 'aborted': sim.vx = e.vx; sim.vz = e.vz; restoreCamera(); notify(trainText(e.why === 'sink' && e.train !== undefined && (trainsState?.trains[e.train]?.sinkDir ?? 0) !== 0 ? 'rideEnded' : 'aborted'), 3); break // (the train pulled away: the ship is free where it is)
    default: break
  }
}
/** Q597: the train menu's Ride along: couples the boat to the end of the train (the coupling cinematic; the world runs again). Not clear: said, the menu stays. */
function rideNow(): boolean {
  if (!trainsState || trainDock.phase !== 'locked') return false
  const fit = boatFit(playerShipOffs(), TUNING.collision.hullRadius)
  const e = beginCouple(trainDock, trainsState, { ...fit, hw: TUNING.collision.hullRadius }, { x: sim.x, z: sim.z, heading: sim.heading }, trainClearAt)
  if (!e) { notify(trainText('noRoom'), 3); return false }
  onTrainEvent(e); freeze.menu = false
  return true
}
/** Is the ship's hull clear of every static solid and other ship (not the trains) at this pose (the train flow's check)? */
const trainClearAt = (p: { x: number; z: number; heading: number }): boolean => poseClear(staticColliders, SEED, p) && poseClearOfShips(p, shipsNear(p.x, p.z).filter((c) => !c.owner?.startsWith('train')))
/** Q650 (Pavel 2026-11-23: "dropping train speed to 10 ms when player's t4 is round"): the top speed a train near the player slows to (src/sim/trains.ts easeSpeed: only when below cruise, i.e. a T4). Not in a test scene or while a village dock / tour / sighting scene has the ship; during a train flow (lock-on, catch-up, ride) its train holds its speed (trainHold). */
const trainSlowFor = (): number | undefined => (SCENE || (shipKin() && !trainKinematic(trainDock)) ? undefined : throttleTop(sim))
const trainHold = (): number => (trainKinematic(trainDock) ? trainDock.train : -1)
/** The test / screenshot hook's pilot: while no lock runs, the ship keeps its place in the car's frame (a perfect pilot matching the train). */
function applyTrainPilot(): void {
  if (!trainPilot || !trainsState || !(trainDock.phase === 'idle' || trainDock.phase === 'prompt' || trainDock.phase === 'holding')) return
  const t = trainsState.trains[trainPilot.train]
  if (!t) return
  const f = carFrame(t, trainPilot.car)
  sim.x = f.x + f.dx * trainPilot.u - f.dz * trainPilot.w; sim.z = f.z + f.dz * trainPilot.u + f.dx * trainPilot.w; sim.heading = f.h + trainPilot.psi; sim.vx = f.dx * trainSpeed(t); sim.vz = f.dz * trainSpeed(t)
}
/** One tick of the train lock-on (called AFTER the trains were stepped): the state machine for the offer the caller chose (stranded travellers and docks come first: src/sim/dockFlow.ts interactOffer), and the pose it returns, if the flow has the ship. */
/** Q644: the steering that picks the side a ride is left toward: the pad's left stick / the keys and the touch steering stick, NOT tilt steering (a phone held a little askew would choose for the player; review). */
const leaveSteerNow = (padX: number): number => mergeControls({ throttle: 0, brake: 0, steerX: padX }, { throttle: 0, brake: 0, steer: touchOut.steer }).steerX
function runTrainFlow(x: { offer: TrainOffer | undefined; holdDown: boolean; busy: boolean; skip: boolean; lapse?: number; /** Q644: the move stick's steering axis (the side to leave a ride toward). */ steer?: number }): ReturnType<typeof stepTrainDock> {
  const none = { events: [] as TrainDockEvent[] }
  if (!trainsState || !world) { if (trainKinematic(trainDock)) { abortTrainDock(trainDock, trainsState); restoreCamera() } freeze.menu = false; return none }
  trainOfferNow = x.offer
  const r = stepTrainDock(trainDock, {
    offer: trainOfferNow, holdDown: x.holdDown, busy: x.busy, skip: x.skip, trains: trainsState,
    clearAt: trainClearAt,
    ship: { x: sim.x, z: sim.z, heading: sim.heading, vx: sim.vx, vz: sim.vz }, dt: 1 / 60, lapse: x.lapse, steer: x.steer,
  })
  freeze.menu = trainFrozen(trainDock) // (the world holds still from the next tick while the menu is up, and runs again as soon as the undocking starts)
  return r
}
/** A `dock` scene that starts docked (dock-menu): the village menu is up from the first frame. */
function enterSceneTrainDock(resume?: RideSave): void {
  const saved = !SCENE && persistent && world && !introPending ? resume : undefined // (Q597, Pavel 2026-11-22: "a reload should put me back to riding in the same car")
  const savedT = saved && trainsState?.trains[saved.train]
  const d = SCENE?.trainDock ?? (savedT && savedT.sink === 0 && savedT.sinkDir === 0 ? { train: saved.train, car: CONSISTS[savedT.kind].length - 1, side: saved.side, at: 'riding' as const } : undefined) // (beside the last car, coupled at once; a sunk train: the run's own place, beside where the train was)
  if (!d || !trainsState || (d.at !== 'locked' && d.at !== 'riding')) return
  if (d.at === 'riding') { // (Q597: the ride scene, a reload mid-ride: straight into the train, no menu, no coupling scene; a train that cannot take it: the boat stays where the run left it, nothing said)
    const fit = boatFit(playerShipOffs(), TUNING.collision.hullRadius), p = resumeRide(trainDock, trainsState, d.train, d.side, { ...fit, hw: TUNING.collision.hullRadius })
    if (p) { jumpWatch.respawn('player'); applyDockPose(p); trainPilot = undefined; freeze.menu = false; dockCam = undefined }
    return
  }
  lockNow(d.train, d.car, d.side)
}
/** Puts the ship straight into the train menu beside car `car` of train `train` (a scene, the screenshot hook). */
function lockNow(train: number, car: number, side: 1 | -1): void {
  if (!trainsState?.trains[train]) return
  jumpWatch.respawn('player')
  const p = lockAt(trainDock, trainsState, train, car, side)
  applyDockPose(p); dockCam = { yaw: sim.heading, pitch: 0.4, distance: dockPole() }; dockLife = 0; trainPilot = undefined; freeze.menu = true; cam?.snap()
}
/** Q475: a new game starts DOCKED at the home village's first dock in the sailboat, the dock flow in its 'docked' phase (like a scene that starts docked): the mayor's intro conversation, then the village list. */
function enterIntroDock(): void {
  const w = world?.villages[0], f = w ? dockFrame(w.village, 0, 0) : undefined
  if (!w || !f || !speakerViewNow('mayor', 0)) { finishIntro(); return } // (no home dock or no mayor to speak: nothing to play the intro with; it counts as done so the world saves)
  jumpWatch.respawn('player')
  dockAt(dock, f)
  applyDockPose({ ...f.moor, vx: 0, vz: 0 })
  cam?.snap()
  dockCam = { yaw: f.moor.heading, pitch: 0.4, distance: dockPole() }
  resetVisitList(); visitScreen = 'top'; pendingTalks = []
  talk = newTalk(introTalk(0, w.name))
}
function enterSceneDock(): void {
  const ride = pendingRide // (Q597: the ride the page was loaded with is used once, here: a new game, a scene or a reset drops it)
  pendingRide = undefined
  if (openingRun) { parkOpeningShip(); return } // (Q773: the opening's own worlds: the ship parked at the home dock, the Mayor comes when it ends)
  if (!SCENE && introPending) { enterIntroDock(); return }
  enterSceneTrainDock(ride)
  const d = SCENE?.dock
  const f = d && d.at === 'docked' ? dockFrameOf(d.village, d.slot) : undefined
  if (!f) return
  dockAt(dock, f)
  dockCam = { yaw: f.moor.heading, pitch: 0.4, distance: dockPole() }
  resetVisitList(); visitScreen = SCENE?.race?.at === 'mayor' || SCENE?.race?.at === 'report' || SCENE?.photoReq?.at === 'mayor' || SCENE?.photoReq?.at === 'show' || SCENE?.trophy?.at === 'mayor' || SCENE?.builder?.at === 'mayor' || SCENE?.operator?.at === 'mayor' ? 'mayor' : 'top'; pendingTalks = [] // (Q239: the race scenes open on the Mayor's screen)
  if (SCENE?.almanac === 'all') { openQuests(); bookTab = bookTabsNow().indexOf('almanac'); const q = questWorldNow(); if (q) setBookFocus(firstRowOf(questMenuRows(q))) } // (Q544: the Almanac scene: the Logbook is open on the Almanac)
  if (SCENE?.talk === 'sailTips') talk = newTalk(sailTipsTalk(d!.village, sailTipsButtonsNow(), pointsLeft(playerSkills))) // (Q545: the first-sail tips scene)
  if (SCENE?.talk === 'intro') talk = newTalk(introTalk(d!.village, world!.villages[d!.village]!.name)) // (Q475: the new game's scene)
  if (SCENE?.talk === 'choices') talk = newTalk(choicesTestTalk(d!.village)) // (Q591 slice 8: the several-replies test)
  if (SCENE?.talk === 'welcome') talk = newTalk(welcomeTalk(d!.village, world!.villages[d!.village]!.name, true)) // (Q470: the conversation scene: the first-visit welcome)
  if (marinaOfVi(d!.village) !== undefined) return // (Q238 slice 2: a houseboat village has no travellers, no mayor, no harbour: the menu alone)
  stepOffHere(d!.village, true) // (Q550: travellers of other villages step off, as in a real docking)
  if (SCENE?.visit === 'events') homeAtDock(d!.village, true) // (Q549: the 'back home' message first, then the welcome)
  if (SCENE?.harbour && world) { // (Q471: the Harbour master has something to do: the sand ship's hull is damaged and a traveller waits at this village's pier)
    if (hasHull(playerVessel)) playerHull = Math.max(1, hullMax(playerVessel) - 3)
    const st = strandedList.find((c) => c.home !== d!.village)
    if (st) scatter = { ...scatter, waiting: [...scatter.waiting.filter((x) => x.id !== st.id), { id: st.id, vi: d!.village }] }
  }
}
/** The scripted camera while the ship docks, lies at the dock and leaves (src/sim/dockCamera.ts): eased toward the target every tick. */
function updateDockCamera(): void {
  if (trainKinematic(trainDock) && trainsState?.trains[trainDock.train]) { // Q312: on the outer side of the ship, the train beyond it (src/sim/dockCamera.ts trainCamTarget)
    if (trainRiding(trainDock)) return // (Q597: riding, the player's own camera)
    const own = dockCam ?? { yaw: sim.heading, pitch: 0.4, distance: dockPole() }, p = trainDock.path, tp = trainDock.phase, phase = (tp === 'coupling' || tp === 'uncoupling' ? 'undocking' : tp === 'catchup' ? 'chase' : tp) as TrainCamPhase // (Q597: coupling and leaving are one swing each, like the undocking)
    dockLife += 1 / 60
    const cut = nextShot(`t${phase}`, phase === 'approach' ? dockShot(phase, dockLife) : 1, 0) // (the train undocking, 2.5 s, is one swing: no cut)
    const tr = trainsState.trains[trainDock.train]!, fh = (trainDock.slot ? slotFrame(tr)?.h : undefined) ?? carFrame(tr, trainDock.car).h
    const at = (alt: boolean): CamPose => trainCamTarget(phase, fh, trainDock.side, phase !== 'locked' && p ? (trainDock.span && tp === 'coupling' ? (trainDock.span.before + trainDock.t) / trainDock.span.total : trainDock.t / p.T) : 0, dockLife, own, sim.heading, alt)
    let tgt = at(camAlt)
    if (cut && phase === 'locked' && !camAlt && yawGap(cam.yaw, tgt.yaw) < CUT_MIN) { camAlt = true; tgt = at(true) } // (a cut onto nearly the same view reads as a jump: the mirror view)
    moveCam(tgt, cut)
    return
  }
  if (!dock.frame) return
  const own = dockCam ?? { yaw: sim.heading, pitch: 0.4, distance: dockPole() }, f = dock.frame
  dockLife += 1 / 60
  const phase = dock.phase === 'docking' ? 'docking' : dock.phase === 'undocking' ? 'undocking' : 'docked'
  const prog = dock.plan && dock.run ? planProgress(dock.plan, dock.run) : 0, cut = nextShot(phase, dockShot(phase, dockLife), prog)
  let tgt = dockCamTarget(phase, f, prog, dockLife, own, sim.heading, camFrom, camAlt)
  if (cut && phase === 'docked' && !camAlt && yawGap(cam.yaw, tgt.yaw) < CUT_MIN) { camAlt = true; tgt = dockCamTarget(phase, f, prog, dockLife, own, sim.heading, camFrom, true) }
  moveCam(tgt, cut)
}
/** Q436: notes the shot the scripted camera shows now; true when it must CUT to it (asked for by an event, or a new shot within the same phase). `prog` = the progress, kept as where the closing shot began. */
function nextShot(phase: string, shot: 0 | 1, prog: number): boolean {
  const key = `${phase}:${shot}`
  let cut = camCut
  if (key !== camShot) {
    if (camShot.startsWith(`${phase}:`)) cut = true
    if (phase !== 'docked' && phase !== 'tlocked') camAlt = false
    camFrom = shot === 1 ? prog : 0
    camShot = key
  }
  camCut = false
  return cut
}
/** The scripted camera toward `tgt`: eased, or at once (a cut: the pole, the ground lift and the rock pull-in start afresh at the ship's new place). */
function moveCam(tgt: CamPose, cut: boolean): void {
  if (cut) { cutCamera(tgt); return }
  const c = blendCam({ yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }, tgt, 1 / 60)
  cam.yaw = c.yaw; cam.pitch = c.pitch; cam.distance = c.distance
}
function cutCamera(p: CamPose): void { shotAim = undefined; cam.yaw = p.yaw; cam.pitch = p.pitch; cam.distance = p.distance; lift = 0; occlusion.occl = 1; cam.snap() }
// ---- Q660 S1b / S2: PHOTOGRAPHY (src/sim/photoUi.ts; the camera is Harold's gift: src/sim/characters.ts)
const saveCharsNow = (): void => { if (persistent && world && !UTOPIA) saveCharacters(world.seed, charStates) }
/** Q660 S2 (Pavel 2026-11-24): the player owns a camera once Harold has handed it over (his first quest); no photo, no photo row and no photo button before that. */
const cameraNow = (): boolean => hasCamera(charStates)
const bookTabsNow = (): readonly BookTab[] => bookTabs(cameraNow(), anyRaced(raceBook)) // (Q688: no Photos tab before Harold's camera; `bookTab` indexes THIS list)
const curBookTab = (): BookTab => { const t = bookTabsNow(); if (bookTab >= t.length) bookTab = 0; return t[bookTab]! } // (a camera lost while the Logbook is open, e.g. a load: never a hidden tab)
/** Everything that can be photographed now, with a point to aim at: the explored lighthouses (the tower's middle), the found villages, the trains seen, the trade ships and herds in sight, Chubs and the house cats in sight, and (Q342) the ghost ship, the big cats and the sand fish. */
function photoCandidates(): { key: SubjectKey; name: string; x: number; y: number; z: number }[] {
  const out: { key: SubjectKey; name: string; x: number; y: number; z: number }[] = []
  if (!world) return out
  lighthouseList.forEach((l, i) => { if (explored.bits[cellIndex(explored, l.x, l.z)] === 1) out.push({ key: `lh:${i}`, name: characterText(isFallen(l) ? 'subjLighthouseFallen' : 'subjLighthouse'), x: l.x, y: (l.baseY + lampPos(l).y) / 2, z: l.z }) })
  world.villages.forEach((v, vi) => { if (discovery.found.includes(vi)) out.push({ key: `v:${vi}`, name: v.name, x: v.village.cx, y: heightAt(SEED, v.village.cx, v.village.cz) + 5, z: v.village.cz }) })
  if (trainsState) for (const i of seenTrains(storyFlags.trains, almanac.unlocked.includes('trains'), trainsState.trains.length)) { const t = trainsState.trains[i]!; out.push({ key: `train:${i}`, name: characterText('subjTrain'), x: t.x, y: heightAt(SEED, t.x, t.z) + 3, z: t.z }) }
  for (const t of traffic.ships) if (!/^(pirate|ghost)/.test(t.hull) && canSeeAt(t.x, t.z)) out.push({ key: `ship:${t.id}`, name: characterText('subjShip'), x: t.x, y: heightAt(SEED, t.x, t.z) + 3, z: t.z })
  for (const h of agents.animals?.herds ?? []) if (canSeeAt(h.x, h.z)) out.push({ key: `herd:${h.id}`, name: characterText('subjHerd'), x: h.x, y: heightAt(SEED, h.x, h.z) + 2, z: h.z })
  const hv = haroldOf(world)?.vi
  for (const g of agents.pets?.groups ?? []) { // (Chubs is member 0 of HAROLD's group, at its centre: that group is named by him; the others are 'a house cat')
    const v = world.villages[g.vi]?.village, isChubs = g.vi === hv
    if (v && canSeeAt(g.x, g.z)) out.push({ key: isChubs ? 'chubs' : `pet:${g.id}`, name: characterText(isChubs ? 'subjChubs' : 'subjHouseCat'), x: g.x, y: groundAt(v, g.x, g.z) + (isChubs ? 0.4 : 0.2), z: g.z })
  }
  // Q342 (Pavel 2026-11-27: new subjects): the ghost ship while it shows (the haunting's own rule), each group of big cats in sight, and the school of sand fish (at its centre; it exists only near a fast ship)
  if (ghostOn && ghostNow && ghostNow.alpha > TUNING.ghost.photoAlpha) out.push({ key: 'ghost', name: characterText('subjGhost'), x: ghostNow.x, y: ghostNow.y + 3, z: ghostNow.z })
  for (const k of agents.animals?.cats ?? []) if (canSeeAt(k.x, k.z)) out.push({ key: `bigcat:${k.id}`, name: characterText(k.species === 'lion' ? 'subjLions' : 'subjTigers'), x: k.x, y: heightAt(SEED, k.x, k.z) + 1.5, z: k.z })
  const fish = schoolState.school?.fish ?? []
  if (fish.length) { const fx = fish.reduce((a, f) => a + f.x, 0) / fish.length, fz = fish.reduce((a, f) => a + f.z, 0) / fish.length; out.push({ key: 'sandfish', name: characterText('subjSandfish'), x: fx, y: heightAt(SEED, fx, fz) + 1, z: fz }) }
  for (const m of seenMarinas()) out.push({ key: `marina:${m.index}`, name: m.name, x: m.cx, y: heightAt(SEED, m.cx, m.cz) + 4, z: m.cz }) // Q801: the houseboat villages (named by their own name), the rock villages and the treehouses / lookouts the player has found
  for (const o of foundOutcrops()) out.push({ key: `rock:${o.index}`, name: characterText('subjRock'), x: o.x, y: outcropGround(o, o.x, o.z) + 2, z: o.z })
  for (const { f, p } of foundTreehouses()) out.push({ key: `treehouse:${f.index}:${p.id}`, name: characterText(p.kind === 'lookout' ? 'subjLookout' : 'subjTreehouse'), x: p.x, y: p.y + 1.5, z: p.z })
  for (const q of trophyPlacesNow()) if (Math.hypot(q.x - sim.x, q.z - sim.z) < TUNING.trophies.glassRange && canSeeAt(q.x, q.z)) out.push({ key: `trophy:${q.id}`, name: characterText('subjTrophy'), x: q.x, y: q.y + cupMid(), z: q.z }) // Q802: a trophy, small: the spyglass finds it from far away
  const e = edithNow() // Q715: Edith, while half of her or more stands out of the sand ('a statue' until Harold has told her story)
  if (e) { const { shown, ground } = edithShowing(e); if (shown >= TUNING.edith.photoShow && canSeeAt(e.x, e.z)) out.push({ key: 'edith', name: characterText(haroldStage(charStates) >= 4 ? 'subjEdith' : 'subjStatue'), x: e.x, y: (ground + e.top) / 2, z: e.z }) }
  return out
}
const capFirst = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1) // (the subject names read mid-sentence, 'a lighthouse'; the panel's labels start a line)
/** The button that opens the spyglass on this device (the touch Glass button, the pad's R3, the key Y): Harold's request points at it (Q678). */
const glassButtonName = (): string => { const fam = currentPadFamily(); return touchWidgets() ? glassText('touchGlass') : devices.last === 'pad' && fam ? padStickClickName(fam) : CONTROLS_TEXT.buttons.spyglassKey }
/** Harold's quest rows (src/sim/quests.ts QuestWorld.extra): at stage 1 'Photograph Chubs for Harold' (waypoint: the cats' home), at stage 2 'Show Harold the photo' (waypoint: his village); Q715: at 4 / 5 'Photograph Edith for Harold' (waypoint: her place), at 6 'Show Harold the photo of Edith'. */
function characterQuestRows(): QuestRow[] {
  const h = world ? haroldOf(world) : undefined, hw = h ? world!.villages[h.vi] : undefined, g = agents.pets?.groups.find((q) => q.vi === h?.vi)
  return [...(h && hw ? haroldRows(haroldStage(charStates), { name: hw.name, x: hw.village.cx, z: hw.village.cz }, g ? { x: g.hx, z: g.hz } : undefined, glassButtonName(), edithNow()) : []), ...builderQuestRows(), ...operatorQuestRows()]
}
/** Q769: the builder's Quests rows (src/sim/quests.ts builderRows): only while the job is open and a lighthouse lies fallen; the first row needs the fallen lighthouse's map cell explored. */
function builderQuestRows(): QuestRow[] {
  const b = world ? builderOf(world) : undefined, bw = b ? world!.villages[b.vi] : undefined, l = fallenNow()
  if (!world || !b || !bw || !l || !repairJobOpen()) return []
  const site = repairSpotNow(l), forest = timberSpotsNow().sort((a, c) => Math.hypot(a.x - sim.x, a.z - sim.z) - Math.hypot(c.x - sim.x, c.z - sim.z))[0] // (the waypoint of the lumber row: the work spot when lumber is aboard, else the nearest known forest or log)
  return builderRows(builderStage(charStates), explored.bits[cellIndex(explored, l.x, l.z)] === 1, { name: bw.name, x: bw.village.cx, z: bw.village.cz }, builderNameNow(), site, TUNING.lighthouses.repairLumber, { pile: repairPile, aboard: dockProg.timber, forest })
}
/** Q770: the keeper's Quests rows (src/sim/quests.ts operatorRows): while the Night Watch is dark; the first row needs its map cell explored. */
function operatorQuestRows(): QuestRow[] {
  const o = world ? operatorOf(world) : undefined, ow = o ? world!.villages[o.vi] : undefined, l = nightWatchNow()
  if (!world || !o || !ow || !l || l.lit) return []
  return operatorRows(operatorStage(charStates), explored.bits[cellIndex(explored, l.x, l.z)] === 1, { name: ow.name, x: ow.village.cx, z: ow.village.cz }, operatorNameNow(), nightWatchSpotNow(l))
}
/** Q660 review: where the spyglass may open (it was the photo panel's gate): free sailing as `canMeet` has it (no scene, boarding, landing, blackout, menu, dock or train in the way), minus the pirate parts, and not while riding a train. */
function photoGate(): boolean {
  return !!world && !blackout && !outScene && !titleUp && !pause.paused && !pause.map && !questsOpen && !shipKin() && !vig && !tour && !buildScene() && !boarding && !landing && !anyCine() && !anyMenu() && !fight
    && (dock.phase === 'idle' || dock.phase === 'prompt' || dock.phase === 'holding') && (trainDock.phase === 'idle' || trainDock.phase === 'prompt' || trainDock.phase === 'holding') && !trainRiding(trainDock)
}
/** The name of the village nearest (x, z), or '' with no world. */
function nearestVillageName(x: number, z: number): string {
  let nearest = '', bd = Infinity
  if (world) for (const v of world.villages) { const d = Math.hypot(v.village.cx - x, v.village.cz - z); if (d < bd) { bd = d; nearest = v.name } }
  return nearest
}
/** What a subject is called in the stored photo and in the spyglass: a village by its name, anything else 'A trade ship near Saltwick'. */
function subjectTitle(c: { key: string; name: string; x: number; z: number }): string {
  const nearest = ownNamed(c) ? '' : nearestVillageName(c.x, c.z)
  return nearest ? photoText('near', { what: capFirst(c.name), village: nearest }) : capFirst(c.name)
}
/** Q676: the world's shelf as the game knows it without waiting for IndexedDB (names, keys and counters only): the shutter refuses a free photo on a full roll AT ONCE, and a second photo of a subject opens the retake choice. Refreshed when the spyglass opens, after every put / delete, and when the Photos tab loads; changed at once by what the shutter / the Delete does. Empty where nothing is kept (a test scene, Utopia, no store). */
let shelfNow: { seed: number; photos: ShelfPhoto[] } | undefined
const shelfCache = (): readonly ShelfPhoto[] => (world && shelfNow?.seed === world.seed ? shelfNow.photos : [])
const shelfKept = (): boolean => !!world && !UTOPIA && !SCENE && photoStore.available
/** Bumped by every refresh and every change the game makes itself: a list that comes back after a newer one (or after a local change) is dropped (the put / delete that made the change refreshes again when it is written). */
let shelfSeq = 0
/** The cache is known for this world (a refresh has landed or the game has set it): until then the shutter waits (it must not replace a subject's photo unasked or pass a full roll). */
const shelfKnown = (): boolean => !!world && shelfNow?.seed === world.seed
/** Sets the cache by a change the game makes itself (the shutter, Delete). */
function setShelf(seed: number, photos: ShelfPhoto[]): void { shelfSeq++; shelfNow = { seed, photos } }
function refreshShelf(): void {
  if (!world || UTOPIA || SCENE) return
  const seed = world.seed, my = ++shelfSeq
  void photoStore.list(seed).then((l) => { if (world?.seed === seed && my === shelfSeq) shelfNow = { seed, photos: l.map(({ key, name, order, short }) => ({ key, name, order, ...(short ? { short } : {}) })) } })
}
/** Keeps a photo (a subject's key, or ROLL_NEW for the roll): the cache knows it at once, the store when it has written it. */
function keepPhoto(seed: number, key: string, name: string, blob: Blob, short?: string): void {
  if (world?.seed === seed) setShelf(seed, withPhoto(shelfCache(), key, name, short))
  void photoStore.put(seed, key, name, blob, short).then((ok) => { if (!ok && key === ROLL_NEW && photoStore.available && world?.seed === seed) notify(photoText('rollFull'), 3); refreshShelf() }) // (the store refused it after all: a full roll the cache did not know of)
}
/** What a subject photo of `key` is stored as: its name and the short label (the half-width rows on a phone). */
/** Q342 (Pavel 2026-11-27): a pirate's generic photo entry is its size. */
const PIRATE_SIZE: Record<string, 'small' | 'medium' | 'large'> = { pirateSmall: 'small', pirateMedium: 'medium', pirateLarge: 'large' }
function photoNameOf(key: SubjectKey, cand?: { key: string; name: string; x: number; z: number }): { name: string; short?: string } {
  const c = cand ?? photoCandidates().find((x) => x.key === key) // (Q342: a pirate photo's key is its size, `pirate:small`: the glass hands over the ship it saw, `cand`, which names it)
  const nearest = c && !ownNamed(c) ? nearestVillageName(c.x, c.z) : '' // (Chubs is just 'Chubs', Edith 'Edith' once named; the stored name tells two photos of a kind apart: 'A trade ship near Saltwick')
  const short = c && nearest ? photoText('shortNear', { what: PHOTO_SHORT[key] ?? PHOTO_SHORT[key.split(':')[0]!] ?? capFirst(c.name), village: nearest }) : undefined
  return { name: c ? subjectTitle(c) : key, ...(short ? { short } : {}) }
}
/** Q674 (Pavel 2026-11-25, "Two rows, press"): a second photo of a subject that already has one. The world is still frozen in the spyglass: the NEW shot and the OLD picture side by side and two rows, 'Keep the new one' (focused first) and 'Keep the old one'; a single press chooses. Circle / Esc / Backspace / Y / the touch Back = keep the old one. `ready` = both pictures are decoded and the rows work; the glass does not aim, zoom or shoot while this is up. */
interface Retake { seed: number; key: SubjectKey; name: string; short?: string; ready: boolean; blob?: Blob; oldImg?: ImageBitmap; newImg?: ImageBitmap; list: MenuListState; pointer: ReturnType<typeof newPointer> }
let retake: Retake | undefined
const RETAKE_SPEC: MenuSpec = { id: 'retake', rows: [{ id: 'new', label: photoText('keepNew'), enabled: true }, { id: 'old', label: photoText('keepOld'), enabled: true }], choose: 'press', circle: 'none', limit: 2 }
function closeRetake(): void { retake?.oldImg?.close(); retake?.newImg?.close(); retake = undefined }
/** The retake is over: `keepNew` stores the new shot in the old one's place, else it is dropped (the old photo stays). */
function resolveRetake(keepNew: boolean): void {
  const r = retake
  if (!r) return
  if (keepNew && r.blob) keepPhoto(r.seed, r.key, r.name, r.blob, r.short)
  closeRetake()
  uiPlay(keepNew ? 'select' : 'back')
}
/** The shot of `key` has been captured (`blob`): decode the old one of the shelf and the new one, then show the panel; with no old picture on the store after all, the new one is simply kept. */
async function readyRetake(r: Retake, blob: Blob): Promise<void> {
  r.blob = blob
  const old = (await photoStore.list(r.seed)).find((x) => x.key === r.key)
  if (retake !== r) return // (cancelled meanwhile: the glass closed)
  if (!old) { keepPhoto(r.seed, r.key, r.name, blob, r.short); closeRetake(); return }
  const decode = async (b: Blob): Promise<ImageBitmap | undefined> => { try { return await createImageBitmap(b, { resizeWidth: 480, resizeQuality: 'medium' }) } catch { try { return await createImageBitmap(b) } catch { return undefined } } }
  const [oi, ni] = await Promise.all([decode(old.blob), decode(blob)])
  if (retake !== r) { oi?.close(); ni?.close(); return }
  r.oldImg = oi; r.newImg = ni; r.ready = true
  Object.assign(r.list, newMenuList(RETAKE_SPEC)); Object.assign(r.pointer, newPointer()) // (latched: a Cross held from before does nothing until released)
}
/** The shutter has just been pressed on `key`: the picture of the 3D canvas (no panel, no labels, no flash: those are the 2D overlay) is taken at the end of this frame and kept, one per subject per world; a subject that already has one (Q674) asks first. */
function onPhotoTaken(key: SubjectKey, choose: boolean, cand?: { key: string; name: string; x: number; z: number }): void {
  if (!world || UTOPIA || SCENE) return // (a test scene or Utopia keeps nothing)
  const seed = world.seed, { name, short } = photoNameOf(key, cand)
  const r: Retake | undefined = choose ? { seed, key, name, ...(short ? { short } : {}), ready: false, list: newMenuList(), pointer: newPointer() } : undefined
  retake = r
  requestPhotoCapture((blob) => { // (the 3D picture of this frame's end, no UI: src/photoCapture.ts; kept in IndexedDB, off the frame; no store: not kept)
    if (!blob) { if (retake === r) closeRetake(); return }
    if (r) { if (retake === r) void readyRetake(r, blob); return }
    keepPhoto(seed, key, name, blob, short)
  })
}
/** The shutter on the subject `key`: the picture is kept (one per subject; a second one asks which to keep: `choose`), a flash, no toast of its own; the exceptions are Harold's quests (a photo of Chubs, Q715: of Edith, while he waits for it moves the quest on: 'Show Harold the photo') and, Q342, a Mayor's accepted photo request of that kind (`creditPhotoRequests`: one notice naming the Mayor's village). */
function takePhoto(key: SubjectKey, choose = false, cand?: { key: string; name: string; x: number; z: number }): void {
  onPhotoTaken(key, choose, cand)
  photoFlash = 0
  const r = key === 'chubs' ? haroldStep(haroldStage(charStates), 'photo') : key === 'edith' ? haroldStep(haroldStage(charStates), 'photoEdith') : undefined
  if (r?.changed) {
    charStates = withHaroldStage(charStates, r.stage); saveCharsNow()
    notify(characterText(key === 'edith' ? 'toastEdith' : 'toastChubs'), 4)
    if (key === 'edith' && !waypoint) activateQuest('harold:showEdith', characterText('toastEdith')) // (Q833, Pavel 2026-12-01: her waypoint clears on arrival, so the photo sets the next one, Harold's village; a waypoint still set (a far shot through the glass) moves on by itself, checkQuestWaypoint)
  }
  creditPhotoRequests(key)
}
/** Q342: a photo of `key` is a photo of its KIND for every Mayor's accepted request (credited at the shutter, even if the retake keeps the old picture); a night request needs a shot at night (the night factor of the day clock; the glass freezes the world and the clock). One notice naming the Mayors' villages: the request has moved on. */
function creditPhotoRequests(key: SubjectKey): void {
  if (key.startsWith('trophy:')) { creditTrophy(Number(key.slice(7))); return } // (Q802: a trophy is found by the photo, and paid at any Mayor: not a request)
  const kind = kindOfSubject(key)
  if (!kind || !world) return
  const lh = kind === 'lh' ? lighthouseList[Number(key.slice(3))] : undefined
  if (kind === 'lh' && !(lh && isFallen(lh))) return // (Q785, Pavel 2026-11-29: "daytime photo of the ruins?": only the fallen lighthouse counts)
  const before = photoBook
  photoBook = creditPhoto(photoBook, kind, daylightAt(ghostClock()).night >= TUNING.photoRequests.nightMin, (g) => { const vi = giverVillage(g); return vi === undefined ? [] : photoLadderNow(vi) })
  if (photoBook === before) return
  savePhotoReqNow()
  const names = [...new Set(photoBook.requests.filter((r, i) => before.requests[i]!.state !== r.state).map((r) => giverVillage(r.giver)).flatMap((vi) => (vi !== undefined && world!.villages[vi] ? [world!.villages[vi]!.name] : [])))]
  if (names.length) notify(photoReqText('toastTaken', { village: names.join(', ') }), 4)
}
/** Q678: a FREE photo (the roll): nothing is centred, or what is centred is out of the photo range (Q342: a pirate ship is a subject now). Stored as the next `roll:<n>` (never replaced, never dropped: Q676 a full roll refuses the shutter before this) named after what is centred, else 'A view near <the village nearest where the crosshair points>'. No job is credited. */
function takeFreePhoto(c: GlassCand | undefined, eye: EyePose): void {
  photoFlash = 0
  if (!world || UTOPIA || SCENE) return // (a test scene or Utopia keeps nothing)
  const seed = world.seed
  const at = c ? undefined : groundHit(eye, viewDir(eye, glass.yaw, glass.pitch), (x, z) => heightAt(SEED, x, z)) ?? { x: sim.x, z: sim.z }
  const { name, short } = photoNames(c, c ? nearestVillageName(c.x, c.z) : nearestVillageName(at!.x, at!.z))
  setShelf(seed, withPhoto(shelfCache(), ROLL_NEW, name, short)) // (counted at once: two quick shots cannot pass a full roll)
  requestPhotoCapture((blob) => { if (blob) keepPhoto(seed, ROLL_NEW, name, blob, short); else refreshShelf() }) // (the 3D picture only: the glass's mask is a 2D overlay)
}
/** Q678: Square / F / the touch PHOTO button in the spyglass. Without Harold's camera nothing happens. What is centred, within the photo range, is a SUBJECT photo (Harold's quest for Chubs and the Mayors' accepted photo requests are credited: takePhoto; a pirate ship is the subject of its size, `pirate:<size>`, Q342); anything else is a free photo. Q676: a free photo on a full roll is refused (no photo, no flash, a notice and the 'back' sound). Q674: a subject photo of a subject already on the shelf asks which one to keep. */
function takeGlassPhoto(): void {
  const eye = lookPose?.eye
  if (!eye || !shutterReady(cameraNow(), glass.on, photoFlash >= 0, !!retake)) return
  const p = glassPick, shot = decidePhoto(p ? { key: p.cand.key, dist: p.dist } : undefined, TUNING.photo.range)
  if (shelfKept() && !shelfKnown()) { refreshShelf(); uiPlay('back'); return } // (the shelf is still being read, e.g. the first glass of a session: the shutter waits a moment rather than replace a photo unasked or pass a full roll)
  const verdict = decideShutter(shot, shelfCache(), shelfKept())
  if (verdict === 'refuse') { notify(photoText('rollFull'), 3); uiPlay('back'); return }
  uiPlay('select')
  if (!SCENE && !UTOPIA && !photoStore.available) notify(photoText('notKept'), 3) // (nothing keeps the picture: say so, the flash goes on)
  if (shot.kind === 'subject') takePhoto(shot.key as SubjectKey, verdict === 'choose', p?.cand)
  else takeFreePhoto(p?.cand, eye)
}
/** The words of a list of perks, joined: 'Pilot +2 while working'. */
function perkWords(perks: readonly Perk[]): string {
  return perks.map((x) => (x.kind === 'skill' ? characterText('perkSkill', { skill: SKILL_NAMES[x.skill], n: x.delta }) : '')).filter(Boolean).join(' and ')
}
// ---- Q677: THE SPYGLASS (src/sim/spyglass.ts, src/ui/spyglass.ts; Pavel 2026-11-24): a first person view from the masthead (Q678) with the world standing still (freeze.battle, like a fight: never two at once), the name of what is centred
let glass = newGlass()
/** What the glass can name, built when it opens (the world stands still): the photo list's subjects and the pirates in sight; whether each is hidden is worked out when it first comes under the reticle and kept. */
let glassCands: GlassCand[] = []
const glassSight = new Map<string, boolean>(), glassTitles = new Map<string, string>()
/** What is in the middle now and the lines that name it (empty: nothing named). */
let glassPick: { cand: GlassCand; dist: number } | undefined
let glassLines: string[] = []
/** Q814 / Q815: the glass's sway and depth-of-field state (src/sim/glassFx.ts); `glassFxMoving` / `glassFxTarget` are what stepGlassView last saw (the view being turned; the focus distance wanted), read when the post pass's numbers are set each tick. */
const glassFx = newGlassFx()
let glassFxMoving = false
let glassFxTarget = 100
let glassFxOff = false // (tests, screenshots: `__spike.glassFxOff(true)` draws the glass without the sway and the blur, for the before shots)
/** The share of the sway that shows: the pause menu's Rumble row (0 % = off, the game's one "stop the shaking" setting) and the OS's reduced-motion request (off). */
let reducedMotionMq: MediaQueryList | null | undefined // (cached: the glass asks every tick)
const reducedMotion = (): boolean => { try { if (reducedMotionMq === undefined) reducedMotionMq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null; return !!reducedMotionMq?.matches } catch { return false } }
const glassSwayScale = (): number => (reducedMotion() ? 0 : settings.rumbleStrength / 100)
/** Where the spyglass may open: free sailing as `photoGate` has it, not while look-around is up, not in Utopia; Q697: or riding a train, looking around from the boat or the tug (not trackside). */
const glassGate = (): boolean => !UTOPIA && ((photoGate() && !lookS.on) || rideGlassGate())
/** Q697 (Pavel 2026-11-24: "when attached to the train and viewing from the back of the boat, R3 should pause the world and behave as spyglass normally works. same for view from the front, but not trackview"). */
const rideGlassGate = (): boolean => !!world && lookS.on && lookS.view !== 'trackside' && trainRiding(trainDock) && !blackout && !outScene && !titleUp && !pause.paused && !pause.map && !questsOpen && !fight && !anyCine()
/** The eye the open glass looks from: the look-around view's eye while riding (Q697: the boat's deck or the tug), else the masthead. One source for the glass's view and the far anchor's ground point (S3), so they cannot drift apart. */
const glassViewEye = (): EyePose => (lookS.on && lookPose ? lookPose.eye : glassEyeNow())
const glassEyeNow = (): EyePose => glassEye({ x: sim.x, y: ship.pos3D.y, z: sim.z, heading: sim.heading }, playerVessel, (x, z) => heightAt(SEED, x, z))
const glassLayoutNow = (): ReturnType<typeof glassLayout> => glassLayout(mainCanvasSize.x, mainCanvasSize.y, battleScale(), touchWidgets(), touchWidgets() && touchDom ? touchDom.layout().safe : undefined)
/** The things the glass names: the photo list's subjects (what is known and in sight) and the pirate ships in sight, each with its size by the key's prefix. */
function glassCandidates(): GlassCand[] {
  const R = TUNING.spyglass.radius, out: GlassCand[] = photoCandidates().map((c) => ({ ...c, r: R[c.key.split(':')[0]!] ?? 6 }))
  if (piratesOn) for (const q of pirates.ships) if (q.state !== 'beaten' && canSeeAt(q.x, q.z) && inSight(q)) out.push(isNamedBand(q.id) // (Q771: a named ship is its own subject: its name, its own photo `named:<k>`, its crew's tilt)
    ? { key: `named:${namedK(q.id)}`, name: namedName(namedK(q.id)), x: q.x, y: heightAt(SEED, q.x, q.z) + 3, z: q.z, r: R.named ?? 6, crew: crewOfBand(q.id, () => pirateSkills(SEED, q.id, q.hull)) }
    : { key: `pirate:${PIRATE_SIZE[q.hull]}:${q.id}`, name: glassText(q.hull === 'pirateSmall' ? 'subjPirateSmall' : q.hull === 'pirateLarge' ? 'subjPirateLarge' : 'subjPirateMedium'), x: q.x, y: heightAt(SEED, q.x, q.z) + 3, z: q.z, r: R.pirate ?? 6, crew: pirateSkills(SEED, q.id, q.hull) })
  return out
}
/** Q678: the player's own boat is hidden while the spyglass is open (the eye is at the masthead, the boat would be all you see): the sand ship's model and its sails, logo and damage marks, the dinghy / sailboat hull and its sail logo, the cannons, the lantern posts and glows (the lights stay) and every crew member and character on the deck (updateCharacters drops the `player:` ones while it is open). `on` false brings everything back. */
function hideOwnBoat(on: boolean): void {
  if (isShipTier(playerVessel)) showDeep(ship, !on)
  setShipLanternsHidden(on) // (the posts go with the hull)
  setShipFlamesOut(on || glass.on || !!glassFly) // (Pavel 2026-11-25: the lantern's FLAME alone is the first thing to go out as the flight up starts and the last to come back as the flight down ends; the post stays with the hull)
}
function openGlass(): void {
  if (glass.on) return
  if (!glassGate()) { uiPlay('back'); return }
  startGlass(glass, lookS.on ? lookS.yaw : wrapAngle(cam.yaw - sim.heading)) // (the way the orbit camera looked, from the masthead; Q697: riding, the way the look-around view looks, from its eye)
  if (lookS.on) glass.pitch = lookS.pitch
  freeze.battle = true
  if (camPoseNow) { glassFly = startFly('in', camPoseNow, glassFly); setShipFlamesOut(true) } // (the camera flies up to the masthead; the lantern's flame goes out first, the boat hides near the top, the scope and its controls come on arrival)
  else hideOwnBoat(true)
  clearMessagesKeepNotice(); stopRumble()
  fovNow = undefined
  glassCands = glassCandidates(); glassSight.clear(); glassTitles.clear(); glassPick = undefined; glassLines = []
  refreshShelf() // (Q676: the roll's count and the subjects with a photo, read before the first shutter)
  uiPlay('select')
}
function closeGlass(silent = false): void {
  closeRetake() // (Q674: a retake choice pending when the glass closes keeps the old photo)
  endGlass(glass)
  if (!silent && camPoseNow) glassFly = startFly('out', camPoseNow, glassFly) // (the camera flies back down from where it is (closed while flying up: it turns back); the boat shows again 40 % of the way down)
  else { glassFly = undefined; hideOwnBoat(false) }
  freeze.battle = !!(fight?.aim || fight?.show) // (never unfreezes a fight's panel that opened meanwhile)
  lookPose = undefined; fovNow = undefined
  glassPick = undefined; glassLines = []
  if (!silent) uiPlay('back')
}
/** The line of sight from the glass's eye to `c` is blocked (the ground, a mesa, a collider), kept per subject while the world stands still. */
function glassHidden(c: GlassCand, eye: EyePose): boolean {
  let h = glassSight.get(c.key)
  if (h === undefined && c.key.startsWith('trophy:')) { const t = world ? getTrophies(world.seed)[Number(c.key.slice(7))] : undefined; h = t ? trophyHidden(SEED, t, eye, c, colliders) : false; glassSight.set(c.key, h) } // (Q802: the cup's own small radius, and a rock village's walls)
  if (h === undefined) { const l = c.key.startsWith('lh:') ? lighthouseList[Number(c.key.slice(3))] : undefined; h = sightHidden(SEED, eye.x, eye.y, eye.z, c, colliders, l && l.source === 'mesa' ? l.ref : -1); glassSight.set(c.key, h) }
  return h
}
/** The lines that name what is in the middle: its name and distance and, for a pirate ship, its crew's skills and (at most one good and one bad) traits. */
function glassLinesOf(p: { cand: GlassCand; dist: number }): string[] {
  const c = p.cand
  let title = glassTitles.get(c.key)
  if (title === undefined) { title = subjectTitle(c); glassTitles.set(c.key, title) }
  const out = [glassText('nameLine', { what: title, n: Math.round(p.dist) })]
  if (c.crew) {
    out.push(glassCrewLine(c.crew))
    const ts = pirateTraits(c.crew), shown = [ts.find((t) => t.good), ts.find((t) => !t.good)].filter((t) => !!t).map((t) => TRAIT_NAMES[t!.id])
    if (shown.length) out.push(shown.join(', '))
  }
  return out
}
/** Q674: the retake panel laid out like an opened photo of the Logbook (src/sim/almanac.ts page: the text box over the last row slots, two buttons under it), without the tab strip: the NEW and the OLD picture side by side (each over its button) in the text box, each with its caption above. */
/** Q674: on a phone the panel keeps clear of the spyglass's Back button (the lever column's bottom right): the safe area less its width at the right. */
const retakeSafe = (l: ReturnType<NonNullable<typeof touchDom>['layout']> | undefined): Rect | undefined => { if (!l) return undefined; const s = menuSafe(l); return { ...s, w: Math.max(1, l.glassBack.x - 8 * l.scale - s.x) } }
function retakePageNow(): { lay: ReturnType<typeof villageMenuLayout>; slots: number; rects: ReturnType<typeof almanacPageRects>; old: Rect; nw: Rect; m: ReturnType<typeof almanacTextMetrics> } {
  const { t, l } = bookScreen(), slots = t ? bookListSlots() : 5, safe = retakeSafe(l), lay = villageMenuLayout(mainCanvasSize.x, mainCanvasSize.y, slots, t, l?.scale ?? 1, false, safe, false) // (desktop: a compact panel, 4 rows of text box)
  const sc = (l?.scale ?? 1) * (lay.fit ?? 1), m = almanacTextMetrics(t, sc), rects = almanacPageRects(lay, slots, 2), text = rects.text, gap = 14 * sc
  const room: Rect = { x: text.x + m.padX, y: text.y + m.padY + m.lineH, w: Math.max(1, text.w - 2 * m.padX), h: Math.max(1, text.h - 2 * m.padY - m.lineH) } // (the captions' line over the pictures)
  const w = Math.max(1, Math.min((room.w - gap) / 2, room.h * 16 / 9)), h = w * 9 / 16, x0 = room.x + (room.w - (2 * w + gap)) / 2, y0 = room.y + (room.h - h) / 2
  return { lay, slots, rects, nw: { x: x0, y: y0, w, h }, old: { x: x0 + w + gap, y: y0, w, h }, m } // (Pavel 2026-11-25: each picture over its own button: the NEW one left over 'Keep the new one', the OLD one right)
}
/** Q674: one tick of the retake choice: the rows on the shared menu core (Left / Right move: the two buttons sit side by side, Pavel 2026-11-25, Q713; a press chooses: Cross / Enter / a click / a tap), nothing while the pictures are being decoded. Circle / Esc / Backspace / Y / the touch Back are `act.glass.close`, handled where the glass closes. */
function stepRetake(act: Actions): void {
  const r = retake
  if (!r?.ready) return
  const pg = retakePageNow()
  if (!touchWidgets() && mouseWasPressed(0)) mouseSwallow = true // (a click on the panel is the panel's: the glass must not turn behind it)
  const res = runMenu(r.list, RETAKE_SPEC, { rows: [] }, { move: act.glass.choice.move, hold: act.glass.choice.hold }, { at: (x, y) => almanacPagePick(pg.rects, x, y), pointer: r.pointer })
  if (res.kind !== 'picked') return
  if (touchWidgets()) spendMenuFingers(touch)
  resolveRetake(res.row.id === 'new')
}
/** One tick of the open glass: zoom (D-pad / - = / wheel / pinch), turn (right stick, arrows / W A S D, mouse drag, finger drag: slower the more it magnifies), the eye on the masthead and the field of view; then what is in the middle. */
function stepGlassView(act: Actions): void {
  if (retake) { // (Q674: the glass stands as it is while the player chooses: no aim, zoom or shutter; the view's pose is put back every tick, as the look-around block above clears it)
    const eye = glassViewEye()
    lookPose = { eye, at: lookTarget(eye, glass.yaw, glass.pitch) }
    stepRetake(act); return
  }
  const K = TUNING.spyglass, dt = 1 / 60
  if (glassFly?.dir === 'in') { // (flying up to the masthead: the view it will open on, no aim, zoom or shutter yet)
    easeFov(glass, dt)
    const eye = glassViewEye()
    lookPose = { eye, at: lookTarget(eye, glass.yaw, glass.pitch) }
    glassPick = undefined; glassLines = []
    return
  }
  if (act.glass.zoom !== 0) stepZoom(glass, act.glass.zoom)
  if (mouseWheel !== 0) pinchZoom(glass, Math.exp(-mouseWheel * K.wheel))
  if (touchOut.zoom !== 1) pinchZoom(glass, touchOut.zoom)
  const turn = glassTurn(glass.zoom) * dt, z = glass.zoom
  let tx = 0, ty = 0 // right / up positive, rad
  const st = gamepadStick(1), kd = keyDirection()
  if (Math.hypot(st.x, st.y) > TUNING.camera.lookDeadzone) { tx += st.x * turn; ty += st.y * turn }
  tx += kd.x * turn; ty += kd.y * turn
  if (touchOut.lookDx !== 0 || touchOut.lookDy !== 0) { tx -= touchOut.lookDx * TUNING.touch.look / z; ty -= (TUNING.camera.invertY ? 1 : -1) * touchOut.lookDy * TUNING.touch.look / z } // (Q742, Pavel 2026-11-28: a finger dragged right moved the landscape LEFT, "unnatural": now the finger drags the LANDSCAPE both ways, like dragging a picture, whatever the Invert setting (it is for the sticks; turnGlass applies it, so it is undone here))
  if (!touchWidgets() && !mouseSwallow && mouseIsDown(0) && (mouseDeltaScreen.x !== 0 || mouseDeltaScreen.y !== 0)) { const t = mouseLookTurn(mouseDeltaScreen.x, mouseDeltaScreen.y, TUNING.camera.mouseLook, true); tx += t.yaw / z; ty += (TUNING.camera.invertY ? 1 : -1) * t.pitch / z } // (Q742, Pavel 2026-11-28: "please flip this in desktop as well": a mouse drag moves the LANDSCAPE like the touch drag, both ways, whatever Invert)
  if (tx !== 0 || ty !== 0) turnGlass(glass, tx, ty, TUNING.camera.invertY)
  glassFxMoving = tx !== 0 || ty !== 0 || act.glass.zoom !== 0
  const fov = easeFov(glass, dt), eye = glassViewEye() // (Q697: riding, the look-around view's eye (the boat's deck or the tug), worked out just before)
  lookPose = { eye, at: lookTarget(eye, glass.yaw, glass.pitch) }
  glassPick = centredSubject(eye, viewDir(eye, glass.yaw, glass.pitch), glassCands, pickCone(fov, glassLayoutNow().reticle, mainCanvasSize.y), K.range, (c) => glassHidden(c, eye))
  glassLines = glassPick ? glassLinesOf(glassPick) : []
  glassFxTarget = focusTarget(centreDepth(), glassFx.focus) // Q815 (Pavel 2026-11-30: "focus on the object in the center"): the rendered depth under the crosshair, not the named subject (src/render/centreDepth.ts)
  if (act.glass.photo) takeGlassPhoto()
}
/** Q497, the targeting panel: the UI scale and layout (src/sim/aimLayout.ts), the ship's pose for the view, the fight's poses, start and end. */
const battleScale = (): number => (touchWidgets() && touchDom ? touchDom.layout().scale : Math.max(0.5, Math.min(mainCanvasSize.x / 1280, mainCanvasSize.y / 720)))
const aimLayoutNow = (entries?: readonly StripId[], ships = 2): AimLayout => { const t = touchWidgets() && touchDom ? touchDom.layout() : undefined; return aimLayout(mainCanvasSize.x, mainCanvasSize.y, battleScale(), !!t, 0, entries, ships) }
/** Q558 S5: the pose the boat is SHOWN in: the sim's, plus the Fury's carry (yaw, pitch, roll) while it lifts the ship; `y` is the shown height (its lift included). The one source for the crew, the lanterns, the cannons, the sail logo and the dinghy / sailboat. */
const shownPose = (y: number): { x: number; z: number; heading: number; pitch: number; roll: number; y: number } => ({ x: sim.x, z: sim.z, heading: sim.heading + (poseOff()?.yaw ?? 0), pitch: sim.pitch + (poseOff()?.pitch ?? 0), roll: sim.roll + (poseOff()?.roll ?? 0), y })
const shipPoseNow = (): { x: number; z: number; heading: number; pitch: number; roll: number; y: number } => shownPose(ship.pos3D.y)
const pirateShipId = (p: Pirate): string => `pir:${p.id}`
/** The ships' flat poses for the fight's rules. */
const fightPoses = (F: NonNullable<typeof fight>): Poses => ({ 'you:0': { x: sim.x, z: sim.z, heading: sim.heading }, [foeId(F.foe)]: foePose2(F.foe) })
const piratePoseNow = (p: Pirate): ShipPose => placementAt(SEED, p, p.hull)
/** Q772 S2, the foe seam: the foe's fight ship id, its pirate (undefined for the base: every pirate-only call sits behind this), its flat pose for the rules and the picture's pose. The base stands still at its spot, its heading = the way its gate looks (the fight's heading convention: forward = (-sin h, -cos h)). */
const foeId = (e: Foe): string => (e.kind === 'pirate' ? pirateShipId(e.p) : BASE_SHIP_ID)
const foePirate = (e: Foe): Pirate | undefined => (e.kind === 'pirate' ? e.p : undefined)
const foePose2 = (e: Foe): { x: number; z: number; heading: number } => {
  if (e.kind === 'pirate') return { x: e.p.x, z: e.p.z, heading: e.p.heading }
  return (world ? baseFoePose(world.seed) : undefined) ?? { x: 0, z: 0, heading: 0 }
}
const foeShipPose = (e: Foe): ShipPose => {
  if (e.kind === 'pirate') return piratePoseNow(e.p)
  const sp = world ? baseSpot(world.seed) : undefined
  return { ...foePose2(e), y: sp?.y ?? 0, pitch: 0, roll: 0 }
}
/** A fight with pirate `p` (the dice from the world seed, the band and its fight count: a reload cannot re-roll) and the picture of it: nothing is on yet (`on` false) until a shot or hail is made or the pirate closes to the trigger. */
function makeFight(p: Pirate, seed: number, f?: Fight): void {
  if (!battleView || !hasHull(playerVessel)) return
  const fi = f ?? newFight(seed, [playerShip(playerVessel, { hull: playerHull, crew: aboardCrew().length, skills: fightSkills() }), pirateShip(p.hull, p.id, crewOfBand(p.id, () => pirateSkills(SEED, p.id, p.hull)))])
  fi.dust = localDust() // (a reloaded fight starts at 0: the first shot and the labels' odds must see the dust)
  fight = { f: fi, foe: { kind: 'pirate', p }, on: false, resolving: false }
  battleView.begin(p.hull, ship, shipPoseNow(), piratePoseNow(p), fi.seed, { vessel: playerVessel, enemyId: pirateShipId(p) })
}
/**
 * Q772 S3b: a fight with the pirate base (Pavel 2026-11-30): the player's ship against `baseShip` with the damage it was left with (`baseState`: walls and guns never repair), the dice from the world seed and how many fights it has had (saved with the base: a reload cannot replay a
 * shot). `saved` = a fight loaded from a save (resumeFight). The picture is the battle view's fixed-enemy mode with the base's rig. Nothing is on until `beginFight`.
 */
function makeBaseFight(saved?: Fight): void {
  if (!battleView || !world || !baseView || !hasHull(playerVessel) || !baseFightsVessel(playerVessel)) return
  const rig = baseRig(world.seed, () => silencedGuns(world!.seed, baseState.fallen))
  if (!rig) return
  if (!saved) { baseState = { ...baseState, fights: (baseState.fights ?? 0) + 1 }; if (persistent && !SCENE) saveBase(world.seed, baseState) }
  const fi = saved ?? newFight(hashString(`base:${world.seed}:${baseState.fights ?? 0}`), [playerShip(playerVessel, { hull: playerHull, crew: aboardCrew().length, skills: fightSkills() }), baseShip({ hull: baseState.hull, guns: { port: baseState.guns[0], starboard: baseState.guns[1] } })])
  fi.dust = localDust()
  fight = { f: fi, foe: { kind: 'base' }, on: false, resolving: false }
  syncBaseFight(fight)
  { const b = shipOf(fi, BASE_SHIP_ID); if (b) { baseSeen = { hull: b.stats.hull, guns: b.stats.guns.port + b.stats.guns.starboard }; if (saved) syncBaseCrumble(baseSeen.hull, baseSeen.guns, undefined, false) } } // (a fight resumed from a save: its damage may be ahead of the base's pieces)
  battleView.begin('base', ship, shipPoseNow(), foeShipPose(fight.foe), fi.seed, { vessel: playerVessel, enemyId: BASE_SHIP_ID, fixed: rig })
}
/** Q772 S3b: is the pirate base unbreakable now (a named ship still sails)? Kept on the fight's base ship every tick, so the last named ship's fall frees the walls mid-fight; not saved. */
function syncBaseFight(F: NonNullable<typeof fight>): void {
  if (F.foe.kind !== 'base') return
  const b = shipOf(F.f, BASE_SHIP_ID)
  if (b) b.immune = baseUnbreakable(allNamedDown(namedBook))
}
/** Q772 S3b: the base's damage is written to its own save (walls and guns, never repaired) from the fight in hand: with every fight save and when the fight ends. Not in a scene, not once the base is down. */
function storeBaseDamage(F: NonNullable<typeof fight>): void {
  if (F.foe.kind !== 'base' || !F.on || SCENE || !persistent || !world || baseDown(storyFlags)) return
  const b = shipOf(F.f, BASE_SHIP_ID)
  if (!b) return
  baseState = { ...baseState, hull: b.stats.hull, guns: [b.stats.guns.port, b.stats.guns.starboard] }
  saveBase(world.seed, baseState)
}
/** The fight is on: the pirate is engaged (it keeps sailing and steers itself), a dock or train hold is dropped, the band's fight counter and the fight are saved. */
function beginFight(): void {
  const F = fight
  if (!F || F.on) return
  F.on = true
  volleys = newVolleys()
  eventLog = eventLog.map((x) => (x.kind === 'fight' && x.n === OUTCOME_ONGOING ? { ...x, n: 4, d: [4, ...(x.d ?? []).slice(1)] } : x)) // (a fight left unfinished, e.g. by leaving the world, reads as drawn)
  updateGroup(F.f, () => {})
  if (F.foe.kind === 'pirate') beginEngage(F.foe.p)
  abortDock(dock); abortTrainDock(trainDock, trainsState)
  stopRumble()
  savePiratesNow() // (the band's fight counter is saved with the fight, so a reload cannot give its next fight the same dice)
  saveFightNow()
}
/** Q774: the fight's music is wanted: a fight is on (its first action done) and not decided yet; never on the title. */
function fightMusicOn(): boolean { return !titleUp && !!fight?.on && !fight.f.over }
/** Square / F / the AIM button: the targeting panel opens on `p` (a fight is made first when there is none): the world stands still, the camera cuts to the two ships. `resume` (Q585): the panel comes back after an action's show with the same choice and the first opening's own camera. */
function openAim(p: Pirate | 'base' | undefined, resume?: { ui: AimUi; own: CamPose }): void { // (`p` = the pirate (or 'base': Q772 S3b, the pirate base) a fight is made with when there is none: a fight on already has its foe)
  if (!vesselCls().guns) return // (Q750: the sailboat has no aim panel: it can only sail away)
  if (!fight) { if (!p) return; if (p === 'base') makeBaseFight(); else makeFight(p, battleSeedOf(SEED, p)) }
  const F = fight
  if (!F || F.aim) return
  syncBaseFight(F)
  freeze.battle = true
  if (!resume) clearMessages() // (the panel speaks for itself: no old toast over it; Q585 review: back from an action the pirate's hits during the show stay readable)
  stopRumble()
  const poses = fightPoses(F), ctx: AimCtx = { f: F.f, poses, grid: [], fightOn: F.on, dev: devNow(), skillFrom: fightSays() }
  aimOrbit = { yaw: 0, pitch: 0 } // (each opening starts from the panel's own framing)
  Object.assign(aimListPointer, newPointer()); Object.assign(aimStripPointer, newPointer()); aimRefused = false // (a new panel: the pointer starts afresh, as A.down did)
  F.aim = { ui: resume ? reopenUi(resume.ui, ctx) : newAimUi(ctx, 'you:0', settings.cannonAmmo), layout: aimLayoutNow(stripOf(F.f, 'you:0'), F.f.ships.length), grid: [], own: resume ? resume.own : { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }, mode: F.f.over ? 'outcome' : 'aim', ending: 'continue', doDown: false }
  if (F.f.over) F.aim.ending = endingOfFight(F.f, () => !!foePirate(F.foe)?.cargo)
  updateAimCamera()
}
/** Closes the panel (its last row, Back to the helm): the world runs on (a fight that is not on yet is dropped: nothing happened). */
function closeAim(): void {
  const F = fight
  if (!F?.aim) return
  const own = F.aim.own
  F.aim = undefined
  freeze.battle = false
  cam.target = ship; cutCamera(own)
  if (!F.on) { battleView?.end(); playerLogoView?.set(playerLogo); fight = undefined }
}
/** The fight ends (resolved, escaped, or the scene left): the picture goes, the world runs again. Also clears the loss fade and any outcome scene (every way into another world ends a fight). */
function endBattle(): void {
  if (fight?.foe.kind === 'base') { storeBaseDamage(fight); baseHoldT = TUNING.base.hold } // (Q772 S3b: the fight with the base is over, whichever way: its damage stays and it holds its fire for a while)
  if (fight) { battleView?.end(); playerLogoView?.set(playerLogo); const own = fight.aim?.own ?? fight.show?.own; if (own) { cam.target = ship; cam.yaw = own.yaw; cam.pitch = own.pitch; cam.distance = own.distance } }
  if (persistent && world) clearLossPending(world.seed) // (the loss scene is abandoned with the rest: a stale marker would start a loss out of nowhere after a reload)
  fight = undefined; fightStarted = false; blackout = undefined; outScene = undefined; dropFall(); freeze.battle = false; sleepTarget = undefined // (review: a sleep cut short by New game / Exit / a scene must not leave its target behind)
}
/** Q518 / Q750: the sailboat and the dinghy cannot fight back, but the pirate line's ships still meet the sailboat (and fire on it): the same free-of-docks-and-menus rules as `canFight` without the guns. */
function canMeet(): boolean { return piratesOn && canMeetAny() }
/** `canMeet` without the pirates switch (Q772 S3b: the pirate base is no pirate band: a scene without pirates can still have it). */
function canMeetAny(): boolean {
  return !!world && !blackout && !outScene && !titleUp && !pause.paused && !pause.map && !questsOpen && !shipKin() && !vig && !tour && !buildScene() && !boarding && !landing && !anyCine() && !anyMenu()
    && (dock.phase === 'idle' || dock.phase === 'prompt' || dock.phase === 'holding') && (trainDock.phase === 'idle' || trainDock.phase === 'prompt' || trainDock.phase === 'holding')
}
/** May a pirate be aimed at now (and may pirates notice the player)? The sand ship (the dinghy is ignored: pirates keep patrolling past it), free of the docks, trains, scenes, menus and the map. A fight already on does not stop it (the panel opens on it). */
function canFight(): boolean { return canMeet() && vesselCls().guns }
/** The fight in progress is saved (free sailing only) after every action, shot and landing and every `saveEvery` s: a reload neither escapes it nor re-rolls a shot. */
function saveFightNow(): void {
  const F = fight
  if (!persistent || !world || !F?.on) return
  const p = foePirate(F.foe), at = foePose2(F.foe) // (the base stands still: no speed, no turn)
  saveFight(world.seed, { ships: [{ id: 'you:0', x: sim.x, z: sim.z, heading: sim.heading, vx: sim.vx, vz: sim.vz, yawRate: 0 }, { id: foeId(F.foe), x: at.x, z: at.z, heading: at.heading, vx: p?.vx ?? 0, vz: p?.vz ?? 0, yawRate: p?.yawRate ?? 0 }], fight: F.f })
  storeBaseDamage(F) // (Q772 S3b)
}
/** After a reload: the saved fight starts again where it was (the ships at their poses and speeds) with the panel OPEN, so it never drops the player into live fire; a save that no longer fits (the pirate is gone, another ship) is dropped. */
function resumeFight(): void {
  const S = pendingFight
  pendingFight = undefined
  if (!S || !world || !persistent) return
  const pid = S.fight.ships.find((s) => s.side !== PLAYER_TEAM)?.id, me = S.fight.ships.find((s) => s.id === 'you:0'), p = pirates.ships.find((q) => pirateShipId(q) === pid)
  if (pid === BASE_SHIP_ID) { resumeBaseFight(S); return }
  if (!p || p.state === 'beaten' || !me || !hasHull(playerVessel) || me.vessel !== playerVessel) { clearFight(world.seed); return }
  const pl = S.ships.find((s) => s.id === 'you:0')!, pr = S.ships.find((s) => s.id === pid)!
  sim.x = pl.x; sim.z = pl.z; sim.heading = pl.heading; sim.vx = pl.vx; sim.vz = pl.vz
  ship.pos3D = vec3(sim.x, heightAt(SEED, sim.x, sim.z) - sinkNow(), sim.z); ship.rotation3D = vec3(-sim.pitch, sim.heading + Math.PI, sim.roll)
  cam.snap()
  p.x = pr.x; p.z = pr.z; p.heading = pr.heading; p.vx = pr.vx; p.vz = pr.vz; p.speed = Math.hypot(pr.vx, pr.vz); p.yawRate = pr.yawRate; p.state = 'engage'
  makeFight(p, S.fight.seed, S.fight)
  if (fight) { fight.on = true; if (vesselCls().guns) openAim(p); else if (fight.f.over) fightOver(); else notify(meetsFireText(p), 3) } // (Q750: the sailboat has no panel: a reloaded fight runs live again with the warning, a finished one goes to its end)
}
/** Q772 S3b: a saved fight with the pirate base starts again where it was (the ship at its pose, the base's damage as the fight kept it); a base that is no longer standing, or another vessel, drops it. */
function resumeBaseFight(S: SavedFight): void {
  if (!world) return
  const me = S.fight.ships.find((s) => s.id === 'you:0'), pl = S.ships.find((s) => s.id === 'you:0')
  if (!pl || !me || !baseView || !baseSpot(world.seed) || baseDown(storyFlags) || !hasHull(playerVessel) || me.vessel !== playerVessel || !baseFightsVessel(playerVessel)) { clearFight(world.seed); return }
  sim.x = pl.x; sim.z = pl.z; sim.heading = pl.heading; sim.vx = pl.vx; sim.vz = pl.vz
  ship.pos3D = vec3(sim.x, heightAt(SEED, sim.x, sim.z) - sinkNow(), sim.z); ship.rotation3D = vec3(-sim.pitch, sim.heading + Math.PI, sim.roll)
  cam.snap()
  makeBaseFight(S.fight)
  if (fight) { fight.on = true; if (fight.f.over) fightOver(); else if (vesselCls().guns) openAim('base'); else notify(battleText('baseFires'), 3) } // (a fight already over (a reload in the winning volley's show) goes to its end: the win is the walls' fall)
}
/** The outcome screen is closed: the pirate's fate, the timber that changes hands, the hull; a loss fades to black and the player wakes at a village (`wakeUp`, under the black). */
/** The pirates are saved at once when something changed hands with them (loot, a wreck's timber, the end of a fight), not only with the periodic save. */
function savePiratesNow(): void { if (persistent && world && piratesOn) { savePirates(world.seed, pirates); saveNamed(world.seed, namedBook, pirates) } }
/** Q750 (Pavel 2026-11-28): a ship of the pirate line that sinks the player's ship also takes the price of a full repair of that hull (the sailboat 30, T3 60, T4 90 at the base price; the Engineer's discount counts), never more than the purse holds. */
const lineLossCoins = (): number => Math.min(purse.coins, fullRepairCost(0, hullMax(playerVessel), repairPointNow()))
/** Q771: named pirate ship `p` has been sunk (the fight's end, once): the book says so (saved with the pirates right after), a Log line (and, for the last of the three, a second one; no promise about the base yet: Q772). A Mayor pays the bounty. */
function namedSunk(p: Pirate): void {
  const k = namedK(p.id), before = namedBook
  namedBook = takeOut(namedBook, k)
  if (namedBook === before) return
  const vi = nearestVillageIndex(p.x, p.z)
  addEvent({ kind: 'namedDown', v: vi, n: k })
  if (allNamedDown(namedBook)) addEvent({ kind: 'namedAllDown', v: vi, n: k })
}
/** The warning when a ship that cannot fight is met (Q750): a line ship's, or (Q771) a named ship's own, by name. */
const meetsFireText = (p: Pirate): string => (isNamedBand(p.id) ? battleText('namedFires', { who: namedName(namedK(p.id)) }) : battleText('lineFires'))
function resolveBattle(choice?: Choice): void {
  const F = fight!, p = foePirate(F.foe)
  if (!p) { resolveBaseBattle(); return } // (Q772 S3b: the pirate base)
  if (!beginResolve(F)) return // (once: a loss keeps the fight and its panel until the wake, so a Cross press or a tap meanwhile must not settle it, or restart the loss scene, again)
  const f = F.f, pid = pirateShipId(p), st = settleAll(f, { [pid]: choice ?? 'letgo' }), r = st.ships[pid]!, ending = endingOfFight(f, () => p.cargo)
  endEngage(p, r.pirate)
  if (isNamedBand(p.id) && r.pirate === 'sunk') namedSunk(p) // (Q771: a named ship went down for good)
  playerHull = hullKept(f, playerHull)
  let took = 0
  if (r.pirate === 'robbed') { while (took < st.gain && loadTimber(dockProg, timberCapNow())) took++; if (took > 0) saveDockProgressNow() }
  if (r.pirate === 'robbed' && took < st.gain) { for (const q of hulkLogSpots(p.x, p.z, sim.x, sim.z, st.gain - took, WRECK_R, (x, z) => rimRise(x, z) <= 0 && !fishSolid(x, z))) dropLog(logs, q.x, q.z); saveLogsNow(); refreshLogView() } // (Pavel 2026-11-20: a full hold leaves the cargo where it appeared: lumber logs on the sand by the hulk, to fetch later)
  if (r.pirate === 'robbed') { notify(earnCoins('loot', TUNING.money.loot).text, 4) } // (Q405: the strongbox goes with the cargo; Pavel 2026-11-20: "sure, coins can always be picked up": also with a full hold, where the lumber stays on the sand)
  let mend: { a: number; b: number; d: number } | undefined
  if (r.pirate === 'robbed') { // Q525: the stores go with the cargo: the hull is patched and the pirate is left a stripped hulk (Pavel 2026-11-20: also with a full hold: the lumber that does not fit goes into the repair)
    stripHulk(p)
    if (isShipTier(playerVessel)) {
      const rep = repairedHull(playerHull, hullMax(playerVessel), TUNING.pirates.stripRepair)
      if (rep.healed > 0) { mend = { a: playerHull, b: rep.hull, d: rep.healed }; playerHull = rep.hull; const me = shipOf(f, 'you:0'); if (me) me.stats.hull = rep.hull; updateGroup(f, (g) => groupAddAct(g, 'strip', mend!.a * 1000 + mend!.b), undefined, true) }
    }
  }
  savePiratesNow() // (with the timber just saved: a reload cannot undo the fight and take the loot twice)
  if (st.wake) { startLoss(isLineBand(p.id) ? lineLossCoins() : 0); return } // (the world changes under the black; the fight stays saved until wakeUp, so a reload during the scene meets the loss again)
  if (st.yielded) { // Pavel 2026-11-20: a yield costs the lumber and a share of the coins (TUNING.money.yieldShare), the ship sails on as the fight left it (the hull just kept), crew, hires and travellers stay aboard
    dockProg.timber = timberAfterLoss(); saveDockProgressNow()
    cargo = emptyCargo(); saveCargoNow() // (Q662: a yield costs the Supplies too, like the lumber)
    const lost = loseCoins(purse, yieldCoins(purse.coins, shipOf(F.f, 'you:0')?.skills.fighter ?? 1)); purse = lost.purse; savePurseNow()
    if (persistent && world) clearFight(world.seed)
    endBattle(); saveRunNow()
    outScene = { s: newOutScene(winBeats('yielded', lost.lost)) }; clearMessages(); stopRumble()
    return
  }
  if (persistent && world) clearFight(world.seed)
  endBattle()
  saveRunNow()
  const kind = r.pirate === 'escaped' ? undefined : sceneKindOf(r.pirate, ending, choice, took > 0) // Q395: the scene that says what happened (the controls are the scene's until it ends)
  if (kind) { outScene = { s: newOutScene(winBeats(kind, took, mend)) }; clearMessages(); stopRumble() } // (Q525: `mend` = the hull the pirate's stores patched, said in the scene)
}
/** Q772 S3b: a fight with the pirate base is settled (the outcome panel's Continue, or a sailboat's fight, which has no panel): a loss is the usual loss (the ship is destroyed, the wake at the first village; the base takes no coins), anything else (a draw: its guns and yours silenced) just ends the fight. A win never gets here (`baseFell`). */
function resolveBaseBattle(): void {
  const F = fight!
  if (!SCENE && F.f.over?.winner === PLAYER_TEAM && F.f.over.how === 'sunk') { baseFell(); return } // (a win that reached here, e.g. a reload in its show: the walls fall now)
  if (!beginResolve(F)) return
  const st = settleAll(F.f)
  playerHull = hullKept(F.f, playerHull)
  storeBaseDamage(F)
  if (st.wake) { startLoss(0); return } // (the fight stays saved until wakeUp, so a reload during the scene meets the loss again)
  if (persistent && world) clearFight(world.seed)
  endBattle()
  saveRunNow()
}
/**
 * Q772 S3b (Pavel 2026-11-30): the pirate base's walls are down. No outcome panel (S5 builds the ending later). The story flag is saved FIRST (a reload after it never meets the base again), then the fight's save and the base's damage save are cleared, the Log says so
 * and the ruins stand (`setBaseFlag` -> `applyBase`); no coin reward: the reward is the storm gone (Pavel). The player's hull stays as the fight left it.
 */
function baseFell(resume?: { ui: AimUi; own: CamPose }): void {
  const F = fight!
  if (!world || !baseSpot(world.seed)) return
  playerHull = hullKept(F.f, playerHull)
  if (resume) { cam.target = ship; cutCamera(resume.own) } // (the winning volley ends through its show: the camera goes back to the player's own, as the escape does)
  const had = new Set(baseState.fallen) // (the pieces that already lay: the damage; `finishBaseFall` clears the save)
  endingWant = 'fall' // (set before the flag: `applyBase` leaves the picture alone until the ending takes it, whether or not the world is saved)
  finishBaseFall()
  endBattle() // (the fight music stops with the fight: `audio.setFight` follows `fightMusicOn`)
  saveRunNow()
  if (!startBaseEnding(had)) endingWant = 'fall'
}
/** The part of the fall that needs no fight: the story flag (saved first), the fight and base saves cleared, the Log line. Also the late finish of a win a reload cut short (`baseState.hull` 0 with the flag unset). */
function finishBaseFall(): void {
  const sp = world ? baseSpot(world.seed) : undefined
  if (!world || !sp) return
  setBaseFlag(true)
  if (persistent) { clearFight(world.seed); clearBase(world.seed) }
  baseState = newBaseState()
  if (!eventLog.some((e) => e.kind === 'baseDown')) addEvent({ kind: 'baseDown', v: nearestVillageIndex(sp.x, sp.z) }) // (a dev replay of the ending adds no second line)
}
/**
 * Q772 S5 (the ending after the pirate base falls, Pavel 2026-11-30; src/sim/baseEnding.ts): starts it from the player's view, at `phase` (the dev routes and the scenes may start later: what the earlier phases do is then done at once). The base STANDS (`had` = the pieces that already lay) and collapses; the south-west storm dies; the camera flies round the world
 * with the credits; it flies back to the ship. The world is frozen except in that flight (the ship stays parked), and the controls are Skip and Pause. `baseFell` calls it once the story flag is saved, the saves are cleared and the ruins are the ending's to show. False when it cannot start (no base here, or one is running).
 */
function startBaseEnding(had: ReadonlySet<number> = new Set(), phase: EndingPhase = 'fall'): boolean {
  const sp = world ? baseSpot(world.seed) : undefined
  if (endingRun || !world || !baseView || !sp) return false
  const w = world, pieces = basePieces(w.seed), keep = pieces.find((q) => q.kind === 'keep') ?? sp, from = playerView()
  endingWant = undefined
  beginIntro(); clearMessages(); stopRumble(); occlusion.occl = 1; sim.vx = sim.vz = 0 // (parked: no speed left over from the fight for the hiss, the trail or the free play after)
  const stops = endingStops(w)
  endingRun = { e: newEnding(phase), ctx: newEndingCtx({ x: sp.x, y: sp.y, z: sp.z }, from, stops, endingGroundTall()), blasts: blastPlan(keep, gunTowers(w.seed)), nextBlast: 0, had: new Set(had), shown: from, credits: creditsOf(ABOUT_SECTIONS, ENDING_TEXT.thanks) }
  if (SCENE) { sceneBaseDown = true; endingWant = undefined } // (a scene: no fire from now on; solid until the end, the ship is frozen)
  baseFalls = newFalls()
  baseView.setFallen(phase === 'fall' ? [...had] : 'all') // (it stands as the damage left it, or lies already when starting later: whatever applyBase did before)
  if (phase === 'tour' || phase === 'home') killStorm() // (... and the storm has died)
  enterEndingPhase(phase)
  return true
}
/** What a phase of the ending does when it begins (by time or by Skip). */
function enterEndingPhase(p: EndingPhase): void {
  const R = endingRun
  if (!R || !world) return
  freeze.scene = !endingWorldRuns(R.e) // (Q772 S5, Pavel: "during the final fly-over, the world is frozen. can we unfreeze it?": the flight round the world runs the world's time; the player's ship is never stepped in the ending, so it stays where it is)
  if (savesEnding(p) && !SCENE && persistent) { storyFlags = { ...storyFlags, ending: true }; saveStoryNow() } // (the credits are over, or skipped past: a reload never plays the ending again)
  if (p === 'fall' && baseView) {
    const pieces = basePieces(world.seed), ids = pieces.map((q) => q.id).filter((id) => !R.had.has(id)).sort((a, b) => pieces[b]!.y - pieces[a]!.y || a - b) // (the high pieces first: the tops, then the walls)
    dropBasePieces(ids, fallStagger)
  } else if (p === 'calm') { baseFalls = newFalls(); baseView?.setFallen('all') } // (a Skip: what still hangs in the air lies at once)
  else if (p === 'tour') killStorm() // (a Skip: the storm is gone at once)
  else if (p === 'home') R.left = R.shown
  else if (p === 'free') endEnding()
}
/** Q772 S5: the ending is over (free play): the camera and the time are the player's again, the storm is gone and every piece lies. */
function endEnding(): void {
  endingRun = undefined; streamFocus = undefined
  restoreAfterScene()
  killStorm()
  baseFalls = newFalls()
  if (SCENE) { baseView?.setFallen('all'); applyBase() } else { applyRegionLevel(); applyBase() }
}
/** The south-west storm is gone for good (the ending's calm, a Skip, its end): the region and its dying state go, and the storm masks are worked out again next frame (as `applyRegionLevel` does). */
function killStorm(): void { liftRegion(storms); stormHide.region = undefined; stormHideReset(stormClock) }
/** Dev (the base toggle, a scene change): drops a running ending without its end. */
function abortEnding(): void { if (endingRun) { endingRun = undefined; streamFocus = undefined; endingWant = undefined; restoreAfterScene(); storms.regionDieFrom = undefined; applyRegionLevel() } }
/** One of the collapse's blasts: a fireball and smoke over the keep or a gun tower, a big dust cloud, a heavy knock and (near enough) a rumble. */
function fireBlast(b: Blast): void {
  if (!world) return
  const y = (baseSpot(world.seed)?.y ?? 0) + b.up
  explosion(b.x, y, b.z, touchWidgets() ? Math.min(b.size, 1.5) : b.size) // (fewer particles on a phone)
  shipFx?.puff(b.x, y - b.up + 1, b.z, Math.round(10 * b.size))
  const near = Math.hypot(b.x - sim.x, b.z - sim.z)
  audio.thump({ gain: TUNING.audio.thump * Math.min(1.4, 0.6 + b.size * 0.4) * Math.max(0.25, 1 - near / 300), f0: 70, f1: 28, ms: 520 })
  if (near < 260) rumblePulse(Math.min(1, 0.4 + b.size * 0.2), Math.min(1, 0.5 + b.size * 0.2), 280)
}
/** The camera on `p` at once (the ending's path is already smooth). */
function putEndingCamera(p: ShowPose): void {
  cam.target = vec3(p.x, p.y, p.z)
  cam.yaw = p.yaw; cam.pitch = p.pitch; cam.distance = Math.min(TUNING.camera.distanceMax, p.distance)
  cam.snap()
}
/** One tick of the ending: the collapse's blasts, the storm dying, the phase clock (Skip goes to the next phase), the camera and where the world streams in. */
function stepEndingRun(skip: boolean): void {
  const R = endingRun
  if (!R || !world) return
  const e = R.e
  if (e.phase === 'fall') while (R.nextBlast < R.blasts.length && e.t >= R.blasts[R.nextBlast]!.at) fireBlast(R.blasts[R.nextBlast++]!)
  else if (e.phase === 'calm') dieRegion(storms, e.t, TUNING.ending.calmStorm)
  if (skip && e.phase === 'home' && e.total >= TUNING.ending.skipGuard) { e.t = Math.max(e.t, phaseLength('home') - 1 / 60); skip = false } // (Skip in the flight home: the flight is at its end, the camera is the player's already: no cut)
  const entered = stepEnding(e, 1 / 60, skip)
  if (entered) enterEndingPhase(entered)
  if (!endingRun) return
  const p = endingPose(e, R.ctx, endingGround, R.left)
  R.shown = p
  putEndingCamera(p)
  streamFocus = e.phase === 'tour' || e.phase === 'home' ? { x: p.x, z: p.z } : undefined
}
/**
 * Q773 (the opening of a new game, Pavel 2026-11-30; the phases and the camera are src/sim/opening.ts): `o` = the phase and its clock, `site` = the home village as the shots need it, `shots` = the establishing shots (planned from the Utopia world, clear of dunes and cliffs), `dir` = the unit vector from the village toward the pirate base's weather station,
 * `reach` = the storm's half length along its heading, `groundY` = the ground at the village, `storm` = the storm the script moves, `follow` = the trade ship the trader shot follows, `shown` = the camera pose of this tick. While it runs it is a cinematic (`anyCine`): the world's time RUNS (the traffic, the skiffs, the villagers) but the player's ship is parked
 * at the home dock (never stepped), the bars are in, the controls are Skip and Pause only. The first phases show the Utopia world (`UTOPIA` is set: every dock built, the busy traffic, nothing saved); under the dust cover it is switched to the real start (`switchOpeningWorld`). Nothing is saved while `introPending`, so a reload mid-opening is a brand-new world again.
 */
interface OpeningRun { o: Opening; /** The player's own camera when it began (the chase pose the world goes back to). */ camBefore?: CamPose; site: OpeningSite; shots: OpeningShot[]; dir: [number, number]; reach: number; groundY: number; storm?: Storm; follow?: Trader; shown: ShowPose }
let openingRun: OpeningRun | undefined
/** Dev (`?opening`, local runs): the opening starts as soon as the main menu is gone. */
let openingWant = import.meta.env.DEV && PARAMS.has('opening')
/** Q773: the home village as the shots need it. */
function openingSiteNow(): OpeningSite | undefined {
  const w = world?.villages[0]
  if (!w) return undefined
  const v = w.village
  return { cx: v.cx, cz: v.cz, harbor: v.harbor, radius: villageReach(v.bounds), docks: v.docks.map((d) => ({ x: d.x, z: d.z })), gate: v.gate, berth: { x: v.berth.x, z: v.berth.z } }
}
/** Q773: the ship lies at the home village's first dock, parked (the opening never steps it). */
function parkOpeningShip(): void {
  const w = world?.villages[0], f = w ? dockFrame(w.village, 0, 0) : undefined
  if (!f) return
  jumpWatch.respawn('player')
  applyDockPose({ ...f.moor, vx: 0, vz: 0 })
  dockCam = { yaw: f.moor.heading, pitch: 0.4, distance: dockPole() }
  cam?.snap()
}
/**
 * Q773: sets the world up for the opening's first half (`utopia`: the whole village, the busy traffic, no pirates, nothing saved) or for the real start (the battered home village, the thin traffic). `UTOPIA` is the mode while the shots show the whole village and `UTOPIA_URL` (the dev URL) after; `dockProgLoaded` is dropped so the dock
 * progression is built again (perfect in memory, or the real start); `persistent` is off for the rebuild: the world being left must not write its state over the real save.
 */
function enterOpeningWorld(utopia: boolean): void {
  UTOPIA = utopia ? true : UTOPIA_URL
  dockProgLoaded = undefined
  persistent = false
  loadScene(undefined)
  if (utopia) { piratesOn = false; pirates = { ships: [], warned: [], tick: 0 } } // (the peaceful village: no pirate ship on the lanes in the establishing shots)
}
/** Q773: starts the opening from the new game (after `resetEverything` for a returning player): the Utopia world, the ship parked at the home dock, the first shot fading in. False when it does not play (`?nointro`, a scene, the URL's Utopia, no world, one already running). */
function startOpening(phase: OpeningPhase = 'establishing'): boolean {
  if (openingRun || NO_INTRO || SCENE || UTOPIA_URL || !world) return false
  const stub: OpeningRun = { o: newOpening(), site: { cx: 0, cz: 0, harbor: [1, 0], radius: 40, docks: [], gate: { x: 0, z: 0 }, berth: { x: 0, z: 0 } }, shots: [], dir: [-Math.SQRT1_2, Math.SQRT1_2], reach: 0, groundY: 0, shown: playerView() }
  openingRun = stub // (before the build: enterSceneDock parks the ship while it runs)
  enterOpeningWorld(true)
  const site = openingSiteNow()
  if (!site || !world) { openingRun = undefined; UTOPIA = UTOPIA_URL; return false }
  const bs = baseSpot(world.seed), ground = (x: number, z: number): number => heightAt(SEED, x, z)
  Object.assign(stub, { site, shots: planShots(site, ground, groundFree(ground)), dir: stormDirection(site, bs), groundY: ground(site.cx, site.cz) })
  stub.camBefore = tourCam = { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }
  clearMessages(); stopRumble(); occlusion.occl = 1; sim.vx = sim.vz = 0; captionKept = ''; releaseAll(touch)
  parkOpeningShip()
  preloadOpeningCards() // (Q825: the jam's logo picture for card 1)
  if (phase !== 'establishing') stub.o = seekOpening(phase, 0)
  return true
}
/** Q773: the scripted storm: a grown Fury (it never carries, strikes or ages out: the script moves it and the clock does not touch it) on the line from the village toward the pirate base; its middle at `u` through the storm phase. */
function openingStorm(R: OpeningRun, u: number): void {
  if (!stormsOn || !world) return
  if (!R.storm || storms.list[0] !== R.storm) {
    R.storm = spawnStormOnTop(storms, R.site.cx, R.site.cz, { dx: -R.dir[0], dz: -R.dir[1] }, 'fury')
    R.storm.speed = 0; R.storm.age = R.storm.life * 0.5; R.storm.warned = true; R.storm.carried = true
    R.reach = stormRadius(R.storm) * TUNING.storms.elong
  }
  const c = stormCenter(R.site, R.dir, R.reach, u, stormEnd(R.site, R.dir, R.groundY, R.reach)) // (Q826: it halts short of the camera)
  R.storm.x = c.x; R.storm.z = c.z; R.storm.dx = -R.dir[0]; R.storm.dz = -R.dir[1]
}
/** Q773: the world is switched behind the dust: the storm goes, the real start is built (the battered home village with its one dock, the thin traffic), the ship parked again. */
function switchOpeningWorld(): void {
  const R = openingRun
  if (!R) return
  R.o.switched = true
  R.storm = undefined; R.follow = undefined
  enterOpeningWorld(false)
  tourCam = R.camBefore ? { ...R.camBefore } : undefined // (the player's own chase pose, not the storm shot's: the script drove `cam` until now and loadScene does not reset its pitch)
  parkOpeningShip()
}
/** Q773: ends the opening without its end (Exit to the main menu, as `abortEnding` for the ending): the live mode goes back to the URL's, the scripted storm and the dust cover go, the camera and the time are the player's again. A later New game starts a fresh opening. */
function abortOpening(): void {
  const R = openingRun
  if (!R) return
  openingRun = undefined
  haptics.setContinuous('opening', 0, 0); stopRumble()
  UTOPIA = UTOPIA_URL
  if (R.storm) { const i = storms.list.indexOf(R.storm); if (i >= 0) storms.list.splice(i, 1); stormHideReset(stormClock) }
  restoreAfterScene()
}
/** What a phase of the opening does when it begins (by time or by Skip). */
function enterOpeningPhase(p: OpeningPhase): void {
  const R = openingRun
  if (!R) return
  if (p === 'mayor') { openingRun = undefined; haptics.setContinuous('opening', 0, 0); stopRumble(); restoreAfterScene(); enterSceneDock() } // (the camera and the time are the player's again; the Mayor's talk opens: introPending = the intro, else the saved world's own dock state)
}
/** Q826: the opening's rumble (the pad's continuous channel, `openingRumble`; the Rumble setting 0 % mutes the haptics) and, on a phone, a vibration every 0.4 s while it lasts. */
let openingVibeT = 0
function stopOpeningVibe(): void { openingVibeT = 0 }
function openingRumbleTick(o: Opening): void {
  const r = openingRumble(o, pause.paused || pause.map || questsOpen || titleUp ? 0 : settings.rumbleStrength)
  haptics.setContinuous('opening', r.strong, r.weak)
  if (r.strong <= 0) { if (openingVibeT > 0) { openingVibeT = 0; stopRumble() } return }
  if (openingVibeT-- > 0 || !touchShown(devices) || !('vibrate' in navigator) || !document.hasFocus()) return
  openingVibeT = 24
  const v = vibrationMs(r.strong, 400, haptics.muted, settings.rumbleStrength / 100)
  if (v > 0) try { navigator.vibrate(v) } catch { /* ignore */ }
}
/** One tick of the opening: the phase clock (Skip goes to the next phase), the scripted storm, the world switch under the cover, the camera. */
function stepOpeningRun(skip: boolean): void {
  const R = openingRun
  if (!R || !world) return
  const o = R.o
  const entered = stepOpening(o, 1 / 60, skip)
  if (entered) enterOpeningPhase(entered)
  if (!openingRun) { haptics.setContinuous('opening', 0, 0); stopOpeningVibe(); return }
  openingRumbleTick(o)
  if (switchDue(o)) switchOpeningWorld()
  if (!o.switched && (o.phase === 'storm' || o.phase === 'trash')) openingStorm(R, o.phase === 'trash' ? 1 : openingU(o))
  if (o.phase === 'establishing' && R.shots[shotAt(o.t).i]?.kind === 'trader') { // the trade ship the trader shot follows: the nearest one that moves, kept for the shot
    if (R.follow && !traffic.ships.includes(R.follow)) R.follow = undefined
    R.follow ??= pickTrader(traffic.ships, R.site.cx, R.site.cz)
  } else R.follow = undefined
  const follow: FollowTarget | undefined = R.follow ? { x: R.follow.x, y: heightAt(SEED, R.follow.x, R.follow.z) + 2, z: R.follow.z, heading: R.follow.heading } : undefined
  const p = openingPose(o, R.shots, (u) => stormPose(R.site, R.dir, R.groundY, u), follow)
  R.shown = p
  putEndingCamera(p)
}
/** Q773: the dust cover over the screen (and the first shot's fade from black): drawn before the letterbox, the Skip hint, the touch buttons and the toast, which stay on top. */
function drawOpeningCover(W: number, H: number): void {
  const R = openingRun
  if (!R) return
  const [r, g, b] = coverColor(), black = blackAt(R.o)
  if (R.o.cover > 0.002) drawRect(vec2(W / 2, H / 2), vec2(W, H), new Color(r, g, b, R.o.cover), 0, false, true)
  if (black > 0.002) drawRect(vec2(W / 2, H / 2), vec2(W, H), new Color(0, 0, 0, black), 0, false, true)
}
/** Is nothing else up, so a waiting ending (a reload, a scene) may begin? */
function endingFree(): boolean { return !!world && !!baseView && !endingRun && !titleUp && !fight && !pendingFight && !blackout && !outScene && !talk && !glass.on && !glassFly && !pause.paused && !pause.map && !questsOpen && !anyCine() && !anyMenu() && dock.phase === 'idle' && trainDock.phase === 'idle' && !boarding && !landing && !tour && !sight && tourWant === undefined && !introPending && !lookS.on }
/** The caption in the bottom bar: the storm dying, then the lines of the flight round the world. */
function endingCaption(): string { return !endingRun ? '' : endingRun.e.phase === 'calm' ? ENDING_TEXT.stormDies : '' }
/** The ground the flight round the world must clear: the sand and what stands on it (a lighthouse's top). */
function endingGround(x: number, z: number): number {
  let h = heightAt(SEED, x, z)
  if (world) for (const l of getLighthouses(world.seed)) if (Math.hypot(l.x - x, l.z - z) < 40) h = Math.max(h, l.baseY + towerHeight())
  return h
}
/** Q820: the ending's stops (every village and lighthouse) and the tour path's prop tiles, laid out a few at a time (`stepTallWarm`) while the player is near the base (or an ending waits), so the lifted heights of the flight are ready when it begins and no frame holds ~100 tiles' layout. */
let tallWarm: TallWarm | undefined
const endingStops = (w: NonNullable<typeof world>): { x: number; z: number }[] => [...w.villages.map((v) => ({ x: v.village.cx, z: v.village.cz })), ...getLighthouses(w.seed).map((l) => ({ x: l.x, z: l.z }))]
const tallLayout = (tx: number, tz: number): readonly Collider[] => layoutTile(world!.seed, tx, tz, propStream!.centres).colliders
function tallWarmNow(): TallWarm | undefined {
  const sp = world ? baseSpot(world.seed) : undefined
  if (!world || !propStream || !sp) return undefined
  if (!tallWarm) { const tp = tourPath(sp, endingStops(world)); tallWarm = newTallWarm(tourTileKeys(tp.path, tp.cum, TUNING.props.tile)) }
  return tallWarm
}
/** One frame of the warm-up: at most about 4 ms of tile layout, only near the base (the fight is there) or with an ending waiting. */
function stepTallWarmFrame(): void {
  const sp = world ? baseSpot(world.seed) : undefined
  if (!sp || SCENE || tallWarm && tallWarmDone(tallWarm) || endingRun || !(endingWant || Math.hypot(sim.x - sp.x, sim.z - sp.z) < 900)) return
  const w = tallWarmNow()
  if (w) stepTallWarm(w, tallLayout, 4)
}
/** Q820: `endingGround` and the tops of the giant rocks and the mesas' faces (the colliders with a `top`) from the warmed tiles; whatever the warm-up has not reached is laid out here (the fallback: nothing is left undone when the flight's heights are made). */
function endingGroundTall(): (x: number, z: number) => number {
  const w = tallWarmNow()
  if (!w) return endingGround
  return groundWithTall(endingGround, warmTallOf(w, tallLayout), TUNING.props.tile)
}
/** Dev (L1 + R2 / ` + V; Pavel 2026-11-30: "Can you add a debug key to change the current vessel? Just cycle through all the valid ones."): the next vessel in VESSELS (dinghy, sailboat, small / medium / large ship, round), with a full hull, owned for this
 *  game (a ship tier joins the fleet, saved, so a dock's Ships rows treat it as the player's). Like a real switch, hired hands without a spot on a smaller vessel go home and an overfull hold stays overfull. Not while a fight exists (even one not yet on: it holds the
 *  ship's stats), while docked or on a train (the dock's own Ships row switches there; a ride fits the boat it coupled), or during a blackout / outcome scene. Saved like any switch, in free sailing only. */
function devCycleVessel(): void {
  const still = (q: string): boolean => q === 'idle' || q === 'prompt' || q === 'holding'
  if (fight || blackout || outScene || !still(dock.phase) || !still(trainDock.phase)) { notify(fight ? 'Not during a fight (debug)' : 'Not now: sail free first (debug)', 2); return }
  const to = VESSELS[(VESSELS.indexOf(playerVessel) + 1) % VESSELS.length]!
  if (isShipTier(to)) playerFleet = fleetSwitch(playerFleet, playerVessel, playerHull, to, hullMax(to)).fleet
  playerVessel = to
  applyVessel()
  playerHull = hullMax(to)
  if (cam) cam.distance = vesselCamDistance() // (the new vessel's camera pole, as a switch at a dock gives)
  saveVesselNow(); saveRunNow()
  notify(`Vessel: ${to} (debug)`, 2)
}
/** Dev (L1 + L3 / ` + U, `__spike.playEnding`): plays the pirate base's ending now: a standing base collapses, a destroyed one stands again first (the storm back as the story flags say); nothing is kept but the story flags. A scene plays it over its own base. */
function devPlayEnding(): void {
  if (!DEBUG_OK) return
  if (UTOPIA || !world || !baseView || !baseSpot(world.seed)) { notify('Base ending: free sailing or a base scene only', 2); return }
  if (endingRun) { notify('Base ending: already playing', 2); return }
  if (fight) { if (persistent && !SCENE) clearFight(world.seed); endBattle() }
  if (SCENE) { startBaseEnding(new Set(baseState.fallen)); return }
  if (baseDown(storyFlags) && !endingOpen()) { if (persistent) clearBase(world.seed); baseState = newBaseState(); baseFalls = newFalls(); setBaseFlag(false) } // (a finished ending: the base stands again, the story back to before it)
  const had = new Set(baseState.fallen)
  if (!baseDown(storyFlags)) finishBaseFall()
  startBaseEnding(had)
}
/** The fight is over (`f.over`): an escape ends in a toast and the pirate falls back to patrolling (60 s hold); anything else opens the outcome panel (the picture goes on: the sinking). */
function fightOver(resume?: { ui: AimUi; own: CamPose }): void {
  const F = fight!, o = F.f.over!, unarmed = !vesselCls().guns // (Q750: the sailboat has no panel: its fight ends in the settlement at once)
  if (o.how === 'escaped' && (!SCENE || unarmed)) {
    notify(battleText('escaped'), 3)
    if (F.foe.kind === 'pirate') endEngage(F.foe.p, 'escaped')
    savePiratesNow()
    playerHull = hullKept(F.f, playerHull) // (the hull stays as the fight left it: the damage, and a Patch, survive the escape)
    if (persistent && world) clearFight(world.seed)
    if (resume) { cam.target = ship; cutCamera(resume.own) } // (Q585: the show's camera goes back to the player's own)
    endBattle()
    saveRunNow()
    return
  }
  if (F.foe.kind === 'base' && !SCENE && o.winner === PLAYER_TEAM && o.how === 'sunk') { baseFell(resume); return } // (Q772 S3b: no outcome panel)
  if (unarmed) { if (shipOf(F.f, 'you:0')?.status === 'sunk' && battleView && !battleView.sunkDone('you:0')) return; saveFightNow(); resolveBattle(); return } // (a sinking sailboat goes down in view first: stepFightLive asks again next frame)
  if (!F.aim) openAim(foePirate(F.foe), resume)
  else { F.aim.mode = 'outcome'; F.aim.ending = endingOfFight(F.f, () => !!foePirate(F.foe)?.cargo); F.aim.ui.out = newHoldList() }
  if (F.aim) F.aim.ending = SCENE ? 'again' : endingOfFight(F.f, () => !!foePirate(F.foe)?.cargo)
  clearMessages(); stopRumble()
  saveFightNow()
}
/** One thing the player chose in the panel: the first shot or hail starts the fight; Brace, Patch and Yield need one already. The shots roll their dice now. Q586: the rules finish the action AT ONCE in zero world time (our balls land now, `landNow`,
 * same dice; a pirate whose morale broke strikes now, `strikeNow`) and the fight is saved final; then the action is SHOWN (`F.show`, `stepFightShow`) with the world frozen: the pause, our volley replayed in slow motion (or a short shot of our ship for the others),
 * the result text, and the panel comes back; a fight that ended goes on to the outcome panel. */
function doAimAction(action: FightAction): void {
  const F = fight!
  syncBaseFight(F)
  F.f.dust = localDust() // (a fight made or reloaded since the last step has no dust yet)
  const dev = devNow()
  if (!mayDo(F.on, F.f, action, fightPoses(F), dev)) { uiPlay('back'); return } // (checked first: a refused press does not begin the fight)
  if (!F.on) beginFight()
  const targetId = action.kind === 'fire' || action.kind === 'hail' ? action.target : foeId(F.foe), before: Record<string, ShipLook> = {}
  for (const id of [targetId, 'you:0']) { const sh = shipOf(F.f, id); if (sh) before[id] = lookOf(sh) }
  const r = doFightAction(F.f, action, fightPoses(F), { dev })
  if (!r.ok) { uiPlay('back'); return }
  uiPlay('select')
  const all = action.kind === 'fire' ? [...r.events, ...landNow(F.f, 'you:0', { dev }), ...strikeNow(F.f)] : [...r.events, ...strikeNow(F.f)]
  const A = F.aim!, poses = fightPoses(F), kind = action.kind === 'fire' ? 'cannons' : action.kind
  const show = newShow(kind, all, F.f, 'you:0', showSide(cam.yaw, poses['you:0']!, poses[foeId(F.foe)]!), before)
  const cued = new Set(show.cues.map((c) => c.e))
  pendingEvents.push(...all.filter((e) => !cued.has(e))) // (the show hands the view our balls and their landings itself, on its clock)
  reportFightEvents(F.f, all, true) // (our own lines are the result caption's, not toasts)
  saveFightNow() // (the only save: the action is already final, so a reload mid-show reopens the panel with the result applied)
  F.show = { s: show, ui: A.ui, own: A.own }
  F.aim = undefined
  freeze.battle = true
}
/** Q586, one tick of an action's show (the world frozen): the letterbox, the show's clock, the picture (our balls on the show's clock, the target's old look until its ball lands), the camera (from `showPose`); a press skips to the result or continues it; at the end
 * the panel comes back (the entry just used greyed: its cooldown only runs with world time) or, when the fight is over, the outcome panel opens. */
function stepFightShow(act: Actions): void {
  const F = fight, S = F?.show
  if (!F || !S || !battleView) return
  const s = S.s, touch = touchWidgets(), click = !touch && mouseWasPressed(0)
  if (click) mouseSwallow = true
  s.bars = stepBars(s.bars, true, 1 / 60)
  const r = stepShow(s, 1 / 60, act.battle.select || act.battle.skip || click || (touch && !!touchOut.menuTap))
  battleView.setPoses(shipPoseNow(), foeShipPose(F.foe))
  battleView.update(F.f, (1 / 60) * viewRate(s), [...pendingEvents, ...r.cues], undefined, { balls: { shots: s.shots, vt: s.t0 + s.vt }, looks: shownLooks(s) })
  baseLanded([...pendingEvents, ...r.cues]) // (Q772 S4: the pieces fall as our balls land on the show's clock)
  pendingEvents = []
  if (r.fx && s.kind !== 'cannons') battleView.actFx(s.kind)
  const poses = fightPoses(F), c = showPose(s, poses['you:0']!, poses[foeId(F.foe)]!, mainCanvasSize.x / Math.max(1, mainCanvasSize.y))
  cam.target = vec3(c.x, heightAt(SEED, c.x, c.z) + c.up, c.z)
  cutCamera({ yaw: c.yaw, pitch: c.pitch, distance: c.distance })
  if (!r.done) return
  endShow(F, S)
}
/** The show ends (done, or a tool's `endShowNow`): every cue still held reaches the view, our volley goes into the News group (the caption has said it), then the panel or the outcome. */
function endShow(F: NonNullable<typeof fight>, S: NonNullable<NonNullable<typeof fight>['show']>): void {
  const rest = S.s.cues.slice(S.s.cued).map((c) => c.e)
  S.s.cued = S.s.cues.length
  if (rest.length || pendingEvents.length) { battleView?.update(F.f, 0, [...pendingEvents, ...rest], undefined); baseLanded([...pendingEvents, ...rest]); pendingEvents = [] }
  sayVolleys(F.f, true, true)
  F.show = undefined
  if (F.f.over) fightOver(S); else openAim(foePirate(F.foe), S)
}
/** The village the player wakes at after a loss (Pavel 2026-11-20: the first village, like a restart; the last found one with a dock while the first has none). */
const wakeVillageNow = (): number => (world ? lossWakeVillage(discovery.found, (i) => world!.villages[i]?.village.docks.length ?? 0) : 0)
/** Q395: the loss begins: who was picked up and who is stranded is decided now (the dice come from the world seed, the loss counter and the person: a reload during the scene decides the same), the outcome scene plays over the black and the world changes at its wake. */
function startLoss(fine = 0): void {
  const w = world
  const wakeVi = wakeVillageNow()
  const every = w ? w.villages.map((_, vi) => vi).filter((vi) => (vi === 0 || discovery.found.includes(vi)) && w.villages[vi]!.village.docks.length > 0) : []
  const places = every.some((vi) => vi !== wakeVi) ? every.filter((vi) => vi !== wakeVi) : every // (nobody is "picked up" to the very dock the player wakes at, who would just be aboard again: unless it is the only village there is)
  const res = scatterPeople(w?.seed ?? SEED, scatter.fights, { x: sim.x, z: sim.z, travellers: rescued.map((id) => ({ id, home: strandedList[id]?.home ?? 0 })), places }, campList.filter((c) => !rescuedSet.has(c.id)))
  const vi = wakeVi
  const li = { coins: fine, hadTimber: dockProg.timber > 0, hadGoods: goodsCount(cargo) > 0, village: w?.villages[vi]?.name ?? 'the village', pickedUp: res.pickedUp, lost: res.lost, at: res.at.map((v) => w?.villages[v]?.name ?? 'a village'), home: goneHomeNow() }
  outScene = { s: newOutScene(lossBeats(li), lossDarkBeats(li)), loss: res, ...(fine > 0 ? { fine } : {}) }
  blackout = { t: 0, done: false, loss: true }
  stopRumble()
}
/** Q395, at the wake: everyone aboard is scattered (saved at once): taken home, waiting at a village or stranded near the fight. */
function applyLoss(r: ScatterResult | undefined, vi: number): void {
  if (!r || !world) return
  scatter = applyScatter(scatter, r)
  { const h = scatterHome(homeList, owedList, r.home); homeList = [...h.home]; owedList = [...h.owed] } // (Q621: taken home by the scattering, not by the player: the reward is owed; they were all aboard, so all were rescued)
  rescued = []
  boarding = undefined; landing = undefined
  applyRescue({ aboard: [], home: homeList })
  saveRescueNow()
  addEvent({ kind: 'scattered', v: vi, n: r.pickedUp, of: r.lost })
  for (const id of r.home) { const st = strandedList[id]; if (!st) continue; const p = villageProgress(world.seed, st.home, { home: homeList }); addEvent({ kind: 'home', v: st.home, n: p.home, of: p.lost }); if (p.restored) addEvent({ kind: 'restored', v: st.home }) }
}
/** Under the black of a loss: the pirates take the timber, the people aboard are scattered (Q395), the ship is destroyed and the hired hands go home (Pavel 2026-11-20: like a restart; coins and the world are kept), and the player wakes docked at the first village in a sailboat. */
function wakeUp(): void {
  const sc = outScene, bo = blackout
  if (persistent && world) { clearFight(world.seed); clearLossPending(world.seed) }
  endBattle()
  outScene = sc; blackout = bo // (the scene goes on over the village: endBattle clears them with the fight)
  if (blackout) blackout.done = true
  dockProg.timber = timberAfterLoss()
  saveDockProgressNow()
  cargo = emptyCargo(); saveCargoNow() // (Q662: the Supplies go down with the ship)
  if (sc?.fine) { purse = loseCoins(purse, sc.fine).purse; savePurseNow() } // (Q750: the line's toll, the price of a full repair of the sunk hull, taken at the wake: a reload in the scene meets the same loss again)
  sendHiresHome(purse.hires) // (no permadeath: the hired hands go home)
  builderHome() // (Q769: so does the builder: stage 2 -> 1)
  operatorHome() // (Q770: and the keeper)
  playerFleet = fleetAfterLoss(playerFleet, playerVessel) // (Q783: the ship sunk is no longer owned)
  playerVessel = LOSS_VESSEL; applyVessel(); saveVesselNow()
  playerHull = hullMax(playerVessel)
  const vi = wakeVillageNow(), v = world?.villages[vi], f = v ? dockFrame(v.village, vi, wakeSlot(v.village.docks.map((d) => d.slot), berthClaims(traffic, world!.routes, vi))) : undefined // (a built dock no trade ship holds)
  applyLoss(sc?.loss, vi)
  if (f) { jumpWatch.respawn('player'); dockAt(dock, f); applyDockPose({ ...f.moor, vx: 0, vz: 0 }); dockCam = { yaw: f.moor.heading, pitch: 0.4, distance: dockPole() }; cam.snap() }
  saveRunNow()
}
/** Q758: may a rift swallow the ship now? Like `furyOk` (free sailing: no scene, menu, map, dock or train phase in the way) but also in a fight (it ends as if the player left it) and in a race (it ends), and with or without storms. */
const swallowOk = (): boolean => swallowAllowed({ world: !!world, blackout: !!blackout, outScene: !!outScene, title: titleUp, paused: pause.paused, map: pause.map, quests: questsOpen, kin: shipKin(), vig: !!vig, tour: !!tour, dockBuild: buildScene(), boarding: !!boarding, landing: !!landing, cine: anyCine(), menu: anyMenu(), frozen: freeze.frozen, glass: glass.on, glassFly: !!glassFly, dockPhase: dock.phase, trainPhase: trainDock.phase, fightOver: !!fight?.f.over, fightResolving: !!fight?.resolving })
/** Q758 (Pavel 2026-11-28): the ship went into a rift's lip fast and is swallowed: 1 hull point (never below 1; the dinghy has no hull), a fight ends as a Leave (no loss), a race ends silently, the fall, the black and the card; the wake is at the nearest found village with a built dock (village 0 always counts) or, with none, on the lip. Nothing else is lost, no time passes and the Logbook says nothing. The run is saved at once (the wake berth, the hull reduced). */
function startSwallow(hit: { x: number; z: number; nx: number; nz: number }): void {
  if (!world) return
  if (fight) { const F = fight; if (F.foe.kind === 'pirate') endEngage(F.foe.p, 'escaped'); savePiratesNow(); playerHull = hullKept(F.f, playerHull); if (persistent) clearFight(world.seed); endBattle() } // (the Leave outcome: the pirate falls back to patrolling; the hull stays as the fight left it)
  if (race) endRace()
  endLook(); stopRumble(); rumblePulse(0.7, 1, 600)
  audio.thump({ gain: TUNING.audio.thump, f0: 70, f1: 30, ms: 500 })
  const vs = world.villages.map((w, vi) => ({ vi, x: w.village.cx, z: w.village.cz, docks: w.village.docks.length, found: SCENE !== undefined || UTOPIA || discovery.found.includes(vi) }))
  let vi: number | undefined, f: ReturnType<typeof arrivalFrame>
  for (const c of wakeCandidates(hit.x, hit.z, vs)) { const fr = arrivalFrame(c); if (fr) { vi = c; f = fr; break } }
  const sw = swallowHull(playerHull, hasHull(playerVessel) && !devNow().attack) // (Q790: with the debug attack toggle on, the swallow leaves the hull alone)
  playerHull = sw.hull
  fall = startFall({ x: sim.x, z: sim.z }, hit, heightAt(SEED, sim.x, sim.z) - sinkNow()) // (from the ship's centre, not the hull's edge: no pop at the start; the contact only gives the way in and the lip's pose)
  outScene = { s: newOutScene(swallowBeats(vi === undefined ? undefined : world.villages[vi]!.name, sw.hurt), 1), swallow: { vi, slot: f?.slot ?? -1, frame: f, pose: f ? { x: f.moor.x, z: f.moor.z, heading: f.moor.heading } : lipPose(hit, playerHullOf(sim).radius) } }
  blackout = { t: 0, done: false, loss: true }
  saveRunNow()
}
/** Q758: the fall is over or abandoned (the wake, a new world, a fight ended by another way in): no offsets on the shown ship and the camera back on it. */
function dropFall(): void {
  if (!fall) return
  fall = undefined
  fallShown.lift = fallShown.pitch = fallShown.roll = fallShown.yaw = 0
  cam.target = ship
}
/** Q758: one tick of the fall (the ship does not sail): the pose along the slide and the drop, the camera held at the rim. */
function stepFallNow(): void {
  if (!fall) return
  stepFall(fall, 1 / 60)
  const p = fallPose(fall, fallScratch)
  sim.x = p.x; sim.z = p.z; sim.vx = 0; sim.vz = 0; sim.impact = 0 // (the ship falls, it does not sail: no speed for the wake, the trail, the sound or the traders)
  fallShown.lift = fall.y0 - p.drop - (heightAt(SEED, sim.x, sim.z) - sinkNow()) // (an absolute height: the ground drops away below it)
  fallShown.pitch = p.pitch; fallShown.roll = p.roll; fallShown.yaw = 0
  cam.target = vec3(fall.x0, fall.y0 + 2, fall.z0)
  jumpWatch.respawn('player')
}
/** Q758, under the black: the ship is put at the berth of the village chosen (docked, as the wake after a loss but nothing lost) or, with none, on the lip facing away; the camera goes back to the ship. */
function wakeFromRift(o: NonNullable<NonNullable<typeof outScene>['swallow']>): void {
  dropFall()
  endLook(); resetDock(); sim.vx = 0; sim.vz = 0; sim.impact = 0; sim.rift = undefined
  jumpWatch.respawn('player')
  const f = o.frame
  if (f) { dockAt(dock, f); applyDockPose({ ...f.moor, vx: 0, vz: 0 }); dockCam = { yaw: f.moor.heading, pitch: 0.4, distance: dockPole() } }
  else { applyDockPose({ ...o.pose, vx: 0, vz: 0 }); cam.yaw = sim.heading } // (on the lip: the camera looks the way the ship faces, away from the rift)
  ship.pos3D = vec3(sim.x, heightAt(SEED, sim.x, sim.z) - sinkNow(), sim.z); ship.rotation3D = vec3(-sim.pitch, sim.heading + Math.PI, sim.roll)
  cam.snap()
  audio.thump({ gain: TUNING.audio.thump * 0.5, f0: 90, f1: 50, ms: 250 })
  saveRunNow()
}
/** Q395: one tick of the outcome scene: the next line (Cross / Enter / E / Space, a tap or click), or all of it (Circle / Backspace, the SKIP button); the loss's wake happens when its black lines are done. */
function stepOutScene(act: Actions): void {
  const o = outScene!, touch = touchWidgets()
  const tap = touch ? touchOut.menuTap : mouseWasPressed(0) ? { x: mousePosScreen.x, y: mousePosScreen.y } : null
  let skip: SceneSkip = act.battle.skip ? 'all' : act.battle.select ? 'beat' : undefined
  if (!skip && tap) { const r = outcomeSkipRect(mainCanvasSize.x, touchDom?.layout().scale ?? 1); skip = touch && tap.x >= r.x && tap.x <= r.x + r.w && tap.y >= r.y && tap.y <= r.y + r.h ? 'all' : 'beat' }
  if (skip) uiPlay('select')
  const r = stepOutcome(o.s, 1 / 60, skip)
  clearMessages() // (the scene says it all)
  if (r.wake) { if (o.swallow) wakeFromRift(o.swallow); else wakeUp() }
  if (r.done) { const sw = o.swallow; outScene = undefined; blackout = undefined; if (sw?.frame && sw.vi !== undefined && dock.phase === 'docked') { noWelcome = true; onDockEvent({ type: 'docked', vi: sw.vi, slot: sw.slot }); noWelcome = false } } // (Q758: the arrival of a real docking, travellers bound here step off, but never a first visit's welcome)
}
/** Q400, under the black of sleeping at a dock: the WHOLE world lives through the night (Pavel, 2026-11-17: "let's keep everything moving, including ships, trains, and pirates"): each frame runs world ticks of TUNING.sleep.step s
 *  (`worldTick`: the traders, skiffs, pirates, trains, villagers, animals, the clock) for up to TUNING.sleep.budgetMs, and the screen stays black until the morning is reached. A test scene's clock does not run, so there it only jumps. */
function sleepNow(): void {
  if (sleepTarget === undefined) { sleepFrom = dayTime; sleepTarget = wakeTime(dayTime); advanceTrails(trails, sleepTarget - dayTime) }
  const t0 = performance.now(), S = TUNING.sleep
  if (!SCENE) while (dayTime < sleepTarget - 1e-6 && performance.now() - t0 < S.budgetMs) worldTick(Math.min(S.step, sleepTarget - dayTime))
  if (!SCENE && dayTime < sleepTarget - 1e-6) return // (more night to live through: the black holds)
  dayTime = sleepTarget; sleepTarget = undefined
  daylight = applyDaylight(dayTime, true, localDust(), camDistNow())
  if (blackout) blackout.done = true
  notify(sleepText('woke', { village: placeNameOf(dock.vi) }), 4)
  saveRunNow()
}
/** At any dock, for coins (Pavel 2026-11-20: "repairing the hull at a village should cost money"): Q692: one PACK of TUNING.money.repairPack points (capped at the max) for pack x the point price (TUNING.money.repairPoint, less with an Engineer), all or nothing. Scenes and Utopia use the same in-memory purse as `earnCoins` (they just never save it), so a scene starts with 0 coins and the row is greyed there until the `earn` test hook adds some. A lost fight destroys the ship instead (wakeUp, not this). */
function repairHull(free = false): void {
  if (!needsRepair(playerHull, playerVessel)) return
  if (free) { playerHull = hullMax(playerVessel); notify(repairText('freeMended'), 2.5); uiPlay('select'); saveRunNow(); return } // (Q782, Pavel 2026-11-29: the starting village mends for nothing; no coins, no ledger line)
  const q = repairQuote(playerHull, hullMax(playerVessel), purse.coins, repairPointNow())
  if (!q.ok) return // (the row is greyed with its reason; a stray call does nothing)
  purse = spend(purse, 'repair', q.cost, dock.vi).purse
  playerHull += q.points
  savePurseNow()
  notify(repairText(q.full ? 'mended' : 'partlyMended', { cost: q.cost, pts: q.points }), 2.5)
  uiPlay('select') // (there is no coin sound; earning plays none either)
  saveRunNow()
}
let pendingEvents: FightEvent[] = []
/** Q585 / Q591 slice 5: the mouse / finger on the panel (src/sim/menuPointer.ts, as the village list's `listPointer`): one for the Yield question's and the outcome panel's rows, one for the strip's; `aimRefused` = the press on the strip was refused (a greyed row): it does not fill or refuse again until released. */
const aimListPointer = newPointer(), aimStripPointer = newPointer()
let aimRefused = false
const spendTouch = (): void => spendMenuFingers(touch)
/** One tick of the panel: the pad / keys, the mouse and the fingers (taps, and a row held), then the picture. */
function stepAim(act: Actions): void {
  const F = fight!, A = F.aim!, f = F.f
  if (!aimTakesInput(F)) { battleView!.setPoses(shipPoseNow(), foeShipPose(F.foe)); battleView!.update(f, 1 / 60, pendingEvents, undefined); pendingEvents = []; return } // (a loss scene is playing over the black: the panel stays up behind it, the picture goes on, but nothing is read)
  syncBaseFight(F)
  f.dust = localDust()
  A.layout = aimLayoutNow(stripOf(f, 'you:0'), f.ships.length)
  const touch = touchWidgets(), click = !touch && mouseWasPressed(0)
  let tapAt = touch ? touchOut.menuTap : click ? { x: mousePosScreen.x, y: mousePosScreen.y } : null
  if (click) mouseSwallow = true
  const poses = fightPoses(F), ctx: AimCtx = { f, poses, grid: A.grid, fightOn: F.on, dev: devNow(), skillFrom: fightSays() }
  const inList = A.mode === 'outcome' || A.ui.confirm, outRows = A.mode === 'outcome' ? outcomeRows(A.ending) : [], listN = A.mode === 'outcome' ? outRows.length : 2
  const pickAt = (x: number, y: number): ReturnType<typeof pickAim> => pickAim(A.layout, A.grid, A.mode, A.ui.confirm, x, y, outRows.length)
  const list = A.mode === 'outcome' ? A.ui.out : A.ui.ask, focus0 = list.focus
  A.doDown = false
  let pick: ReturnType<typeof pickAim> | undefined, press: number | undefined, pointerRow = -1
  const held = touch ? touchOut.menuHold : null, down = touch ? !!held : mouseIsDown(0)
  const sample = (ps: typeof aimListPointer, over: (x: number, y: number) => number) => pointerStep(ps, touch ? { touch: true, down, over: held ? over(held.x, held.y) : -1 } : { touch: false, down, pressed: click, moved: mouseMoved(), over: over(mousePosScreen.x, mousePosScreen.y) })
  if (inList) { // Q585: the Yield question and the outcome panel are hold rows (src/sim/holdList.ts): hover focuses, the press focuses and the hold on the row picks it (the shared pointer rules, Q591)
    Object.assign(aimStripPointer, { fingerDown: touch && down, pressRow: -1 }); aimRefused = false // (a finger still down when the question closes (Fight on) is no new press on the strip)
    const o = sample(aimListPointer, (x, y) => listRowAt(A.layout, listN, x, y))
    if (o.swallow) mouseSwallow = true
    if (!touch) { if (o.hover !== undefined && o.hover !== list.focus) { list.focus = o.hover; list.hold = 0; uiPlay('move') } cursorWant = o.over >= 0 ? 'pointer' : '' }
    press = o.press; pointerRow = o.pointerRow
    tapAt = null
  } else { // the strip: a press on a row chooses it (before the hold is read), holding it there fills its ring (Q591 slice 5: the shared pointer rules; hovering a strip row does not focus it); taps elsewhere aim at a label or step the ammunition
    Object.assign(aimListPointer, newPointer())
    const strip = A.layout.strip, stripAt = (x: number, y: number): number => { const id = rowAt(A.layout, x, y); return id ? strip.findIndex((e) => e.id === id) : -1 } // (the whole row: a hold on Cannons keeps filling over its ammunition arrows)
    const o = sample(aimStripPointer, stripAt), at = touch ? held : { x: mousePosScreen.x, y: mousePosScreen.y }
    if (o.press !== undefined && at && pickAt(at.x, at.y)?.kind !== 'entry') { aimStripPointer.pressRow = -1; o.press = undefined; o.pointerRow = -1 } // (a press that starts on an ammunition arrow steps the ammunition (the tap below), it is no row press)
    if (!down || o.press !== undefined) aimRefused = false
    if (o.press !== undefined && strip[o.press]) pick = { kind: 'entry', entry: strip[o.press]!.id }
    else if (tapAt) { const h = pickAt(tapAt.x, tapAt.y); if (h && h.kind !== 'entry') pick = h } // (a tap's lift or a click on a strip row is the pointer's press above, not a second pick)
    pointerRow = o.pointerRow
    if (!touch && mouseMoved()) { // the mouse: hovering a label aims at it
      const h = pickAt(mousePosScreen.x, mousePosScreen.y)
      if (h && typeof h === 'object' && h.kind === 'label' && A.ui.entry === 'cannons') { const sh = shipOf(f, h.ship); if (sh && sh.status === 'in' && targetsOf(sh.stats).includes(h.part)) A.ui.target = { ship: h.ship, part: h.part } }
      cursorWant = h ? 'pointer' : ''
    }
  }
  if (pointerRow >= 0) setPointerHold(true) // (Q680)
  const before = `${A.ui.target.ship}|${A.ui.target.part}|${A.ui.entry}|${A.ui.ammo}|${A.ui.defence}|${A.ui.interact}|${A.ui.confirm}|${A.ui.ask.focus}`
  const move = ((): -1 | 0 | 1 => { const d = act.battle.act ?? act.battle.target; return d === 'up' || d === 'left' ? -1 : d === 'down' || d === 'right' ? 1 : 0 })()
  if (A.mode === 'outcome') {
    const got = stepOutcomeList(A.ui, A.ending, { move, hold: act.battle.hold, press, pointerRow }, 1 / 60)
    if (got !== 'none') {
      uiPlay('select')
      if (touch) spendTouch() // (the finger that picked is spent: its lift must not skip the scene's first line)
      if (SCENE) { loadScene(SCENE); return } // (the test scenes: Again starts the fight over)
      resolveBattle(got === 'take' ? 'take' : got === 'letgo' ? 'letgo' : undefined)
      return
    }
    if (A.ui.out.focus !== focus0) uiPlay('move')
  } else {
    // a press on a row picks it BEFORE the hold is read, so the hold does that row's action
    let res: UiResult = pick && typeof pick === 'object' ? pickUi(A.ui, ctx, pick) : { kind: 'none' }
    if (res.kind === 'refused') aimRefused = true // (one refusal; the press must be released and made again)
    A.doDown = pointerRow >= 0 && !aimRefused && A.layout.strip[pointerRow]?.id === A.ui.entry && !A.ui.confirm
    if (res.kind === 'none') {
      const inp: UiInput = { target: act.battle.target, act: act.battle.act, hold: act.battle.hold || A.doDown, ...(inList ? { press, pointerRow } : {}) } // (the Yield question's rows; the strip's pointer is `pick` / `doDown`)
      res = stepAimUi(A.ui, ctx, inp, 1 / 60)
    }
    if (res.kind === 'refused') uiPlay('back')
    else if (res.kind === 'close') { uiPlay('back'); closeAim(); return }
    else if (res.kind === 'do') { if (touch) spendTouch(); doAimAction(res.action); return }
    else if (`${A.ui.target.ship}|${A.ui.target.part}|${A.ui.entry}|${A.ui.ammo}|${A.ui.defence}|${A.ui.interact}|${A.ui.confirm}|${A.ui.ask.focus}` !== before) uiPlay('move')
    if (A.ui.ammo !== settings.cannonAmmo) setSettings({ ...settings, cannonAmmo: A.ui.ammo }) // (kept across panels, fights and reloads)
  }
  updateAimCamera()
  battleView!.setPoses(shipPoseNow(), foeShipPose(F.foe))
  battleView!.update(f, 1 / 60, pendingEvents, A.mode === 'aim' && A.ui.entry === 'cannons' && !A.ui.confirm ? A.ui.target.part : undefined)
  pendingEvents = []
}
/** Pavel 2026-11-20: what a fight's events DID, said as toasts and kept in the log (src/sim/shotReport.ts): the balls that land together are one volley, one toast and one News entry; Brace, Patch, Hail, the start and the end too. `ev` are events just made by `act` or `stepFight` (each once). */
let volleys = newVolleys()
const nearestVillageNow = (): number => { let vi = 0, bd = Infinity; world?.villages.forEach((v, i) => { const d = Math.hypot(v.village.cx - sim.x, v.village.cz - sim.z); if (d < bd) { bd = d; vi = i } }); return vi }
/** The News entry of the fight in progress: ONE battle group for the whole fight (Pavel 2026-11-20), found again after a reload as the newest 'fight' entry still ongoing; made when there is none. `change` adds to it; the hulls are read from the fight. */
function updateGroup(f: Fight, change: (g: FightGroup) => void, outcome?: number, finished = false): void {
  const hullOf = (id: string): number => shipOf(f, id)?.stats.hull ?? 0, foe = f.ships.find((s) => s.side !== 'player')?.id ?? ''
  let i = -1
  for (let k = eventLog.length - 1; k >= 0 && i < 0; k--) if (eventLog[k]!.kind === 'fight' && (finished || eventLog[k]!.n === OUTCOME_ONGOING)) i = k // (`finished`: the newest group, the one that just ended: the stripped hulk's repair line goes into it)
  const g = (i >= 0 ? unpackGroup(eventLog[i]!.d) : undefined) ?? newGroup(hullOf(foe), hullOf('you:0'), isBaseShipId(foe))
  change(g)
  g.theirHull = hullOf(foe); g.yourHull = hullOf('you:0')
  if (outcome !== undefined) g.outcome = outcome
  const e: LogEvent = { kind: 'fight', v: i >= 0 ? eventLog[i]!.v : nearestVillageNow(), n: g.outcome, d: packGroup(g) }
  if (i < 0) addEvent(e)
  else { eventLog = eventLog.map((x, k) => (k === i ? e : x)); if (persistent && world) saveEvents(world.seed, eventLog) }
}
function sayVolleys(f: Fight, force: boolean, quiet = false): void {
  for (const r of takeVolleys(volleys, f.t, force)) {
    if (!(quiet && r.by === 'you')) notify(shotText(r), 0) // (quiet: our own volley is the show's result caption)
    updateGroup(f, (g) => groupAddShot(g, r))
  }
}
function reportFightEvents(f: Fight, ev: readonly FightEvent[], quietMine = false): void {
  const quiet = quietMine || !!fight?.show // (Q585: while an action is shown, our own lines are the caption, not toasts; they still go into the News group)
  for (const e of ev) {
    if (e.kind === 'landed') {
      const by = shipOf(f, e.shot.from)?.side === 'player' ? 'you' : 'them'
      addLanded(volleys, `${e.shot.from}|${e.shot.to}|${e.shot.part}`, reportOfShot(e.shot, by, e.before, e.after, e.moraleLost, isBaseShipId(e.shot.to)), f.t)
    } else if (e.kind === 'brace' || e.kind === 'patch') {
      const you = shipOf(f, e.by)?.side === 'player', hull = shipOf(f, e.by)?.stats.hull ?? 0
      const id: ActId = e.kind === 'brace' ? (you ? 'braceYou' : 'braceThem') : (you ? 'patchYou' : 'patchThem')
      if (!(quiet && you)) notify(actText(id, { a: hull - (e.kind === 'patch' ? e.healed : 0), b: hull }), 0)
      updateGroup(f, (g) => groupAddAct(g, id, e.kind === 'patch' ? (hull - e.healed) * 1000 + hull : 0))
    } else if (e.kind === 'hail' && shipOf(f, e.by)?.side === 'player') {
      const id: ActId = e.success ? 'hailWon' : 'hailRefused'
      if (!quiet) notify(actText(id, { pct: e.chance }), 0)
      updateGroup(f, (g) => groupAddAct(g, id, Math.round(e.chance)))
    } else if (e.kind === 'end') {
      sayVolleys(f, true, quiet)
      updateGroup(f, () => {}, Math.max(0, OUTCOME_IDS.indexOf(outcomeId(e.outcome))))
    }
  }
  sayVolleys(f, !!f.over, quiet)
}
/** One tick of a fight that is ON while the panel is closed: the rules step with the world's time and the ships' poses, their events feed the picture, the sounds and the save; a finished fight opens the outcome (or the escape's toast). */
function stepFightLive(wdt: number): void {
  const F = fight
  if (!F || F.aim || F.show) return // (Q586: a show runs its own tick, stepFightShow, with the world frozen)
  syncBaseFight(F)
  const f = F.f, poses = fightPoses(F)
  let ev: FightEvent[] = pendingEvents
  pendingEvents = []
  if (F.on && wdt > 0 && !F.resolving) { const made = stepFight(f, wdt, poses, { dust: localDust(), dev: devNow() }); reportFightEvents(f, made); ev = [...ev, ...made] }
  battleView!.setPoses(shipPoseNow(), foeShipPose(F.foe))
  battleView!.update(f, 1 / 60, ev, undefined)
  baseLanded(ev)
  let save = F.on && saveDue(f)
  for (const e of ev) {
    if (e.kind === 'landed' && e.shot.to === 'you:0' && e.shot.hit) rumblePulse(e.shot.part === 'hull' ? 0.9 : 0.5, 0.6, 220)
    if (e.kind !== 'end') save = true
  }
  if (save) saveFightNow()
  if (f.over && !F.resolving) fightOver()
}
/** The pirate's steering in a fight: what it aims at and which battery it wants to bring to bear (src/sim/fightSteer.ts). */
const pirateFightCtx = (): PirateCtx['fight'] => {
  const F = fight
  if (!F || !F.on || F.f.over) return undefined
  const p = foePirate(F.foe), me = p ? shipOf(F.f, pirateShipId(p)) : undefined // (the base steers nothing)
  return p && me ? { pirate: p.id, target: { x: sim.x, z: sim.z, vx: sim.vx, vz: sim.vz }, speedMul: speedMulOf(me), turnMul: turnMulOf(me) } : undefined
}
/** Pavel 2026-11-20: the right stick turns the targeting panel's camera round its framing (yaw, and pitch within `orbitPitch`); reset each time the panel opens. */
let aimOrbit = { yaw: 0, pitch: 0 }
/** The panel's camera: where the camera stands is across the two ships from the player's side, turned a little toward the player's bow, pulled back by how far apart they are. Cut, not blended: the label grid is made once for this picture. */
function updateAimCamera(): void {
  const F = fight!, C = TUNING.battle.cam, E = foePose2(F.foe)
  const dx = E.x - sim.x, dz = E.z - sim.z, d = Math.hypot(dx, dz), gapK = Math.max(1, (F.foe.kind === 'base' ? Math.max(d, 2 * TUNING.base.footprint) : d) / 28) // (Q772 S3b: the base is wide: the camera stands back at least two of its radii)
  const mx = (sim.x + E.x) / 2, mz = (sim.z + E.z) / 2, hd = Math.atan2(-dx, -dz), toward = Math.atan2(Math.sin(sim.heading - hd), Math.cos(sim.heading - hd))
  const st = gamepadStick(1), sk = TUNING.camera.stickSpeed / 60
  if (Math.hypot(st.x, st.y) > TUNING.camera.lookDeadzone) {
    aimOrbit.yaw += -st.x * sk
    aimOrbit.pitch = Math.max(C.orbitPitch[0] - C.pitch, Math.min(C.orbitPitch[1] - C.pitch, aimOrbit.pitch + (TUNING.camera.invertY ? 1 : -1) * st.y * sk))
  }
  const yaw = hd + (toward >= 0 ? 1 : -1) * C.yawOff + aimOrbit.yaw, distance = C.distance * gapK ** 1.3
  // the parchment covers the left of the screen: the two ships are framed in the free stage, so the look-at point moves left of them by the share of the picture the stage's centre lies right of the middle
  const A = F.aim, W = mainCanvasSize.x, H = mainCanvasSize.y, stageCx = A ? A.layout.stage.x + A.layout.stage.w / 2 : W / 2
  const shift = (stageCx - W / 2) / W * 2 * distance * Math.tan(C.fov * Math.PI / 360) * (W / H), [rx, rz] = right(yaw)
  const tx = mx - rx * shift, tz = mz - rz * shift
  cam.target = vec3(tx, heightAt(SEED, mx, mz) + C.height, tz)
  cutCamera({ yaw, pitch: C.pitch + aimOrbit.pitch, distance })
}
/** Q497: the cannons' zones on the sand (src/render/cannonZones.ts): the player's in gold and the pirate's in dim red, during a fight, in the targeting view and while a pirate is within Square's reach. */
function drawCannonZonesNow(): void {
  const F = fight, target = F ? { id: foeId(F.foe), ...foePose2(F.foe) } : aimNow ? { id: pirateShipId(aimNow), x: aimNow.x, z: aimNow.z, heading: aimNow.heading } : aimBase && world && baseFoePose(world.seed) ? { id: BASE_SHIP_ID, ...baseFoePose(world.seed)! } : undefined
  if (!target || pause.paused || pause.map || titleUp || outScene || F?.f.over || !vesselCls().guns) { clearCannonZones(); return } // (frees the meshes and the height grid: nothing is shown)
  drawCannonZones(SEED, [{ id: 'you:0', x: sim.x, z: sim.z, heading: sim.heading, side: 'player' }, { id: target.id, x: target.x, z: target.z, heading: target.heading, side: 'foe', ...(isBaseShipId(target.id) ? { allRound: true } : {}) }])
}
/** Where the fight HUD's block stands (src/ui/aim.ts drawFightHud): bottom centre, between the left edge and the speed readout (toasts go to the top meanwhile). */
function fightHudBox(): { bottom: number; left: number; right: number } {
  const L = hudNow(), k = battleScale()
  return { bottom: mainCanvasSize.y - (8 + (import.meta.env.DEV ? 52 : 0)) * k, left: 8 * k, right: Math.max(L.speed.x - 8 * k, mainCanvasSize.x * 0.4) }
}
/** The label grid of the panel (src/sim/aimGrid.ts): the pirate ship's screen box and its parts' screen points, worked out from the picture the camera cut made. Null when the ship is not on screen. */
function buildAimGrid(F: NonNullable<typeof fight>, A: AimState): GridSlot[] {
  const v = battleView
  if (!v) return []
  const scr = (p: { x: number; y: number; z: number }): { x: number; y: number } | null => { const s = render3D.worldToScreen(vec3(p.x, p.y, p.z)); return s ? { x: s.x, y: s.y } : null }
  const an = v.anchors(), ends = v.ends(), L = A.layout, k = L.k
  const pts = [...ends, an.hull].map(scr)
  if (pts.some((q) => !q)) return []
  const a = (p: Part): { x: number; y: number } => scr(an[p]) ?? { x: 0, y: 0 }
  const sh = shipOf(F.f, foeId(F.foe))
  const gone = { hull: false, sails: !sh || !targetsOf(sh.stats).includes('sails'), gun: !sh || !targetsOf(sh.stats).includes('gun'), crew: !sh || !targetsOf(sh.stats).includes('crew') }
  const base = F.foe.kind === 'base' // (Q772 S3b: the pirate base has Walls and Guns only: no Sails or Crew label at all)
  return buildGrid([{ ship: foeId(F.foe), box: shipBoxOf(pts as { x: number; y: number }[], 6 * k), anchors: base ? { hull: a('hull'), gun: a('gun') } : { hull: a('hull'), sails: a('sails'), gun: a('gun'), crew: a('crew') }, gone }], L.stage, L.chip, 8 * k, L.touch ? TOUCH.minTarget * k : 0)
}
/** Q565 (Pavel 2026-11-21, dev): the maps show the world FULLY REVEALED (no fog, every village, route, camp and train) instead of what was actually discovered; L1 + touchpad / ` + M toggles it (debug mode, local runs only). Display only: the game's explored state and found villages are untouched. Kept across reloads (localStorage). */
const MAP_REVEAL_KEY = 'shift.dev.mapReveal'
let mapReveal = ((): boolean => { try { return DEBUG_OK && localStorage.getItem(MAP_REVEAL_KEY) === '1' } catch { return false } })()
let fullExploredMemo: Explored | undefined
/** The explored cells the MAPS draw: the real ones, or all of them while revealed (Q565). */
const mapEx = (): Explored => { if (!mapReveal) return explored; if (!fullExploredMemo || fullExploredMemo.n !== explored.n) { fullExploredMemo = newExplored(explored.size, explored.cell); fullExploredMemo.bits.fill(1) } return fullExploredMemo }
/** Is village `vi` shown on the maps (found, or the maps are revealed: Q565)? */
const mapKnown = (vi: number): boolean => mapReveal || discovery.found.includes(vi)
function toggleMapReveal(): void {
  mapReveal = !mapReveal; fogVersion++
  try { localStorage.setItem(MAP_REVEAL_KEY, mapReveal ? '1' : '0') } catch { /* private mode: this session only */ }
  notify(mapReveal ? 'Maps: fully revealed' : 'Maps: as discovered', 2.5)
}
/** The camps still waiting whose fog cell has been explored, for the minimap and the world map. */
function strandedMarks(): { x: number; z: number }[] {
  const ex = mapEx()
  return campList.filter((s) => !rescuedSet.has(s.id) && ex.bits[cellIndex(ex, s.x, s.z)] === 1)
}
/** Q280: what the maps show of a village's rescue: how many of its lost people are home, and whether one of them is aboard (undefined when it lost nobody). */
function villageRescue(vi: number): { home: number; lost: number; aboard: boolean } | undefined {
  if (!world || !strandedList.length) return undefined
  const p = villageProgress(world.seed, vi, { home: homeList })
  return p.lost ? { home: p.home, lost: p.lost, aboard: aboardFor(strandedList, rescued, vi).length > 0 } : undefined
}
/** Q346: the Quests menu (R1 / Q / the touch QUEST button), since Q384 the SHIP'S BOOK: five tabs (src/sim/book.ts: Quests, News, Inventory, Personnel, Ship; L1 / R1, Tab, Left / Right or a tap switch). Open = the world stands still (like the pause menu) and the menu owns the controls (controlMode 'quests'). It always opens on the Quests tab. */
let questsOpen = false, questCheckT = 0, bookTab = 0
/** Q591 slice 7: the open tab as a menu on the shared core (src/sim/menuList.ts): its focus (the selected row), the hold of a held row (the Inventory's lumber), and the mouse / finger on it. */
const bookList: MenuListState = newMenuList(), bookPointer = newPointer()
/** Q354: the event log (src/sim/eventLog.ts), shown on the Log tab as one scrolled list (Q633; `bookList.first` is its scroll). */
let eventLog: LogEvent[] = [], logOpen: number | undefined // (logOpen: the battle group opened on the News tab, by its index in the log)
/** Q354: a world-changing event happened: it goes at the end of the log, saved at once in free sailing (a scene's log stays in memory). */
function addEvent(e: LogEvent): void {
  logOpen = openAfterAdd(logOpen, eventLog.length) // (the open group is an index: past the log's cap each new entry shifts them)
  eventLog = logEvent(eventLog, e)
  if (persistent && world) saveEvents(world.seed, eventLog)
}
/** Q473: where timber can be had, for the quest's waypoint: every lumber log, and the point of each EXPLORED forest's edge nearest the ship. */
function timberSpotsNow(): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = logs.map((l) => ({ x: l.x, z: l.z }))
  if (!world) return out
  for (const f of getForests(world.seed)) {
    const a = Math.atan2(sim.z - f.z, sim.x - f.x), r = edgeRadius(f, a), x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r
    if (explored.bits[cellIndex(explored, x, z)] === 1) out.push({ x, z })
  }
  return out
}
/** What the Quests menu lists (src/sim/quests.ts), from the live state; undefined without a world. */
function questWorldNow(): QuestWorld | undefined {
  if (!world) return undefined
  const w = world, photoRows0 = characterQuestRows(), baseRows = baseQuestRows(baseView ? baseSpot(w.seed) : undefined, !!storyFlags.baseSeen, baseDown(storyFlags), (x, z) => w.villages[nearestVillageIndex(x, z)]?.name ?? '') // (once; Q772 S1: the pirate base's row once seen)
  return {
    villages: w.villages.map((v, vi) => ({ name: v.name, x: v.village.cx, z: v.village.cz, found: discovery.found.includes(vi), docks: v.village.docks.length })),
    tasks: dockProg.tasks, timber: dockProg.timber, timberCap: timberCapNow(), timberSpots: timberSpotsNow(),
    rescue: w.villages.map((_, vi) => { if (!strandedList.length) return undefined; const p = villageProgress(w.seed, vi, { home: homeList }); return p.lost ? { lost: p.lost, home: p.home, aboard: aboardFor(strandedList, rescued, vi).length } : undefined }),
    camps: campList.filter((st) => !rescuedSet.has(st.id) && explored.bits[cellIndex(explored, st.x, st.z)] === 1).map((st) => ({ x: st.x, z: st.z, home: st.home })),
    scattered: scatter.waiting.some((x) => !x.mv) ? { waiting: scatter.waiting.filter((x) => !x.mv).map((x) => ({ key: `t${x.id}`, name: travellerName(x.id), vi: x.vi })) } : undefined,
    ...(photoRows0.length || raceBook.requests.length || photoBook.requests.length || namedBook.seen.length || baseRows.length ? { extra: [...photoRows0, ...raceQuestRowsNow(), ...photoQuestRowsNow(), ...(baseDown(storyFlags) ? [] : namedQuestRows(namedBook, namedHaunts(w.seed), (x, z) => w.villages[nearestVillageIndex(x, z)]?.name ?? '')), ...baseRows] } : {}),
    ship: { x: sim.x, z: sim.z }, waypoint,
  }
}
function openQuests(): void {
  const q = questWorldNow()
  if (!q || questsOpen) return
  questsOpen = true
  for (const id of almanac.unlocked) preloadAlmanacPicture(id) // (review fix: the pictures load before an entry opens, so its text does not wrap full width first and re-wrap a moment later)
  bookTab = 0; logOpen = undefined; almanacView = undefined; crewPick = undefined; skillsOpen = false
  Object.assign(bookList, newMenuList(bookSpecNow(q))); Object.assign(bookPointer, newPointer()) // (latched: a Cross still held does nothing until released; the focus on the first quest, else row 0)
  if (almanacNotice && noticeShowing(msgs, almanacNotice.msg) && almanac.unlocked.includes(almanacNotice.id)) { // Q547: the notice is up: the book opens on its entry (R1, Q and the touch Book button all come here)
    const n = almanacNotice
    bookTab = bookTabsNow().indexOf('almanac')
    openAlmanacEntry(n.id)
    msgs = { ...msgs, list: msgs.list.filter((m) => m.id !== n.msg) }
  }
  almanacNotice = undefined
  stopRumble()
  uiPlay('select')
}
const closeQuests = (): void => { questsOpen = false; crewPick = undefined; skillsOpen = false; skillPage = undefined; releasePhotos(); holdOff(bookList) }
/** Q636: the Crew tab is choosing who works at this Mate's spot (its picker shows instead of the list). */
let crewPick: number | undefined
/** Q657: the Crew tab shows the Skills screen (the Captain row opened it): a skill row is HELD to add a point, Back / Circle returns. */
let skillsOpen = false
/** Q747 slice 5: a skill's own page is open on the Skills screen (`page` = the text page shown): Add a point (HELD), More when the text runs on, Back. */
let skillPage: { k: SkillId; page: number } | undefined
/** Q591 slice 7: the open tab as a menu (src/sim/menuList.ts): rows chosen as Cross goes down (a click, a finger down), the Inventory's lumber row HELD (Pavel's answer 2: tossing is a costly in-world choice; `BOOK_HOLD_ROWS`). Circle closes the book (an open Almanac entry: back to the list).
 *  The Quests, Inventory and Ship tabs fit their rows to the screen (`questCap`, "and n more"), so their limit is the rows' count; the Log, the Almanac LIST (Q633 / Q634), the Crew (Q636), Villages (Q655) and Purse (Q718) tabs scroll: `bookListSlots` rows on screen (Q627). No row closes the book (Q696): R1 / Q / Esc / Circle do, and the touch Book button. */
function bookSpecNow(q = questWorldNow()): MenuSpec {
  const rows = q ? questMenuRows(q) : [], tab = curBookTab(), inv = tab === 'inventory', scrolls = tab === 'news' || tab === 'personnel' || tab === 'villages' || tab === 'races' || tab === 'purse' || (tab === 'almanac' && !almanacView) || (tab === 'photos' && !photosView) // (Q655: the Villages tab scrolls too: every village found; Q636: the Crew tab scrolls too: a large ship's spots and everyone aboard)
  return { id: `book:${tab}${almanacView || photosView ? ':entry' : ''}${tab === 'personnel' && crewPick !== undefined ? ':pick' : ''}${tab === 'personnel' && skillsOpen ? ':skills' : ''}`, rows: rows.map((r) => ((inv && isBookHoldRow(r.id)) || (tab === 'villages' && BOOK_TRAVEL_ROW.test(r.id)) || (tab === 'personnel' && skillsOpen && (r.id === BOOK_SKILL_ADD_ROW || r.id === BOOK_RESPEC_ROW)) || (tab === 'photos' && !!photosView && r.id === PHOTO_DELETE_ROW) || (tab === 'personnel' && BOOK_LETGO_ROW.test(r.id)) ? { ...r, choose: 'hold' as const } : r)) /* (Q655: a village to travel to is held like the lumber row; Q657: so is a skill to add a point to) */, choose: 'press', circle: 'back', limit: scrolls ? bookListSlots() : Math.max(1, rows.length) }
}
/** Q657: the footer's label for the choosing button on the Crew tab's held rows (a skill to add a point to, a hired hand to let go), else undefined. */
const crewHoldLabel = (): string | undefined => (curBookTab() === 'photos' ? (photosView && bookList.focusId === PHOTO_DELETE_ROW ? photoText('holdDelete') : undefined) : curBookTab() === 'inventory' && isBookHoldRow(bookList.focusId ?? '') && !!bookSpecNow().rows.find((r) => r.id === bookList.focusId)?.enabled ? bookText('holdToss') /* (Q694: the footer names the hold; its long generic list is gone) */ : curBookTab() !== 'personnel' ? undefined : skillsOpen && bookList.focusId === BOOK_SKILL_ADD_ROW ? skillsText('holdAdd') : skillsOpen && bookList.focusId === BOOK_RESPEC_ROW ? skillsText('holdRespec') : BOOK_LETGO_ROW.test(bookList.focusId ?? '') ? skillsText('holdLetGo') : undefined)
/** Focuses row `i` of the open tab (its rows as they are now): the hold restarts; the window moves only as far as needed to keep it on screen (Q627). */
function setBookFocus(i: number): void { focusRow(bookList, bookSpecNow(), i) }
/** The touch layout and the safe area the book is laid out in (undefined on a desktop). */
const bookScreen = (): { t: boolean; l: ReturnType<NonNullable<typeof touchDom>['layout']> | undefined } => { const t = touchWidgets(); return { t, l: t && touchDom ? touchDom.layout() : undefined } }
/** The quest list for this screen (fewer rows on a small touch screen, src/sim/quests.ts questCap). */
const questRowsNow = (q: QuestWorld): ReturnType<typeof questRows> => { const { t, l } = bookScreen(); return questRows(q, questCap(mainCanvasSize.x, mainCanvasSize.y, t, l?.scale ?? 1, l ? menuSafe(l) : undefined, 0)) } // (no extra row since Q696: no Close)
/** Q633 / Q634: the row slots of the Log's and the Almanac's list (and of an opened Almanac entry, so its panel keeps its size): the entries a Quests-style screen holds plus the 3 slots of the old Older / Newer / Close (the panel keeps its size); a longer list scrolls inside them (Q627). */
const bookListSlots = (): number => { const { t, l } = bookScreen(); return questCap(mainCanvasSize.x, mainCanvasSize.y, t, l?.scale ?? 1, l ? menuSafe(l) : undefined, 3) + 3 }
/** Q354 / Q633: the Log's rows: every entry newest first. Up to 300 rows, so built once per change (the log is replaced, never changed in place). */
let logMemo: { log: LogEvent[]; open: number | undefined; world: typeof world; rows: ReturnType<typeof eventRows> } | undefined
const logRowsNow = (): ReturnType<typeof eventRows> => {
  if (!logMemo || logMemo.log !== eventLog || logMemo.open !== logOpen || logMemo.world !== world) logMemo = { log: eventLog, open: logOpen, world, rows: eventRows(eventLog, world?.villages.map((v) => v.name) ?? [], logOpen) }
  return logMemo.rows
}
const almanacRowsNow = (): ReturnType<typeof almanacRows> => almanacRows(almanac)
/** Q544: an opened entry laid out in the list page's slots (the panel keeps its size): its text pages, the page shown, the lines of it, the button rectangles. */
function almanacPageNow(id: AlmanacId, page: number): { pages: string[][]; page: number; lines: string[]; rects: ReturnType<typeof almanacPageRects>; body: Rect; picture?: { rect: Rect; tile: TileInfo }; m: ReturnType<typeof almanacTextMetrics>; touch: boolean } {
  const { t, l } = bookScreen(), slots = bookListSlots(), lay = questsLayout(slots), sc = (l?.scale ?? 1) * (lay.fit ?? 1), m = almanacTextMetrics(t, sc), text = almanacPageRects(lay, slots, 1).text
  const tile = almanacPictureTile(id), pl = almanacPictureLayout(text, t, sc, !!tile) // (Q576: the entry's picture beside the text; none yet = the text takes the whole width)
  const pages = almanacPages(ALMANAC_TEXT[id].text, pl.body.w - 2 * m.padX, almanacLinesFit(pl.body, t, sc), (x) => measure(x, m.size)), p = Math.max(0, Math.min(page, pages.length - 1))
  return { pages, page: p, lines: pages[p]!, rects: almanacPageRects(lay, slots, pages.length > 1 ? 2 : 1), body: pl.body, ...(pl.picture && tile ? { picture: { rect: pl.picture, tile } } : {}), m, touch: t }
}
/** The opened entry's buttons: More (when the text has another page) and Back to the Almanac. */
function almanacViewRows(v: { id: AlmanacId; page: number }): { id: string; label: string; enabled: boolean }[] {
  const pg = almanacPageNow(v.id, v.page)
  return [...(pg.pages.length > 1 ? [{ id: 'more', label: almanacText('more', { n: pg.page + 1, of: pg.pages.length }), enabled: true }] : []), { id: 'back', label: almanacText('back'), enabled: true }]
}
/** Q747 slice 5: a skill's page laid out in the list page's slots (as an Almanac entry): its paragraphs wrapped and cut into pages of the lines that fit, the page shown, and the buttons' rectangles (More, Add a point, Back: up to three side by side). */
let skillPageMemo: { key: string; crew: unknown; val: ReturnType<typeof skillPageCalc> } | undefined
/** (memoized: it runs several times a tick; the key holds everything it reads) */
function skillPageNow(sp: { k: SkillId; page: number }): ReturnType<typeof skillPageCalc> {
  const { t, l } = bookScreen(), key = `${sp.k}|${sp.page}|${JSON.stringify(playerSkills)}|${mainCanvasSize.x}x${mainCanvasSize.y}|${t}|${l?.scale ?? 1}|${purse.hires.length}|${mates.join(',')}`, crew = crewMemoNow().breakdown
  if (skillPageMemo?.key !== key || skillPageMemo.crew !== crew) skillPageMemo = { key, crew, val: skillPageCalc(sp) }
  return skillPageMemo.val
}
function skillPageCalc(sp: { k: SkillId; page: number }): { pages: string[][]; page: number; lines: string[]; rects: ReturnType<typeof almanacPageRects>; body: Rect; m: ReturnType<typeof almanacTextMetrics> } {
  const { t, l } = bookScreen(), slots = bookListSlots(), lay = questsLayout(slots), sc = (l?.scale ?? 1) * (lay.fit ?? 1), m = almanacTextMetrics(t, sc), text = almanacPageRects(lay, slots, 1).text
  const b = bookInfoNow(), maxW = text.w - 2 * m.padX, fit = almanacLinesFit(text, t, sc)
  const pages = almanacPages(skillPageLines(sp.k, b).join('\n'), maxW, fit, (x) => measure(x, m.size), true), p = Math.max(0, Math.min(sp.page, pages.length - 1))
  const n = skillPageRowsNow(b, pages.length, p).length
  return { pages, page: p, lines: pages[p]!, rects: almanacPageRects(lay, slots, Math.max(1, Math.min(3, n)) as 1 | 2 | 3), body: text, m }
}
/** Q747 slice 5: a skill page's buttons: More (when the text has a second page), Add a point (held), Back. */
const skillPageRowsNow = (b: BookInfo, pages: number, page: number): { id: string; label: string; enabled: boolean; note?: string }[] => [...(pages > 1 ? [{ id: 'more', label: almanacText('more', { n: Math.min(page, pages - 1) + 1, of: pages }), enabled: true }] : []), ...bookInfoRows('personnel', b)]
/** The row slots the open tab's panel is laid out in (the Almanac keeps one size for its list and its entries). */
const bookSlots = (rows: number): number => (curBookTab() === 'almanac' || curBookTab() === 'photos' || (curBookTab() === 'personnel' && skillsOpen && !!skillPage) ? bookListSlots() : curBookTab() === 'news' || curBookTab() === 'personnel' || curBookTab() === 'villages' || curBookTab() === 'races' || curBookTab() === 'purse' ? Math.min(rows, bookListSlots()) : rows)
/** An Almanac entry opened: no longer new; the first button is selected. */
function openAlmanacEntry(id: AlmanacId): void {
  almanacView = { id, page: 0 }
  almanac = markRead(almanac, id)
  saveAlmanacNow()
  setBookFocus(0)
}
/** Back from an entry to the list: the selection returns to that entry's row. */
function almanacBack(): void {
  const id = almanacView?.id
  almanacView = undefined
  openMenu(bookList, bookSpecNow(), id ? `entry:${id}` : undefined) // (Q634: the list scrolls to that entry's row and focuses it, also when the notice opened it; the latch is kept)
}
/** Q660 S1c: the Logbook's Photos tab (src/sim/photoShelf.ts rows, the pictures in IndexedDB: src/photoStore.ts). `photosShelf` = the world's photos read when the tab opens (`recs`, newest first, each with its picture Blob) and a small decoded thumbnail of each (`thumbs`); `photosView` = an opened photo: its big picture (decoded when opened). Everything decoded is released when the book closes or another tab opens. */
let photosShelf: { seed: number; loaded: boolean; recs: PhotoRec[]; thumbs: Map<string, ImageBitmap> } | undefined
let photosView: { key: string; img?: ImageBitmap; failed?: boolean } | undefined
let photosGen = 0 // (a read that finishes after the tab was left is dropped)
function releasePhotos(): void {
  photosGen++
  for (const b of photosShelf?.thumbs.values() ?? []) b.close()
  photosView?.img?.close()
  photosShelf = undefined; photosView = undefined
}
/** Reads the world's photos and decodes a thumbnail of each, off the frame (a world with no store: an empty shelf). */
function loadPhotos(): void {
  releasePhotos()
  if (!world) return
  const gen = photosGen, seed = world.seed, shelf = { seed, loaded: false, recs: [] as PhotoRec[], thumbs: new Map<string, ImageBitmap>() }
  photosShelf = shelf
  void (async () => {
    const recs = await photoStore.list(seed)
    if (gen !== photosGen) return
    shelf.recs = recs; shelf.loaded = true // (the rows show at once; each thumbnail is added as it is decoded)
    refreshShelf() // (Q676: the game's cached copy of the shelf)
    if (questsOpen && curBookTab() === 'photos') setBookFocus(firstRowOf(questMenuRows(questWorldNow()!)))
    for (const r of recs) {
      let b: ImageBitmap | undefined
      try { b = await createImageBitmap(r.blob, { resizeWidth: 192, resizeQuality: 'medium' }) } catch { try { b = await createImageBitmap(r.blob) } catch { /* no thumbnail: the row is just text */ } } // (a browser without the resize options: the whole picture, drawn small)
      if (!b) continue
      if (gen !== photosGen) { b.close(); return }
      if (!shelf.recs.some((x) => x.key === r.key)) { b.close(); continue } // (deleted while it was decoded)
      shelf.thumbs.set(r.key, b)
    }
  })()
}
/** An opened photo's two buttons: Back to the photos, and (Q676) 'Delete this photo', HELD (a destructive choice: Cross / Enter / the mouse / a finger held, the ring fills). */
const PHOTO_DELETE_ROW = 'delete'
const photosViewRows = (): { id: string; label: string; enabled: boolean; note?: string }[] => [{ id: 'back', label: photoText('back'), enabled: true }, { id: PHOTO_DELETE_ROW, label: photoText('delete'), note: photoText('deleteNote'), enabled: true }]
/** An opened photo laid out in the list page's slots (the panel keeps its size): the text box over the last row slot, the caption under the picture, the picture fitted (16:9) in the rest, the Back button. */
function photoPageNow(): { rects: ReturnType<typeof almanacPageRects>; text: Rect; body: Rect; picture: Rect; lines: string[]; m: ReturnType<typeof almanacTextMetrics> } {
  const { t, l } = bookScreen(), slots = bookListSlots(), lay = questsLayout(slots), sc = (l?.scale ?? 1) * (lay.fit ?? 1), m = almanacTextMetrics(t, sc), rects = almanacPageRects(lay, slots, 2), text = rects.text
  const capH = m.lineH + 2 * m.padY, body: Rect = { x: text.x, y: text.y + text.h - capH, w: text.w, h: capH }
  const room: Rect = { x: text.x + m.padX, y: text.y + m.padY, w: Math.max(1, text.w - 2 * m.padX), h: Math.max(1, text.h - capH - m.padY) }
  const w = Math.min(room.w, room.h * 16 / 9), h = w * 9 / 16, picture: Rect = { x: room.x + (room.w - w) / 2, y: room.y + (room.h - h) / 2, w, h }
  const name = photosShelf?.recs.find((r) => r.key === photosView?.key)?.name ?? ''
  return { rects, text, body, picture, lines: [photosView?.failed ? photoText('noPicture') : name], m }
}
/** An opened photo's picture decoded (full size) and shown. */
function openPhotoEntry(key: string): void {
  const rec = photosShelf?.recs.find((r) => r.key === key), gen = photosGen
  if (!rec) return
  photosView?.img?.close()
  const view: NonNullable<typeof photosView> = { key } // (each opening is its own object: a decode that finishes for an older opening is dropped)
  photosView = view
  void createImageBitmap(rec.blob).then((b) => { if (gen === photosGen && photosView === view) { view.img?.close(); view.img = b } else b.close() }, () => { if (gen === photosGen && photosView === view) view.failed = true })
  setBookFocus(0)
}
function photosBack(): void {
  const key = photosView?.key
  photosView?.img?.close(); photosView = undefined
  openMenu(bookList, bookSpecNow(), key ? shelfRowIdOf(key) : undefined)
}
const shelfRowIdOf = (key: string): string => `photo:${key}`
/** Q676 (Pavel 2026-11-25): the opened photo is deleted (held): its record goes from the store (any photo, a subject's or a free one; a deleted subject photo does not un-credit its job), the list shows again with the focus on the next photo (else the previous one, else the 'none' row) and the shelf's cached copy follows at once. */
function deleteOpenPhoto(): void {
  const key = photosView?.key, shelf = photosShelf
  if (!key || !shelf) return
  const next = focusAfterDelete(shelf.recs, key), seed = shelf.seed
  photosView?.img?.close(); photosView = undefined
  shelf.thumbs.get(key)?.close(); shelf.thumbs.delete(key)
  shelf.recs = shelf.recs.filter((r) => r.key !== key)
  if (world?.seed === seed) setShelf(seed, withoutPhoto(shelfCache(), key))
  openMenu(bookList, bookSpecNow(), next)
  void photoStore.del(seed, key).then(() => refreshShelf())
  uiPlay('select')
}
/** A row of the Photos tab chosen: a photo opens (its big picture, Back); an opened photo's Back returns to the list on its row. */
function choosePhotos(r: { id: string; kind?: string; photo?: string }): void {
  if (photosView) { if (r.id === PHOTO_DELETE_ROW) deleteOpenPhoto(); else { photosBack(); uiPlay('back') } return }
  if (r.kind === 'photo' && r.photo) { openPhotoEntry(r.photo); uiPlay('select') }
}
/** Q384: what the book's Inventory, Personnel and Ship tabs show (src/sim/book.ts), from the live state. */
function bookInfoNow(): BookInfo {
  const logo = { icon: LOGO_ICONS[playerLogo.icon]?.id ?? '', colour: LOGO_COLOURS[playerLogo.colour]?.id ?? '' }
  const travellers0 = rescued.flatMap((id) => { const st = strandedList.find((x) => x.id === id), n = st && world ? personName(world.seed, `v${st.home}:r${st.id}`, st.model) : undefined; return st ? [{ id, name: n ? n.name : TRAVELER_FALLBACK_NAME, village: world?.villages[st.home]?.name ?? '', ...(world ? { skills: personSkills(world.seed, `v${st.home}:r${st.id}`) } : {}) }] : [{ id, name: TRAVELER_FALLBACK_NAME, village: '' }] }) // (Q474: one entry per traveller aboard, so the book's rows and the hold count agree)
  const builder = builderStage(charStates) === 2 && world ? [{ name: builderNameNow(), village: world.villages[builderOf(world)?.vi ?? 0]?.name ?? '' }] : [] // (Q769: the builder aboard takes a seat and is listed after the rescued, no id: he is no Mate)
  const keeper = operatorStage(charStates) === 2 && world ? [{ name: operatorNameNow(), village: world.villages[operatorOf(world)?.vi ?? 0]?.name ?? '' }] : [] // (Q770: the keeper aboard, the same)
  const travellers = [...travellers0, ...builder, ...keeper]
  return { vessel: playerVessel, mates, hired: purse.hires.map((h) => { return { spot: h.spot, name: hireNameOf(h), skills: world ? hireSkills(world.seed, h, fullCastOf(world)) : BASE_SKILLS, cut: h.cut, village: world?.villages[h.vi]?.name ?? '', ...hireCharacter(h) } }), breakdown: crewMemoNow().breakdown, crewOf: { people: crewMemoNow().people, sources: crewMemoNow().sources }, effectsCtx: { vessel: playerVessel }, ...(touchWidgets() ? { touch: true } : {}), ...(crewPick !== undefined ? { crewPick } : {}), skills: playerSkills, crew: crewNow(), ...(skillsOpen ? { skillsOpen, ...(skillPage ? { skillPage: skillPage.k } : {}), ...(BOOK_SKILL_ROW.test(bookList.focusId ?? '') ? { skillFocus: bookList.focusId!.slice(6) as SkillId } : {}), ...(touchWidgets() ? { touch: true } : {}) } : {}), coins: purse.coins, ledger: purse.ledger.map((e) => ({ kind: e.kind, gross: e.gross, kept: e.kept, village: placeNameOf(e.v) })), timber: dockProg.timber, goods: cargo.lots.map((l) => ({ n: l.n, village: world?.villages[l.from]?.name ?? '' })), holdCap: holdCap(playerVessel, cargoExtra()), travellers, logo, topSpeed: vesselCls().speed * skillMuls(crewNow()).speed, hull: { now: playerHull, max: hullMax(playerVessel) }, apart: [...scatter.strays.map((x) => ({ name: travellerName(x.id) })), ...scatter.waiting.map((x) => x.mv ? { name: travellerName(x.id), riding: world?.villages[strandedList[x.id]?.home ?? 0]?.name } : { name: travellerName(x.id), village: world?.villages[x.vi]?.name }), ...scatter.riding.map((x) => ({ name: travellerName(x.id), riding: world?.villages[x.to]?.name }))] }
}
/** The rows the book shows now (the open tab's), as plain menu rows. */
function questMenuRows(q: QuestWorld): { id: string; label: string; enabled: boolean; note?: string }[] {
  const tab = curBookTab()!
  if (tab === 'quests') return questRowsNow(q).rows
  if (tab === 'news') return logRowsNow().rows
  if (tab === 'almanac') return almanacView ? almanacViewRows(almanacView) : almanacRowsNow().rows
  if (tab === 'photos') return photosView ? photosViewRows() : shelfRows(photosShelf?.recs ?? [], !!photosShelf?.loaded, touchWidgets())
  if (tab === 'races') return racesRows(raceTabRows()) // (Q239)
  if (tab === 'villages') return villagesRows(travelRows(travelWorldNow()), (vi) => world?.villages[vi]?.name ?? '') // (Q655)
  if (tab === 'purse') { if (!purseMemo || purseMemo.ledger !== purse.ledger || purseMemo.world !== world) purseMemo = { ledger: purse.ledger, world, rows: bookInfoRows('purse', bookInfoNow()) }; return purseMemo.rows } // (Q718: up to 300 lines, built once per change: the ledger is replaced, never changed in place)
  if (tab === 'personnel' && skillsOpen && skillPage) { const pg = skillPageNow(skillPage); return skillPageRowsNow(bookInfoNow(), pg.pages.length, pg.page) } // (Q747 slice 5)
  const { t, l } = bookScreen()
  return bookInfoRows(tab, bookInfoNow(), questCap(mainCanvasSize.x, mainCanvasSize.y, t, l?.scale ?? 1, l ? menuSafe(l) : undefined, 0))
}
/** Q718: the Purse tab's rows, kept until the ledger (or the world, for the village names) changes. */
let purseMemo: { ledger: unknown; world: unknown; rows: ReturnType<typeof bookInfoRows> } | undefined
/** Where the book sits this frame (the same call for drawing, taps and hover). */
const questsLayout = (rows: number) => { const { t, l } = bookScreen(); return villageMenuLayout(mainCanvasSize.x, mainCanvasSize.y, rows, t, l?.scale ?? 1, false, l ? menuSafe(l) : undefined, true) }
/** Q384: open tab `i` (the selection goes to its first enabled row, else row 0). */
function openBookTab(q: QuestWorld, i: number): void {
  bookTab = Math.max(0, Math.min(i, bookTabsNow().length - 1)); logOpen = undefined; almanacView = undefined; crewPick = undefined; skillsOpen = false; skillPage = undefined; bookList.first = 0
  if (bookTabsNow()[bookTab] === 'photos') loadPhotos(); else releasePhotos()
  setBookFocus(firstRowOf(questMenuRows(q)))
  bookList.latch = true // (review fix: a Cross still held from the last tab (a lumber hold) must not choose the new tab's first row; released, the next tick unlatches)
}
/** Q353: the quest waypoint's step `key` is done: it moves on to the next step (Cut timber -> Bring timber, questNextStep) or clears; the toast is added to an event toast showing now. */
function checkQuestWaypoint(key: string): void {
  const q = questWorldNow()
  if (!q || questStepOpen(q, key)) return
  const next = questNextStep(q, key)
  if (next?.target) setWaypointNow({ ...setWaypoint(null, next.target.x, next.target.z).wp!, quest: questKey(next) })
  else setWaypointNow(null)
  const own = next?.target ? questText('toastMoved', { village: next.village }) : questText('toastDone'), tail = next?.target ? questText('toastMovedTail', { village: next.village }) : questText('toastDoneTail')
  const nm = msgs.list[msgs.list.length - 1]
  if (noticeHeld() && noticeHold.list.length) noticeHold = extendHeld(noticeHold, tail) // (still waiting: join it there, not to an unrelated shown line)
  else if (nm && nm.age < nm.hold - 0.3) msgs = extendNewest(msgs, `${nm.text}${tail}`, Infinity); else notify(own, 3) // (joined to the event message showing now)
}
/** A quest row chosen: a quest sets the waypoint on its target (again on the same one: removes it, src/sim/waypoint.ts) and closes the menu. */
/** Q381 (Pavel, 2026-11-17: "when a quest is taken on, and it provides a destination ... mark that quest as active (thereby adding the marker to the board) and pop-up a little hint to tell the player that their next quest comes with a destination, and they can see quest info by pressing BUTTON"):
 *  the quest whose key starts with `prefix` becomes the active one: its waypoint is set (as choosing it in the Quests menu does) unless the player already follows another quest's waypoint, and a hint names the Quests button. */
function activateQuest(prefix: string, before = '', silent = false): void {
  const q = questWorldNow(), r = q ? allQuests(q).find((x) => questKey(x).startsWith(prefix) && x.target && x.enabled) : undefined
  if (!r?.target || waypoint?.quest) return
  const wp = setWaypoint(null, r.target.x, r.target.z).wp
  if (!wp) return
  setWaypointNow({ ...wp, quest: questKey(r) })
  if (silent) return // (Q472: the mayor's conversation says it: no toast)
  const fam = currentPadFamily(), button = touchWidgets() ? CONTROLS_TEXT.buttons.logbookTouch : devices.last === 'pad' && fam ? padButtonName('r1', fam) : CONTROLS_TEXT.buttons.logbookKey
  const text = `${before ? `${before}. ` : ''}${questText('toastActive', { village: r.village, button })}`
  if (before && msgs.list[msgs.list.length - 1]?.text === before) msgs = extendNewest(msgs, text, Infinity) // (after the job's own confirmation, in the same line)
  else notify(text, 7)
}
function chooseQuest(r: QuestRow): void {
  if (!r.target) { uiPlay('back'); return } // (a greyed 'no quests' row is never chosen; no Close row since Q696)
  const key = questKey(r), mine = waypoint?.quest === key || (!!waypoint && !waypoint.quest && Math.hypot(waypoint.x - r.target.x, waypoint.z - r.target.z) <= WAYPOINT_REMOVE_R) // (this quest's own waypoint, or a map waypoint on its spot: choosing it again removes it; another quest's waypoint at the same place is taken over)
  const wp = mine ? null : setWaypoint(null, r.target.x, r.target.z).wp
  setWaypointNow(wp ? { ...wp, quest: key } : null) // (Q353: the waypoint remembers its quest step and clears itself when the step is done)
  notify(mine ? questText('toastRemoved') : r.kind === 'harold' || r.kind === 'builder' || r.kind === 'operator' ? capFirst(characterText('toastSet', { what: r.what ?? '' })) : questText('toastSet', { village: r.village }), 3)
  uiPlay('select')
  closeQuests()
}
/** Q716: a finger lifted from a travel row within this many seconds of the hold is a tap (the waypoint); later, a lift cancels the travel as before. */
const TAP_MARK = 0.25
/** Q716: the waypoint on village `vi` (its centre, as a quest's), or off it when it is already there; the book closes, as for a quest row. */
function markVillage(q: QuestWorld, vi: number): void {
  const v = q.villages[vi]
  if (!v) return
  const r = setWaypoint(waypoint, v.x, v.z), off = r.event === 'removed'
  setWaypointNow(r.wp)
  notify(off ? questText('toastRemoved') : questText('toastSet', { village: v.name }), 3)
  uiPlay('select')
  closeQuests()
}
/** Q239: the Logbook's vessel names for a record's best times. */
const RACE_VESSEL_TEXT = { dinghy: 'vesselDinghy', sailboat: 'vesselSailboat', shipSmall: 'vesselShipSmall', ship: 'vesselShip', shipLarge: 'vesselShipLarge' } as const
/** Q239: the Races tab's rows: one per course finished at least once, with the best medal and the best time per vessel. */
function raceTabRows(): { vi: number; course: string; medal: number; bests: string }[] {
  if (!world) return []
  return Object.keys(raceBook.records).map(Number).sort((a, b) => a - b).flatMap((vi) => { const rec = raceBook.records[vi]!, w = world!.villages[vi]; return rec.runs > 0 && w ? [{ vi, course: courseName(w.name), medal: rec.medal, bests: bestsText(rec, (v) => bookText(RACE_VESSEL_TEXT[v])) }] : [] })
}
/** Q239: the waypoint on course `vi`'s start gate (again: removes it); the book closes, as for a village row. */
function markRaceGate(vi: number): void {
  const c = world ? courseOf(world.seed, vi) : undefined, m = c?.marks[0]
  if (!m) return
  const r = setWaypoint(waypoint, m.x, m.z), off = r.event === 'removed'
  setWaypointNow(r.wp)
  notify(off ? questText('toastRemoved') : questText('toastSet', { village: courseName(world!.villages[vi]?.name ?? '') }), 3)
  uiPlay('select')
  closeQuests()
}
/** Row `i` of the open book's tab chosen (Cross / Enter / a click / a tap). */
function chooseBookRow(q: QuestWorld, rows: readonly { id: string }[], i: number): void {
  const tab = curBookTab()!
  if (tab === 'quests') chooseQuest(questRowsNow(q).rows[i]!)
  else if (tab === 'news') chooseLog(logRowsNow().rows[i]!)
  else if (tab === 'almanac') chooseAlmanac(rows[i]!)
  else if (tab === 'photos') choosePhotos(rows[i] as ShelfRow)
  else if (tab === 'inventory' && rows[i]!.id === 'timber') tossTimber() // Q474 / Q591 slice 7: held to the end, one load goes (the row greys out when that was the last load: the menu core moves the focus on)
  else if (tab === 'inventory' && BOOK_GOODS_ROW.test(rows[i]!.id)) tossGoods(Number(rows[i]!.id.slice(6))) // Q662 slice 3: held to the end, the whole lot goes
  else if (tab === 'personnel') chooseCrew(rows[i]!.id)
  else if (tab === 'villages' && BOOK_TRAVEL_ROW.test(rows[i]!.id)) uiPlay(fastTravel(Number(rows[i]!.id.slice(8))) ? 'select' : 'back') // Q655: held to the end, the boat is docked at that village (the book closes)
  else if (tab === 'villages' && villageOfRow(rows[i]!.id) !== undefined) markVillage(q, villageOfRow(rows[i]!.id)!) // Q716: a village you cannot travel to (here, no dock yet, ...): choosing it puts the waypoint on it
  else if (tab === 'races' && raceCourseOfRow(rows[i]!.id) !== undefined) markRaceGate(raceCourseOfRow(rows[i]!.id)!) // Q239: the waypoint on that course's start gate
  // (the other rows are display-only: never enabled, so never chosen, or (Q718: the Purse's lines) enabled only so the list scrolls, and choosing does nothing; the book closes by its own controls, Q696)
}
/** Q636 (Pavel 2026-11-23: choosing an empty spot = pick a traveller aboard, a filled one = free it; instant, like the sail logo: cheap and undone the same way): a Crew row chosen. A Mate's spot: filled = freed (they go back to the travellers' list), empty = the picker (the travellers aboard not working, and Back);
 *  in the picker a traveller takes the spot, Back (or Circle) returns to the list on that spot's row. A Mate works for the crew's skills and takes a cut (Q657 S2); a HIRED spot (Q657 S3) opens 'Let them go' (held) instead. */
function chooseCrew(id: string): void {
  if (skillsOpen) { // Q657: the Skills screen: a skill row (held) adds a point; Back returns to the Crew list on the Captain's row
    if (id === BOOK_RESPEC_ROW) { if (pointsSpent(playerSkills) > 0) { playerSkills = BASE_SKILLS; saveSkillsNow(); openMenu(bookList, bookSpecNow(), 'skill:pilot'); uiPlay('select') } else uiPlay('back'); return } // (Q667: every point back, any time; the focus goes to the first skill to spend again)
    if (skillPage) { // Q747 slice 5: a skill's page: Add a point (held; the same spend as ever) refreshes the page in place; More turns the text; Back returns to the skills
      const sp = skillPage
      if (id === 'more') { skillPage = { ...sp, page: (skillPageNow(sp).page + 1) % skillPageNow(sp).pages.length }; uiPlay('select'); return }
      const next = id === BOOK_SKILL_ADD_ROW ? addPoint(playerSkills, sp.k) : undefined
      if (next) { playerSkills = next; saveSkillsNow(); skillPage = { ...sp, page: skillPageNow(sp).page }; if (!canAddPoint(playerSkills, sp.k)) openMenu(bookList, bookSpecNow(), 'back'); uiPlay('select') } else { skillPageBack(); uiPlay('back') }
      return
    }
    const k = BOOK_SKILL_ROW.exec(id)?.[1] as SkillId | undefined
    if (k) { skillPage = { k, page: 0 }; openMenu(bookList, bookSpecNow(), canAddPoint(playerSkills, k) ? BOOK_SKILL_ADD_ROW : undefined); uiPlay('select'); return } // (Q747 slice 5: pressing a skill opens its page on every platform)
    skillsBack(); uiPlay('back')
    return
  }
  if (id === 'crew:0') { skillsOpen = true; openMenu(bookList, bookSpecNow()); uiPlay('select'); return } // (Q657: the Captain row opens the Skills screen)
  if (crewPick !== undefined && purse.hires.some((h) => h.spot === crewPick)) { // Q657 S3: a hired spot chosen: 'Let them go' (held) sends them home, Back returns
    const k = crewPick, h = purse.hires.find((x) => x.spot === k)
    if (BOOK_LETGO_ROW.test(id) && h) { sendHiresHome([h]); uiPlay('select') } else uiPlay('back')
    crewBack(k)
    return
  }
  if (crewPick !== undefined) {
    const k = crewPick, who = id.startsWith('pick:') ? Number(id.slice(5)) : -1
    if (who >= 0 && rescued.includes(who)) { mates = setMate(mates, k, who); saveRescueNow(); uiPlay('select') } else uiPlay('back')
    crewBack(k)
    return
  }
  if (!id.startsWith('spot:')) return
  const k = Number(id.slice(5))
  if (purse.hires.some((h) => h.spot === k)) { crewPick = k; openMenu(bookList, bookSpecNow()); uiPlay('select'); return } // (Q657 S3: a hired hand: the 'Let them go' screen)
  if ((mates[k] ?? -1) >= 0) { mates = setMate(mates, k, -1); saveRescueNow(); uiPlay('select'); return } // (the row stays where it was: now 'empty')
  crewPick = k
  openMenu(bookList, bookSpecNow()) // (the picker's first traveller focused)
  uiPlay('select')
}
/** Q657: from the Skills screen back to the Crew list, focused on the Captain's row. */
/** Q747 slice 5: from a skill's page back to the Skills screen, on that skill's row. */
function skillPageBack(): void { const k = skillPage?.k; skillPage = undefined; openMenu(bookList, bookSpecNow(), k ? `skill:${k}` : undefined) }
function skillsBack(): void { skillsOpen = false; skillPage = undefined; openMenu(bookList, bookSpecNow(), 'crew:0') }
/** Q636: from the picker back to the Crew list, focused on spot k's row. */
function crewBack(k: number): void { crewPick = undefined; openMenu(bookList, bookSpecNow(), `spot:${k}`) }
/** Q544: a row of the Almanac tab chosen. The list (one scrolled list, Q634): an entry opens (its text, a More button and Back). An opened entry: More shows the next page of its text (round to the first), Back returns to the list. */
function chooseAlmanac(r: { id: string; kind?: string; entry?: AlmanacId }): void {
  if (almanacView) {
    if (r.id === 'more') { almanacView = { ...almanacView, page: (almanacPageNow(almanacView.id, almanacView.page).page + 1) % almanacPageNow(almanacView.id, almanacView.page).pages.length }; uiPlay('select') } else { almanacBack(); uiPlay('back') }
    return
  }
  if (r.kind === 'entry' && r.entry) { openAlmanacEntry(r.entry); uiPlay('select') }
}
/** Q627: where the open list's rows (the ones ON SCREEN) and its scroll markers are: while the list scrolls (the Log, the Almanac's list) the rows give up a column at the right for the markers. */
function bookListRects(lay: ReturnType<typeof questsLayout>, slots: number, spec: MenuSpec): { rows: Rect[]; marks?: { up: Rect; down: Rect } } {
  const { t, l } = bookScreen(), sc = l?.scale ?? 1, sm = scrollMarks(bookList, spec), w = windowOf(bookList, spec)
  const marks = sm ? scrollMarkRects(lay, slots, t, sc, sm.pinned) : undefined
  return { rows: menuRowRects(lay, slots, sm ? scrollGutterW(lay, t, sc) : 0).slice(0, w.count), ...(marks ? { marks } : {}) }
}
/** The scroll markers' cells now (undefined: the open list does not scroll); the screenshot tool taps them. */
const bookMarksNow = (): { up: Rect; down: Rect } | undefined => { const spec = bookSpecNow(), slots = bookSlots(spec.rows.length); return bookListRects(questsLayout(slots), slots, spec).marks }
/** One tick of the open book: D-pad / arrows / the wheel move, Cross / Enter / a click / a tap choose, L1 / R1, Tab, Left / Right (not on an opened photo or entry with two buttons side by side: there they move between them) or a click / tap on the strip switch tabs, Circle / Q / Esc / Backspace close, Options / P close it and pause. */
/** An opened photo, or an opened Almanac entry with a More button beside Back: two buttons side by side (Left / Right move between them). */
const bookSideBySide = (): boolean => (curBookTab() === 'photos' && !!photosView) || (curBookTab() === 'personnel' && !!skillPage && skillPageNow(skillPage).rects.buttons.length > 1) || (curBookTab() === 'almanac' && !!almanacView && almanacPageNow(almanacView.id, almanacView.page).rects.buttons.length > 1)
function stepQuests(act: Actions): void {
  const q = questWorldNow()
  if (!q) { closeQuests(); return }
  const spec = bookSpecNow(q), rows = spec.rows, slots = bookSlots(rows.length), lay = questsLayout(slots)
  const view: { rects: { buttons: Rect[] } } | undefined = curBookTab() === 'almanac' && almanacView ? almanacPageNow(almanacView.id, almanacView.page) : curBookTab() === 'photos' && photosView ? photoPageNow() : curBookTab() === 'personnel' && skillsOpen && skillPage ? skillPageNow(skillPage) : undefined // (Q747 slice 5: so is a skill's page; Q544: an opened entry: its two buttons are picked by their own rectangles; Q660 S1c: so is an opened photo's one)
  const rects = bookListRects(lay, slots, spec) // (Q627: the scrolling lists' rows and markers; undefined marks = no scrolling)
  const pickAt = (x: number, y: number): number => { if (view) return almanacPagePick(view.rects, x, y); if (rects.marks) return villageListAt(rects, rects.rows.length, x, y); const i = villageMenuPick(lay, x, y, slots); return i < rows.length ? i : -1 }
  if (act.quests.back) { if (view && photosView) photosBack(); else if (skillPage && skillsOpen && curBookTab() === 'personnel') skillPageBack(); else if (view) almanacBack(); else if (skillsOpen) skillsBack(); else if (crewPick !== undefined) crewBack(crewPick); else closeQuests(); uiPlay('back'); return } // (Circle / Esc / Backspace / Q: an open Almanac entry goes back to the list (Q544), else the book closes)
  if (act.quests.pause) { closeQuests(); if (!pause.paused) togglePause(pause); stopRumble(); return }
  const overClose = !touchWidgets() && !!lay.close && inRect(lay.close, mousePosScreen.x, mousePosScreen.y)
  if (overClose) { if (mouseWasPressed(0)) { mouseSwallow = true; closeQuests(); uiPlay('back'); return } } // (Q704: the close button, top right: the mouse's way out, now that no row closes the book (Q696))
  const side = !!view && view.rects.buttons.length > 1 // (Pavel 2026-11-25: an opened photo / Almanac entry with two buttons side by side: Left / Right move between them, only L1 / R1 (Tab) switch tabs; a one-page entry (Back alone) keeps Left / Right as tab keys)
  const tabStep = side ? act.quests.bumper ?? 0 : act.quests.tab
  let tabTo = tabStep !== 0 ? stepBookTab(bookTab, tabStep, bookTabsNow().length) : -1, overTab = -1
  if (touchWidgets()) { if (touchOut.menuTap) { const tt = bookTabAt(lay.tabs, touchOut.menuTap.x, touchOut.menuTap.y, bookTabsNow().length); if (tt >= 0) tabTo = tt } }
  else { overTab = bookTabAt(lay.tabs, mousePosScreen.x, mousePosScreen.y, bookTabsNow().length); if (mouseWasPressed(0) && overTab >= 0) { mouseSwallow = true; tabTo = overTab } }
  if (tabTo >= 0) { if (tabTo !== bookTab) { openBookTab(q, tabTo); uiPlay('move') } return }
  if (!touchWidgets() && mouseWasPressed(0)) mouseSwallow = true // (any click on the open book is the book's: the camera must not orbit behind it)
  if (curBookTab() === 'villages') { // Q716: Square / X / Delete on any village row, or a short tap on one you can travel to (a held one travels), puts the waypoint on it
    const tap = touchWidgets() && touchOut.menuTap ? pickAt(touchOut.menuTap.x, touchOut.menuTap.y) : -1, tapId = tap >= 0 ? rows[listIndex(windowOf(bookList, spec), tap)]?.id : undefined
    const id = act.quests.mark ? menuView(bookList, spec).rows[menuView(bookList, spec).focus]?.id : tapId && (!BOOK_TRAVEL_ROW.test(tapId) || bookList.hold <= TAP_MARK) ? tapId : undefined, vi = id === undefined ? undefined : villageOfRow(id)
    if (vi !== undefined) { markVillage(q, vi); return }
  }
  const r = runMenu(bookList, spec, view ? { rows: [] } : rects, { move: side ? (act.quests.move || (act.quests.side ?? 0)) as -1 | 0 | 1 : act.quests.move, hold: !!act.quests.hold || act.quests.select }, { at: pickAt, pointer: bookPointer }) // (Q591 slice 7: the shared core; a row is chosen as Cross goes down, the lumber row held; a click / finger-down chooses, a held one fills)
  if (overTab >= 0 || overClose) cursorWant = 'pointer' // (after runMenu, which resets the cursor off its rows)
  if (r.kind !== 'picked') return // (a greyed row refuses quietly: the information tabs' rows are display-only)
  if (touchWidgets()) spendMenuFingers(touch) // (the finger that chose: its lift taps nothing, e.g. a tab where the next page's row was)
  const i = rows.findIndex((x) => x.id === r.row.id)
  if (i >= 0) chooseBookRow(q, rows, i)
}
/** Q354 / Q633: a row of the Log chosen: a battle group opens or closes (the selection stays on its row; opened near the bottom, the list scrolls so its lines show while the group's own row stays on screen, Pavel's answer 7); an entry does nothing. */
function chooseLog(r: ReturnType<typeof eventRows>['rows'][number]): void {
  if (r.kind !== 'group') return
  logOpen = logOpen === r.index ? undefined : r.index
  const rows = logRowsNow().rows, at = rows.findIndex((o) => o.id === r.id)
  if (at >= 0) {
    setBookFocus(at)
    if (logOpen !== undefined) { let kids = 0; while (rows[at + 1 + kids]?.kind === 'child') kids++; revealRows(bookList, bookSpecNow(), at, at + kids) }
  }
  uiPlay('select')
}
/** Q655: the Villages tab's status line: how to travel while there is a place to go, else where the ship is docked now, else why not (a fight, a scene) or that nothing is found yet. */
function villagesStatus(): string {
  const w = travelWorldNow(), at = w.here !== undefined ? world?.villages[w.here]?.name : undefined, n = travelPlacesNow().length
  return n ? TRAVEL_TEXT.status : at ? `${TRAVEL_TEXT.here}: ${at}` : w.blocked === 'fight' ? TRAVEL_TEXT.fight : w.blocked === 'scene' ? TRAVEL_TEXT.scene : TRAVEL_TEXT.empty
}
/** The Photos tab's status line: how many photos, or how they come, or that the browser keeps none. */
const photosStatus = (): string => { const n = photosShelf?.recs.length ?? 0, t = trophyStatus(); return `${n > 0 ? photoText(n === 1 ? 'statusOne' : 'statusCount', { n }) : photoText(photoStore.available ? 'statusNone' : 'statusNoStore')}${t ? ` · ${t}` : ''}` }
/** A kept picture (or a grey frame while it is decoded) drawn on the 2D overlay in `r`, with a thin dark frame. */
function drawPhotoPicture(img: ImageBitmap | undefined, r: Rect, big: boolean): void {
  const g = mainContext, e = (big ? 3 : 2) * (bookScreen().l?.scale ?? 1)
  g.fillStyle = 'rgba(30, 20, 10, 0.9)'; g.fillRect(r.x - e, r.y - e, r.w + 2 * e, r.h + 2 * e)
  if (!img) return
  g.imageSmoothingEnabled = true
  const want = r.w / r.h, have = img.width / img.height, sw = have > want ? img.height * want : img.width, sh = have > want ? img.height : img.width / want // (a centre crop to the frame's shape)
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, r.x, r.y, r.w, r.h)
}
/** Q674: the retake panel over the frozen glass: the hub panel (title, the subject's name, the two pictures with their captions, the two rows). */
function drawRetake(family: ReturnType<typeof padFamilyOf> | null): void {
  const r = retake
  if (!r?.ready) return
  const { t, l } = bookScreen(), pg = retakePageNow(), v = menuView(r.list, RETAKE_SPEC)
  drawHubMenu({ sel: v.focus, family, w: mainCanvasSize.x, h: mainCanvasSize.y, touch: t, scale: l?.scale, safe: retakeSafe(l), title: photoText('retakeTitle'), lines: [r.name], slots: pg.slots, rows: v.rows,
    page: { lines: [], text: pg.rects.text, body: pg.rects.text, buttons: pg.rects.buttons, size: pg.m.size, lineH: pg.m.lineH, padX: pg.m.padX, padY: pg.m.padY },
    footer: { pad: [['dpad', FOOTER_WORDS.select], ['south', FOOTER_WORDS.choose], ['east', photoText('retakeFoot')]] as [PadSlot, string][], keys: retakeFooter(photoText('retakeFoot')) } })
  drawPhotoPicture(r.oldImg, pg.old, false); drawPhotoPicture(r.newImg, pg.nw, false)
  drawRetakeLabel(photoText('retakeOld'), pg.old, pg.m.size); drawRetakeLabel(photoText('retakeNew'), pg.nw, pg.m.size)
}
/** Draws the open book (the village menu's panel with the tab strip, src/ui/villageMenu.ts drawHubMenu). */
function drawQuests(family: ReturnType<typeof padFamilyOf> | null): void {
  const q = questWorldNow()
  if (!q) return
  const { t, l } = bookScreen(), tab = curBookTab()!
  const base = { sel: bookList.focus, family, w: mainCanvasSize.x, h: mainCanvasSize.y, touch: t, close: { mouse: { x: mousePosScreen.x, y: mousePosScreen.y } }, scale: l?.scale, safe: l ? menuSafe(l) : undefined, tabs: { names: bookTabsNow().map(bookTabName), sel: bookTab },
    footer: { pad: [['l1', FOOTER_WORDS.tab], ['r1', FOOTER_WORDS.tab], ['dpad', FOOTER_WORDS.select], ['south', curBookTab() === 'villages' ? TRAVEL_TEXT.hold : crewHoldLabel() ?? FOOTER_WORDS.choose], ...(curBookTab() === 'villages' ? [['west', TRAVEL_TEXT.mark]] : []), ['east', (curBookTab() === 'almanac' && almanacView) || (curBookTab() === 'photos' && photosView) || (curBookTab() === 'personnel' && (crewPick !== undefined || skillsOpen)) ? FOOTER_WORDS.back : FOOTER_WORDS.close], ['options', FOOTER_WORDS.pause]] as [PadSlot, string][], keys: questsFooter(curBookTab() === 'villages', crewHoldLabel(), bookSideBySide()) } }
  if (tab === 'news') { const v = menuView(bookList, bookSpecNow(q)); drawHubMenu({ ...base, sel: v.focus, title: eventPageText('title'), lines: eventStatus(eventLog), slots: bookSlots(v.total), rows: v.rows, ...(v.marks ? { scroll: v.marks } : {}) }); return }
  if (tab === 'almanac') {
    const slots = bookListSlots()
    if (almanacView) {
      const pg = almanacPageNow(almanacView.id, almanacView.page), title = ALMANAC_TEXT[almanacView.id].title
      drawHubMenu({ ...base, title: almanacText('title'), slots, lines: [pg.pages.length > 1 ? almanacText('statusEntry', { title, n: pg.page + 1, of: pg.pages.length }) : title], rows: almanacViewRows(almanacView), page: { lines: pg.lines, text: pg.rects.text, body: pg.body, picture: pg.picture,  buttons: pg.rects.buttons, size: pg.m.size, lineH: pg.m.lineH, padX: pg.m.padX, padY: pg.m.padY } })
    } else { const v = menuView(bookList, bookSpecNow(q)); drawHubMenu({ ...base, sel: v.focus, title: almanacText('title'), slots, lines: [almanacStatus(almanac)], rows: v.rows, ...(v.marks ? { scroll: v.marks } : {}) }) }
    return
  }
  if (tab === 'photos') { // Q660 S1c: the list (a thumbnail at the right of each row, newest first) or an opened photo (big, its subject's name under it, Back)
    const slots = bookListSlots()
    if (photosView) {
      const pg = photoPageNow()
      const dv = menuView(bookList, bookSpecNow(q)), dfid = dv.rows[dv.focus]?.id, dheld = dfid === PHOTO_DELETE_ROW ? { id: dfid, progress: holdShare(bookList, TUNING.holdList.hold) } : undefined // (Q676: the Delete row is held: its ring)
      drawHubMenu({ ...base, sel: dv.focus, held: dheld, title: photoText('title'), slots, lines: [photosStatus()], rows: photosViewRows(), page: { lines: pg.lines, text: pg.text, body: pg.body, buttons: pg.rects.buttons, size: pg.m.size, lineH: pg.m.lineH, padX: pg.m.padX, padY: pg.m.padY } })
      drawPhotoPicture(photosView.img, pg.picture, true)
    } else {
      const spec = bookSpecNow(q), v = menuView(bookList, spec), lay = questsLayout(slots), rects = bookListRects(lay, slots, spec), sc0 = bookScreen().l?.scale ?? 1
      const touchRows = touchWidgets(), thumbOf = (rc: Rect): Rect => { const h = rc.h - 8 * sc0, w = h * (touchRows ? 1.25 : 16 / 9); return { x: rc.x + rc.w - w - 10 * sc0, y: rc.y + (rc.h - h) / 2, w, h } } // (the thumbnail at the row's right end; the name is fitted to the room left of it, whether or not it is decoded yet: `reserve`)
      const reserve = new Map<string, number>()
      v.rows.forEach((r, i) => { const rc = rects.rows[i]; if (rc && r.id.startsWith('photo:')) reserve.set(r.id, thumbOf(rc).w + 18 * sc0) })
      drawHubMenu({ ...base, sel: v.focus, title: photoText('title'), slots, lines: [photosStatus()], rows: v.rows, reserve, ...(v.marks ? { scroll: v.marks } : {}) })
      v.rows.forEach((r, i) => { const key = /^photo:(.+)$/.exec(r.id)?.[1], rc = rects.rows[i], img = key ? photosShelf?.thumbs.get(key) : undefined; if (rc && img) drawPhotoPicture(img, thumbOf(rc), false) }) // (a phone's half-width row: a centre-cropped thumbnail, narrower, so the short name keeps its room)
    }
    return
  }
  if (tab === 'quests') { const { rows, more } = questRowsNow(q); drawHubMenu({ ...base, title: questText('title'), lines: questStatus(q, more), rows }); return }
  if (tab === 'personnel' && skillsOpen && skillPage) { // Q747 slice 5: a skill's page: its text over the buttons (More, Add a point held, Back)
    const pg = skillPageNow(skillPage), v = menuView(bookList, bookSpecNow(q)), fid = v.rows[v.focus]?.id, held = { id: BOOK_SKILL_ADD_ROW, progress: fid === BOOK_SKILL_ADD_ROW ? holdShare(bookList, TUNING.holdList.hold) : 0 } // (the Add a point button always reserves its ring's room, focused or not, so its label keeps its size when a finger lands on it and the ring fills, like every held button)
    drawHubMenu({ ...base, sel: v.focus, held, title: bookTabName(tab), slots: bookListSlots(), lines: bookInfoStatus(tab, bookInfoNow()), rows: v.rows, page: { lines: pg.lines, text: pg.rects.text, body: pg.body, buttons: pg.rects.buttons, size: pg.m.size, lineH: pg.m.lineH, padX: pg.m.padX, padY: pg.m.padY } })
    return
  }
  if (tab === 'personnel') { const v = menuView(bookList, bookSpecNow(q)), fid = v.rows[v.focus]?.id, held = fid && ((skillsOpen && (fid === BOOK_SKILL_ADD_ROW || fid === BOOK_RESPEC_ROW)) || BOOK_LETGO_ROW.test(fid)) && v.rows[v.focus]?.enabled ? { id: fid, progress: holdShare(bookList, TUNING.holdList.hold) } : undefined; drawHubMenu({ ...base, sel: v.focus, title: bookTabName(tab), lines: bookInfoStatus(tab, bookInfoNow()), slots: bookSlots(v.total), rows: v.rows, held, ...(skillsOpen ? { spark: BOOK_RESPEC_ROW } : {}), ...(v.marks ? { scroll: v.marks } : {}) }); return } // (Q667: the respec row throws sparks; Q636: a scrolled list like the Log)
  if (tab === 'purse') { const v = menuView(bookList, bookSpecNow(q)); drawHubMenu({ ...base, sel: v.focus, title: bookTabName(tab), lines: bookInfoStatus(tab, bookInfoNow()), slots: bookSlots(v.total), rows: v.rows, ...(v.marks ? { scroll: v.marks } : {}) }); return } // (Q718: a scrolled list like the Log)
  if (tab === 'races') { const v = menuView(bookList, bookSpecNow(q)); drawHubMenu({ ...base, sel: v.focus, title: bookTabName(tab), lines: [raceText('tabStatus')], slots: bookSlots(v.total), rows: v.rows, ...(v.marks ? { scroll: v.marks } : {}) }); return } // (Q239: a scrolled list; choosing a course puts the waypoint on its start gate)
  if (tab === 'villages') { const v = menuView(bookList, bookSpecNow(q)), fid = v.rows[v.focus]?.id, held = fid && BOOK_TRAVEL_ROW.test(fid) && v.rows[v.focus]?.enabled ? { id: fid, progress: holdShare(bookList, TUNING.holdList.hold) } : undefined; drawHubMenu({ ...base, sel: v.focus, title: bookTabName(tab), lines: [villagesStatus()], slots: bookSlots(v.total), rows: v.rows, held, ...(v.marks ? { scroll: v.marks } : {}) }); return } // (Q655: a scrolled list like the Crew tab; the village row being held shows its ring)
  const b = bookInfoNow(), iv = menuView(bookList, bookSpecNow(q)), hid = iv.rows[iv.focus]?.enabled && isBookHoldRow(iv.rows[iv.focus]!.id) ? iv.rows[iv.focus]!.id : undefined, held = tab === 'inventory' && hid ? { id: hid, progress: holdShare(bookList, TUNING.holdList.hold) } : undefined // (Q591 slice 7: the lumber row is held: its ring)
  drawHubMenu({ ...base, title: bookTabName(tab), lines: bookInfoStatus(tab, b), rows: questMenuRows(q), held, preview: tab === 'ship' && logoAtlas ? { tile: logoAtlas.tile(playerLogo.icon), color: logoColor(playerLogo.colour) } : undefined })
}
/** Q373: where the main menu's panel sits this frame (the same call for drawing, taps and hover). */
const titleLayoutNow = (rows: number) => { const t = touchWidgets(), l = t && touchDom ? touchDom.layout() : undefined; return titleLayout(mainCanvasSize.x, mainCanvasSize.y, rows, t, l?.scale ?? Math.max(0.5, Math.min(mainCanvasSize.x / 1280, mainCanvasSize.y / 720)), l ? menuSafe(l) : undefined) }
/** The rows the main menu shows now (src/sim/titleMenu.ts): a finished story counts as a returning player. */
/** Pavel 2026-11-26: the main menu's Fullscreen checkbox shows where the page can go fullscreen (not iPhone Safari; not under the headless tools, whose title shots pin their rows, unless `?fullscreenRow`). */
const fullscreenAvail = (): boolean => { try { return !!document.fullscreenEnabled && (!navigator.webdriver || PARAMS.has('fullscreenRow')) } catch { return false } }
const titleRowsNow = (): TitleRowId[] => titleRows({ returning: returningPlayer || STORY_DONE, storyDone: STORY_DONE, dev: import.meta.env.DEV, trains: titleTrainsNow(), fullscreen: fullscreenAvail() })
/** Q640 (Pavel 2026-11-23: "after discovering either train, add a new launch game type to the main menu: ride on the train"): the trains the main menu offers to ride, the ones the player has SEEN (src/sim/titleMenu.ts seenTrains: the saved sightings, backfilled from the Almanac's trains entry); none for a new player, in a test scene or Utopia, or while the intro is still to play (no world of the player's own yet). */
const titleTrainsNow = (): number[] => (SCENE || UTOPIA || introPending || titleHeld() || !trainsState ? [] : seenTrains(storyFlags.trains, almanac.unlocked.includes('trains'), trainsState.trains.length))
/** The train the Ride a train row shows (Left / Right step it among the seen ones), and its name; undefined when none was seen. */
let rideChoice: number | undefined
const titleRideNow = (): { train: number; name: string; several: boolean } | undefined => {
  const seen = titleTrainsNow(), train = stepRideChoice(seen, rideChoice, 0), t = train === undefined ? undefined : trainsState?.trains[train]
  return train === undefined || !t ? undefined : { train, name: trainName(t.kind), several: seen.length > 1 }
}
/** Q651 (Pavel 2026-11-23: "change the 'resume' option to say 'resume from last location', and allow the last part to change, by listing all the known villages"): the villages the main menu's Resume can start docked at (found, with a built dock: src/sim/titleMenu.ts resumeVillages). None while a fight or a loss is waiting to come back (resuming elsewhere would slip out of it), before the intro, in a test scene or Utopia. */
/** Q651: a fight (saved or on), a lost fight's outcome, or a scene still running (a dock being built, a tour, a sighting, a vignette, a traveller stepping aboard or ashore, a blackout, a dig): the main menu offers neither another place to resume from nor a train ride (Pavel 2026-11-23: "let's block train rides from main menu if there's a fight going"; review: a scene left running would carry on at the old place). */
const titleHeld = (): boolean => !!(pendingFight || pendingLoss || fight || outScene || buildScene() || tour || sight || vig || boarding || landing || blackout || digRun)
const titleResumePlaces = (): number[] => (SCENE || UTOPIA || introPending || titleHeld() || !world ? [] : resumeVillages(discovery.found, (vi) => world!.villages[vi]?.village.docks.length ?? 0))
/** Q651: the place the Resume row shows (undefined = the last location; Left / Right step it) and its words. */
let resumeChoice: number | undefined
const titleResumeNow = (): { vi: number | undefined; name: string; several: boolean } => {
  const places = titleResumePlaces(), vi = stepResumeChoice(places, resumeChoice, 0), name = vi === undefined ? undefined : world?.villages[vi]?.name
  return name === undefined ? { vi: undefined, name: TITLE_TEXT.lastLocation, several: places.length > 0 } : { vi, name, several: true }
}
/** Q651: Resume from a village: the saved run goes on, but the boat starts DOCKED at village `vi` (a built dock no trade ship holds, as the wake after a lost fight; a declared jump of the jump watch); a ride or a lock-on of the save ends. Then the arrival of any docking (the 'docked' event: openVisit, so travellers bound here step off, a first visit is welcomed and marked, a timber reward is paid). */
const arrivalFrame = (vi: number): ReturnType<typeof dockFrame> | undefined => {
  const w = world?.villages[vi]
  if (!w || !w.village.docks.length || !world) return undefined
  return dockFrame(w.village, vi, wakeSlot(w.village.docks.map((d) => d.slot), berthClaims(traffic, world.routes, vi)))
}
function resumeAtVillage(vi: number): boolean {
  const f = arrivalFrame(vi)
  if (!f) return false
  endLook(); resetDock(); trainPilot = undefined; releaseAll(touch) // (review: a touch lever left held before Exit to main menu)
  jumpWatch.respawn('player'); dockAt(dock, f); applyDockPose({ ...f.moor, vx: 0, vz: 0 }); dockCam = { yaw: f.moor.heading, pitch: 0.4, distance: dockPole() }; cam.snap()
  onDockEvent({ type: 'docked', vi, slot: f.slot }) // (review: the arrival of a real docking)
  saveRunNow() // (a quick reload starts there too)
  return true
}
/** Q655 (Pavel 2026-11-23: "please add fast travel to villages with docks from within the map, from the pause screen, and from the logbook"): why fast travel is off as a whole, or undefined. Blocked exactly like Q651's main-menu village choice (`titleHeld`: a fight on, saved or just lost, or a scene running; also a test scene, Utopia, the intro still to play). A fight (or its outcome) says 'fight', the rest 'scene'. */
const travelBlocked = (): 'fight' | 'scene' | undefined => (pendingFight || pendingLoss || fight || outScene ? 'fight' : SCENE || UTOPIA || introPending || !world || titleHeld() ? 'scene' : undefined)
/** Q655: the world as fast travel sees it (src/sim/fastTravel.ts): the villages found, the docks built, the village the ship is docked at at a berth, and why it is off. */
const travelWorldNow = (): TravelWorld => ({ found: discovery.found, docks: (vi) => world?.villages[vi]?.village.docks.length ?? 0, here: dock.phase === 'docked' && dock.slot >= 0 ? dock.vi : undefined, blocked: travelBlocked() })
/** Q655: where the player can travel now (found, a built dock, not the one docked at; none while blocked): the pause menu's row, the map's hold and the Logbook's Villages tab all use this one list. */
const travelPlacesNow = (): number[] => travelPlaces(travelWorldNow())
/** Q655: the pause menu's Travel row: the place it shows (Left / Right step it among `travelPlacesNow`), its name and every name it can show. Undefined while there is no place. */
let travelChoice: number | undefined
const travelNow = (): { vi: number; name: string; names: string[] } | undefined => {
  const places = travelPlacesNow(), vi = stepTravelChoice(places, travelChoice, 0)
  return vi === undefined ? undefined : { vi, name: world?.villages[vi]?.name ?? '', names: places.map((p) => world?.villages[p]?.name ?? '') }
}
/** Q655: FAST TRAVEL to village `vi` (from the pause menu's Travel row, the map's hold or the Logbook's Villages tab; free: no coins, no time): the boat is docked at a free berth there exactly as Q651's Resume from a village does (`resumeAtVillage`: it ends a ride or a lock-on, look-around, the village / talk / dock state of the place left (resetDock),
 *  the undock lock, the autodock and the train pilot, and fires the 'docked' event: travellers bound there step off, a first visit is welcomed), after the screen it was chosen on is closed and play goes on (a map opened from the pause menu does not fall back to it). False, and nothing changed, when it cannot be done now (not a place, no free berth). No toast: the arrival is the feedback; the caller plays the sound. */
function fastTravel(vi: number): boolean {
  if (!travelPlacesNow().includes(vi) || !arrivalFrame(vi)) return false
  closeQuests(); mapHold = undefined; mapFromMenu = false
  pause.map = false; pause.paused = false; autoPaused = false; Object.assign(menu, newMenu()) // (the pause menu, the map and the book all end; the next pause opens on its first tab)
  stopRumble(); tiltCalibrate(tilt)
  travelChoice = undefined
  if (timberReward) { notify(moneyText('earned', { kept: timberReward.coins }), 3); timberReward = undefined } // (review: travelling during the docking after a dock build: resetDock would drop the mayor's thanks unsaid; the coins were paid, so they are said as the stale toast)
  return resumeAtVillage(vi)
}
/** Q640: the saved run goes on, only the boat is put into the chosen train at its END, as a reload mid-ride would (Q597 resumeRide: the same path, the declared jump of the jump watch); a train that cannot take it (it is sinking): the boat stays where the run left it, with a short toast. Leaving the ride later puts the boat beside the train wherever it is then. */
function rideTrainFromTitle(train: number): boolean {
  if (!trainsState?.trains[train]) return false
  const fit = boatFit(playerShipOffs(), TUNING.collision.hullRadius), p = switchRide(trainDock, trainsState, train, 1, { ...fit, hw: TUNING.collision.hullRadius })
  if (!p) return false
  jumpWatch.respawn('player'); applyDockPose(p); trainPilot = undefined; freeze.menu = false; dockCam = undefined
  cam?.snap()
  saveRunNow() // (a quick kill reloads riding)
  return true
}
/** Q379 (Pavel, 2026-11-17: "we need an exit, a menu option that exits the game and puts us on the main menu"): the pause menu's Exit to main menu.
 *  Free sailing: saves the world, then the main menu comes up over it (Resume carries on, New game starts over). A test scene or Utopia (which save nothing
 *  and are not the player's world) reload the plain game with the menu forced (`?title`). */
function exitToTitle(): void {
  endLook() // (Q630: look-around ends with the run on screen: the title's own orbit camera must not stay frozen in first person)
  if (glass.on) closeGlass(true) // (Q677: the spyglass ends with the run: its field of view and camera must not stay on the title's backdrop)
  if (glassFly) { glassFly = undefined; hideOwnBoat(false) } // (nor its flight down: frozen under the title, it would hold the camera mid-air)
  const openingUtopia = !!openingRun && !openingRun.o.switched // (the opening's first half is the Utopia world: leaving it reloads like Utopia does: nothing of it was saved)
  abortOpening() // (Q773)
  if (SCENE || UTOPIA || openingUtopia) { const u = new URL(location.href), keep = new URLSearchParams(); for (const k of ['touch', 'pad']) { const v = u.searchParams.get(k); if (v !== null) keep.set(k, v) } keep.set('title', ''); u.search = `?${keep.toString()}`; saveUi(undefined); location.assign(u.toString()); return } // (the open-screen record must not reopen this pause menu over the real world; ?touch / ?pad previews stay)
  saveMap()
  stopRumble()
  pause.paused = false; autoPaused = false
  Object.assign(menu, newMenu())
  Object.assign(title, newTitle())
  resumeChoice = undefined // (Q651: the menu offers the last location first again)
  returningPlayer = true // (the world was just saved)
  titleYaw = undefined
  titleUp = true
}
/** The menu is done: play starts. Resume goes back to the camera the save left. */
function leaveTitle(): void {
  titleUp = false
  if (almanacDirty) saveAlmanacNow() // (Q544: what was unlocked while the menu was up)
  Object.assign(title, newTitle())
  pause.paused = false; autoPaused = false
  if (titleYaw !== undefined && cam) { cam.yaw = titleYaw.yaw; cam.pitch = titleYaw.pitch; cam.distance = titleYaw.distance; cam.snap() }
  titleYaw = undefined
}
/**
 * New game (confirmed when the player had a saved world): exactly `resetEverything` (once the pause menu's row too; Q668 removed that row), then the opening scene (Q773, src/sim/opening.ts: the whole village, the storms, the battered village), then the mayor's intro conversation (enterIntroDock opens it).
 * A new player has nothing to erase, so the world just starts as it is.
 */
function startNewGame(): void {
  const erase = returningPlayer || STORY_DONE
  leaveTitle(); noticeHold = newNoticeHold() // (Q824: no notice left over from the last game)
  if (erase) resetEverything()
  startOpening() // (Q773: the opening scene plays first, then the Mayor's briefing: enterSceneDock waits while it runs)
}
/** A main menu row chosen: Resume plays on, New game starts over, Free roam and Race are not built yet (they unlock after the story, Q340). */
function chooseTitleRow(id: TitleRowId): void {
  if (id === 'fullscreen') { const was = isFullscreen(); toggleFullscreen(); uiPlay('select'); setTimeout(() => { if (isFullscreen() === was) notify(TITLE_TEXT.fullscreenRefused, 3) }, 600); return } // (Pavel 2026-11-26: a cheap toggle, a press; the menu stays up. The browser decides: a click or a key counts as the user's gesture, a pad button may not)
  if (id === 'freeRoam' || id === 'race') { notify(TITLE_TEXT.comingSoon, 2.5); uiPlay('back'); return }
  uiPlay('select')
  if (id === 'utopia') { const u = new URL(location.href); u.searchParams.set('utopia', ''); u.searchParams.set('vessel', 'ship'); u.searchParams.set('notitle', ''); location.assign(u.toString()); return } // (Q378: a local run only; the title stays up, so nothing is saved on the way out)
  if (id === 'musicListen') { location.assign('/tools/music-listen/'); return } // (Q777, Pavel 2026-11-28: the dev-only listening page, served by the vite dev server; the row exists on local runs only, titleRows; its Circle / Esc / Back row returns to '/')
  if (id === 'new') { startNewGame(); return }
  const ride = id === 'ride' ? titleRideNow() : undefined, at = id === 'resume' ? titleResumeNow().vi : undefined
  leaveTitle()
  resumeChoice = undefined
  if (ride && !rideTrainFromTitle(ride.train)) notify(TITLE_TEXT.rideFailed, 3)
  if (at !== undefined) resumeAtVillage(at) // (Q651; a village that cannot be docked at now: the run goes on where it was)
}
/** One tick of the main menu (Q591 slice 7: on the shared core, `titleSpec`): D-pad / left stick / arrows / the wheel move, Cross / Enter / Space / a click / a finger down choose (New game for a returning player: twice), Circle / Esc / Backspace take a pending New game back. The camera circles the ship slowly. */
function stepTitleMenu(act: Actions): void {
  const rows = titleRowsNow(), tl = titleLayoutNow(rows.length), spec = titleSpec(rows, returningPlayer || STORY_DONE, titleRideNow(), titleResumeNow())
  if (cam) { // a high, wide orbit (over the home village's walls, which hid the ship from the play camera), put back on leaving
    if (titleYaw === undefined) { titleYaw = { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }; cam.pitch = TITLE_CAM.pitch; cam.distance = TITLE_CAM.distance; cam.snap() }
    cam.autoSwing = false; cam.yaw += TITLE_ORBIT / 60
  }
  if (!touchWidgets() && mouseWasPressed(0)) mouseSwallow = true // (any click on the main menu is the menu's: the camera keeps its slow orbit)
  const r = runMenu(title, spec, { rows: menuRowRects(tl.lay, rows.length) }, { move: act.title.move, hold: !!act.title.hold || act.title.select, adjust: act.title.adjust, back: act.title.back }, { at: (x, y) => villageMenuPick(tl.lay, x, y, rows.length), pointer: titlePointer })
  if (r.kind === 'armed') uiPlay('select')
  if (r.kind === 'adjust' && r.row.id === 'ride') { rideChoice = stepRideChoice(titleTrainsNow(), titleRideNow()?.train, r.dir); uiPlay('move'); return } // (Q640: Left / Right or a tap on an arrow: the next train seen)
  if (r.kind === 'adjust' && r.row.id === 'resume') { resumeChoice = stepResumeChoice(titleResumePlaces(), titleResumeNow().vi, r.dir); uiPlay('move'); return } // (Q651: the last location, then each village with a dock the player has been to)
  if (r.kind !== 'picked') return
  if (touchWidgets()) spendMenuFingers(touch) // (the finger that chose: its lift taps nothing)
  chooseTitleRow(r.row.id as TitleRowId)
}
/** The found villages with one of their people aboard, for the minimap's person mark. */
const homeBoundMarks = (): { cx: number; cz: number }[] => (world && rescued.length ? world.villages.filter((_, vi) => discovery.found.includes(vi) && aboardFor(strandedList, rescued, vi).length).map((v) => v.village) : [])
/** The rock villages whose fog cell has been explored (Q286 slice C), for the minimap and the world map. */
const outcropMarks = (): { x: number; z: number }[] => (outcropFolk.length ? exploredOutcrops(SEED, mapEx()) : [])
/** The houseboat villages whose fog cell has been explored (Q238), with their names, for the minimaps and the world map (none in a scene with plain dunes: it lays out no props). */
const marinaMarks = (): { x: number; z: number; name: string }[] => (TERRAIN_DUNES() ? [] : exploredMarinas(SEED, mapEx()))
/** The lighthouses whose fog cell has been explored (Q268), for the minimap and the world map. */
const lighthouseMarks = (): { x: number; z: number }[] => (lighthouseList.length ? exploredLighthouses(SEED, mapEx()) : [])
/** The posts of the forests whose fog cell has been explored (Q289 slice C), for the minimap and the world map. */
const forestMarks = (): { x: number; z: number }[] => (forestFolk.length ? exploredForestPosts(SEED, mapEx()) : [])
/** The crops of each village's garden (Q292): the instanced plants of every cell at every stage (all hidden), and the stage each cell shows now; built while the village's models are alive, destroyed with them. */
const cropState = new Map<number, { ps: PropSets; placed: Placed[][][]; stage: number[] }>()
function updateCrops(vi: number, v: Village, gs: { growth: number[] } | undefined): void {
  const g = v.garden
  let st = cropState.get(vi)
  if (!g || !gs || !catalog || !aliveVillages.has(vi)) { if (st) { st.ps.destroy(); cropState.delete(vi) } return }
  if (!st) { const placed = cropPlacements(g); st = { ps: buildPropSets(catalog, placed.flat(2)), placed, stage: g.cells.map(() => 0) }; cropState.set(vi, st); stormMask(st.ps) }
  g.cells.forEach((_, c) => {
    const now = stageOf(gs.growth[c] ?? 0), was = st!.stage[c]!
    if (now === was) return
    if (was > 0) for (const p of st!.placed[c]![was - 1]!) st!.ps.hide(p)
    if (now > 0) for (const p of st!.placed[c]![now - 1]!) st!.ps.show(p)
    st!.stage[c] = now
  })
}
/** The gardens of every village whose models are alive (the same range as the village sets and the fence), independent of the character models. */
function updateGardens(): void {
  if (!world) return
  for (const vi of aliveVillages) updateCrops(vi, world.villages[vi]!.village, agents.villages[vi]?.garden)
}
/** The crews of every vessel near the camera and of the player's ship go to the character view (it keeps the nearest few). `_dt` = seconds since the last call (0 while nothing runs; unused since Q608 took the sword swing's timer away). */
function updateCharacters(_dt: number): void {
  if (!characterView) return
  deckKeys.clear()
  const C = TUNING.characters, cam3 = render3D.camera.pos
  const range = Math.min(C.range, CAPS.charRange) // the quality ladder (Q294) can shorten it
  const reqs: CharacterRequest[] = []
  const pose = shipPoseNow()
  const fightCrew = fight && battleView ? battleView.crew(fight.f, 'you:0') : undefined // (Q376: the sailors still aboard, standing in the ship as it sinks)
  const dig = digRun
  for (const m of fightCrew ? aboardCrew().slice(0, fightCrew.members.length) : aboardCrew()) if (dig && dig.walkers.includes(m)) { const w = digWalkerPose(dig, dig.walkers.indexOf(m), pose, (x, z) => heightAt(SEED, x, z)); reqs.push({ key: `player:${m.index}`, model: m.model, x: w.x, y: w.y, z: w.z, rotX: 0, rotY: w.rotY, rotZ: 0, clip: w.clip, hold: w.hold, keep: true }) } else reqs.push({ key: `player:${m.index}`, model: m.model, ...crewPlacement(fightCrew?.pose ?? pose, m), clip: crewAnimation(m, 'player', feelT), keep: true }) // (Q374: the dinghy has its one rower; Q403: the sailboat's captain)
  for (const h of purse.hires) { // Q657 S3: the hired hands stand at their working spots (the villager's own model), like the captain
    const sp = vesselCls().hireSpots[h.spot], p = rosterPeople[h.vi]?.find((x) => x.key === hireKey(h))
    if (sp && p) { const m: CrewMember = { index: 40 + h.spot, model: p.model, bow: sp.bow, side: sp.side, up: sp.up, yaw: sp.yaw, pose: sp.pose }; reqs.push({ key: `player:${m.index}`, model: m.model, ...crewPlacement(fightCrew?.pose ?? pose, m), clip: crewAnimation(m, 'player', feelT), keep: true }) }
  }
  if (fight?.foe.kind === 'pirate' && battleView) { const e = battleView.crew(fight.f, pirateShipId(fight.foe.p)); for (const m of e.members) reqs.push({ key: `pirate:${m.index}`, model: m.model, ...crewPlacement(e.pose, m), clip: crewAnimation(m, 'pirate', feelT), keep: true }) }
  const deck = joinedCrew(SEED, rescued, vesselCls().joinSpots, Math.max(PLAYER_CREW.length, vesselCls().crew.length + vesselCls().hireSpots.length)) // (the indices after the stations: the captain and the working spots)
  deck.forEach((m, k) => { if (rescued[k] !== landing?.id) reqs.push({ key: `player:${m.index}`, model: m.model, ...crewPlacement(pose, m), clip: crewAnimation(m, 'player', feelT), keep: true }) }) // the rescued, on the deck (the one being put ashore walks on the pier below)
  if (landing && world) { // Q280: the traveller walking from the deck to the pier's end
    const k = rescued.indexOf(landing.id), m = deck[k], site = strandedList[landing.id], v = world.villages[landing.vi]!.village, st = landingStand(v)
    if (m && site && st) { const f = crewPlacement(pose, m), b = landingPose(f, st, landing.t); reqs.push({ key: `stranded:${site.id}`, model: site.model, x: b.x, y: b.y, z: b.z, rotX: 0, rotY: b.rotY, rotZ: 0, clip: b.clip, keep: true }) }
  }
  const night = daylight.night
  for (const site of campList) { // the travellers still waiting at their camps (and the one walking to the hull)
    if (rescuedSet.has(site.id)) continue // (aboard)
    if (boarding?.id === site.id) { const b = boardingPose(site, { ...pose, vx: sim.vx, vz: sim.vz }, boarding.t); reqs.push({ key: `stranded:${site.id}`, model: site.model, x: b.x, y: b.y, z: b.z, rotX: 0, rotY: b.rotY, rotZ: 0, clip: b.clip }); continue }
    if (Math.hypot(site.x - cam3.x, site.z - cam3.z) > range + 30) continue
    const a = strandedClip(site, sim, simTime, night)
    reqs.push({ key: `stranded:${site.id}`, model: site.model, x: site.x, y: site.camp.length ? site.y : heightAt(SEED, site.x, site.z), z: site.z, rotX: 0, rotY: a.rotY, rotZ: 0, clip: a.clip }) // (Q681: a scattered traveller, with no camp, stands on the live sand; a camp is a still zone)
  }
  const decks = new Map<number, number>() // (ship id -> spots taken: Q550's riders first, then the pool's people, Q621)
  if (scatter.riding.length) { // Q550: the travellers riding a trader stand on its deck (their own look); each ship's k-th rider takes its k-th spot
    const seen = decks
    for (const r of scatter.riding) {
      const i = traffic.ships.findIndex((t) => t.id === r.ship), t = traffic.ships[i], it = fleetItems[i], site = strandedList[r.id], k = seen.get(r.ship) ?? 0
      seen.set(r.ship, k + 1)
      const spot = t && riderSpot(t.hull, k)
      if (!it || !site || !spot || Math.hypot(it.p.x - cam3.x, it.p.z - cam3.z) > range + 30 || hiddenAt(it.p.x, it.p.z)) continue // (Q760: the deck people go with their hull)
      reqs.push({ key: `stranded:${site.id}`, model: site.model, ...crewPlacement(it.p, { ...spot }), clip: { name: 'idle', loop: true } }); deckKeys.add(`stranded:${site.id}`)
    }
  }
  if (trainsState) trainsState.pass.forEach((p, i) => { // Q621: the travelling pool's people aboard a trader (src/sim/folk.ts, loc 4) stand on its deck after Q550's riders
    if (p.loc !== 4) return
    const si = traffic.ships.findIndex((t) => t.id === p.tr), t = traffic.ships[si], it = fleetItems[si], k = decks.get(p.tr) ?? 0
    decks.set(p.tr, k + 1)
    const spot = t && riderSpot(t.hull, k)
    if (!it || !spot || Math.hypot(it.p.x - cam3.x, it.p.z - cam3.z) > range + 30 || hiddenAt(it.p.x, it.p.z)) return
    const key = p.site !== undefined ? `rails:s${p.site}` : `rails:${i}`
    reqs.push({ key, model: p.model, ...crewPlacement(it.p, { ...spot }), clip: { name: 'idle', loop: true } }); deckKeys.add(key)
  })
  if (scatter.waiting.length && world) { // Q550: the travellers waiting at a village stand at its pier (the pier-end standing places, spread out)
    const seen = new Map<number, number>()
    for (const w of scatter.waiting) {
      if (w.mv) continue // (Q621: on the move in the travelling pool: drawn by src/sim/trains.ts personPoses)
      const v = world.villages[w.vi]?.village, site = strandedList[w.id], k = seen.get(w.vi) ?? 0
      seen.set(w.vi, k + 1)
      if (!v || !site || Math.hypot(v.cx - cam3.x, v.cz - cam3.z) > range + 60) continue
      const stands = ofKind(v, 'pierEnd').flatMap((sp) => standsOf(v, sp)), st = stands[(k * 3) % Math.max(1, stands.length)]
      if (st) reqs.push({ key: `stranded:${site.id}`, model: site.model, x: st.x, y: st.y, z: st.z, rotX: 0, rotY: st.face, rotZ: 0, clip: { name: 'idle', loop: true } })
    }
  }
  for (const it of fleetItems) {
    if (!it || Math.hypot(it.p.x - cam3.x, it.p.z - cam3.z) > range + 30 || hiddenAt(it.p.x, it.p.z)) continue
    for (const m of crewOf(it.hull, it.id, SEED)) { const key = `${it.id}:${m.index}`; reqs.push({ key, model: m.model, ...crewPlacement(it.p, m), clip: crewAnimation(m, it.id, simTime) }); deckKeys.add(key) }
  }
  guardFlames.length = 0
  guardPicks.length = 0
  if (world) { // the villagers (Q274 slice 2, agents Q293): only of the villages whose centre is near the camera; the view keeps the nearest 24 of crews and villagers together
    for (let vi = 0; vi < world.villages.length; vi++) {
      const tod = villageClock(vi), v = world.villages[vi]!.village, sv = agents.villages[vi]
      if (!sv || Math.hypot(v.cx - cam3.x, v.cz - cam3.z) > range + 60) continue
      const people = agentPeople[vi]!
      for (const g of guardsNow(vi, v)) { // Q483: the corner towers' guards stand still beside their firepits, each holding a spear with a flame at its tip (the flame is offered to the torch pool with the village's lights)
        reqs.push({ key: g.key, model: g.model, x: g.post.x, y: g.post.y, z: g.post.z, rotX: 0, rotY: g.post.face, rotZ: 0, clip: { name: 'holding-right', loop: true }, hold: SPEAR })
        guardPicks.push({ key: g.key, flame: g.flame })
      }
      const poses = sv.agents.slice(0, people.length).map((a, i) => agentPose(a, people[i]!, v, tod, sv.acc)) // (acc: the part of a tick not run yet, walked in advance so the view is smooth)
      for (const q of poses) { // sleepers inside a house are drawn like everybody else: the house is an open pavilion under a flat slab (Q291)
        if (!q.visible) continue
        reqs.push({ key: q.key, model: q.model, x: q.x, y: q.y, z: q.z, rotX: 0, rotY: q.rotY, rotZ: 0, clip: q.clip, lying: q.lying, hold: q.hold })
      }
    }
  }
  for (const k of keepersNow()) { // Q800: the keepers stand at the foot of their towers (not in their villages any more: `keeperKeys`)
    if (Math.hypot(k.spot.x - cam3.x, k.spot.z - cam3.z) > range + 60) continue
    const person = rosterPeople[k.vi]?.find((q) => q.key === k.key), st = keeperStand(k)
    if (person) reqs.push({ key: person.key, model: person.model, x: st.x, y: st.y, z: st.z, rotX: 0, rotY: st.face, rotZ: 0, clip: { name: 'idle', loop: true } })
  }
  outcropFolk.forEach((ctx, oi) => { // the rock villages' people (Q286 slice C): only the outcrops near the camera; the view keeps the nearest 24 of all together
    const sv = agents.outcrops?.[oi]
    if (!sv || Math.hypot(ctx.o.x - cam3.x, ctx.o.z - cam3.z) > range + 60) return
    sv.agents.forEach((a, i) => { const q = inhabitantPose(a, ctx.people[i]!, ctx, ghostClock(), sv.acc); reqs.push({ key: q.key, model: q.model, x: q.x, y: q.y, z: q.z, rotX: 0, rotY: q.rotY, rotZ: 0, clip: q.clip }) })
  })
  forestFolk.forEach((ctx, fi) => { // the people on the forests' posts (Q289 slice C): only the forests near the camera; they face a ship within TUNING.forests.watchRange
    const sv = agents.forests?.[fi]
    if (!sv || Math.hypot(ctx.f.x - cam3.x, ctx.f.z - cam3.z) > range + ctx.f.rMax) return
    sv.agents.forEach((a, i) => { const q = folkPose(a, ctx.people[i]!, ctx, sim); reqs.push({ key: q.key, model: q.model, x: q.x, y: q.y, z: q.z, rotX: 0, rotY: q.rotY, rotZ: 0, clip: q.clip }) })
  })
  marinaFolk.forEach((ctx, mi) => { // the people of the houseboat villages (Q238 slice 3): only the villages near the camera; the ones asleep are inside their houseboats (not drawn)
    const sv = agents.marinas?.[mi]
    if (!sv || Math.hypot(ctx.m.cx - cam3.x, ctx.m.cz - cam3.z) > range + ctx.m.reach) return
    sv.agents.forEach((a, i) => { const q = marinaPose(a, ctx.people[i]!, ctx, villageClock(marinaVi(ctx.m.index)), sv.acc); if (q.visible) reqs.push({ key: q.key, model: q.model, x: q.x, y: q.y, z: q.z, rotX: 0, rotY: q.rotY, rotZ: 0, clip: q.clip }) })
  })
  if (trainsState && trainCtx) for (const q of personPoses(trainsState, trainCtx.seed, ghostClock())) { // the Ridge Line's people (Q260): waiting on a pier, on a runner's deck, hopping; near the camera
    if (Math.hypot(q.x - cam3.x, q.z - cam3.z) > range + 30) continue
    reqs.push({ key: q.key, model: q.model, x: q.x, y: q.y, z: q.z, rotX: q.rotX, rotY: q.rotY, rotZ: q.rotZ, clip: q.clip })
  }
  dropStormHidden(stormHide, reqs, keepRequest) // Q760 slice 2
  characterView.update(ownBoatHidden() || (lookS.on && lookS.view === 'boat') ? reqs.filter((r) => !r.key.startsWith('player:')) : reqs, cam3.x, cam3.z) // (Q678: the own boat's crew and characters are hidden with it while the spyglass is open; Pavel 2026-11-25: and in the train ride's BOAT view, which stands among them)
  for (const q of guardPicks) if (characterView.drawn(q.key)) guardFlames.push(q.flame) // (a guard the view left out, past its cap or range, burns no torch)
}
/** Builds the animals' views for this world when they are wanted and the models are in (called when the world is set and when the models finish loading). */
function ensureAnimalViews(): void {
  if ((!animalsOn && !petsOn) || !world || !catalog || !animalModels) return
  const seed = world.seed
  animalView ??= buildAnimalView(animalModels, catalog, seed, getPastures(seed), (x, z) => heightAt(seed, x, z))
  if (animalsOn) schoolView ??= buildSandFishView(catalog)
}
/** Builds the railway's structure and the trains' view for this world when the models are in (called when the world is set; the catalog is loaded before the first world). */
function ensureTrainViews(): void {
  if (!catalog || !trainCtx) return
  if (trainsState) trainView ??= buildTrainView(catalog)
}
/** Draws the trains this frame: the cars' poses and the night glows. */
function updateTrains(): void {
  if (trainsState && trainCtx) trainView?.update(trainsState, trainCtx.seed, stormHideActive(stormHide) ? trainHidden : undefined)
  updateTrainGlows(trainsState, trainCtx?.seed, lanternNight(daylight.night, stormHere), trainRiding(trainDock) ? trainDock.train : undefined, stormHideActive(stormHide) ? trainHidden : undefined) // (Q641: the ridden train's headlamp pool)
}
/** The broadcast schedules of the explored trains (faint dots) and the trains whose cell is explored, for the maps. */
const railMarks = (): { dots: [number, number][] } | undefined => (trainsState ? { dots: planDots(trainsState, mapEx()) } : undefined)
const trainDots = (): ReturnType<typeof trainMarks> => (trainsState ? trainMarks(trainsState, mapEx()) : [])
/** Steps the herds and big cats to the clock `now` (src/sim/animals.ts: fixed ticks, only near the player in full; frozen time repeats the clock, so nothing moves). */
function stepAnimalsNow(now: number): void {
  if (!animalsOn || !agents.animals) return
  stepAnimals(agents.animals, { seed: SEED, ship: { x: sim.x, z: sim.z, speed: speedOf(sim) }, hash: staticColliders }, now)
}
/** Q660 S2: steps the house cats to the clock `now` (src/sim/pets.ts: fixed ticks, a group far away steps coarsely). */
function stepPetsNow(now: number): void {
  if (!petsOn || !agents.pets) return
  stepPets(agents.pets, { seed: SEED, villages: villageShapes, ship: { x: sim.x, z: sim.z, speed: speedOf(sim) } }, now)
}
/** Draws the animals near the camera: the nearest few animated, the rest instanced, and the pastures' tufts. */
function updateAnimals(dt = 0): void {
  if (!animalView) return
  const cam3 = render3D.camera.pos, A = agents.animals
  if (A) { animalView.update(dropStormHidden(stormHide, animalPoses(A, SEED, A.acc, { x: cam3.x, z: cam3.z, r: TUNING.animals.farRange })), cam3.x, cam3.z, dt); animalView.updatePastures(A.grass, cam3.x, cam3.z) }
  if (agents.pets) animalView.updatePets(dropStormHidden(stormHide, petPoses(agents.pets, villageShapes, world ? haroldOf(world)?.vi : undefined, agents.pets.acc, { x: cam3.x, z: cam3.z, r: TUNING.pets.range })), cam3.x, cam3.z, dt)
}
/** The sand fish (Q261): `dt` = seconds of world time (0 while frozen: they hold still). */
/** Is (x, z) inside a rock, mesa, wall or other static collider (the sand fish keep out of them)? */
const fishSolid = (x: number, z: number): boolean => !!staticColliders && nearby(staticColliders, x, z, 2).some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.8)
function updateSandFish(dt: number): void {
  if (!animalsOn || !schoolView) return
  const ship = { x: sim.x, z: sim.z, vx: sim.vx, vz: sim.vz, solid: fishSolid }
  if (schoolPending && dt > 0) { schoolPending = false; schoolState.school = spawnSchool(schoolState, ship, 40, CAPS.particleScale) }
  stepSchool(schoolState, ship, SEED, dt, CAPS.particleScale)
  if (schoolState.school?.fish.length) unlockAlmanac('sandfish', true)
  for (const e of schoolState.events) shipFx?.puff(e.x, heightAt(SEED, e.x, e.z) + 0.2, e.z)
  schoolView.update(dropStormHidden(stormHide, fishPoses(schoolState.school, SEED)))
}
/** Animals that leave sand furrows (one reused list): the sand fish (not while leaping), the herds' and prides' centres. Read-only. */
const trailAnimals: TrailAnimal[] = []
/** Can (x, z) take an animal's furrow: not in a rift, a solid or a village's pad. */
const animalTrailOk = (x: number, z: number): boolean => trailSpotOk(x, z, fishSolid(x, z), riftNear(SEED, x, z, 1), world ? world.villages.map((w) => ({ cx: w.village.cx, cz: w.village.cz, r: TUNING.village.padRadius + w.village.padExtra })) : [])
const animalKeys: Record<string, string[]> = { f: [], h: [], c: [] }
/** The furrow id of an animal ('f' fish, 'h' herd, 'c' cats), built once per animal (a string per animal per tick would be garbage). */
const animalKey = (kind: 'f' | 'h' | 'c', id: number): string => { const a = animalKeys[kind]!; return a[id] ?? (a[id] = kind + id) }
function paintAnimals(): boolean {
  if (!animalsOn) return false
  let n = 0
  const put = (id: string, x: number, z: number): void => { const a = trailAnimals[n] ?? (trailAnimals[n] = { id, x, z }); a.id = id; a.x = x; a.z = z; n++ }
  for (const f of schoolState.school?.fish ?? []) if (f.leap < 0) put(animalKey('f', f.id), f.x, f.z)
  for (const h of agents.animals?.herds ?? []) put(animalKey('h', h.id), h.x, h.z)
  for (const c of agents.animals?.cats ?? []) put(animalKey('c', c.id), c.x, c.z)
  return paintAnimalTrails(trails, trailAnimals, sim.x, sim.z, animalTrailOk, n)
}
/** The herds and cat groups whose fog cell has been explored, for the minimap dots (the world map does not show them: they move). */
const animalDots = (): { kind: 'herd' | 'cat' | 'housecat'; x: number; z: number }[] => [...(animalsOn && agents.animals ? animalMarks(agents.animals).filter((m) => mapEx().bits[cellIndex(explored, m.x, m.z)] === 1) : []), ...(petsOn && agents.pets ? petMarks(agents.pets).filter((m) => mapEx().bits[cellIndex(explored, m.x, m.z)] === 1).map((m) => ({ kind: 'housecat' as const, ...m })) : [])]
/** The ghost as placed at the last update (the minimap marks it). */
let ghostNow: Ghost | undefined
/** Steps the villages near the ship (and a far view anchor's) to the clock `now` (src/sim/agents.ts: fixed ticks, catch-up after an absence, a village first seen is settled at `now`); the others wait and catch up when the player is back. */
function stepAgents(now: number): void {
  if (!world) return
  const may = agentGate() // (Q818 S4: the ship's range as ever, and the places a far view anchor wakes, a few a frame)
  for (let vi = 0; vi < world.villages.length; vi++) {
    const v = world.villages[vi]!.village
    if (!may('v' + vi, v.cx, v.cz, TUNING.agents.simRange)) continue
    const people = agentPeople[vi]!, sv = agents.villages[vi]
    const clock = villageClock(vi), night = villageHere(vi) ? () => nightOf(dayTime) : nightOf // (Q540: the docked village's people live on their own clock, but the night they keep is the frozen sky's)
    if (!sv) agents.villages[vi] = settleVillage(world.seed, vi, v, people, clock, night)
    else stepVillage(sv, { seed: world.seed, v, people, night, alarm: false, berthed: world.routes ? berthedAt(traffic, world.routes, vi) : false, trading: tradesAt(strandedList, world.seed, vi, { home: homeList }), shelter: stormShelterAt(v.cx, v.cz) }, clock)
  }
  stepOutcropFolk(now, may)
  stepForestFolk(now, may)
  stepMarinaFolk(may)
}
type AgentGate = (key: string, x: number, z: number, range: number) => boolean
/** Q818 S4 (Pavel 2026-11-30: a far village a scene or the glass shows wakes up as if the ship had arrived): which places step this frame. Within `range` of the ship: always, unbudgeted (as before; with no far anchor this is the whole test). Only within range of the far view anchor: `farWakes` lets at most TUNING.viewFocus.wakesPerFrame NEW ones wake a frame (nearest the anchor first), so a pan across several villages does not catch them all up in one frame. */
function agentGate(): AgentGate {
  const ship = { x: sim.x, z: sim.z }, far = focusState.far
  if (!far) { farAwake.clear(); return (_k, x, z, range) => Math.hypot(x - ship.x, z - ship.z) <= range }
  const A = TUNING.agents.simRange, places: AgentPlace[] = []
  world?.villages.forEach((w, vi) => places.push({ key: 'v' + vi, x: w.village.cx, z: w.village.cz, range: A }))
  outcropFolk.forEach((c, i) => places.push({ key: 'o' + i, x: c.o.x, z: c.o.z, range: A }))
  marinaFolk.forEach((c, i) => places.push({ key: 'm' + i, x: c.m.cx, z: c.m.cz, range: A + c.m.reach }))
  forestFolk.forEach((c, i) => places.push({ key: 'f' + i, x: c.f.x, z: c.f.z, range: A + c.f.rMax }))
  const wake = farWakes(ship, far, places, farAwake)
  return (k, x, z, range) => Math.hypot(x - ship.x, z - ship.z) <= range || wake.has(k)
}
/** Steps the rock villages' people near the ship (and a far view anchor's: Q818 S4) (Q286 slice C: the same fixed ticks and catch-up as the villagers; a rock village first seen settles at `now`). */
function stepOutcropFolk(now: number, may: AgentGate): void {
  if (!outcropFolk.length) return
  const list = (agents.outcrops ??= [])
  outcropFolk.forEach((ctx, oi) => {
    if (!may('o' + oi, ctx.o.x, ctx.o.z, TUNING.agents.simRange)) return
    const sv = list[oi]
    if (!sv) list[oi] = settleOutcrop(ctx, now)
    else stepOutcrop(sv, ctx, now, stormShelterAt(ctx.o.x, ctx.o.z))
  })
}
/** Steps the people of the houseboat villages near the ship (and a far view anchor's: Q818 S4) (Q238 slice 3: the same fixed ticks and catch-up as the villagers, the same darkness rule; a village first seen settles at the clock). */
function stepMarinaFolk(may: AgentGate): void {
  if (!marinaFolk.length) return
  const list = (agents.marinas ??= [])
  marinaFolk.forEach((ctx, mi) => {
    if (!may('m' + mi, ctx.m.cx, ctx.m.cz, TUNING.agents.simRange + ctx.m.reach)) return
    const vi = marinaVi(ctx.m.index), clock = villageClock(vi), night = villageHere(vi) ? () => nightOf(dayTime) : nightOf // (docked, its people live on their own clock like a village's, Q540)
    const sv = list[mi]
    if (!sv) list[mi] = settleMarina(ctx, clock, night)
    else stepMarina(sv, ctx, clock, night, stormShelterAt(ctx.m.cx, ctx.m.cz))
  })
}
/** Steps the people on the forests' posts near the ship (and a far view anchor's: Q818 S4) (Q289 slice C: the same fixed ticks and catch-up as the villagers; a forest first seen settles at `now`). */
function stepForestFolk(now: number, may: AgentGate): void {
  if (!forestFolk.length) return
  const list = (agents.forests ??= [])
  forestFolk.forEach((ctx, fi) => {
    if (!may('f' + fi, ctx.f.x, ctx.f.z, TUNING.agents.simRange + ctx.f.rMax)) return
    const sv = list[fi]
    if (!sv) list[fi] = settleForest(ctx, now)
    else stepForest(sv, ctx, now)
  })
}
/** Jump watch (src/sim/jumpWatch.ts): every visible mover is observed once a frame; a teleport is warned about, counted (debug line) and, with ?jumpwatch=throw, thrown (a test run or screenshot tool sees it as a page error). The player's own jump (map dock, teleport hook, scene start) resets the watch. */
const jumpWatch = createJumpWatch()
const JUMP_THROW = PARAMS.get('jumpwatch') === 'throw'
let jumpWarnT = -1e9
function watchJumps(wdt: number): void {
  if (wdt <= 0) { jumpWatch.reset(); return } // frozen: nothing moves legitimately, and a scrub may follow
  const J = TUNING.jumpWatch, view = { x: sim.x, z: sim.z }, time = dayTime + simTime
  if (jumpWatch.observe('player', sim.x, sim.z, wdt, 80, { view })) { jumpWatch.reset(); return } // the player teleported (map dock, scene, hook): everybody's last place is stale
  const see = (id: string, x: number, z: number, dt: number, vmax: number, slack?: number): void => {
    const j = jumpWatch.observe(id, x, z, dt, vmax, { view, time, slack })
    if (!j) return
    const msg = `JUMP ${id} ${j.dist.toFixed(0)} m in ${j.dt.toFixed(2)} s (${j.from.x.toFixed(0)},${j.from.z.toFixed(0)} -> ${j.to.x.toFixed(0)},${j.to.z.toFixed(0)}), ${Math.hypot(j.to.x - view.x, j.to.z - view.z).toFixed(0)} m from the player`
    if (performance.now() / 1000 - jumpWarnT >= J.warnGap) { jumpWarnT = performance.now() / 1000; console.warn(msg) }
    if (JUMP_THROW && j.inView) setTimeout(() => { throw new Error(msg) }, 0)
  }
  const g = ghostOn ? ghostNow : undefined
  if (g && g.alpha > 0.05) see('ghost', g.x, g.z, wdt, TUNING.ghost.speed); else jumpWatch.respawn('ghost') // (an invisible ghost may move anywhere: only a visible one is watched)
  traffic.ships.forEach((t) => { if (consumeRelocation(t)) jumpWatch.respawn(`ship${t.id}`); const v = HULLS[t.hull].speed; see(`ship${t.id}`, t.x, t.z, wdt, v, v * 0.6) }) // (far ships step in 0.5 s lumps: the slack)
  if (skiffsOn) for (const k of skiffs.skiffs) { const v = HULLS[k.hull].speed; see(`s${k.id}`, k.x, k.z, wdt, v, v * 0.6) }
  if (piratesOn) for (const q of pirates.ships) { if (consumeRelocation(q)) jumpWatch.respawn(`pir${q.id}`); if (q.state !== 'beaten') { const v = pirateHull(q).speed; see(`pir${q.id}`, q.x, q.z, wdt, v, v * 0.6) } else jumpWatch.respawn(`pir${q.id}`) }
  if (trainsState) {
    trainsState.trains.forEach((t, i) => { if (consumeRelocation(t)) jumpWatch.respawn(`train${i}`); see(`train${i}`, t.x, t.z, wdt, TUNING.trains.cruise * 1.2) })
    for (const r of trainsState.runners) if (consumeRelocation(r)) jumpWatch.respawn(`run${r.vi}`) // (a runner stuck going home out of view is put at its pier: Q316)
    for (const r of runnerPoses(trainsState)) see(r.id, r.x, r.z, wdt, TUNING.trains.runnerSpeed * 1.2)
  }
  const A = agents.animals
  if (animalsOn && A) { // sim positions (not smoothed); groups beyond simRange step coarsely, so they are not watched
    const tick = TUNING.animals.tick, R = TUNING.animals.simRange
    const grp = (id: string, o: { x: number; z: number }, v: number): void => { if (consumeRelocation(o) || Math.hypot(o.x - sim.x, o.z - sim.z) > R) jumpWatch.respawn(id); else see(id, o.x, o.z, tick, v) }
    for (const h of A.herds) grp(`herd${h.id}`, h, TUNING.animals.run[h.species])
    for (const c of A.cats) grp(`cat${c.id}`, c, TUNING.animals.run[c.species])
  }
}
/** Steps the ghost's haunting `dt` s (0 while frozen) and places the ghost ship (or hides it): the first call after a world change builds its view. */
function updateGhost(dt = 1 / 60): void {
  if (!ghostOn || !catalog) return
  ghostView ??= buildGhostView(catalog)
  const now = ghostClock()
  stepGhost(agents.ghost, SEED, now, dt, sim, SCENE?.ghost ? { noSpawnClear: true } : undefined) // (a ghost scene puts the player on its path on purpose)
  ghostNow = ghostRead(agents.ghost, SEED, daylightAt(now).night, sim)
  ghostView.update(ghostNow)
}
/** What the skiffs need of the world: the villages' piers, the islands, the traders and liners lying at an anchorage or a berth (the ones to tie up beside), the player and the static colliders. */
function skiffCtx(): SkiffCtx {
  const keeperList = keepersNow().map((k) => ({ tower: k.l.id, village: k.vi, x: k.spot.x, z: k.spot.z, tx: k.l.x, tz: k.l.z }))
  const bigShips: BigShip[] = traffic.ships.filter((t) => t.behaviour === 'berthed' || Math.hypot(t.x - sim.x, t.z - sim.z) <= TUNING.skiffs.despawn + 50).map((t) => ({ id: t.id, hull: t.hull, x: t.x, z: t.z, heading: t.heading, vx: t.vx, vz: t.vz, moving: t.behaviour !== 'berthed' })) // (Q368: the moving traders too: skiffs steer round them and are pushed out of them, but only the berthed ones are places to tie up; Q443: as far out as a skiff can be, not 300 m)
  return { seed: SEED, villages: (world?.villages ?? []).map((v) => v.village), islands: world?.islands ?? [], bigShips, player: { x: sim.x, z: sim.z, vx: sim.vx, vz: sim.vz }, hash: staticColliders, tick: traffic.tick, trains: trainDiscsNow, runners: runnersNear, storm: stormView(), ...(endingRun ? { eye: endingEye() } : {}), ...(lifeNow() ? { count: lifeNow()!.skiffs, served: lifeNow()!.served } : {}), ...(keeperList.length ? { keepers: keeperList } : {}) } // (Q799: the supply skiffs of the lighthouses whose keeper stays)
}
/** The ghost's clock: the day clock; a scene's clock is frozen, so the ghost there runs on the scene's own seconds (the scenes with a ghost start at night). */
const ghostClock = (): number => dayTime + (SCENE ? simTime : 0)
/** Q540 (Pavel, 2026-11-21: "pause time when docked at a village ... freeze world, keep village alive"): while docked the world clock holds still (`freeze.village`), but the docked village's people go on with their day: their clock is the frozen one plus `villageExtra`, the real seconds spent docked. Undocking drops the extra; the villagers' clock then runs "back" once, which `stepVillage` takes as a rewind-free resync. */
let villageExtra = 0
const villageHere = (vi: number): boolean => freeze.village && !blackout?.sleep && vi === dock.vi // (under the black of sleeping the clock runs for everybody: no extra, the villagers' night is the real one)
const villageClock = (vi: number): number => ghostClock() + (villageHere(vi) ? villageExtra : 0)
/** Every NPC vessel with lamps for the night lights: the traders and the skiffs (the ghost has none). */
function lightVessels(): Vessel[] {
  const out: Vessel[] = []
  fleetItems.forEach((it) => { if (it && !hiddenAt(it.p.x, it.p.z)) out.push({ id: it.id, hull: it.hull, pose: it.p }) }) // (Q760: a ship inside a storm lights nothing)
  return out
}
/** The dotted route lines for the world map: the out leg of every route. */
const routeLines = (): NonNullable<typeof mapRoutes> => (mapRoutes ??= (world?.routes ?? []).filter((r) => r.kind === 'trade').map((r) => ({ from: r.from, to: r.to, dashes: legDashes(r.out) })))
/** The minimap's found villages and the routes between two found villages (called only when its snapshot is redrawn). */
const minimapData = (): { villages: { cx: number; cz: number; size?: SizeClass }[]; routes: NonNullable<typeof mapRoutes> } => ({
  villages: world ? world.villages.filter((_, i) => mapKnown(i)).map((v) => v.village) : [],
  routes: routeLines().filter((r) => mapKnown(r.from) && mapKnown(r.to)),
})
/** The trade ships whose route is known (both its villages found), for the minimap's arrows (one reused array). */
const traderPoints: MiniPoint[] = []
/** Every vessel that gets dust, debris and a wake: the player and the traders within 250 m (a trader's hull from its model size and scale). */
function fxVessels(forTrails = false): ShipFxState[] {
  const moving = worldDt(freeze, 1) > 0 // (frozen time, the train menu or the debug freeze: nothing is moving, so nothing kicks up spray)
  const hk = vesselCls().hull, dh = hk ? MODEL_FOOTPRINTS[HULLS[hk].model]!.size : playerVessel === 'shipSmall' || playerVessel === 'shipLarge' ? MODEL_FOOTPRINTS[TUNING.tiers[playerVessel].model]!.size : undefined // (the dinghy's and the sailboat's own length and width for their wake and dust)
  const looking = lookS.on && lookS.view === 'boat', ridden = `train${trainDock.train}:` // Q630 (Pavel 2026-11-23: "dust is a detriment, drop it when we're in this mode"): while looking from your BOAT (the boat view only: Pavel 2026-11-23 "the dust should appear in the trackside views, only hide dust when standing on our ship"; the tug and trackside views show it), the boat and the train it rides kick up no dust (their wakes run on)
  const vc = viewCentre() // (Q818 S2: the traders' and skiffs' dust and wakes within 250 m of the render centre; the player's own entry is always there)
  const out: ShipFxState[] = [{ ...sim, id: 'player', vx: sim.vx, vz: sim.vz, noDust: looking, ...(dh ? { halfLength: dh[2] / 2 * (hk ? HULLS[hk].scale : 1), halfWidth: dh[0] / 2 * (hk ? HULLS[hk].scale : 1) } : {}) }]
  for (const t of traffic.ships) {
    const H = hullOf(t), fp = MODEL_FOOTPRINTS[H.model]!.size, hl = fp[2] / 2 * H.scale, hw = fp[0] / 2 * H.scale
    if (forTrails ? !steppedInFull(t, sim) || Math.hypot(t.x - sim.x, t.z - sim.z) > 250 : SMOOTH_OFF && !steppedInFull(t, sim)) continue // (Q819: the trails (saved) take only the ships stepped in full within 250 m of the SHIP, as before Q818: the saves never depend on the camera)
    const sp = forTrails ? t : shipSmooth.pose(t.id) ?? t // (the smoothed pose, as drawn)
    if (!forTrails && Math.hypot(sp.x - vc.x, sp.z - vc.z) > 250) continue
    const [fx, fz] = forward(sp.heading)
    out.push({ id: t.id, x: sp.x, z: sp.z, heading: sp.heading, vx: moving ? fx * t.speed : 0, vz: moving ? fz * t.speed : 0, halfLength: hl, halfWidth: hw })
  }
  for (const k of skiffsOn ? skiffs.skiffs : []) { // the skiffs get a wake too
    const H = hullOf(k), fp = MODEL_FOOTPRINTS[H.model]!.size, hl = fp[2] / 2 * H.scale, hw = fp[0] / 2 * H.scale
    if (Math.hypot(k.x - (forTrails ? sim.x : vc.x), k.z - (forTrails ? sim.z : vc.z)) > 250) continue
    const [fx, fz] = forward(k.heading)
    out.push({ id: `s${k.id}`, x: k.x, z: k.z, heading: k.heading, vx: moving ? fx * k.speed : 0, vz: moving ? fz * k.speed : 0, halfLength: hl, halfWidth: hw })
  }
  if (trainsState && trainCtx) for (const v of trainVessels(trainsState, trainCtx.seed, sim.x, sim.z, moving)) out.push(looking && v.id.startsWith(ridden) ? { ...v, noDust: true } : v) // the trains kick up sand and leave a wake and a furrow like any vessel (they are readable without tracks)
  return out
}

/** Q760 slice 2: what a storm hides from the eye cannot be seen either (sightings, the spyglass, photos). */
const canSeeAt = (x: number, z: number): boolean => !hiddenAt(x, z) && canSee((px, pz) => heightAt(SEED, px, pz), sim, { x, z }, localDust())
/** Q376 slice 2: the pirates the maps show (in sight now, or lost from sight a few seconds ago, fading) and the routes where pirates were seen (shaded on the world map). */
const stormPoints = (): ReturnType<typeof stormMarks> => (stormsOn ? stormMarks(storms, sim.x, sim.z, currentDust()) : []) // Q439: only storms in sight
const piratePoints = (): ReturnType<typeof pirateMarks> => (piratesOn ? pirateMarks(pirates) : [])
const warnLines = (): { dashes: ReturnType<typeof legDashes> }[] => (piratesOn && world ? pirates.warned.flatMap((i) => (world!.routes[i] ? [{ dashes: legDashes(world!.routes[i]!.out) }] : [])) : [])
/** What the map cursor points at (Pavel, 2026-11-18, src/sim/mapDescribe.ts): a mark near it, a storm in sight, or the ground; 'Uncharted sand' where the map is not drawn yet. */
function cursorDescription(): string {
  const cell = TUNING.map.cellSize, half = TUNING.world.size / 2, lay = mapLayoutNow()
  const d = describeAt(mapCursor.x, mapCursor.z, {
    seed: SEED, dunesOnly: TERRAIN_DUNES(), explored: (x, z) => isExplored(mapEx(), Math.floor((x + half) / cell), Math.floor((z + half) / cell)),
    ship: sim, waypoint, villages: world ? world.villages.map((v, i) => ({ name: v.name, x: v.village.cx, z: v.village.cz, known: mapKnown(i) })) : [],
    lighthouses: lighthouseMarks(), outcrops: outcropMarks(), marinas: marinaMarks(), forestPosts: forestMarks(), finds: findsOn ? findMarks : [], statue: edithMark(), pirateBase: pirateBaseMark(), stranded: strandedMarks(), traders: minimapTraders(), pirates: piratePoints(),
    storm: stormsOn && stormPoints().length ? (() => { const seen = stormsInSight(storms, sim.x, sim.z, currentDust()); return (x: number, z: number) => stormStrengthAt(seen, x, z) })() : undefined, // (storms IN SIGHT only)
    mPerPx: 1 / scaleOf(mapView, lay.map.w, lay.map.h),
  })
  return describeText(d.id, { name: d.name })
}
function minimapTraders(): readonly MiniPoint[] {
  traderPoints.length = 0
  const routes = world?.routes
  if (routes) npcPlacements.forEach((p, i) => { const r = routes[traffic.ships[i]?.route ?? -1]; if (p && r && mapKnown(r.from) && mapKnown(r.to)) traderPoints.push(p) })
  return traderPoints
}
/** Q473 (Pavel, 2026-11-19): every felled tree gives one load of timber if the hold has room; when it has none (a full hold, or the dinghy, which carries no timber) the tree still falls and drops a lumber log where it stood. */
function giveTimber(fallen: readonly { x: number; z: number }[]): void {
  const cap = timberCapNow(), { loaded, drops } = fellOutcome(fallen, cap, dockProg.timber)
  let n = 0
  for (let i = 0; i < loaded; i++) if (loadTimber(dockProg, cap)) n++
  if (n > 0) { saveTimberNow(); notify(timberGot(n, dockProg.timber, cap), 2) } // (Q492: '+1 lumber (4)'; the hold and the felled map are saved together: a crash inside the 2 s debounce cannot give the timber twice)
  if (drops.length) {
    for (const f of drops) dropLog(logs, f.x, f.z)
    saveFelledNow(); saveLogsNow(); refreshLogView()
    notify(timberLeft(drops.length), 2.5) // (Pavel 2026-11-20: say why the felled tree's log was not taken)
  }
}
/** Fells the palms the hull tore down this tick: the colliders and instances go, a burst of debris, the player feels a crunch, and the save is due. */
function fellBroken(): void {
  if (!propStream || !sim.broken?.length) return
  const fallen = fell(propStream, felled, sim.broken)
  const rebuild = new Set<string>()
  for (const f of fallen) {
    propSets.get(f.tileKey)?.hide(f.prop)
    const rd = riders.get(f.tileKey), at = rd ? rd.list.findIndex((q) => q.p === f.prop) : -1 // (Q681: a felled palm stays hidden: off the riders; its stump rides in its place)
    if (rd && at >= 0) rd.list.splice(at, 1)
    if (f.rebuild) rebuild.add(f.tileKey) // (Q473: a forest tree: its stump joins the tile's small revealed set, not the big one)
    else if (f.stump) { propSets.get(f.tileKey)?.show(f.stump); const sr = rd && at >= 0 ? riderOf(f.stump) : undefined; if (rd && sr) { rd.list.push(sr); rd.ps.pose(f.stump, 1, riderDy(sr, sandPhaseAt(sandTime()))) } }
    palmDebris(f.x, f.prop.y, f.z, false, MODEL_FOOTPRINTS[f.prop.model]!.size[1] * (f.prop.scale ?? 1)) // Q249: the burst from the felled tree's own canopy height
  }
  for (const k of rebuild) { const t = propStream.tiles.get(k); if (t) buildStumpSet(t) }
  if (fallen.length) {
    felledDirty = true
    giveTimber(fallen)
    const c = crunchPulse(feelT, crunchState, haptics.muted)
    if (c) rumblePulse(c.strong, c.weak, c.ms)
    const sc = crunchFor(feelT, soundCrunchState)
    if (sc) audio.crunch(sc.gain)
  }
}
/** Q473: draws the lumber logs lying about (one instanced set, built again when a log is dropped or picked up; a few dozen at most). */
function refreshLogView(): void {
  logSets?.destroy(); logSets = undefined
  if (!catalog || !logs.length) return
  const k = TUNING.logs.scale
  logSets = buildPropSets(catalog, logs.map((l): Placed => ({ model: 'nature-log', x: l.x, y: heightAt(SEED, l.x, l.z) + 0.04 * k, z: l.z, yaw: logYaw(l), scale: k })))
  stormMask(logSets)
  logsSand = sandTime(); logsDrift = logs.some((l) => heightParts(SEED, l.x, l.z).gainMove > 1e-4) // (Q681: rebuilt on the live sand as the dunes move, rideSand)
}
const saveLogsNow = (): void => { if (persistent && world) saveLogs(world.seed, logs) }
/** Q474: tosses ONE load of timber overboard from the book's Inventory (the second choose on the timber row): it leaves the hold and DROPS A LUMBER LOG on the ground just behind the ship (the metres from the middle a bit more than the hull reaches, and more than a log is picked up from, so it is not taken straight back; a spot inside a collider or on the rim is skipped, `tossSpot`; docked, that is
 *  behind the stern along the dock's lane, where the ship came in). Saved at once with the felled map; no toast: the row and the hold line show it. */
function tossTimber(): void {
  const ph = playerHullOf(sim), free = (x: number, z: number): boolean => rimRise(x, z) <= 0 && !fishSolid(x, z) // (not inside a collider, not on the world's rim; else the next spot, src/sim/logs.ts tossSpot)
  if (!tossOne(dockProg, logs, sim, Math.max(...ph.offs.map((o) => Math.abs(o) + ph.radius)), free)) return
  saveTimberNow(); saveLogsNow(); refreshLogView()
  uiPlay('select')
}
/** Q662 slice 3: tosses the whole lot of Supplies at `idx` (its place in the cargo) overboard from the book's Inventory; the coins paid for it are lost. Saved at once; no toast (the row goes and the hold line shows it). */
function tossGoods(idx: number): void {
  if (!cargo.lots[idx]) return
  cargo = tossLot(cargo, idx); saveCargoNow()
  uiPlay('select')
}
/** Q473: the hold changed (timber from a tree or a log): saved at once in free sailing with the felled map (a scene keeps it in memory: `saveDockProgressNow` refuses it). */
const saveTimberNow = (): void => { saveDockProgressNow(); saveFelledNow() }
/** Q473: runs over any lumber log within reach with room in the hold: +1 timber each, the log is gone. Only while sailing (`sailing`: not docked, no action scene, no fight; `pickupRoom`). */
function pickUpLogsNow(sailing: boolean): void {
  if (!logs.length) return
  const cap = timberCapNow(), room = pickupRoom(cap, dockProg.timber, sailing)
  if (room <= 0) return
  const got = pickUpLogs(logs, sim.x, sim.z, TUNING.logs.reach, room)
  let n = 0
  for (const _ of got) if (loadTimber(dockProg, cap)) n++
  if (!n) return
  saveTimberNow(); saveLogsNow(); refreshLogView()
  uiPlay('select')
  notify(timberGot(n, dockProg.timber, cap), 2) // Q492: '+1 lumber (4)'
}
/** Q784: whether the clock was in its night phase at the last regrow tick (undefined: not looked yet, so a load at night is not a nightfall). */
let regrowNight: boolean | undefined
/** Q784 (Pavel 2026-11-28: "trees that regenerate every night"; "clean up the fallen logs, if the tree that caused them is regenerated"): at nightfall every felled tree is due, and it grows back once the ship is away from it (no seconds are counted any more);
 *  the lumber logs a regrown tree left go with it. Tiles holding a regrown palm are released and laid out again by updatePropSets. */
function tickRegrow(dt: number): void {
  if (!propStream) return
  const night = isNight(dayTime)
  if (isNightfall(regrowNight, night) && felled.size && nightfall(felled) > 0) felledDirty = true
  regrowNight = night
  if (felled.size) {
    const before = felled.size, grown: string[] = []
    for (const t of regrow(propStream, felled, 0, sim.x, sim.z, grown, viewCentre())) dropTileSets(t.key)
    if (felled.size !== before) felledDirty = true // a palm grew back (the last one too: the cleared state is saved)
    if (grown.length && clearLogsAt(logs, grown) > 0) { saveLogsNow(); refreshLogView() }
    felledClockT += dt
    if (felledClockT >= TUNING.map.saveInterval) { felledClockT = 0; felledDirty = true } // the running clocks are saved now and then
  }
  if (felledDirty) { // debounced: at most one small write every 2 s, never on the hit frame itself
    felledSaveT += dt
    if (felledSaveT >= 2) saveFelledNow()
  }
}
/** Builds the models of the villages within loadRange of a stream anchor and releases those beyond releaseRange of every one (decisions.md: six villages of meshes are not kept alive; Q818: up to two discs). */
function updateVillageSets(): void {
  if (!world || !catalog) return
  const next = activeVillagesAt(aliveVillages, anchorsNow(), world.villages.map((v) => v.village), TUNING.world.loadRange, TUNING.world.releaseRange, TUNING.viewFocus.villagesPerFrame) // (Q818: round the ship and a far view anchor: up to two discs of villages alive; a far one is started one a frame)
  const changed = next.size !== aliveVillages.size || [...next].some((i) => !aliveVillages.has(i))
  aliveVillages = next
  for (const [i, ps] of villageSets) if (!aliveVillages.has(i)) { ps.destroy(); villageSets.delete(i); const cs = cropState.get(i); if (cs) { cs.ps.destroy(); cropState.delete(i) } } // (the crops' instanced sets go with the village's)
  for (const i of aliveVillages) if (!villageSets.has(i)) { const ps = buildPropSets(catalog, world.villages[i]!.village.placements); villageSets.set(i, ps); stormMask(ps) }
  if (changed) { // rebuilt only when the set of alive villages changes
    lanternVillages = [...aliveVillages].map((i) => world!.villages[i]!.village)
    lanternPoints = lanternVillages.flatMap((v) => v.lanterns)
    setWallTorches(lanternPoints)
    maskTorches()
  }
}
/** Free sailing starts at the home village's dock, facing out to sea. */
function freeStart(): ShipState {
  const d = getWorld(BASE_SEED).villages[0]!.village.dock
  return newShip(d.x, d.z, d.heading)
}
const trails = newTrails() // long-lasting sand trails (Q285): saved per world seed in free sailing (src/sim/sandTrailSave.ts); a scene or a new world starts clean
let trailView: SandTrailsView | undefined
/** Q475: the intro (the mayor's opening conversation) is still to play in this world: a brand-new world, or one New game just cleared. Kept until the reply is chosen (a reload before it replays it); no run save is written meanwhile, so the next boot is a brand-new world again. */
/** `?nointro` (tools and tests only): a new world starts in free sailing at the home dock without the intro (the screenshot tools expect to land in play). */
const NO_INTRO = import.meta.env.DEV && PARAMS.has('nointro')
let introPending = !SCENE && !UTOPIA_URL && !NO_INTRO && introPendingFor(loadStory(BASE_SEED), loadRun(BASE_SEED, TUNING.world.size / 2) !== undefined, loadVessel(BASE_SEED)?.v)
setVillage(SCENE) // the pads before any terrain (and before a scene's start, which may probe the slope); the models come once loaded and as the ship nears a village
const CHUNK = 96 // metres
const N = 49 // samples per side (2 m)
const VIEW = 3 // chunk radius loaded (7x7); unloaded beyond VIEW+1, so up to 81 are live

const chunks = new Map<string, HeightMap>()
let ship: EngineObject3D
let rig: ShipRig
let shipFx: ShipFx | undefined // dust, debris and the wake (Q231, Q233)
let cam: ThirdPersonCamera3D
/** The last session's ship position and day clock in this world (free sailing only; a reload carries on from where you were). */
const savedRun0 = SCENE ? undefined : loadRun(BASE_SEED, TUNING.world.size / 2)
/** Q373, the main menu (title screen, src/sim/titleMenu.ts): `returningPlayer` is decided HERE, before anything of this session can write a save; `titleUp` = the menu is showing (the world stands still behind it and it owns the controls: controlMode 'title'). */
let returningPlayer = !SCENE && hasSavedWorld(BASE_SEED, TUNING.world.size / 2)
const STORY_DONE = storyFinished(PARAMS.get('story')) // (always false until the story, Q340, exists; ?story=done previews the finished-story rows)
let titleUp = showTitle({ scene: !!SCENE, webdriver: !!navigator.webdriver, forced: PARAMS.has('title'), skipped: PARAMS.has('notitle') })
titleReady = true
if (almanacDirty) saveAlmanacNow() // (no main menu this load: write what the load filled in)
const title = newTitle(), titlePointer = newPointer()
/** Q373: the main menu's camera (pitch rad, distance m) and the play camera it replaced (put back on leaving). */
const TITLE_CAM = { pitch: 0.55, distance: 75 }
let titleYaw: { yaw: number; pitch: number; distance: number } | undefined, titleStick: -1 | 0 | 1 = 0
let aimStickDir = '' // Q497: the left stick latch of the targeting panel (one step per push)
const savedRun = usableRun(BASE_SEED, savedRun0) // a run saved inside a rift's half-width (older saves; Q258) starts at the dock instead
if (!SCENE && SAND_PARAM === undefined) setSandTime(savedRun0?.sand ?? 0) // (Q681: the dunes as the run left them; a run moved to the dock keeps its sand time)
/** Q597: the ride the page was loaded with (a run that starts at the dock instead has none), until the boat is put back in its train by enterSceneDock (the start's own saves must not drop it). */
let pendingRide = savedRun?.ride
/** Q374 / Q403 (src/sim/vessel.ts): the vessel the player sails, 'dinghy', 'sailboat' or 'ship', kept with the world. `?vessel=dinghy|sailboat|ship` forces one for tests and screenshots (never saved). Q475: every game (a brand-new world, a saved dinghy or sand ship) sails the sailboat; only a scene or `?vessel=` sails anything else. */
const VESSEL_FORCED = parseVessel(PARAMS.get('vessel'))
/** The vessel free sailing (or a scene) starts with now: a scene sails the ship. `hasSave` = the world already had a save before this session. */
const vesselFor = (scene: Scene | undefined, hasSave: boolean): PlayerVessel => VESSEL_FORCED ?? (scene ? scene.vessel ?? 'ship' : startVessel(loadVessel(BASE_SEED), hasSave))
let playerVessel: PlayerVessel = vesselFor(SCENE, savedRun0 !== undefined)
/** Q783: the ships the player owns (tier -> parked hull; src/sim/shipSwitch.ts), saved with the vessel. A save from before Q783 owns the ship it sails. A scene's is its own (never saved). */
let playerFleet: Fleet = fleetFor(SCENE)
function fleetFor(scene: Scene | undefined): Fleet { return (!scene && !VESSEL_FORCED ? loadVessel(BASE_SEED)?.fleet : undefined) ?? fleetStart(playerVessel) }
/** The vessel is saved with the world (free sailing only, never a `?vessel=` override or a scene). */
const saveVesselNow = (): void => { if (!introPending && !SCENE && !VESSEL_FORCED && !UTOPIA) saveVessel(BASE_SEED, playerVessel, playerFleet) }
/** Q403: a world saved with the old sand ship (or from before the dinghy) now sails the sailboat: the old crew stay behind (everyone who was scattered by a lost fight is simply gone), the travellers and timber aboard all stay (Q474: the sailboat's hold is smaller than the ship's, so it may be OVERFULL; nothing new fits until something is delivered, brought home or tossed, and the book's Inventory says so). */
const VESSEL_MIGRATED = !SCENE && !VESSEL_FORCED && !UTOPIA && migratedFrom(loadVessel(BASE_SEED), savedRun0 !== undefined)
if (VESSEL_MIGRATED) saveRescueNow()
/** Where free sailing starts from nothing (Q475): the home village's dock in the morning (the new game's intro then docks the boat there: enterIntroDock). */
function freshStart(): { ship: ShipState; dayTime: number } {
  return { ship: freeStart(), dayTime: TUNING.day.startTime }
}
saveVesselNow() // (a brand-new world's sailboat is kept at once, except while the intro is pending: finishIntro saves it)
/** Q403: what the vessel the player sails is (src/sim/vessel.ts: numbers, room, spots). */
function vesselCls(): VesselClass { return vesselClass(playerVessel) }
/** Q657 S2 (Pavel 2026-11-24: "only working people count", "yes" to a Mate's cut): the key of each traveller working a Mate spot (the same person key as `travellerName`), in spot order. */
function mateKeys(): string[] {
  return world ? mates.flatMap((id) => { const st = id >= 0 && rescued.includes(id) ? strandedList.find((x) => x.id === id) : undefined; return st ? [`v${st.home}:r${st.id}`] : [] }) : []
}
/** Q747: the names of the working Mates, in the order of `mateKeys`. */
function mateNames(): string[] {
  return world ? mates.flatMap((id) => { const st = id >= 0 && rescued.includes(id) ? strandedList.find((x) => x.id === id) : undefined; return st ? [personName(world!.seed, `v${st.home}:r${st.id}`, st.model)?.name ?? TRAVELER_FALLBACK_NAME] : [] }) : []
}
let crewMemo: { k: string; crew: SkillSet; mates: SkillSet[]; breakdown: Record<SkillId, SkillBreakdown>; people: CrewPerson[]; sources: SkillSource[] } | undefined
/** Q657 S2: the crew's skills (the best of the Captain and the working Mates; passengers count for nothing) and the Mates' own, cached until a skill or a spot changes. Q747: with the breakdown of where each level comes from (the Skills screen). */
function crewMemoNow(): { crew: SkillSet; mates: SkillSet[]; breakdown: Record<SkillId, SkillBreakdown>; /** Q747 slice 2: who works and the ship's sources behind the breakdown (what a hire would add is worked out from them). */ people: CrewPerson[]; sources: SkillSource[] } {
  const keys = mateKeys(), hk = purse.hires.map(hireKey), k = `${world?.seed}|${SKILL_IDS.map((i) => playerSkills[i])}|${keys}|${hk}|${[...charStates].map(([id, c]) => `${id}${c.level}`)}|${mateSpots(playerVessel)}|${rosterPeople.length}` // (Q747: the hires' names come from the villages' rosters, set when the world loads)
  if (crewMemo?.k !== k) {
    const ms = world ? keys.map((key) => personSkills(world!.seed, key)) : [], hs = world ? purse.hires.map((h) => hireSkills(world!.seed, h, fullCastOf(world!))) : []
    const people: CrewPerson[] = [{ who: 'you', name: breakdownText('you'), skills: effectiveSkills(playerSkills) }, ...mateNames().map((name, i) => ({ who: 'mate' as const, name, skills: ms[i]! })), ...(world ? purse.hires.map((h, i) => ({ who: 'hire' as const, name: hireNameOf(h), skills: hs[i]! })) : [])]
    const all = world ? characterSources(purse.hires, charactersOf(world), charStates, mateSpots(playerVessel)) : [], breakdown = crewBreakdown(people, all), crew = SKILL_IDS.reduce((a, i) => ({ ...a, [i]: breakdown[i].value }), {} as SkillSet)
    crewMemo = { k, crew, mates: ms, breakdown, people, sources: all } // (Q747: the crew's levels ARE the breakdown's values, which test/skillView.test.ts keeps equal to crewSkills) // (Q657 S3: a hired hand works like a Mate for the crew's skills; their cut is paid by `earn` out of purse.hires, so `mates` stays the travellers')
  }
  return crewMemo
}
const crewNow = (): SkillSet => crewMemoNow().crew
/** Q747 slices 3-4: the crew's level of a skill and who gives it, for the places that mention a skill (src/content/skills.ts SKILL_MENTION_TEXT). */
const saysOf = (k: SkillId): SkillSay => skillSay(crewMemoNow().breakdown[k])
/** What the fight knows of the crew (pilot, fighter, engineer; saved with the fight). */
/** Q747 slice 3: who gives the crew's Pilot / Fighter / Engineer, for the fight's descriptions (they name the person only when the fight's own level is the crew's now). */
const fightSays = (): AimCtx['skillFrom'] => ({ pilot: saysOf('pilot'), fighter: saysOf('fighter'), engineer: saysOf('engineer') })
const fightSkills = (): Skills => { const c = crewNow(); return { pilot: c.pilot, fighter: c.fighter, engineer: c.engineer } }
/** The Trader's gross multiplier and the working Mates' cuts for every income. */
const incomeFxNow = (): { grossMul: number; cuts: number[] } => { const m = crewMemoNow(); return incomeFx(m.crew, m.mates) }
/** Extra hold units from the crew's Engineer (src/sim/hold.ts holdCap). */
const cargoExtra = (): number => engineerCargo(crewNow())
/** Q657 S2: the extra cargo on ship `to`: only the Mates that keep a spot on it count (the first `mateSpots(to)` of them, as `pruneMates` after the switch). */
function cargoExtraOn(to: TierVessel): number {
  if (!world) return 0
  const keep = pruneMates(mates, rescued, mateSpots(to)).flatMap((id) => { const st = id >= 0 ? strandedList.find((x) => x.id === id) : undefined; return st ? [personSkills(world!.seed, `v${st.home}:r${st.id}`)] : [] })
  const hired = hiresAfterSwitch(purse.hires, mateSpots(to)).keep.map((h) => hireSkills(world!.seed, h, fullCastOf(world!))) // (Q657 S3: the hires that keep a spot on it)
  return engineerCargo(crewSkills([effectiveSkills(playerSkills), ...keep, ...hired], characterSources(purse.hires, charactersOf(world), charStates, mateSpots(to)))) // (Q660: a working character adds his skill sources)
}
/** The price of a hull point at a dock with the crew's Engineer. */
const repairPointNow = (): number => repairPointPrice(TUNING.money.repairPoint, crewNow())
/** Q474: what the one shared hold holds now (src/sim/hold.ts): the travellers aboard and the loads of timber. */
const holdNow = (): HoldContents => ({ travellers: rescued.length + (builderStage(charStates) === 2 ? 1 : 0) + (operatorStage(charStates) === 2 ? 1 : 0), timber: dockProg.timber, goods: goodsCount(cargo) }) // (Q662: the Supplies take hold slots too: every pick-up, the ship switch and the book's count go through here)
/** Q474: the most loads of timber the hold takes now (aboard + room), for `loadTimber` and the log helpers. */
const timberCapNow = (): number => timberCapFor(holdNow(), playerVessel, cargoExtra())
/** How far the keel sits below the ground (m): the vessel's own (the dinghy's and the sailboat's hull entries, else the ship's). */
const sinkNow = (): number => vesselCls().sink
/** The camera pole (m) of the vessel the player sails. */
const vesselCamDistance = (): number => vesselCls().cameraDistance
/** The camera pole of the docking and train-lock cameras: the sand ships' own (Q497: stretched with the hull); the others keep the ship's TUNING.camera.distance. */
const dockPole = (): number => (isShipTier(playerVessel) ? vesselCls().cameraDistance : TUNING.camera.distance)
/** Hides (or brings back) a model object and every child (the engine draws nothing for an object without a mesh). */
const hiddenMeshes = new WeakMap<EngineObject3D, { mesh: EngineObject3D['mesh']; tile: EngineObject3D['tileInfo'] }>()
function showDeep(o: EngineObject3D, on: boolean): void {
  if (on) { const h = hiddenMeshes.get(o); if (h) { o.mesh = h.mesh; o.tileInfo = h.tile; hiddenMeshes.delete(o) } } else if ((o.mesh || o.tileInfo) && !hiddenMeshes.has(o)) { hiddenMeshes.set(o, { mesh: o.mesh, tile: o.tileInfo }); o.mesh = undefined; o.tileInfo = undefined } // (a decal is a mesh with a tile: without the mesh the engine would draw the tile as a flat quad)
  for (const c of o.children as EngineObject3D[]) showDeep(c, on)
}
/** Q374: shows the vessel the player sails. The sand ship is the model in `ship` (sails, logo); the dinghy is drawn by the fleet view (updateTraffic) and `ship` stays as the invisible object the camera follows. The sim's hull and the lanterns follow too. */
function applyVessel(quiet = false): void {
  sendHiresHome(hiresAfterSwitch(purse.hires, mateSpots(playerVessel)).letGo, !quiet) // (Q657 S3: a hire past the new vessel's spots goes home, "by spot")
  { const m = pruneMates(mateSpotsFor(mates, purse.hires), rescued, mateSpots(playerVessel)); if (m !== mates) { mates = m; saveRescueNow() } } // (Q636: a vessel with fewer working spots (a ship switch, a load whose vessel and rescue saves disagree): the Mates past them stand down)
  sim.dinghy = playerVessel === 'dinghy' || undefined
  sim.sailboat = playerVessel === 'sailboat' || undefined
  sim.tier = playerVessel === 'shipSmall' || playerVessel === 'shipLarge' ? playerVessel : undefined
  setPlayerTier(sim.tier)
  const want = isShipTier(playerVessel) ? shipSet[playerVessel] : undefined
  if (want && want.obj !== ship) { // (Q497: another ship tier: its object takes over where the old one stood, and the camera follows it)
    want.obj.pos3D = ship.pos3D.copy(); want.obj.rotation3D = ship.rotation3D.copy()
    ship = want.obj; rig = want.rig; playerLogoView = want.logo
    if (cam) cam.target = ship
  }
  for (const e of Object.values(shipSet)) showDeep(e.obj, e.obj === ship && isShipTier(playerVessel))
  if (isShipTier(playerVessel)) playerLogoView?.set(playerLogo) // (a logo changed while the ship was hidden: showDeep brought back the old tile)
  resetShipLanterns()
}
const sim: ShipState = SCENE ? sceneStart(SCENE) : savedRun ? shipFromRun(savedRun) : freshStart().ship
sim.dinghy = playerVessel === 'dinghy' || undefined
sim.sailboat = playerVessel === 'sailboat' || undefined
sim.tier = playerVessel === 'shipSmall' || playerVessel === 'shipLarge' ? playerVessel : undefined
/** A scene's wind is fixed; evaluated once per scene against its start heading. */
let sceneWindFixed: Wind | undefined = SCENE ? sceneWind(SCENE) : undefined
const windNow = (): Wind => sceneWindFixed ?? windField(SEED, sim.x, sim.z, simTime)
/** Time of day in seconds since the day clock began: free sailing runs it from TUNING.day.startTime; a test scene freezes it at its own time (default noon). Scrubbed in debug mode only (L1 + Square / Circle, or ` + `,` / `.`). */
let dayTime = SCENE ? sceneTime(SCENE) : savedRun?.dayTime ?? freshStart().dayTime
let daylight: Daylight = daylightAt(dayTime)
/** The dust level now: the debug override, else the scene's, else the weather's. */
const currentDust = (): number => dustOverride ?? (SCENE ? SCENE.dust ?? 0 : weather.dust)
/** Q438: how fast the furrows at (x, z) fade (calm = 1). */
const trailWear = (x: number, z: number): number => trailErosion(currentDust(), stormsOn ? stormStrengthAt(storms, x, z) : 0) // (the GLOBAL dust + the storm there: not counted twice)
/** Q439: the dust where the ship is: the weather's, or thicker inside a storm. The fog, tint, light, motes, wind sound and sight follow it; currentDust() stays the weather's. */
const localDust = (): number => Math.max(currentDust(), stormHere)
/** Q558 S2: the storms as the traders and the skiffs see them (src/sim/stormShelter.ts); none while the storms are off or none is alive (the ships then behave as before; the Q518 region storm of a world with a pirate line, seed 1 among them, always counts as alive). */
/** Q558 S4: is a MOVING storm at (x, z) or reaching it within TUNING.storms.shelterHorizon s? Then the people there go indoors. The perpetual region storm (Q518) does not count: the people there live in it. */
let shelterDebug = false // (the test hook `setShelter`: people shelter as if a storm were at every village)
const stormShelterAt = (x: number, z: number): boolean => {
  if (shelterDebug) return true
  if (!stormsOn || storms.list.length === 0) return false
  const own: Storms = storms.region ? { ...storms, region: undefined } : storms
  return stormEta({ strengthAt: (px, pz) => stormStrengthAt(own, px, pz), arrival: (px, pz, h) => stormArrival(own, px, pz, h) }, x, z, TUNING.storms.shelterHorizon) < Infinity
}
const stormView = (): StormView | undefined => (stormsOn && (storms.list.length || storms.region) ? { strengthAt: (x, z) => stormStrengthAt(storms, x, z), arrival: (x, z, h) => stormArrival(storms, x, z, h) } : undefined)
/** The camera pole length (m) the fog is measured from (the camera does not exist yet before the first frame). */
const camDistNow = (): number => (cam as ThirdPersonCamera3D | undefined)?.distance ?? TUNING.camera.distance
let simTime = 0
let feelT = 0 // always runs (even frozen): the rumble cooldowns and the player's crew animation
const hitState = { lastT: -1 }
const crunchState = { lastT: -1 }
/** Audio v1 (Q195, src/audio/): procedural WebAudio, created on the first user gesture (unlockAudio). thumpState / soundCrunchState are the sound's own cooldowns (the rumble's are separate). */
/** Q349 S2 (Pavel, 2026-11-27: Music engine Auto = live on a desktop, recorded on phones and tablets): "phone or tablet" is the same test as the touch widgets' device (a coarse primary pointer, or ?touch). A browser driven by a tool (navigator.webdriver: the screenshot, Almanac and test runs) counts as one too, so Auto never starts the synth there; the setting 'Live' still does. */
const MOBILE_MUSIC = FORCE_TOUCH || (navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches) || !!navigator.webdriver
const audio = createAudio(import.meta.env.BASE_URL, Object.keys(TRACKS), MOBILE_MUSIC) // the playlist, in TRACKS order (Q350 first step)
const uiSoundSt = newUiSoundState()
const uiPlay = (k: UiSound | null): void => { if (k) { const c = uiSoundFor(k, performance.now() / 1000, uiSoundSt); if (c) audio.ui(c) } } // menu clips (src/audio/uiSounds.ts): throttled, silent when Sound is off
const thumpState = { lastT: -1 }, soundCrunchState = { lastT: -1 }
let audioMixNow: AudioMix | undefined, audioMasterNow = 0, soundToasted = false
/** 1 = the ship's own sounds at full, 0 = faded out while the world is frozen (stepQuiet, Pavel 2026-11-20). `rumbleQuiet` the same for the continuous rumble, which also fades out for the whole of a fight (Pavel, 2026-11-20). */
let shipQuiet = 1, rumbleQuiet = 1, worldQuiet = 1
const unlockAudio = (): void => audio.unlock()
for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) document.addEventListener(ev, unlockAudio, { capture: true })
let lastIn = { sx: 0, brake: 0, thr: 0, pad: false }

const WB = [0, 0, 0, 0]
const ROCK = hsl(0.08, 0.25, 0.3)
/** Ground colour per vertex: each biome's own colour (dunes sand-orange, flats paler, badlands red-brown in bands by height, green olive), mixed by the biome weights, darker toward the rim. */
/** Q681 slice 4: a chunk's ground colour split so the drifting dunes re-colour cheaply: colour = A + G x dune(h, pen), where dune() is the dunes biome's own sand colour (it alone follows the height and
 *  slope that drift) and A / G gather every other biome, island, rift, forest, rock village and rim tint (each a lerp toward a fixed colour: linear, so the split is exact). `B` runs alongside A with the dune
 *  colour set to white, so G = B - A. The other biomes' colours read the height when the chunk is built (they hardly drift: only at a biome's blend edge). */
interface ColorSplit { ar: number; ag: number; ab: number; g: number }
const SPLIT: ColorSplit = { ar: 0, ag: 0, ab: 0, g: 0 }
const DUNE = new Color()
const duneColor = (h: number, pen: number): Color => DUNE.setHSLA(0.095, 0.55, 0.55 + 0.35 * (h / 12) - pen)
function groundColorSplit(x: number, z: number, h: number, pen: number, out: ColorSplit): ColorSplit {
  if (TERRAIN_DUNES()) { out.ar = out.ag = out.ab = 0; out.g = 1; return out }
  biomeWeightsAt(SEED, x, z, WB)
  let cr = 0, cg = 0, cb = 0, br = 0, bg = 0, bb = 0
  for (let k = 0; k < WB.length; k++) {
    const w = WB[k]!
    if (w < 0.001) continue
    if (k === 0) { br += w; bg += w; bb += w; continue } // (the dunes' own colour: in G)
    const col = k === 1 ? hsl(0.115, 0.38, 0.7 + 0.06 * Math.min(1, h / 3) - pen * 0.6)
      : k === 2 ? (() => { const band = Math.floor(h / 1.6); return hsl(0.025 + 0.012 * (band % 3), 0.6, 0.34 + 0.05 * (band % 2) + 0.1 * Math.min(1, h / 16) - pen) })()
      : hsl(0.22 + 0.03 * Math.min(1, h / 8), 0.42, 0.34 + 0.12 * Math.min(1, h / 8) - pen)
    cr += w * col.r; cg += w * col.g; cb += w * col.b
    br += w * col.r; bg += w * col.g; bb += w * col.b
  }
  // Islands (Q215): a green island is grassy, a wooded one forest green, a rock island bare rock, a spires island orange sand, a mesa kit green; the ground fades into them with the plateau weight.
  const isl = islandAt(SEED, x, z)
  if (isl) {
    const tint = isl.weight ** 3 // the plateau and a short fade (the ramp is about 50 m wide; the props stop at the plateau)
    const lift = Math.min(1, h / 6)
    const col = isl.kind === 'green' ? hsl(0.24, 0.45, 0.4 + 0.05 * lift - pen)
      : isl.kind === 'wooded' ? hsl(0.3, 0.5, 0.27 + 0.04 * lift - pen) // a darker forest green
      : isl.kind === 'mesa' ? hsl(0.44, 0.5, 0.5 + 0.04 * lift - pen) // the Nature Kit's bright green top (the cliffs' orange-brown comes from the models)
      : isl.kind === 'spires' ? hsl(0.085, 0.5, 0.5 + 0.05 * lift - pen) // sand with an orange tint (the spires are orange)
      : hsl(0.07, 0.12, 0.42 + 0.06 * lift - pen)
    cr += (col.r - cr) * tint; cg += (col.g - cg) * tint; cb += (col.b - cb) * tint
    br += (col.r - br) * tint; bg += (col.g - bg) * tint; bb += (col.b - bb) * tint
  }
  const rc = { r: cr, g: cg, b: cb }, rb = { r: br, g: bg, b: bb }
  riftTint(SEED, x, z, rc); riftTint(SEED, x, z, rb) // a rift (Q258): its floor and wall go near-black, its lip a little lighter
  forestTint(SEED, x, z, rc); forestTint(SEED, x, z, rb) // a forest (Q289): the floor goes leaf green
  ;({ r: cr, g: cg, b: cb } = rc)
  ;({ r: br, g: bg, b: bb } = rb)
  const ow = outcropWeight(SEED, x, z) ** 1.5 * 0.55 // a rock village (Q286): its flat base is warm terracotta sand
  if (ow > 0) { cr += (0.74 - cr) * ow; cg += (0.45 - cg) * ow; cb += (0.31 - cb) * ow; br += (0.74 - br) * ow }
  const rim = Math.min(1, rimRise(x, z) / TUNING.world.rimHeight) * 0.75
  out.ar = cr + (ROCK.r - cr) * rim; out.ag = cg + (ROCK.g - cg) * rim; out.ab = cb + (ROCK.b - cb) * rim
  out.g = br + (ROCK.r - br) * rim - out.ar
  return out
}
/** The ground colour at one point (the terrain's per-vertex colour; also the ship's dust and wake colour, Q231). */
function groundColorAt(x: number, z: number): Color {
  const h = heightAt(SEED, x, z)
  const slope = Math.abs(heightAt(SEED, x + 2, z) - h) + Math.abs(heightAt(SEED, x, z + 2) - h)
  const pen = Math.min(0.2, slope * 0.15)
  const sp = groundColorSplit(x, z, h, pen, SPLIT), d = duneColor(h, pen)
  return new Color(sp.ar + sp.g * d.r, sp.ag + sp.g * d.g, sp.ab + sp.g * d.b)
}
/** The scene's plain-dunes override is on (no biomes, no rim): the original sand colour. */
const TERRAIN_DUNES = (): boolean => SCENE?.terrain?.biome === 'dunes'

/** Q681 slice 4: what a chunk keeps to re-mesh itself as the dunes drift (src/sim/sandMesh.ts): the parts, the colour split per drawn sample (A rgb, G), the heights buffer and the sand time it shows. */
interface ChunkCache { sand: ChunkSand; a: Float32Array; g: Float32Array; h: Float64Array; t: number }
const chunkCache = new WeakMap<HeightMap, ChunkCache>()
function makeChunk(cx: number, cz: number): HeightMap {
  const x0 = cx * CHUNK, z0 = cz * CHUNK, step = CHUNK / (N - 1), t = snapSand(sandTime()) // (Q834: a shared grid of sand times, so neighbours meshed in the same step meet exactly)
  const sand = chunkSand(SEED, x0, z0, N, step), m = N + 1, h = sandHeightsInto(sand, t, new Float64Array(m * m))
  const a = new Float32Array(N * N * 3), g = new Float32Array(N * N)
  const grid: number[][] = [], colors: Color[][] = []
  for (let r = 0; r < N; r++) {
    const row: number[] = [], crow: Color[] = []
    for (let c = 0; c < N; c++) {
      const y = h[r * m + c]!, pen = slopePen(h, N, r, c), sp = groundColorSplit(x0 + c * step, z0 + r * step, y, pen, SPLIT), d = duneColor(y, pen), i = r * N + c
      a[i * 3] = sp.ar; a[i * 3 + 1] = sp.ag; a[i * 3 + 2] = sp.ab; g[i] = sp.g
      row.push(y / MAX_HEIGHT)
      crow.push(new Color(sp.ar + sp.g * d.r, sp.ag + sp.g * d.g, sp.ab + sp.g * d.b))
    }
    grid.push(row); colors.push(crow)
  }
  const hm = new GroundChunk(grid, vec2(CHUNK, CHUNK), MAX_HEIGHT, colors, vec3(x0 + CHUNK / 2, 0, z0 + CHUNK / 2), true)
  hm.castShadow = false // (Pavel 2026-11-25, jagged lines along the dunes: the ground shadowing itself drew a lee face's grazing light as the shadow map's steps, crawling once the dunes moved; the ground still RECEIVES every shadow and its slope still shades it)
  if (sand.drifts) chunkCache.set(hm, { sand, a, g, h, t })
  return hm
}
/** Q681 slice 4: the chunk's heights and colours at sand time `t`, the mesh built again (the sand trails' texture stays bound). */
function remeshChunk(hm: HeightMap, c: ChunkCache, t: number): void {
  const m = N + 1
  sandHeightsInto(c.sand, t, c.h)
  for (let r = 0; r < N; r++) {
    const hr = hm.heights[r]!, cr = hm.colors![r]!
    for (let k = 0; k < N; k++) {
      const j = r * m + k
      if (c.sand.gm[j]! <= 0 && c.sand.gm[j + 1]! <= 0 && c.sand.gm[j + m]! <= 0 && !(c.sand.sw && (c.sand.sw[j]! > 0 || c.sand.sw[j + 1]! > 0 || c.sand.sw[j + m]! > 0))) continue // (nothing here or next to it moves: height and slope as built)
      const y = c.h[j]!, i = r * N + k
      hr[k] = y / MAX_HEIGHT
      const gi = c.g[i]!
      if (gi !== 0) { const d = duneColor(y, slopePen(c.h, N, r, k)), col = cr[k]!; col.r = c.a[i * 3]! + gi * d.r; col.g = c.a[i * 3 + 1]! + gi * d.g; col.b = c.a[i * 3 + 2]! + gi * d.b }
    }
  }
  hm.rebuild()
  c.t = t
}
/** Q681 slice 4: re-meshes the drifting chunks that lag the sand time by `TUNING.sand.remeshStep` m of drift or more: the most behind (weighed by nearness) first, `remeshPerFrame` per frame
 *  (`remeshPerFrameScrub` while the debug scrub runs); after a jump (sleep, catch-up, a load: one lags `remeshJump` steps) every one at once. Returns how many were rebuilt. */
/** Totals since the page loaded (the `sand` hook): chunks re-meshed, their time (ms) and the most in one frame. */
const remeshStats = { chunks: 0, ms: 0, most: 0 }
function remeshDunes(scrubbing: boolean): number {
  const S = TUNING.sand, t = snapSand(sandTime()), now = sandDriftAt(t), vc = viewCentre(), px = vc.x, pz = vc.z // (Q818 S2: the chunks nearest the render centre re-mesh first)
  const due: { hm: HeightMap; c: ChunkCache; w: number }[] = []
  let jump = false
  for (const hm of chunks.values()) {
    const c = chunkCache.get(hm)
    if (!c) continue
    const lag = Math.abs(now - sandDriftAt(c.t))
    if (lag < S.remeshStep * 0.5) continue // (both times are on the shared grid: a whole step or none; the half is for rounding)
    if (lag >= (S.remeshJump - 0.5) * S.remeshStep && !scrubbing) jump = true // (while the debug scrub runs, its budget only: it would jump every frame; the release catches up at once)
    due.push({ hm, c, w: lag / (1 + Math.hypot(hm.pos3D.x - px, hm.pos3D.z - pz) / CHUNK) })
  }
  if (!due.length) return 0
  const n = jump ? due.length : Math.min(due.length, scrubbing ? S.remeshPerFrameScrub : S.remeshPerFrame)
  if (n < due.length) due.sort((p, q) => q.w - p.w)
  const t0 = performance.now()
  for (let k = 0; k < n; k++) remeshChunk(due[k]!.hm, due[k]!.c, t)
  remeshStats.chunks += n; remeshStats.ms += performance.now() - t0; remeshStats.most = Math.max(remeshStats.most, n)
  return n
}

function updateChunks(): void {
  // Q818 (Pavel 2026-11-30: "rendering isn't tied to the player vessel, but rather to the camera"): chunks round the ship (all at once) and round a far view anchor (a few a frame, no hitch).
  const plan = planChunks(chunks, anchorsNow(), VIEW, CHUNK, TUNING.world.size)
  let far = 0
  for (const m of plan.make) {
    if (!m.solid && far++ >= TUNING.viewFocus.chunksPerFrame) break
    const hm = makeChunk(m.cx, m.cz); chunks.set(m.key, hm); trailView?.attach(m.cx, m.cz, hm)
  }
  for (const key of focusState.far ? plan.drop.slice(0, TUNING.viewFocus.releaseChunks) : plan.drop) { // (the release budget only while a far anchor exists or lingers: with none, a jump releases at once, as before)
    const [x, z] = key.split(',').map(Number) as [number, number]
    trailView?.detach(x, z)
    chunks.get(key)!.destroy()
    chunks.delete(key)
  }
}

/** Q413 / Q414 (Pavel 2026-11-17/18): the message log (src/sim/messages.ts): every short message gets its own line (no message hides another), kept long enough to be read. */
let msgs: MessageLog = newMessageLog()
/** Shows a message: it stays at least `seconds`, and longer when its reading time (from its length) is longer. */
/** Q824: is a cinematic (or a battle show / outcome scene) running? Notices wait in `noticeHold` until it is over (src/sim/messages.ts); the Almanac notice, the quiet-moment toasts and the dock hail already check anyCine themselves. */
const noticeHeld = (): boolean => anyCine() || !!fight?.show || !!outScene
let noticeHold = newNoticeHold()
function notify(text: string, seconds = 0, tag?: string): void { if (noticeHeld()) { noticeHold = holdNotice(noticeHold, text, seconds, tag); return } msgs = pushMessage(msgs, text, seconds, tag) } // (Q824: a notice never shows over a cinematic and is never dropped: it waits, then shows in order, one by one; Q772 S5 / Q773 used to drop them)
/** The spyglass clears the toasts like a fight panel does, but an Almanac notice still on screen goes back in the queue (its pending list was already emptied): it shows again after, so the Logbook shortcut it carries is not lost. */
function clearMessagesKeepNotice(): void {
  if (almanacNotice && noticeShowing(msgs, almanacNotice.msg)) { almanacPending = [...almanacPending, almanacNotice.id]; almanacNotice = undefined }
  clearMessages()
}
/** No old message over what comes next (the fight panel, an outcome scene). */
function clearMessages(): void { msgs = { ...msgs, list: [] } }
let portraitToasted = false
/** Pause and world-map state (pure, src/sim/mapView.ts): the map implies pause. */
const pause = newPauseState()
let mapView: MapView = { cx: 0, cz: 0, zoom: 1 }
/** Makes `w` the waypoint; saved per seed in free sailing when `save` (scenes keep theirs in memory). */
function setWaypointNow(w: Waypoint | null, save = true): void {
  waypoint = w
  highlightList = buildHighlights({ waypoint, raceMark: raceMarkNow() })
  if (save && persistent && world) saveWaypoint(world.seed, w)
}
/** Q655: the map's hold on a village with a dock (src/sim/fastTravel.ts MapHold; undefined = none), and whether the touch finger / WP button was already down last frame (a hold begins when it goes down). */
let mapHold: MapHold | undefined, mapFingerPrev = false, mapWpPrev = false
const openMap = (zoom?: number): void => {
  if (pause.map) return
  mapHold = undefined; mapFingerPrev = mapWpPrev = false
  toggleMap(pause)
  stopRumble()
  saveMap()
  legendPart = 0 // (the legend opens on its first part)
  mapView = openView(sim.x, sim.z, mapLayoutNow().map.w, mapLayoutNow().map.h, zoom)
  mapCursor = cursorOnShip(sim.x, sim.z)
}
const closeMap = (): void => { if (pause.map) toggleMap(pause) }

/** Q313: the open screen survives a page reload (sessionStorage, src/sim/uiRestore.ts). Only the pause menu and the map, only in free sailing. `uiLast` / `uiLastView` = what was last written (or what a clear saw); a map's view is rewritten at most once a second. */
let uiRestored = false, uiLast = '', uiLastView = '', uiLastT = 0
let autoPaused = false, autoPausedSel = 0 // Q313b: the tab was hidden while playing, so the game paused itself: that is not the user's pause and is not saved as one
const uiNow = (): UiState | undefined => {
  if (SCENE || !world) return undefined
  if (pause.map) return { screen: 'map', seed: world.seed, sel: 0, pausedBefore: pause.pausedBeforeMap, cx: mapView.cx, cz: mapView.cz, zoom: mapView.zoom, kx: mapCursor.x, kz: mapCursor.z }
  return pause.paused && userPaused(pause.paused, autoPaused) ? { screen: 'pause', seed: world.seed, sel: menu.sel, tab: menu.tab, pausedBefore: false } : undefined
}
const uiKey = (s: UiState | undefined): string => (s ? `${s.screen}:${s.tab ?? 0}:${s.sel}:${s.pausedBefore}` : '')
const uiView = (s: UiState | undefined): string => (s?.screen === 'map' ? JSON.stringify([s.cx, s.cz, s.zoom, s.kx, s.kz]) : '')
function uiSync(): void {
  if (!uiRestored || SCENE || UTOPIA || leavingCopy) return // (Q378: Utopia shares the real world's seed: its screens are never recorded)
  if (autoPaused && (!pause.paused || pause.map || menu.sel !== autoPausedSel || menu.tab !== 0)) autoPaused = false // resumed, or the user is using the menu: it is theirs now
  const s = uiNow(), now = performance.now(), key = uiKey(s), view = uiView(s)
  if (key === uiLast && !(view !== uiLastView && now - uiLastT > 1000)) return
  uiLast = key; uiLastView = view; uiLastT = now
  saveUi(s)
  if (s) saveRunNow() // the camera as it is when a menu or the map opens
}
/** A scene or a new world: forget the saved screen (and do not write it back for the state that is open right now). */
function uiForget(): void { saveUi(undefined); const s = uiNow(); uiLast = uiKey(s); uiLastView = uiView(s) }
/** Once, at the first update (the world and the ship exist): opens the pause menu or the map the page was reloaded in. */
function uiRestore(): void {
  if (uiRestored) return
  uiRestored = true
  if (SCENE || !world || titleUp) return // (the main menu is up: a stale record from this tab must not open a screen under it)
  const s = loadUi(world.seed, 99)
  if (!s) return
  menuListPrev = menuItems(touchWidgets(), reportAvail(), 0, soundRows(settings), DEBUG_OK, updateReady(), travelPlacesNow().length > 0)
  if (s.screen === 'pause') { menu.tab = s.tab ?? 0; menu.sel = Math.min(s.sel, menuItems(touchWidgets(), reportAvail(), menu.tab, soundRows(settings), DEBUG_OK, updateReady(), travelPlacesNow().length > 0).length - 1); menuTabPrev = menu.tab; menuListPrev = menuItems(touchWidgets(), reportAvail(), menu.tab, soundRows(settings), DEBUG_OK, updateReady(), travelPlacesNow().length > 0); pause.paused = true; stopRumble() } else {
    pause.paused = s.pausedBefore
    openMap()
    if (s.zoom !== undefined) mapView.zoom = s.zoom
    if (s.cx !== undefined) mapView.cx = s.cx
    if (s.cz !== undefined) mapView.cz = s.cz
    clampView(mapView, mapLayoutNow().map.w, mapLayoutNow().map.h)
    if (s.kx !== undefined && s.kz !== undefined) mapCursor = clampCursor({ x: s.kx, z: s.kz })
  }
}

/** Switches to a test scene (or back to free sailing with undefined) without reloading the page. */
let fovNow: number | undefined // the smoothed field of view (deg); undefined = take the next target at once (scene change, camera snap)
const occlusion = newOcclusion() // share of the camera pole left after the occlusion pull-in (src/sim/cameraOcclusion.ts); reset with the lift
let shotAim: { x: number; y: number; z: number } | undefined // dev only (__spike.clearView): the orbit camera looks here instead of at the ship, so an off-line target fits the frame; cleared by the next camera reset
let lift = 0 // camera ground-clearance lift (see placeCamera in gameInit); reset on every snap
function loadScene(next: Scene | undefined): void {
  closeQuests() // (Q346: a new world never reopens an old Quests menu, e.g. New game while it was open)
  endBattle() // (Q376: every way into another world ends the fight and lets the time run again)
  if (buildScene() || vig || tour || sight || endingRun || openingRun) cam.target = ship
  sight = undefined; sightWant = undefined // (Q536; Q768: a storm-lift scene cut short leaves nothing: the next world decides its region from the lit towers)
  resetLookNow() // (Q630)
  shipSmooth.clear() // (Q819)
  noticeHold = newNoticeHold() // (Q824: nothing held from another world)
  tallWarm = undefined; endingRun = undefined; endingWant = undefined; streamFocus = undefined; resetViewFocus() // (Q772 S5: a new world never carries on an old ending: it is decided again when its base is built; Q818: nor a far view anchor of the old one)
  tour = undefined; tourWant = undefined; tourCam = undefined; introBars = 0; freeze.scene = false // (Q375: no old village's tour in a new world; Q620: nor its frozen time)
  dockBuild = undefined // (Q347: nor carries on an old build scene)
  repairScene = undefined; repairLh = undefined; repairCam = undefined; repairOfferNow = undefined // (Q769: nor an old rebuild scene)
  lampScene = undefined; lampLh = undefined; lampCam = undefined // (Q770: nor an old lighting scene)
  vig = undefined; vigCam = undefined
  fireworks = newFireworks()
  SCENE = next
  setTerrainOverride(next?.terrain)
  sceneWindFixed = next ? sceneWind(next) : undefined
  SEED = next ? next.seed : BASE_SEED
  setVillage(next, false) // pads first: a scene's start may probe the ground
  const wasVessel = playerVessel
  playerVessel = vesselFor(next, hasSavedWorld(BASE_SEED, TUNING.world.size / 2)) // (a scene sails the ship; free sailing the sailboat)
  playerFleet = fleetFor(next)
  saveVesselNow()
  const fresh = next ? undefined : freshStart(), savedUsable = next ? undefined : usableRun(BASE_SEED, loadRun(BASE_SEED, TUNING.world.size / 2))
  const resume = fresh ? freeSailingStart(savedUsable, fresh.ship, fresh.dayTime) : undefined // back to free sailing: the run the visit saved (a reset clears it first), unless it lies in a rift; else the new game's start
  Object.assign(sim, next ? sceneStart(next) : resume!.ship)
  playerHull = next || !persistent ? hullMax(playerVessel) : clampHull(savedUsable?.hull, playerVessel) // (Q376 slice 2)
  pendingFight = !next && persistent && world ? loadFight(world.seed, TUNING.world.size / 2) : undefined
  applyVessel(true) // (a scene switch / load: silently)
  lift = 0
  shotAim = undefined
  occlusion.occl = 1
  fovNow = undefined
  resetShipLanterns()
  shipFx?.reset() // no dust or ribbon from the old world
  updateVillageSets() // the models are built once, at the new start
  updatePropSets(Infinity)
  refreshLogView() // (Q473: the logs of the world just left must not stay drawn; a scene or a reset starts with its own list)
  buildBaseNow() // (Q772: setVillage(next, false) destroyed the base view; rebuilt here like the village sets)
  enterSceneDock()
  simTime = 0
  campFadeAt.clear() // (its times are on simTime)
  closeRetake(); if (glass.on || glassFly) { freeze.battle = false; lookPose = undefined; fovNow = undefined } const wasGlass = glass.on || !!glassFly; glassFly = undefined; glass = newGlass(); if (wasGlass) hideOwnBoat(false); /* (cleared first: hideOwnBoat keeps the flames out while a glass or flight is on) */ glassPick = undefined; glassLines = [] // (Q677)
  freeze.frozen = false; freeze.village = false; villageExtra = 0; photoFlash = -1
  dayTime = next ? sceneTime(next) : resume!.dayTime
  setSandTime(next ? 0 : savedUsable?.sand ?? 0) // (Q681: a scene's dunes as made; free sailing as the run left them, a new game's as made)
  daylight = applyDaylight(dayTime, true, localDust(), camDistNow())
  hitState.lastT = -1
  crunchState.lastT = -1
  thumpState.lastT = -1
  soundCrunchState.lastT = -1
  for (const hm of chunks.values()) hm.destroy()
  chunks.clear()
  updateChunks()
  // The camera snaps to the ship object, which is otherwise only moved in gameUpdate: put it at the new start first.
  ship.pos3D = vec3(sim.x, heightAt(SEED, sim.x, sim.z) - sinkNow(), sim.z)
  ship.rotation3D = vec3(0, sim.heading + Math.PI, 0)
  cam.yaw = sim.heading
  if (playerVessel !== wasVessel || (!next && !savedUsable)) cam.distance = vesselCamDistance() // (a new vessel or a new game: its own camera pole)
  cam.snap()
  const url = new URLSearchParams(location.search)
  if (next) url.set('scene', next.name)
  else url.delete('scene')
  history.replaceState(null, '', `${location.pathname}${url.size ? `?${url}` : ''}`)
  closeMap()
  uiForget()
  notify(next ? `Scene: ${next.name}` : 'Free sailing', 2.5)
}

/** The pause menu's Scene row (or [ and ] in debug mode) steps through free sailing and the short MENU_SCENES list (Pavel, 2026-11-20); any other scene loads by `?scene=`. From a scene not in the list, the step starts at free sailing. */
function stepScene(dir: number): void {
  const cycle: (Scene | undefined)[] = [undefined, ...MENU_SCENES]
  const i = Math.max(0, cycle.indexOf(SCENE)) // (a scene outside the list counts as free sailing)
  loadScene(cycle[(i + dir + cycle.length) % cycle.length])
}

async function gameInit(): Promise<void> {
  setGamepadDirectionEmulateStick(false) // the D-pad zooms; it must not replace the left stick
  setTouchInputEnable(false) // LittleJS would turn touches into mouse input and pinch into the wheel: src/input/touch.ts does the touch controls
  tiltDom = installTilt(tilt, () => TUNING.touch.tiltMinPlane)
  if (settings.tiltSteering && !tiltDom.needsGesture()) void enableTilt() // saved as on: listen from the start; iOS asks only inside a tap (onGesture below), not on every load
  if (!FORCE_TOUCH) { // the first real tap asks for fullscreen and a landscape lock (each may be refused: Firefox Android allows both, iOS Safari neither)
    let asked = false
    window.addEventListener('pointerup', (e) => { if (!asked && e.pointerType === 'touch') { asked = true; goFullscreen() } })
  }
  touchDom = installTouchDom({ state: touch, forced: FORCE_TOUCH, onTouch: () => touchDown(devices), onLost: () => stopRumble(), onGesture: (x, y) => { tiltGesture(x, y); sourceGesture(x, y) } })
  installProbeStart() // frame start mark: must come before the 3D pass plugin (src/render/perfProbe.ts)
  new Render3DPlugin()
  daylight = applyDaylight(dayTime, true, localDust(), camDistNow()) // sky, fog, sun / moon and ambient for the time of day (src/render/sky.ts)
  /** Q734: the sun, moon and stars drawn AT ONCE (not queued: a queued draw is replayed after the wall and, additive on the 120 m sky sphere with the wall writing no depth, would glow through it), then the storm wall over them. */
  const drawSkyThenWall = (): void => {
    const q = render3D.transparentQueue
    render3D.transparentQueue = undefined
    try { drawSky(); render3D.flush() } finally { render3D.transparentQueue = q }
    drawStormWall()
    drawLightning() // Q558 S5: the Fury's rings and bolts (additive, depth tested, over the wall)
  }
  render3D.onRenderTransparent = () => { drawCannonZonesNow(); drawSkyThenWall(); drawDustMotes(); drawRiftFog(SEED, simTime, daylight); drawFireworks(fireworks, daylight.night); drawHighlights(); drawLighthouses(); drawLanterns(simTime); drawTrainGlows(); if (!glass.on && !glassFly) drawShipLanterns(playerVessel === 'dinghy' ? TUNING.dinghy.lantern.glow : playerVessel === 'sailboat' ? TUNING.sailboat.lantern.glow : 1); vesselLights?.draw(simTime); battleView?.draw(); if (showControlsDebug && !claudeShotWanted()) drawCollisionCircles(SEED, colliders, sim, traffic.ships) }
  render3D.shadows = true
  render3D.shadowRange = TUNING.render.shadowRange
  render3D.shadowBias = TUNING.render.shadowBias
  render3D.shadowSoftness = TUNING.render.shadowSoftness
  applyRenderCaps() // shadows, map size and range, canvas pixel ratio under the quality caps (at level 0 exactly TUNING's values)
  setupPostFx() // ambient occlusion + the bloom (one post pass)
  installProbeEnd(perfFrame) // frame end mark: after the post pass plugin
  installCentreDepth() // (Q815: the glass's focus reads the depth under the crosshair at the end of each frame while it is open)
  installPhotoCapture() // (Q660 S1c: the end-of-frame picture of the 3D canvas for a photo; made before the dev picture taker, which stays last)
  if (DEBUG_OK) installClaudeShot({ // Q609 (local runs): the end-of-frame picture taker, made last so it sees the post pass and the HUD
    game: () => ({ seed: SEED, scene: SCENE?.name, vessel: playerVessel, ship: { x: sim.x, z: sim.z, heading: sim.heading, speed: speedOf(sim) }, dayTime, mode: claudeMode,
      screens: { title: titleUp, paused: pause.paused, map: pause.map, logbook: questsOpen, fight: !!fight, show: !!fight?.show, aim: !!fight?.aim, menu: anyMenu(), talk: talkUp(), dock: dock.phase, train: trainDock.phase, pauseTab: pause.paused ? MENU_TABS[menu.tab] ?? '' : '', bookTab: questsOpen ? curBookTab() ?? '' : '' }, debug: debugLines() }),
    say: (t) => notify(t, 3),
  })

  const base = import.meta.env.BASE_URL
  loadingStep('ship')
  const shipModels = { shipSmall: await loadShipModel(base, TUNING.tiers.shipSmall.model), ship: await loadShipModel(base, TUNING.tiers.ship.model), shipLarge: await loadShipModel(base, TUNING.tiers.shipLarge.model) } // (Q497: one object per tier, only the vessel the player sails is shown)
  const pirateModels = new Map(await Promise.all((['pirateMedium', 'pirateSmall', 'pirateLarge'] as const).map(async (k) => [HULLS[k].model, await loadShipModel(base, HULLS[k].model)] as const))) // (Q376: untouched, so the pirate's sails and flags are separate nodes)
  loadingStep('models')
  catalog = await loadCatalog(base, [...new Set([...buildWorld(BASE_SEED).villages.flatMap((v) => v.village.placements.map((p) => p.model)), ...PACK_PROP_MODELS, ...PROP_MODELS, ...DRESSING_MODELS, ...DOCK_MODELS, 'nature-path_woodCorner', 'nature-path_woodEnd', ...FLEET_MODELS, 'cannon', 'cannon-ball', 'ship-wreck', 'chest', 'crate', 'arena/trophy', ...BASE_MODELS, ...ANIMAL_MODELS, ...TRAIN_MODELS])], (n, of) => loadingPart(n / of))
  loadingStep('world'); await loadingYield()
  vesselLights = buildVesselLights()
  shipGuns = buildShipGuns(catalog)
  raceGates = buildRaceGates(catalog)
  wreckView = buildWreckView(catalog)
  edithView = buildEdithView(catalog)
  trophyView = buildTrophyView(catalog)
  findView = buildFindView(catalog)
  damageTex = makeDamageTextures()
  battleView = buildBattleView({ catalog, shipModels: pirateModels, groundAt: (x, z) => heightAt(SEED, x, z), damage: damageTex })
  void loadAnimalModels(base).then((models) => { animalModels = models; ensureAnimalViews() }) // in the background, like the characters
  void loadCharacterModels(base).then((models) => { if (!charactersBanned) characterView = buildCharacterView(models) }) // in the background: the crews appear when the models are in
  setVillage(SCENE) // builds the first village's prop sets now that the models are there
  if (!SCENE && persistent && world) { playerHull = clampHull(savedRun?.hull, playerVessel); pendingFight = loadFight(world.seed, TUNING.world.size / 2); const marked = loadLossPending(world.seed); pendingLoss = lossReplays(marked, !!SCENE, !!pendingFight); if (marked && !pendingLoss) clearLossPending(world.seed) } // (Q376 slice 2: the hull and a fight in progress come back with the run)
  enterSceneDock()
  palmDebris(sim.x, heightAt(SEED, sim.x, sim.z), sim.z, true) // warm-up: the first real burst must not pay the first-use cost (class set-up, shader) mid-game
  const shipObjs = { shipSmall: shipModels.shipSmall.createObject(vec3(0, heightAt(SEED, 0, 0) - TUNING.ship.sink, 0)), ship: shipModels.ship.createObject(vec3(0, heightAt(SEED, 0, 0) - TUNING.ship.sink, 0)), shipLarge: shipModels.shipLarge.createObject(vec3(0, heightAt(SEED, 0, 0) - TUNING.ship.sink, 0)) }
  ship = (isShipTier(playerVessel) ? shipObjs[playerVessel] : shipObjs.ship) as unknown as EngineObject3D // (the one the camera follows: when the player sails the dinghy or the sailboat it is the invisible medium ship)
  loadingStep('logos'); await loadingYield()
  logoAtlas = await loadLogoAtlas(base)
  for (const k of ['shipSmall', 'ship', 'shipLarge'] as const) shipSet[k] = { obj: shipObjs[k] as unknown as EngineObject3D, rig: makeShipRig(shipObjs[k], TUNING.tiers[k].model), logo: attachPlayerLogo(shipObjs[k], logoAtlas, playerLogo, TUNING.tiers[k].model), marks: attachDamageMarks(shipObjs[k], TUNING.tiers[k].model, SEED, 'you', damageTex!) }
  rig = shipSet[isShipTier(playerVessel) ? playerVessel : 'ship']!.rig
  playerLogoView = shipSet[isShipTier(playerVessel) ? playerVessel : 'ship']!.logo
  applyVessel(true) // (Q374: the dinghy hides the ship's model; a load says nothing of hires let go)
  shipFx = makeShipFx({ groundAt: (x, z) => heightAt(SEED, x, z), colorAt: groundColorAt })
  trailView = makeSandTrailsView(trails)
  ship.pos3D = vec3(sim.x, heightAt(SEED, sim.x, sim.z) - sinkNow(), sim.z)
  ship.rotation3D = vec3(0, sim.heading + Math.PI, 0)
  cam = new ThirdPersonCamera3D(ship, TUNING.camera.distance, 0.4)
  cam.pitchRange = vec2(TUNING.camera.pitchMin, TUNING.camera.pitchMax)
  // Keep the camera above the ground under it: a dune crest between it and the ship would otherwise bury it.
  const place = cam.placeCamera.bind(cam)
  // The engine's own wall check would pull the pole in at every dune crest and ease it back out (the camera "flips in and out" when crossing rows):
  // off. The ground is handled here instead: the camera is lifted above it, and the lift is released slowly so it never snaps back.
  cam.collideWalls = false
  cam.placeCamera = () => {
    const fovUsed = fovShownNow ?? fovNow ?? TUNING.spyglass.fovBase
    if (lookPose && !titleUp) { // Q630: look-around: the eye and the point it looks at (the orbit camera's state is untouched)
      const e = lookPose.eye, a = lookPose.at
      const q = glassFly ? blendPose(glassFly.from, { x: e.x, y: e.y, z: e.z, ax: a.x, ay: a.y, az: a.z, fov: fovUsed }, flyK(glassFly)) : { x: e.x, y: e.y, z: e.z, ax: a.x, ay: a.y, az: a.z, fov: fovUsed } // (the spyglass's flight up to the masthead, or down into the look-around view while riding: from where the camera was)
      const p = vec3(q.x, q.y, q.z)
      render3D.camera.pos = p
      render3D.camera.lookAt(vec3(q.ax, q.ay, q.az))
      cam.pos3D = p.copy()
      camPoseNow = q
      return
    }
    place()
    const p = render3D.camera.pos
    // Giant rocks between the ship and the camera: pull the camera in to just before them (fast), release slowly; the lift below then keeps it above the ground.
    if (!endingRun && !openingRun && occludeCamera(colliders, occlusion, cam.pivot, p)) render3D.camera.lookAt(cam.pivot) // the pull-in changes the angle: keep looking at the ship (Q772 S5: not in the ending: the pivot is the base's middle, inside its own circles, and the flight is high over the rocks)
    const need = Math.max(0, heightAt(SEED, p.x, p.z) + TUNING.camera.groundClearance - p.y)
    lift = need >= lift ? need : lift + (need - lift) * (1 - Math.exp(-1 / 60 / TUNING.camera.liftRelease)) // up at once (never inside the ground), down slowly
    if (lift > 0.001) {
      p.y += lift
      render3D.camera.lookAt(cam.pivot) // lifted: keep looking at the ship instead of staying level
      cam.pos3D = p.copy()
    }
    const cp = render3D.camera.pos, pv = cam.pivot
    const orbit: FlyPose = { x: cp.x, y: cp.y, z: cp.z, ax: pv.x, ay: pv.y, az: pv.z, fov: fovUsed }
    if (glassFly?.dir === 'out') { // the spyglass's flight down (Pavel 2026-11-25): from the masthead to the orbit camera, which keeps its own state underneath
      const q = blendPose(glassFly.from, orbit, flyK(glassFly))
      render3D.camera.pos = vec3(q.x, q.y, q.z)
      render3D.camera.lookAt(vec3(q.ax, q.ay, q.az))
      camPoseNow = q
    } else camPoseNow = orbit
    if (shotAim) { render3D.camera.lookAt(vec3(shotAim.x, shotAim.y, shotAim.z)); camPoseNow = { ...camPoseNow, ax: shotAim.x, ay: shotAim.y, az: shotAim.z } }
  }
  cam.swingDelay = TUNING.camera.swingDelay
  cam.swingSmoothing = TUNING.camera.swingSmoothing
  cam.manualControl = false // we turn it ourselves so vertical look can be inverted (TUNING.camera.invertY)
  { // Q313b: a reload puts the orbit camera back where it was (the run save, free sailing only; clamped, no swoop)
    const c = savedRun ? cameraFromSave(savedRun.camera, sim.heading, TUNING.camera) : undefined
    if (c) { cam.yaw = c.yaw; cam.pitch = c.pitch; cam.distance = c.distance; cam.snap() } else { if (!isShipTier(playerVessel)) cam.yaw = sim.heading; cam.distance = vesselCamDistance(); cam.snap() } // (the dinghy's and the sailboat's own pole, behind the boat: the village's lights are ahead)
  }
  loadingStep('terrain'); await loadingYield()
  updateChunks()
  const rebuildWorld = (): void => {
    if (!SCENE && persistent) pendingRide = rideNowSave() // (Q597: a rebuild of the same free-sailing world (the start's second build, a tuning change) puts the boat back in its train: enterSceneDock)
    setVillage(SCENE) // the villages' height follows TUNING.village.baseHeight, and the world (biomes, villages, rim) follows the tuning values
    enterSceneDock() // (a rebuild aborts the dock flow: a scene that starts docked puts it back)
    trailView?.reset() // the furrows' textures go back before their height maps are destroyed (setVillage above sets the furrows again: the saved ones in free sailing, else clean)
    for (const hm of chunks.values()) hm.destroy()
    chunks.clear()
    updateChunks()
  }
  registerTweakables([{ name: 'none (free sailing)', go: () => loadScene(undefined) }, ...SCENES.map((sc) => ({ name: sc.name, go: () => loadScene(sc) }))], rebuildWorld)
  loadingStep('settle'); await loadingYield()
  closeMap()
  applySettings() // after the tuning panel's saved values: the pause menu's settings win (invert look, rumble, controls panel)
  loadingMark('settings')
  rebuildWorld() // saved panel values (terrain, village pad) were applied at registration: rebuild so the world matches them
  loadingMark('rebuilt')
  const burnMs = Number(PARAMS.get('burn')) // ?burn=N: busy-wait N ms a frame (slow frames on demand, for testing the quality monitor); after the panel's saved values so the URL wins
  if (burnMs > 0) TUNING.perf.burnMs = Math.min(40, burnMs)
  ;(window as unknown as { __spike: unknown }).__spike = {
    chunks: () => chunks.size,
    /** Q818, for tests and screenshots: the far view anchor and what is wanted of it, the counts alive (terrain chunks, prop tiles and how many hold colliders, villages) and what is still to build. */
    viewFocus: () => { const pl = planChunks(chunks, anchorsNow(), VIEW, CHUNK, TUNING.world.size); const vc = viewCentre(); return { off: VIEWFOCUS_OFF, centre: [Math.round(vc.x), Math.round(vc.z)], far: focusState.far ? [Math.round(focusState.far.x), Math.round(focusState.far.z)] : null, idle: +focusState.idle.toFixed(2), chunks: chunks.size, tiles: propStream?.tiles.size ?? 0, solidTiles: propStream ? [...propStream.tiles.values()].filter((t) => t.solid).length : 0, villages: aliveVillages.size, pending: pl.make.length, behind: pl.drop.length } },
    /** Q373, for tests and screenshots: the main menu's state (up, rows, selection, pending confirm) and the player kind it was built for. */
    title: () => ({ up: titleUp, rows: titleRowsNow(), ride: titleRideNow(), riding: trainRiding(trainDock) ? trainDock.train : undefined, sel: title.focus, confirming: title.armed === 'new', returning: returningPlayer, storyDone: STORY_DONE, yaw: cam?.yaw }),
    /** Q372: when each loading step started (ms after the page script ran) and when the game loop began. */
    loadMarks: () => loadingMarks(),
    /** For tests and screenshot tools (jump watch): the log of teleports seen (id, from, to, dist, inView) and the counts. */
    jumps: () => ({ log: [...jumpWatch.log()], ...jumpWatch.counts() }),
    /** For checks (Q294 / Q615): send the performance report to Claude (local runs) / set the monitor's level and mode (as the Quality row does). */
    sendReport,
    setQualityLevel: (n: number) => { if (perf) { perf.level = n; applyQualityCaps() } },
    setQuality: (m: QualityMode) => setSettings({ ...settings, quality: m }),
    perfLevel: () => perf?.level,
    quality: () => ({ mode: perf?.mode, level: perf?.level, setting: settings.quality }),
    /** For checks: the sand trails (chunks holding furrows, the furrow strength at a point) and a forward time scrub of `s` play seconds. */
    trails: () => ({ chunks: trails.chunks.size, at: (x: number, z: number) => trailAt(trails, x, z) }),
    scrubTrails: (s: number) => advanceTrails(trails, s),
    /** For screenshots (tools/screenshots.mjs `beds`): the home village's beds (house index, position). */
    setShelter: (on: boolean) => { shelterDebug = on },
    beds: () => world ? { beds: world.villages[0]!.village.beds.map((b) => ({ house: b.house, x: b.x, y: b.y, z: b.z })), lying: (agents.villages[0]?.agents ?? []).filter((q) => q.goal === 'sleep' && q.from === q.to).length } : undefined,
    /** For screenshots (tools/screenshots.mjs `garden`): the home village's garden (world positions of cells and the gate), its growth state and what the agents there are doing; `gardenSet` sets the growth of every cell (a debug hook). */
    garden: () => { const g = world?.villages[0]?.village.garden, gs = agents.villages[0]?.garden; return g ? { x: g.x, y: g.y, z: g.z, gate: g.gate, cells: g.cells.map((c) => ({ x: c.x, z: c.z, crop: c.crop })), growth: gs?.growth, tended: gs?.tended, goods: gs?.goods, shipped: gs?.shipped, goals: (agents.villages[0]?.agents ?? []).map((q) => `${q.goal}${q.carry ? '+' + q.carry : ''}`), people: (agents.villages[0]?.agents ?? []).map((q, i) => { const w = agentPose(q, agentPeople[0]![i]!, world!.villages[0]!.village, ghostClock(), 0); return { goal: q.goal, carry: q.carry, clip: w.clip.name, x: w.x, y: w.y, z: w.z } }) } : undefined },
    gardenSet: (growth: number[]) => { const gs = agents.villages[0]?.garden; if (gs) growth.forEach((x, i) => { gs.growth[i] = x }) },
    villages: () => ({ alive: [...villageSets.keys()], found: discovery.found }),
    /** Q375, for screenshots: start the first-arrival tour of village `vi` now; `tour()` reports it (village, seconds in, length). */
    arrivalTour: (vi: number) => startTour(vi),
    /** Q536, for screenshots: start the first-sighting scene of the pirate `id` / the train `id` now (not marked as seen); `sight()` reports it. */
    sightScene: (kind: SightKind, id: number) => startSight(kind, id, false),
    sight: () => (sight ? { kind: sight.kind, id: sight.id, t: sight.show.t, length: sight.show.length, phase: introPhase(sight.show), head: sight.title.head, name: sight.title.name } : undefined),
    story: () => ({ ...storyFlags, want: sightWant }),
    /** Q640, for tests and screenshots: marks trains as seen (their ids; [] clears the record) so the main menu offers Ride a train, and the main menu's row chosen as a Cross press would (the Ride row rides the train its arrows show; `train` first sets that choice). */
    markTrainsSeen: (ids: number[]) => { storyFlags = { ...storyFlags, trains: ids.length ? ids : undefined }; if (!ids.length) delete storyFlags.trains },
    titleChoose: (id: TitleRowId, train?: number, place?: number) => { if (!titleUp) return false; if (train !== undefined) rideChoice = train; if (place !== undefined) resumeChoice = place; chooseTitleRow(id); return true },
    /** Q651, for screenshots and checks: the Resume row's place now and the villages it offers. */
    titleResume: () => ({ ...titleResumeNow(), places: titleResumePlaces() }),
    setResumeChoice: (vi?: number) => { resumeChoice = vi },
    /** Q655, for tests and screenshots: fast travel's places now, the pause row's choice, why it is blocked, the village docked at, and the map's hold (its village and share); `fastTravel(vi)` does it. */
    travel: () => { const w = travelWorldNow(); return { places: travelPlacesNow(), choice: travelNow()?.vi, here: w.here, blocked: w.blocked, hold: mapHold ? { vi: mapHold.vi, src: mapHold.src, share: mapHold.t / TUNING.holdList.hold } : undefined, ui: { paused: pause.paused, map: pause.map, book: questsOpen } } },
    fastTravel: (vi: number) => fastTravel(vi),
    /** Q655, for screenshots: where village `vi` is on the screen while the map is open (canvas px), and open the Logbook on tab `i`. */
    mapScreen: (vi: number) => { const v = world?.villages[vi], lay = mapLayoutNow(); if (!v) return undefined; const [x, y] = worldToMap(mapView, lay.map.w, lay.map.h, v.village.cx, v.village.cz); return { x: lay.map.x + x, y: lay.map.y + y, wx: v.village.cx, wz: v.village.cz } },
    closeBook: () => closeQuests(),
    setBaseDestroyed: (on: boolean) => setBaseDestroyed(on), // Q794 groundwork (local runs only): same as L1 + R1
    perfectDocks: () => { if (DEBUG_OK) devPerfectDocks() }, // (review: the debug perfect world only in a local run)
    /** Q655: how far the Logbook's held row has got (0..1). */
    bookHold: () => holdShare(bookList, TUNING.holdList.hold),
    setPaused: (on: boolean) => { if (pause.paused !== on) togglePause(pause) },
    menuState: () => ({ sel: menu.sel, tab: menu.tab, rows: [...pauseItems()] }),
    openBookTab: (i: number) => { if (!questsOpen) openQuests(); const q = questWorldNow(); if (q) openBookTab(q, i) },
    courseTour: (vi: number) => startCourseTour(vi, true), // (Q239: the course fly-over, whatever was shown)
    tour: () => (tour ? { vi: tour.vi, name: tour.name, course: !!tour.course, t: tour.show.t, length: tour.show.length, phase: introPhase(tour.show) } : undefined),
    waypoint: () => ({ waypoint, cursor: { ...mapCursor }, hint: waypoint ? waypointHint(waypoint, sim.x, sim.z) : '', highlights: highlightList.length }),
    setWaypoint: (x: number, z: number, quest?: string) => setWaypointNow(quest ? { x, z, quest } : { x, z }),
    /** Q346, for tests and screenshots: the Quests menu (open, selection, rows), open it, and set the timber jobs (villages waiting, loads aboard). */
    quests: () => { const q = questWorldNow(); return { open: questsOpen, page: curBookTab(), tab: bookTab, tabs: bookTabsNow().slice(), first: bookList.first, limit: windowOf(bookList, bookSpecNow()).count, marks: questsOpen ? bookMarksNow() : undefined, events: eventLog.length, status: questsOpen && curBookTab() === 'personnel' ? bookInfoStatus('personnel', bookInfoNow())[0] : undefined, sel: bookList.focus, rows: q ? (curBookTab() === 'quests' ? questRowsNow(q).rows.map((r) => ({ id: r.id, label: r.label, note: r.note, enabled: r.enabled, target: r.target })) : questMenuRows(q).map((r) => ({ id: r.id, label: r.label, note: r.note, enabled: r.enabled, target: undefined }))) : [] } }, // (Q384: the open tab's rows)
    /** Q405, for tests and screenshots: income comes in as a job pays it (kind, gross; the purse after), and the purse now. */
    earn: (kind: IncomeKind, gross: number) => { earnCoins(kind, gross, 0); return purse },
    purse: () => purse,
    /** Q718, for screenshots: earns `n` coins as a job of `kind` would (a ledger line); returns what was kept. */
    earnCoins: (n: number, kind: IncomeKind = 'loot') => earnCoins(kind, n).kept,
    loseCoins: (n: number) => { const r = loseCoins(purse, n); purse = r.purse; savePurseNow(); return r.lost },
    setBookTab: (i: number) => { const q = questWorldNow(); if (q && questsOpen) openBookTab(q, stepBookTab(0, i, bookTabsNow().length)) }, // (Q384: screenshots / tests switch tabs)
    addEvent: (e: LogEvent) => addEvent(e), // (Q354: screenshots / tests fill the log)
    /** Q497, for tests and screenshots: the fight (on, panel open, mode, the selection, fight time, each ship's stats and timers, the balls in flight, the outcome, the label grid and the panel's rectangles) or undefined. */
    fight: () => (fight ? { on: fight.on, aim: !!fight.aim, /** Q747, for screenshots: the description of the chosen action (part names raw). */ desc: fight.aim ? describeEntry({ f: fight.f, poses: fightPoses(fight), grid: [], skillFrom: fightSays(), coins: purse.coins }, fight.aim.ui, (p) => p) : undefined, mode: fight.aim?.mode, ui: fight.aim ? { ...fight.aim.ui, ask: { ...fight.aim.ui.ask }, out: { ...fight.aim.ui.out } } : undefined, show: fight.show ? { kind: fight.show.s.kind, phase: fight.show.s.phase, t: fight.show.s.t, vt: fight.show.s.vt, flight: fight.show.s.flight, text: fight.show.s.text, cued: fight.show.s.cued, cues: fight.show.s.cues.length } : undefined, poses: fightPoses(fight), day: dayTime, t: fight.f.t, over: fight.f.over, ships: fight.f.ships.map((s) => ({ id: s.id, side: s.side, status: s.status, stats: s.stats, reload: s.reload, cool: { ...s.cool }, fire: s.fire, braceLeft: s.braceLeft })), flying: fight.f.flying.length, labels: (fight.aim?.grid ?? []).map((g) => ({ ship: g.ship, part: g.part, id: g.id, ...g.rect, hit: g.hit })), layout: fight.aim ? { parch: fight.aim.layout.parch, strip: fight.aim.layout.strip.map((q) => ({ id: q.id, ...q.rect })), values: fight.aim.layout.values, odds: fight.aim.layout.odds, rows: listRows(fight.aim.layout, 2), stage: fight.aim.layout.stage } : undefined } : undefined),
    /** Q376 slice 2, for screenshots and checks: the pirates (state, place, sight), the routes warned about, the marks the maps show, the player's hull, and whether a fight is on. */
    pirates: () => ({ on: piratesOn, ships: pirates.ships.map((p) => ({ id: p.id, hull: p.hull, state: p.state, route: p.route, dir: p.dir, along: Math.round(p.along), x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10, heading: p.heading, speed: p.speed, seenT: p.seenT, sighted: p.sighted, hold: p.hold, fights: p.fights, cargo: p.cargo, salvaged: p.salvaged })), warned: [...pirates.warned], marks: piratePoints(), hull: playerHull, fight: !!fight, aim: !!fight?.aim, blackout: blackout ? { t: blackout.t, done: blackout.done } : undefined, can: canFight(), why: { world: !!world, on: piratesOn, ship: vesselCls().guns, fight: !!fight, black: !!blackout, title: titleUp, paused: pause.paused, map: pause.map, quests: questsOpen, kin: shipKin(), vig: !!vig, tour: !!tour, build: buildScene(), boarding: !!boarding, landing: !!landing, cine: anyCine(), menu: anyMenu(), dock: dock.phase, train: trainDock.phase }, aimNow: aimNow?.id, wreckOffer: wreckOfferNow?.id, interact: interactNow?.kind, timber: dockProg.timber }),
    /** Q376 slice 2, for screenshots: puts pirate `i` at (x, z) facing `heading` in `state` (it stays where it is put until stepped), or sets the player's hull. */
    placePirate: (i: number, x: number, z: number, heading: number, state: Pirate['state'] = 'patrol') => { const p = pirates.ships[i]; if (!p) return false; p.x = x; p.z = z; p.heading = heading; p.state = state; p.speed = 0; p.vx = p.vz = 0; p.hold = 0; if (state === 'stalk') p.timer = TUNING.pirates.stalkMax; noteRelocation(p); return true },
    /** Q771: the named pirate ships' state for tests and screenshots: the book (seen / sunk / paid), the haunts and the ships now in the world. */
    named: () => ({ book: namedBook, on: namedOn(storyFlags), haunts: namedHaunts(SEED).map((h) => ({ k: h.k, x: Math.round(h.x), z: Math.round(h.z) })), ships: pirates.ships.filter((p) => isNamedBand(p.id)).map((p) => ({ k: namedK(p.id), state: p.state, x: Math.round(p.x), z: Math.round(p.z), sighted: p.sighted, fights: p.fights })), quests: questWorldNow() ? namedQuestRows(namedBook, namedHaunts(SEED), (x, z) => world?.villages[nearestVillageIndex(x, z)]?.name ?? '').map((r) => r.label) : [], bounty: bountyInfo(namedBook, TUNING.named.bounty) }),
    /** Q771, for screenshots (and local tests): sets the named ships' book (seen / taken / paid, as k lists); a scene keeps it in memory only. */
    setNamedBook: (b: Partial<NamedBook>) => { namedBook = { ...namedBook, ...b }; return namedBook },
    /** Q771, for screenshots: plays the title scene "You've just seen / <name>" for named ship `k` (it must be in the world: a `named` scene, or after the storm has lifted). */
    sightNamed: (k: number) => startSight('named', NAMED_BASE + k, false),
    sightBase: () => startSight('base', 0, false), // (Q772 S1: replays the first-sight title of the pirate base)
    base: () => { const sp = world ? baseSpot(world.seed) : undefined; return { spot: sp ? { x: Math.round(sp.x), z: Math.round(sp.z), y: +sp.y.toFixed(1), face: +sp.face.toFixed(2), spread: +sp.spread.toFixed(1), stand: sp.stand.map((p) => [Math.round(p.x), Math.round(p.z)]) } : undefined, pieces: baseView?.pieces ?? 0, draws: baseView?.draws ?? 0, masked: baseView?.ps.maskedCount() ?? 0, circles: baseCircles.length, solid: baseSolid, seen: !!storyFlags.baseSeen, down: baseDown(storyFlags), fallen: baseState.fallen.length } }, // (Q772 S1)
    setBaseDamage: (hull: number, p: number, s: number) => { baseSeen = { hull, guns: p + s }; baseState = { ...baseState, hull, guns: [p, s] }; syncBaseCrumble(hull, p + s, { x: sim.x, z: sim.z }, true); return { fallen: baseState.fallen.length, falling: baseFalls.active.length + baseFalls.queue.length } }, // (Q772 S4, dev: damages the base and the new pieces FALL; in a real game this IS written to the base save, like a hit)
    baseFalls: () => ({ active: baseFalls.active.length, queue: baseFalls.queue.length, fallen: [...baseState.fallen], silenced: [...silencedGuns(world?.seed ?? 0, baseState.fallen)], towers: world ? gunTowers(world.seed).map((t) => ({ gun: t.gun, x: Math.round(t.x), z: Math.round(t.z) })) : [] }),
    setBaseFallen: (f: number[] | 'all') => baseView?.setFallen(f), // (Q772 S1: shows the pieces lying (rubble), in memory only)
    /** Q771 (local runs only): sets the story flag `stormLifted` (the named ships appear on their haunts once it is set, out of view). */
    setStormLifted: (on: boolean) => { if (!DEBUG_OK || SCENE || UTOPIA) return false; storyFlags = { ...storyFlags, stormLifted: on || undefined }; saveStoryNow(); return true },
    routePoint: (route: number, along: number) => { const r = world?.routes[route]; if (!r) return undefined; const [x, z] = pointAt(r.out, along), [dx, dz] = directionAt(r.out, along); return { x, z, heading: Math.atan2(-dx, -dz) } },
    /** Q747, for screenshots: the player's own skill levels (each 1..5; the points are not checked). */
    setSkills: (k: Partial<SkillSet>) => { playerSkills = { ...playerSkills, ...k }; return playerSkills },
    setHull: (n: number) => { playerHull = clampHull(n, playerVessel); return playerHull },
    /** Q750, for screenshots: sets the purse's coins (a loss to a ship of the pirate line takes the price of a full repair of them). */
    setCoins: (n: number) => { purse = { ...purse, coins: Math.max(0, Math.floor(n)) }; return purse.coins },
    /** Q395, for tests and screenshots: who is scattered where, the crew aboard, and the outcome scene on (its beat, clock, black and the line's opacity). `setRescued` (below) puts travellers aboard. */
    /** Q550, for screenshots: `riding` = [traveller id, trader ship id, from?, to?] (they leave the home list) and `waiting` = [traveller id, village] pairs are put where they are (the traders' routes and the travellers' homes are as they are). */
    setRiders: (waiting: [number, number][], riding: [number, number, number?, number?][]): void => { const ids = new Set([...waiting.map((w) => w[0]), ...riding.map((r) => r[0])]); homeList = homeList.filter((x) => !ids.has(x)); rescued = rescued.filter((x) => !ids.has(x)); scatter = { ...scatter, strays: scatter.strays.filter((x) => !ids.has(x.id)) }; scatter = { ...scatter, waiting: waiting.map(([id, vi]) => ({ id, vi })), riding: riding.flatMap(([id, ship, from, to]) => { const t = traffic.ships.find((q) => q.id === ship), r = t && world?.routes?.[t.route]; return t && r ? [{ id, ship, route: t.route, from: from ?? originOf(r, t.leg), to: to ?? (t.leg === 'out' ? r.to : r.from) }] : [] }) }; applyRescue({ aboard: rescued, home: homeList }) },
    /** Q550, for screenshots: a traveller of another village is put aboard and steps off at this dock (the message shows first). */
    stepOffNow: (): boolean => { const st = strandedList.find((c) => c.home !== dock.vi); if (!st || !world) return false; rescued = [st.id]; rescuedAt.set(st.id, -1); applyRescue({ aboard: rescued, home: homeList.filter((x) => x !== st.id) }); stepOffHere(dock.vi, true); return true },
    /** Q550, for screenshots: the chase camera's yaw, pitch and distance. */
    setCam: (yaw: number, pitch: number, distance: number): void => { cam.yaw = yaw; cam.pitch = pitch; cam.distance = distance },
    /** Q550, for screenshots: the travellers finding their own way home are stepped once (events are acted on as in play; scenes do not step them by themselves). */
    ridersStep: (): void => stepRidersNow(true),
    riders: () => ({ waiting: scatter.waiting.map((w) => ({ ...w })), riding: scatter.riding.map((r) => ({ ...r })), home: [...homeList], ships: scatter.riding.flatMap((r) => { const t = traffic.ships.find((q) => q.id === r.ship); return t ? [{ id: r.id, x: t.x, z: t.z, heading: t.heading }] : [] }) }),
    scatter: () => ({ state: scatter, crewAboard: aboardCrew().length, rescued: [...rescued], home: [...homeList], camps: campList.map((c) => ({ id: c.id, x: Math.round(c.x), z: Math.round(c.z) })) }),
    /** Q395, for screenshots: plays the scene of a win or draw now (kind: sunk, robbed, cargoFull, spared, noCargo, drawn). */
    playOutcome: (kind: Parameters<typeof winBeats>[0]) => { outScene = { s: newOutScene(winBeats(kind, 1)) } },
    outScene: () => (outScene ? { i: outScene.s.i, t: outScene.s.t, clock: outScene.s.clock, woke: outScene.s.woke, beats: outScene.s.beats.length, dark: outScene.s.dark, black: sceneBlack(outScene.s), alpha: beatAlpha(outScene.s), text: outScene.s.beats[outScene.s.i]?.text, loss: !!outScene.loss } : undefined),
    /** Q497, for screenshots: opens the targeting panel on pirate `i` (as Square would, wherever it is). */
    aimBase: () => { if (!battleView) return false; openAim('base'); return !!fight }, // Q772 S3b: opens the targeting panel on the pirate base (a fight is made; it is not on until a shot)
    baseFight: () => { const b = fight?.f ? shipOf(fight.f, BASE_SHIP_ID) : undefined; return { on: fight?.foe.kind === 'base' ? !!fight.on : false, immune: !!b?.immune, hull: b?.stats.hull ?? baseState.hull, guns: b ? [b.stats.guns.port, b.stats.guns.starboard] : baseState.guns, hold: Math.round(baseHoldT * 10) / 10, over: fight?.f.over?.how ?? null, aim: !!fight?.aim, saved: baseState, strip: fight ? stripOf(fight.f, 'you:0') : [] } },
    baseReady: () => devBaseReady(), // Q772 S3b: same as L1 + R3
    playEnding: () => devPlayEnding(), // Q772 S5: same as L1 + L3
    /** Q772 S5: starts the ending over the base as it is (nothing saved but the story flags in free sailing); `phase` = where to begin ('fall' default, 'calm', 'tour', 'home': what the earlier phases do is done at once). */
    startBaseEnding: (phase: EndingPhase = 'fall') => startBaseEnding(new Set(baseState.fallen), phase),
    /** Q772 S5: where the ending is: { phase, t (s in it), total, u (0..1 of the phase), blasts fired, pieces still falling / waiting, streaming round, storm fade }, or phase 'none'. */
    endingPhase: () => { const R = endingRun; return R ? { phase: R.e.phase, t: +R.e.t.toFixed(2), total: +R.e.total.toFixed(2), u: +phaseU(R.e).toFixed(3), blasts: R.nextBlast, falling: baseFalls.active.length, waiting: baseFalls.queue.length, stream: streamFocus ? [Math.round(streamFocus.x), Math.round(streamFocus.z)] : null, storm: storms.region ? +regionK(storms).toFixed(3) : 0, caption: endingCaption() || tourCaptionAt(R.e.t, ENDING_TEXT.tour)?.text || '', credits: +creditsU(R.e.t, ENDING_TEXT.tour.length).toFixed(3), piano: endingPiano(R.e), flag: !!storyFlags.ending } : { phase: 'none', storm: storms.region ? +regionK(storms).toFixed(3) : 0, flag: !!storyFlags.ending, want: endingWant ?? null } },
    /** Q772 S5 (screenshots): jumps the running ending to `u` (0..1) of its phase. */
    /** Q773 (dev): where the opening is (undefined = not running). `utopia` = the establishing shots' world (every dock built); `shot` = the establishing shot now. */
    openingPhase: () => { const R = openingRun; return R ? { phase: R.o.phase, t: +R.o.t.toFixed(2), total: +R.o.total.toFixed(2), u: +openingU(R.o).toFixed(3), cover: +R.o.cover.toFixed(3), switched: R.o.switched, utopia: UTOPIA, shot: R.o.phase === 'establishing' ? shotAt(R.o.t).i : -1, kinds: R.shots.map((x) => x.kind), following: !!R.follow, card: cardAt(R.o.phase, R.o.t)?.kind ?? null, storm: R.storm ? { x: Math.round(R.storm.x), z: Math.round(R.storm.z), here: +stormStrengthAt(storms, R.site.cx, R.site.cz).toFixed(2) } : null, pose: { ...R.shown }, docks: world?.villages[0]?.village.docks.length ?? 0, skiffs: skiffs.skiffs.length, ships: traffic.ships.length } : undefined },
    /** Q773 (dev): starts the opening now (when it can) and/or jumps to `phase`, `u` (0..1) through it; the world is switched to match (the shots' Utopia world before `trash`, the real start after). False when it cannot run or `phase` is the Mayor's. */
    openingSeek: (phase: OpeningPhase, u = 0) => {
      if (!DEBUG_OK || phase === 'mayor') return false
      if (!openingRun && !startOpening()) return false
      const R = openingRun!, wantReal = phase === 'after' // ('trash' starts in the whole village with the cover full: the next tick switches it)
      if (R.o.switched !== wantReal) { R.o.switched = wantReal; R.storm = undefined; R.follow = undefined; enterOpeningWorld(!wantReal); parkOpeningShip() }
      R.o = seekOpening(phase, u) // (its `switched` is the phase's: set from `after` on)
      return true
    },
    endingSeek: (u: number) => { const R = endingRun; if (!R || R.e.phase === 'free') return false; R.e.t = Math.max(0, Math.min(0.999, u)) * phaseLength(R.e.phase); R.e.total = ENDING_PHASES.slice(0, ENDING_PHASES.indexOf(R.e.phase)).reduce((a, p) => a + phaseLength(p), 0) + R.e.t; return true },
    /** Q772 S5: the ending's story flag and what the reload rule says (dev checks). */
    endingFlags: () => ({ destroyed: baseDown(storyFlags), ending: !!storyFlags.ending, pending: endingOpen(), want: endingWant ?? null }),
    winBase: () => { const b = fight && shipOf(fight.f, BASE_SHIP_ID); if (!fight || !b) return false; b.stats.hull = 0; b.status = 'sunk'; fight.f.over = endOf(fight.f); if (fight.aim) { fight.aim = undefined; freeze.battle = false } fightOver(); return true }, // Q772 S3b test hook: the walls fall now (the win path)
    setBaseHold: (s: number) => { baseHoldT = s },
    aimAt: (i: number) => { const p = pirates.ships[i]; if (!p || !battleView) return false; openAim(p); return !!fight },
    closeAimNow: () => { closeAim(); return !fight?.aim },
    /** Q525, for screenshots: settles the finished fight as the outcome panel would (a test scene's panel offers only Again, so Take / Let go cannot be chosen there). */
    resolveFightNow: (choice: Choice) => { if (!fight?.f.over) return false; resolveBattle(choice); return true },
    /** Q497, for screenshots: changes a ship's numbers in the running fight (e.g. the pirate's hull or morale) so an ending can be reached quickly. */
    fightTweak: (id: string, f: Partial<{ hull: number; morale: number; crew: number; fire: number | undefined }>) => { const s = fight && shipOf(fight.f, id); if (!s) return false; const { fire, ...rest } = f; Object.assign(s.stats, rest); if ('fire' in f) s.fire = fire; return true },
    /** Q497, for screenshots: runs `seconds` of fight time at once with the ships where they lie (the panel may stay open: the world is frozen but the rules and the picture run). */
    fightAdvance: (seconds: number) => { const F = fight; if (!F || !battleView) return false; for (let i = 0; i < seconds * 60 && !F.f.over; i++) { const ev = stepFight(F.f, 1 / 60, fightPoses(F), { dust: localDust(), dev: devNow() }); reportFightEvents(F.f, ev); battleView.update(F.f, 1 / 60, [...pendingEvents, ...ev], F.aim?.mode === 'aim' ? F.aim.ui.target.part : undefined); pendingEvents = [] } if (F.f.over && !F.aim && !F.show) fightOver(); return true },
    /** Q585 / Q586: finishes an action's show at once (the tools that do not need it): the rules are already final, so only the picture is skipped; the panel / the outcome comes back. */
    endShowNow: () => { const F = fight, S = F?.show; if (!F || !S || !battleView) return false; endShow(F, S); return true }, // (Q586: the rules are already final; only the picture is skipped)
    sightCheck: (x: number, z: number) => ({ canSee: canSeeAt(x, z) }),
    /** Dev: tune the Sighting camera live (TUNING.battle.cam fields). */
    battleCam: (c: Partial<typeof TUNING.battle.cam>) => Object.assign(TUNING.battle.cam, c),
    toast: (text: string, seconds = 3) => notify(text, seconds), // (Q331: screenshots show where a toast goes)
    /** Q544 / Q547: the Almanac's state for checks (the entries, the opened one, the notice showing) and ways to unlock an entry (with its notice) or open one in the Logbook. */
    almanac: () => ({ unlocked: [...almanac.unlocked], unread: [...almanac.unread], view: almanacView ? { ...almanacView } : undefined, first: bookList.first, notice: almanacNotice ? { ...almanacNotice, showing: noticeShowing(msgs, almanacNotice.msg) } : undefined, pending: [...almanacPending] }),
    unlockAlmanac: (id: AlmanacId, notice = true): void => unlockAlmanac(id, notice),
    openAlmanac: (id?: AlmanacId): void => { if (!questsOpen) openQuests(); const q = questWorldNow(); if (!q) return; openBookTab(q, bookTabsNow().indexOf('almanac')); if (id && almanac.unlocked.includes(id)) openAlmanacEntry(id) },
    chooseQuestRow: (i: number) => { const q = questWorldNow(); if (!q || !questsOpen) return; setBookFocus(i); const tab = curBookTab()!; if (tab === 'news') { const r = logRowsNow().rows[i]; if (r) chooseLog(r) } else if (tab === 'quests') { const r = questRowsNow(q).rows[i]; if (r) chooseQuest(r) } else if (tab === 'inventory' || tab === 'almanac' || tab === 'photos') chooseBookRow(q, questMenuRows(q), i) }, // (Q354: choose a Quests menu row as Cross would; Q474 / Q591 slice 7: the Inventory's lumber row tosses one load, as a full hold would)
    openQuests: () => openQuests(),
    /** Q660 S1c, for screenshots and tests: the Photos tab's state (the photos read, decoded thumbnails, the opened one), and the stored photos of this world. */
    photos: async () => ({ shelf: photosShelf ? { loaded: photosShelf.loaded, keys: photosShelf.recs.map((r) => r.key), names: photosShelf.recs.map((r) => r.name), orders: photosShelf.recs.map((r) => r.order), thumbs: photosShelf.thumbs.size } : undefined, view: photosView ? { key: photosView.key, decoded: !!photosView.img, failed: !!photosView.failed } : undefined, stored: world ? (await photoStore.list(world.seed)).map((r) => ({ key: r.key, name: r.name, order: r.order, bytes: r.blob.size, type: r.blob.type })) : [] }),
    /** The stored photo `key` of this world as a data URL (a screenshot check that it shows the world, no UI). */
    photoData: async (key: string): Promise<string | undefined> => { const r = world ? (await photoStore.list(world.seed)).find((x) => x.key === key) : undefined; return r ? await new Promise<string>((ok) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.readAsDataURL(r.blob) }) : undefined },
    /** Q660 S2 / Q715, for screenshots and tests: Harold's stage is `stage` (0 not asked, 1 camera given, 2 Chubs photographed, 3 paid; 4 Edith told, 5 her head seen, 6 photographed, 7 paid): the camera belongs to the player from stage 1. Returns the stage. */
    setHaroldStage: (stage: number) => { charStates = withHaroldStage(charStates, Math.max(0, Math.min(HAROLD_LAST, Math.floor(stage))) as HaroldStage); saveCharsNow(); return haroldStage(charStates) },
    /** Q660 S2: the house cats now (every group: village, home, centre, mode, members) and where Harold is. */
    pets: () => ({ harold: world ? haroldOf(world) : undefined, groups: (agents.pets?.groups ?? []).map((g) => ({ id: g.id, vi: g.vi, hx: Math.round(g.hx), hz: Math.round(g.hz), x: Math.round(g.x * 10) / 10, z: Math.round(g.z * 10) / 10, mode: g.mode, count: g.count })), drawn: animalView?.petsAlive?.() ?? 0 }),
    /** Q660 S1b / Q678 / S2: the camera, Harold's stage and the flash. */
    photo: () => ({ flash: photoFlash, camera: cameraNow(), stage: haroldStage(charStates), range: TUNING.photo.range, state: [...charStates].map(([id, st]) => ({ id, ...st })), frozen: freeze.battle }),
    camDistance: () => cam.distance, // (the spyglass must not touch the orbit camera)
    /** Q678: Square in the open spyglass (what the key F / the touch PHOTO button do); false when it is not open or the player has no camera yet. */
    takeGlassPhotoNow: () => { if (!glass.on || !cameraNow()) return false; takeGlassPhoto(); return true },
    holdPhotoFlash: (on: boolean) => { photoFlashHold = on },
    /** Q674, for screenshots and tests: the retake choice now (undefined: none; `ready` once both pictures are shown), and ways to choose (`keepNew` true = 'Keep the new one'). */
    retake: () => (retake ? { key: retake.key, name: retake.name, ready: retake.ready, focus: retake.list.focusId ?? 'new', hasOld: !!retake.oldImg, hasNew: !!retake.newImg } : undefined),
    /** The centres (page CSS px, for a touch tap in a screenshot) of the retake panel's two rows and of an opened photo's two buttons. */
    retakeButtons: () => { const c = document.querySelector('canvas'), k = c ? c.clientWidth / mainCanvasSize.x : 1, b = retake?.ready ? retakePageNow().rects.buttons : undefined; return b ? { new: { x: (b[0]!.x + b[0]!.w / 2) * k, y: (b[0]!.y + b[0]!.h / 2) * k }, old: { x: (b[1]!.x + b[1]!.w / 2) * k, y: (b[1]!.y + b[1]!.h / 2) * k } } : undefined },
    photoButtons: () => { const c = document.querySelector('canvas'), k = c ? c.clientWidth / mainCanvasSize.x : 1, b = photosView ? photoPageNow().rects.buttons : undefined; return b ? { back: { x: (b[0]!.x + b[0]!.w / 2) * k, y: (b[0]!.y + b[0]!.h / 2) * k }, delete: { x: (b[1]!.x + b[1]!.w / 2) * k, y: (b[1]!.y + b[1]!.h / 2) * k } } : undefined },
    chooseRetake: (keepNew: boolean): boolean => { if (!retake?.ready) return false; resolveRetake(keepNew); return true },
    /** Q676, for screenshots and tests: the game's cached copy of the shelf (keys, newest first) and its roll count; `fillRoll(n)` stores n tiny free photos (as the shutter would), awaited, and refreshes the cache; `deleteOpenPhoto` is the Delete row's action (an opened photo). */
    shelfCache: () => ({ keys: [...shelfCache()].sort((a, b) => b.order - a.order).map((p) => p.key), rolls: shelfCache().filter((p) => p.key.startsWith('roll:')).length }),
    fillRoll: async (n: number): Promise<number> => { if (!world) return 0; for (let i = 0; i < n; i++) await photoStore.put(world.seed, ROLL_NEW, `Test view ${i + 1}`, new Blob([`x${i}`], { type: 'image/jpeg' })); const seed = world.seed, l = await photoStore.list(seed); shelfNow = { seed, photos: l.map(({ key, name, order }) => ({ key, name, order })) }; return l.length },
    deleteOpenPhoto: (): boolean => { if (!photosView) return false; deleteOpenPhoto(); return true },
    photosFocus: () => ({ focusId: bookList.focusId, hold: bookList.hold }),
    /** Q677, for screenshots and tests: the spyglass now (state, field of view, eye, whether the world is frozen, what is in the middle and the lines that name it). */
    glass: () => ({ heading: sim.heading, on: glass.on, yaw: glass.yaw, pitch: glass.pitch, zoom: glass.zoom, fov: glass.fov, eye: lookPose?.eye, frozen: freeze.battle, focus: glassPick?.cand.key, lines: glassLines, cands: glassCands.map((c) => ({ key: c.key, name: c.name, x: c.x, y: c.y, z: c.z })), available: glassGate(), hidden: lookPose ? glassCands.filter((c) => glassHidden(c, lookPose!.eye)).map((c) => c.key) : [] }),
    /** Q814 / Q815 (tests, screenshots): the glass's sway / depth-of-field state, the focus distance wanted and the numbers the post pass gets now. */
    glassFx: () => ({ ...glassFx, centre: centreDepth(), target: glassFxTarget, moving: glassFxMoving, values: glassFxValues(glassFx, glass.zoom, mainCanvasSize.y, glassSwayScale()) }),
    glassFxOff: (off: boolean) => { glassFxOff = off },
    openGlassNow: () => { openGlass(); return glass.on },
    /** The spyglass's camera flight now (Pavel 2026-11-25): which way and how far (0..1), or null. */
    glassFlyNow: () => (glassFly ? { dir: glassFly.dir, k: flyK(glassFly), hidden: ownBoatHidden(), fov: fovShownNow } : null),
    fovNow: () => ({ shown: fovShownNow, target: fovNow }),
    closeGlassNow: () => { if (glass.on) closeGlass(); return !glass.on },
    /** Turns the open glass to look at (x, y, z). */
    aimGlassAt: (x: number, y: number, z: number) => { if (glass.on) aimAt(glass, glassEyeNow(), { x, y, z }) },
    glassZoomTo: (z: number) => { if (glass.on) glass.zoom = z },
    /** Sets the eye of a vessel (bow m forward, up m) for tuning from a screenshot run. */
    glassTune: (vessel: keyof typeof TUNING.spyglass.eye, v: { bow?: number; up?: number }) => { Object.assign(TUNING.spyglass.eye[vessel], v); glassSight.clear() },
    setTimberJobs: (tasks: number[], timber: number) => { dockProg.tasks = [...tasks]; dockProg.timber = timber },
    showMap: () => openMap(),
    setCursor: (x: number, z: number) => { mapCursor = clampCursor({ x, z }); followCursor(mapView, mapLayoutNow().map.w, mapLayoutNow().map.h, mapCursor) },
    map: () => ({ open: pause.map, paused: pause.paused, explored: exploredCount(explored), found: discovery.found, persistent, legend: legendNow() }),
    /** For screenshots (tools/screenshots.mjs `legend`): shows / hides the map legend (on / off) and sets its part when a phone splits it (Q370). */
    setLegend: (p: LegendPage, part = 0) => { setSettings({ ...settings, mapLegend: p }); legendPartPage = p; legendPart = part },
    /** Q473, for screenshots and probes: the loads aboard, the cap of this vessel and the lumber logs lying about. */
    timber: () => ({ aboard: dockProg.timber, cap: timberCapNow(), logs: logs.map((l) => ({ x: l.x, z: l.z })), felled: felled.size, vessel: playerVessel }),
    /** Q473, for screenshots: a lumber log at (x, z), and the hold set to `n` loads. */
    putLog: (x: number, z: number) => { dropLog(logs, x, z); refreshLogView() },
    setTimber: (n: number) => { dockProg.timber = n },
    /** Q662, for screenshots and tests: the Supplies aboard as lots (units n bought at village `from` for `paid` coins), and what is aboard now. */
    setCargo: (lots: { from: number; n: number; paid: number }[]) => { cargo = lots.reduce((c, l) => addLot(c, 'supplies', l.from, l.n, l.paid), emptyCargo()); saveCargoNow() },
    cargo: () => ({ lots: cargo.lots.map((l) => ({ ...l })), n: goodsCount(cargo), hold: holdNow(), room: roomFor('goods', holdNow(), playerVessel, cargoExtra()) }),
    props: () => ({ felled: felled.size, felledKeys: [...felled.keys()], tiles: propStream?.tiles.size ?? 0, sets: propSets.size, colliders: propStream?.hash.all.length ?? 0 }),
    fps: () => averageFPS,
    shipPos: () => ship.pos3D,
    /** Q623, for checks: the seed asked for (?seed=), the seed the world is built from (rerolled when the asked one fails the world checks), and the village count. */
    seed: () => ({ asked: ASKED_SEED, built: BASE_SEED, world: world?.seed, villages: world?.villages.length }),
    /** Q620, for checks: the chase camera now (its target pivot, pole, ground lift) and where the view really is. */
    camNow: () => ({ pivot: [cam.pivot.x, cam.pivot.y, cam.pivot.z], yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance, pole: cam.poleLength, lift, pos: [render3D.camera.pos.x, render3D.camera.pos.y, render3D.camera.pos.z], tour: tour ? introPhase(tour.show) : undefined }),
    camDist: () => { const c = render3D.camera.pos, p = ship.pos3D; return Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z) },
    setControls: (v: boolean) => { showControls = v },
    ghostNow: () => (ghostNow ? { x: ghostNow.x, z: ghostNow.z, alpha: ghostNow.alpha } : null),
    findsNow: () => findList.map((f) => { const l = lieOfFind(f); return { id: f.id, kind: f.kind, x: f.x, z: f.z, cover: l.cover, exposed: l.exposed, hidden: l.hidden, marked: findMarks.some((m) => m.x === f.x && m.z === f.z) } }), // (Q681: how each lies in the sand, and whether its map mark shows)
    /** For screenshots: the minimap's mode and north-up setting, and a wider explored area with every village found (so the routes and the traders show). */
    setMinimap: (mode: 'off' | 'near' | 'mid' | 'far', northUp = false) => setSettings({ ...settings, minimap: mode, minimapNorthUp: northUp }),
    setCompass: (on: boolean) => setSettings({ ...settings, compass: on }), // Q717
    exploreAll: (r: number) => { reveal(explored, sim.x, sim.z, r); fogVersion++; world?.villages.forEach((_, i) => { if (!discovery.found.includes(i)) discovery.found.push(i) }) },
    /** For screenshots and checks: the ship's lanterns mode (auto / on / off) and a settle so the fade has finished. */
    /** Q483: forces every village's defence (the guards in the corner towers); undefined gives the real one back. The pad's route is the perfect-world toggle (R3 / J): every tower manned. */
    setDefence: (n?: number) => { defenceForce = n },
    setLanterns: (m: 'auto' | 'on' | 'off') => { setSettings({ ...settings, shipLanterns: m }); for (let i = 0; i < 300; i++) updateShipLanternsNow(1 / 60) },
    /** For screenshots: look straight down on the ship. */
    /** For checks: the drawn chunk mesh's height at (x, z) against the exact `heightAt` there, and the prop tiles' palm foot heights near it. */
    groundCheck: (x: number, z: number) => ({ mesh: chunks.get(`${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`)?.getHeight(x, z), exact: heightAt(SEED, x, z) }),
    propsNear: (x: number, z: number, r: number) => [...(propStream?.tiles.values() ?? [])].flatMap((t) => t.props).filter((p) => Math.hypot(p.x - x, p.z - z) < r).map((p) => ({ model: p.model, x: p.x, y: p.y, z: p.z })),
    debugView: (on: boolean) => { forceDebugView = on },
    /** Auto-dock (Q302), for tests and screenshots: the state machine now; `dockNow` plans and starts the docking at once (skipping the hold; false when no dock is offered or no clear path), `dockedNow` puts the ship straight into the village menu at village `vi` slot `slot` (default: the offered one / village 1 slot 0), `undockNow` starts the leaving scene, `skipDock` skips the running scene at the next tick. */
    /** Q400 checks: start sleeping as the dock row does (anywhere: the check skips docking), and how far the night has got. */
    sleep: () => { if (!blackout) blackout = { t: 0, done: false, sleep: true } },
    sleeping: () => ({ on: !!blackout?.sleep, done: blackout?.done ?? false, target: sleepTarget, dayTime }),
    /** The village menu's row ids and whether each can be chosen (Q400 checks). */
    dock: () => ({ phase: dock.phase, vi: dock.vi, slot: dock.slot, hold: dock.hold, bars: dock.bars, leg: dock.run?.leg, s: dock.run?.s, v: dock.run?.v, plan: dock.plan ? { length: dock.plan.length, legs: dock.plan.legs.length } : undefined, offer: dockOfferNow, interact: interactNow, cam: { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }, sim: { x: sim.x, z: sim.z, heading: sim.heading, vx: sim.vx, vz: sim.vz } }),
    dockNow: (): boolean => {
      const o = world ? offerDock(dockPlaces(), sim, claimsOf) : undefined, f = o ? dockFrameOf(o.vi, o.slot) : undefined
      const plan = f ? planDocking({ x: sim.x, z: sim.z, heading: sim.heading, speed: speedOf(sim) }, f, staticColliders, SEED) : undefined
      if (!o || !plan || typeof plan === 'string') return false
      onDockEvent(startDocking(dock, o.vi, o.slot, plan, speedOf(sim)))
      return true
    },
    /** Q366: chooses a village menu row by id, as a press on it would (the logo screen's rows, tools/logo-shots.mjs). */
    /** Q469 / Q470, for tests and screenshots: the conversation on screen (node, line, phase, the text shown, fast) or null; `endTalk` closes it (the village menu shows); `openWelcomeNow(first)` opens the docking welcome. */
    talk: () => (talk ? { node: talk.node, line: talk.line, phase: talk.phase, shown: Math.floor(talk.shown), text: lineOf(talk), fast: talk.fast, up: talkUp(), ...(replySpec(talk) ? { replies: replySpec(talk)!.rows.map((r) => ({ id: r.id, enabled: r.enabled })), focus: replySpec(talk)!.rows[talkList.focus]?.id, progress: holdShare(talkList, TUNING.holdList.hold) } : {}) } : null),
    /** Q591 slice 8: where reply `i` of the conversation is drawn (canvas px). */
    talkReplyRect: (i: number) => (talk ? talkLayoutNow(talk).replies[i] : undefined),
    endTalk: () => { talk = undefined },
    /** Q471 / Q472: the visit's state (the village list's screen and choices, the events still queued, the conversations waiting, the village list's hold). */
    /** Q583, for screenshots: where row `i` of the village list (its index among the shown rows) is on screen now (canvas px). */
    /** Q584: where the train menu's hold-list row `i` is drawn (screen pixels). */
    trainRowRect: (i: number) => trainListRectsNow().rows[i],
    visitRowRect: (i: number) => { const w = windowOf(visitList, visitSpecNow()), rs = visitRectsNow(!!speakerViewNow(SCREEN_ROLE[visitScreen])).rows; return w.pinned && i === w.total - 1 ? rs[w.count - 1] : i >= w.first && i < w.first + (w.pinned ? w.L : w.count) ? rs[i - w.first] : undefined }, // (i = the row in the list; undefined while it is scrolled off screen)
    visit: () => ({ screen: visitScreen, pending: pendingTalks.length, dialUp: visitListUp(), busy: visitPending(), choices: visitRowsNow().map((c) => ({ id: c.id, enabled: c.enabled })), focus: visitRowsNow()[visitList.focus]?.id, first: visitList.first, progress: holdShare(visitList, TUNING.holdList.hold), talk: talk?.node, timberReward }),
    openWelcomeNow: (first: boolean) => { const w = world?.villages[dock.vi]; if (w && dock.phase === 'docked') talk = newTalk(welcomeTalk(dock.vi, w.name, first)) },
    dockRow: (id: VillageRowId) => { talk = undefined; onDockEvent({ type: 'row', row: id }) },
    /** Q366: the player's logo and the villages' (indices into LOGO_ICONS / LOGO_COLOURS). */
    logos: () => ({ player: playerLogo, villages: villageLogoList }),
    dockedNow: (vi?: number, slot?: number, events = false): boolean => {
      const o = vi === undefined ? dockOfferNow : { vi, slot: slot ?? 0 }, f = o ? dockFrameOf(o.vi, o.slot) : undefined
      if (!f) return false
      jumpWatch.respawn('player'); dockAt(dock, f); applyDockPose({ ...f.moor, vx: 0, vz: 0 }); dockCam = { yaw: f.moor.heading, pitch: 0.4, distance: dockPole() }; cam.snap()
      openVisit(f.vi, false, events) // (Q471 / Q472: the village list on its top screen; `events` false = a quiet list: nobody steps off, nobody is home at once; true = as after a real docking)
      return true
    },
    undockNow: (): boolean => { if (dock.phase !== 'docked' || !dock.frame) return false; onDockEvent(startUndock(dock, planUndockingNow(dock.frame), undockClear)); dockLife = 0; return true },
    skipDock: () => { skipRequest = true },
    /** Q365 test hook: every built dock of the found villages: the point 40 m before its quay on the lane (facing in) and whether a trader holds it (the dock offer would say 'taken'). */
    dockSpots: () => world ? discovery.found.flatMap((vi) => { const v = world!.villages[vi]!, c = berthClaims(traffic, world!.routes, vi); return v.village.docks.map((d) => { const f = dockFrame(v.village, vi, d.slot), p = f ? lanePoint(f, -40) : undefined; return { vi, slot: d.slot, x: p?.x, z: p?.z, heading: f?.moor.heading, taken: blockingBerths(v.village, d.slot).some((j) => c.has(j)) } }) }) : [],
    /** Q312 lock-on, for tests and screenshots: the state of the train flow; `trainPilotOn(true)` keeps the ship alongside the nearest car at its present place in the car's frame (a perfect pilot; false lets go); `trainDockNow` starts the approach at once (skipping the hold and the match rules; false when no car is in reach or no clear path), `trainLockNow(train, car, side)` puts the ship straight into the train menu, `trainUndockNow` starts the undocking, `skipDock` skips the running cinematic. */
    trainDock: () => ({ catch: trainDock.catch ? { lapse: trainDock.catch.lapse, forced: trainDock.catch.forced } : undefined, black: catchBlack, phase: trainDock.phase, train: trainDock.train, car: trainDock.car, side: trainDock.side, hold: trainDock.hold, bars: trainDock.bars, list: { focus: trainList.focus, progress: holdShare(trainList, TUNING.holdList.hold), rows: shownRows(trainSpec(trainRowsNow())).map((r) => ({ id: r.id, enabled: r.enabled })) }, t: trainDock.t, slot: trainDock.slot, ride: trainsState?.trains[trainDock.train]?.ride, T: trainDock.path?.T, offer: trainOfferNow, frozen: freeze.menu, cooldown: trainDock.cooldown, cam: { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance }, sim: { x: sim.x, z: sim.z, heading: sim.heading, vx: sim.vx, vz: sim.vz } }),
    trainPilotOn: (on: boolean): boolean => {
      if (!on || !trainsState) { trainPilot = undefined; return !on }
      const o = trainOffer(trainsState, sim)
      if (!o) return false
      trainPilot = { train: o.train, car: o.car, u: o.u, w: o.w, psi: 0 }
      return true
    },
    trainDockNow: (): boolean => {
      const o = trainsState ? trainOffer(trainsState, sim) : undefined
      const e = o && trainsState ? beginApproach(trainDock, trainsState, o.train, o.car, o.side, sim, (p) => poseClear(staticColliders, SEED, p)) : undefined
      if (!e) return false
      trainPilot = undefined; onTrainEvent(e); return true
    },
    /** Q639: starts the catch-up (the chase) at once from the offer now, a hold skipped: false when no busy car is in reach (`trainDock().catch` = its lapse seconds and whether the cap forced it). */
    trainCatchNow: (): boolean => { const o = trainsState ? trainOffer(trainsState, sim) : undefined, e = o && trainsState && canCatch(o) ? beginCatch(trainDock, trainsState, o.train, o.car, o.side, sim) : undefined; if (!e) return false; trainPilot = undefined; onTrainEvent(e); return true },
    trainLockNow: (train?: number, car?: number, side?: 1 | -1): boolean => { const o = trainsState ? trainOffer(trainsState, sim) : undefined, ti = train ?? o?.train ?? SCENE?.trainDock?.train, ci = car ?? o?.car ?? SCENE?.trainDock?.car; if (ti === undefined || ci === undefined || !trainsState) return false; lockNow(ti, ci, side ?? o?.side ?? SCENE?.trainDock?.side ?? 1); return true },
    /** Q597: chooses the train menu's Ride along (the coupling starts), and starts leaving the ride at once (as a full Interact hold would). */
    trainRideNow: (): boolean => rideNow(),
    trainLeaveNow: (steer = 0): boolean => { if (!trainsState) return false; const e = beginUncouple(trainDock, trainsState, trainClearAt, steer); if (e) onTrainEvent(e); return !!e },
    /** Q630: look around while riding: goes in on view `view` (an index of LOOK_VIEWS; 0 = the boat, 1 = the tug), false when it cannot (not riding, a scene up). `lookOff` goes back; `lookState` = what it is doing and where the eye is. */
    lookNow: (view = 0): boolean => { if (!lookAllowed()) return false; startLook(); lookS.view = LOOK_VIEWS[Math.max(0, Math.min(LOOK_VIEWS.length - 1, view))]!; clearShot(lookS); resetLook(lookS); lookS.cutT = 0; lookS.eyeY = undefined; return true },
    lookOff: (): void => endLook(),
    /** Q630, for screenshots: sets the Circle / Backspace hold's seconds (a negative start delays the ring while a slow headless page takes its picture). */
    lookHoldSet: (t: number): void => { lookH.t = t },
    /** Q630, for tuning by screenshot: sets the BOAT view's eye row of `vessel` ({ bow, up }) or, with no vessel, the TUG view's eye ({ u, up }). */
    lookTune: (v: { bow?: number; u?: number; up: number }, vessel?: PlayerVessel): void => { if (vessel) Object.assign(TUNING.lookAround.eye[vessel], v); else Object.assign(TUNING.lookAround.tugEye, v) },
    lookState: () => ({ on: lookS.on, view: lookS.view, yaw: lookS.yaw, pitch: lookS.pitch, cutT: lookS.cutT, bars: lookBars, hold: lookH.t, eye: lookPose?.eye, at: lookPose?.at, ground: lookPose ? heightAt(SEED, lookPose.eye.x, lookPose.eye.z) : undefined, shot: lookS.shot ? { age: lookS.shot.age, foot: [lookS.shot.fx, lookS.shot.fz], side: lookS.shot.side } : undefined, aerial: lookS.on && lookS.view === 'trackside' && !lookS.shot && !!trainsState?.trains[trainDock.train], aim: lookS.aim, calm: lookS.calm, retry: lookS.retry, planned: trainsState?.trains[trainDock.train] ? trainPath(trainsState.trains[trainDock.train]!, trainsState.clock).planned : undefined, clock: trainsState?.clock }),
    trainUndockNow: (): boolean => { if (trainDock.phase !== 'locked' || !trainsState) return false; onTrainEvent(beginUndock(trainDock, trainsState)); freeze.menu = false; return true },
    /** For screenshots: puts the ship at a spot (facing `heading`) and refills the skiff bubble round it (unless `refill` is false). */
    resetEverything: () => resetEverything(),
    /** For screenshots: the pause menu's selected row and its pending Version confirm. */
    /** Q631: the open pause tab's rows and the toasts up now. */
    pauseRows: () => [...pauseItems()],
    toasts: () => msgs.list.map((m) => m.text),
    setMenu: (sel: number, confirming = false) => { menu.sel = sel; const it = pauseItems()[sel]; menu.armed = confirming && it && CONFIRM_ROWS.has(it) ? it : undefined },
    menuLast: () => pauseItems().length - 1,
    /** Q668, for screenshots: the open pause tab's row index of `item` (-1 if absent). */
    menuIndexOf: (item: string) => (pauseItems() as readonly string[]).indexOf(item),
    /** Q362, for screenshots: what the Controls tab's panel shows (auto / regular / debug). */
    setPanel: (m: 'auto' | 'regular' | 'debug') => { menu.panel = m },
    /** Q646, for screenshots: the About text's first shown line (clamped to the text by the next menu step). */
    setAboutTop: (n: number) => { menu.aboutTop = n },
    /** Q362, for screenshots: the controller the Controls tab's panel draws. */
    setDevice: (d: DeviceMode) => { menu.device = d },
    /** Q362, for screenshots: opens tab `t` (0 Game, 1 Sound, 2 Controls, 3 Display, 4 About) with its first row selected. */
    setTab: (t: number) => { menu.tab = t; menu.sel = 0; menu.armed = undefined },
    /** Q347, for screenshots: the timber delivery at village `vi` (its next dock site): the ship is put off the site on its lane, a task and one timber are set, the shout menu opens and Hand over is chosen. Returns false when the village has no site left. */
    deliverAt: (vi: number): boolean => { if (!w_shoutAt(vi, [vi], 1)) return false; timberRow('deliver'); return !!dockBuild },
    /** Q546, for screenshots: hove to off village `vi`'s next dock site with `timber` lumber aboard and `tasks` set (no scene), the shout list open. Returns false when the village has no site left. */
    shoutAt: (vi: number, tasks: number[], timber: number): boolean => w_shoutAt(vi, tasks, timber),
    /** Q546: the village list's current screen and its choices (id, enabled, label). */
    dial: () => { const i = villageInfoNow(); return { screen: visitScreen, talk: !!talk, build: !!dockBuild, timber: dockProg.timber, choices: i ? visitRowsNow().map((c) => ({ id: c.id, enabled: c.enabled, label: c.label })) : [] } },
    /** Q347, for screenshots: set up and start an action scene. board: next to the nearest waiting camp, Interact once; home: one of village `vi`'s lost aboard, docked there, Bring home; shout: off village `vi`'s first site, shout. */
    sceneNow: (kind: 'board' | 'home' | 'shout', vi = 1): boolean => {
      if (!world) return false
      if (kind === 'board') {
        const st = campList.filter((c) => !rescuedSet.has(c.id)).sort((a, b) => Math.hypot(a.x - sim.x, a.z - sim.z) - Math.hypot(b.x - sim.x, b.z - sim.z))[0]
        if (!st) return false
        resetDock(); sim.x = st.x + 7; sim.z = st.z + 3; sim.vx = sim.vz = 0; cam.snap(); forceInteract = 1; return true
      }
      if (kind === 'home') {
        const st = strandedList.find((c) => c.home === vi && !homeList.includes(c.id))
        if (!st) return false
        dockProg.built[vi] = Math.max(1, dockProg.built[vi] ?? 0); setVillage(undefined)
        if (!rescued.includes(st.id)) { rescued.push(st.id); rescuedSet.add(st.id); applyRescue({ aboard: rescued, home: homeList }) }
        const w = world!.villages[vi]!, f = dockFrame(w.village, vi, 0)
        if (!f) return false
        if (!discovery.found.includes(vi)) discovery.found.push(vi)
        jumpWatch.respawn('player'); dockAt(dock, f); applyDockPose({ ...f.moor, vx: 0, vz: 0 }); cam.snap(); openVisit(vi, false); return true
      }
      if (kind === 'shout') {
        const w = world.villages[vi], site = w?.village.sites.find((st) => !st.built)
        if (!w || !site) return false
        resetDock(); sim.x = site.quay.x + site.out[0] * 8 - site.along[0] * 45; sim.z = site.quay.z + site.out[1] * 8 - site.along[1] * 45; sim.heading = Math.atan2(-site.along[0], -site.along[1]); sim.vx = sim.vz = 0; cam.yaw = sim.heading; cam.snap()
        if (!discovery.found.includes(vi)) discovery.found.push(vi)
        startShout(vi); return true
      }
      return false
    },
    vig: () => (vig ? { kind: vig.kind, t: vig.t, length: vig.length, line: vignetteLine(vig) } : undefined),
    fireworksNow: (vi: number, big = true) => fireworksAt(vi, big),
    /** For screenshots: the camera on village `vi` from `dist` m, looking up a little (the fireworks over it). */
    fireworksView: (vi: number, dist = 140) => { const v = world?.villages[vi]?.village; if (!v) return; cam.target = vec3(v.cx, heightAt(SEED, v.cx, v.cz) + 20, v.cz); cam.pitch = 0.05; cam.distance = dist; cam.snap() },
    fireworks: () => ({ shows: fireworks.shows.length, shells: fireworks.shells.length, sparks: fireworks.sparks.length }),
    build: () => { const b = dockBuild, st = b && world?.villages[b.vi]?.village.sites.find((x) => x.slot === b.slot); return b ? { t: b.t, pieces: b.pieces.length, models: b.pieces.map((p) => p.piece.model), bars: b.bars, shipToQuay: st ? Math.hypot(st.quay.x - sim.x, st.quay.z - sim.z) : -1, camDist: cam.distance } : undefined },
    /** For screenshots: every village's dock sites (built or not; an unbuilt one is drawn as a broken dock). */
    sites: () => world ? world.villages.map((v, vi) => ({ vi, sites: v.village.sites })) : [],
    /** Q238 slice 4, for screenshots and the Almanac picture: empties the skiff bubble and moors one skiff (`hull`, default a sail boat) at the `side` (1 / -1) end of houseboat village `mi`'s quay for a long stay. Returns its place. */
    marinaSkiff: (mi = 0, side: 1 | -1 = 1, hull: 'row' | 'speed' | 'fishing' | 'sail' | 'canoe' = 'sail'): { x: number; z: number; heading: number } | undefined => { skiffs = newSkiffs(); const k = moorAtMarina(skiffs, SEED, mi, side, hull); return k && { x: k.x, z: k.z, heading: k.heading } },
    /** Q799, for screenshots and tests: a skiff of `hull` lying at the first supply keeper's mooring (the scene's skiffs are cleared); returns its place, or undefined with no keeper. */
    keeperSkiff: (hull: 'row' | 'speed' | 'fishing' | 'sail' | 'canoe' = 'sail'): { x: number; z: number; heading: number } | undefined => { const c = skiffCtx(), k = c.keepers?.[0]; if (!k) return undefined; skiffs = newSkiffs(); const m = moorAtKeeper(skiffs, c, k, hull); return m ? { x: m.x, z: m.z, heading: m.heading } : undefined },
    keepers: () => keepersNow().map((k) => ({ key: k.key, vi: k.vi, tower: k.l.id, spot: k.spot, stand: keeperStand(k) })),
    teleport: (x: number, z: number, heading: number, refill = true) => { shotAim = undefined; resetDock(); sim.x = x; sim.z = z; sim.heading = heading; sim.vx = sim.vz = 0; if (skiffsOn && refill) skiffs = fillSkiffs(SEED, skiffCtx()); cam.snap() },
    /** For screenshots: give the ship this speed (m/s) along its heading. */
    setSpeed: (v: number) => { const [fx, fz] = forward(sim.heading); sim.vx = fx * v; sim.vz = fz * v },
    /** For checks: where the ship is stopped relative to the circles. */
    topDown: () => { cam.pitch = 1.5; cam.distance = 22 },
    /** Q374, for tests and screenshots: the vessel the player sails (saved with the world) and where the new game put it, with the distance to the home village. */
    vessel: () => { const v = world?.villages[0]?.village; return { vessel: playerVessel, dinghy: !!sim.dinghy, sailboat: !!sim.sailboat, cls: vesselCls(), x: sim.x, z: sim.z, heading: sim.heading, tod: wrapDay(dayTime), homeDist: v ? Math.hypot(sim.x - v.cx, sim.z - v.cz) : -1, saved: loadVessel(BASE_SEED), camDist: cam.distance } },
    sim: () => ({ ...sim, t: simTime, in: lastIn }),
    /** The trade ships' (and the skiffs') placements and states right now (they are simulated, not clock-driven). */
    /** For screenshots: every vessel drawn now (traders, skiffs, a scene's line-up): id, hull, position and heading. */
    fleet: () => fleetItems.filter((i): i is FleetItem => !!i).map((i) => ({ id: i.id, hull: i.hull, x: i.p.x, y: i.p.y, z: i.p.z, heading: i.p.heading })),
    /** For screenshots: the camera orbits this point instead of the ship (no arguments: back to the ship). */
    focus: (x?: number, y?: number, z?: number) => { cam.target = x === undefined ? ship : vec3(x, y ?? 0, z ?? 0); cam.snap() },
    /** For checks: how many characters are drawn. */
    characters: () => characterView?.alive() ?? -1,
    /** For perf checks: drop the character view (and never build it again) to compare the frame rate without it. */
    charactersOff: () => { charactersBanned = true; characterView?.destroy(); characterView = undefined },
    traffic: () => ({ tick: traffic.tick, ships: npcPlacements, states: traffic.ships.map((t) => ({ id: t.id, route: t.route, leg: t.leg, along: t.along, behaviour: t.behaviour, speed: t.speed })), npcColliders: npcHash.all.length, skiffs: skiffs.skiffs.map((k) => ({ id: k.id, hull: k.hull, x: Math.round(k.x), z: Math.round(k.z), behaviour: k.behaviour })) }),
    /** Time of day (s into the day), the lights on, and a way to set the time (screenshots, checks). */
    time: () => ({ tod: wrapDay(dayTime), lights: lightsOn(), shipLights: shipLightsOn(), shipLanterns: settings.shipLanterns, lanterns: lanternPoints.length, t: simTime }),
    setTime: (tod: number) => { dayTime = tod; daylight = applyDaylight(dayTime, true, localDust(), camDistNow()) },
    /** Q681: the sand time (s) and how far (m) the dunes have drifted; setSand moves the dunes to a sand time and remeshes every chunk. */
    sand: () => ({ t: sandTime(), drift: sandDriftAt(sandTime()), remesh: { ...remeshStats } }),
    /** Q834: the worst height step (m) between neighbouring chunks' shared edges, and how many chunk pairs have one over 1 mm (a crack the sky can show through). */
    seams: () => { let worst = 0, bad = 0, pairs = 0, at: number[] = []; for (const [key, a] of chunks) { const [x, z] = key.split(',').map(Number) as [number, number]; for (const [dx, dz] of [[1, 0], [0, 1]] as const) { const b = chunks.get(`${x + dx},${z + dz}`); if (!b) continue; pairs++; let w = 0; for (let k = 0; k < N; k++) w = Math.max(w, Math.abs((dx ? a.heights[k]![N - 1]! - b.heights[k]![0]! : a.heights[N - 1]![k]! - b.heights[0]![k]!)) * MAX_HEIGHT); if (w > 0.001) bad++; if (w > worst) { worst = w; at = [(x + dx) * CHUNK, (z + dz) * CHUNK] } } } return { worst, bad, pairs, at } },
    /** Q715: Edith (her place, how much of her shows now, the ground under her, the swell's next low point and period). */
    edith: () => { const e = edithSite(SEED); if (!e) return undefined; const g = heightAt(SEED, e.x, e.z); return { ...e, ground: g, shown: edithShown(e, g), next: nextPeak(e, sandTime()), first: firstPeak(e), period: swellPeriod() } },
    /** Q715: moves the dunes to `lead` s before the swell's next low point (her next window; she stands out from about 2 min before it). Returns the sand time, or undefined without an Edith. */
    edithWindow: (lead = 60) => { const e = edithSite(SEED); if (!e) return undefined; const t = Math.max(0, nextPeak(e, sandTime() + lead) - lead); (window as unknown as { __spike: { setSand(t: number): void } }).__spike.setSand(t); return t },
    setSand: (t: number) => {
      setSandTime(Math.max(0, t))
      for (const [key, hm] of chunks) { const [x, z] = key.split(',').map(Number) as [number, number]; trailView?.detach(x, z); hm.destroy() }
      chunks.clear()
      updateChunks()
    },
    /** For screenshots and checks (Q235): the dust override (0..1; no argument = live weather) and the dust level now. */
    setDust: (d?: number) => { dustOverride = d; daylight = applyDaylight(dayTime, true, localDust(), camDistNow()) },
    dust: () => ({ now: currentDust(), override: dustOverride, weather: { ...weather }, motes: dustMoteCount(), storm: stormHere, local: localDust() }),
    /** Q760: test hook: false draws everything as before Q760 (screenshots' BEFORE pictures); true is the game's own. */
    stormHide: (on: boolean) => { stormHideOn = on; stormHideReset(stormClock) },
    /** Q760: how long the last / the longest refresh of the storm masks took (ms). */
    stormHideStats: () => ({ ms: stormHideMs, max: stormHideMsMax }),
    /** Q760: how many prop instances (trees, rocks, houses, crops, logs) the storms are hiding now, for checks and screenshots. */
    stormHidden: () => maskedSets().reduce((n, ps) => n + ps.maskedCount(), 0),
    storms: () => ({ on: stormsOn, here: stormHere, region: !!storms.region, puffs: stormPuffs.length, puff0: stormPuffs[0] ? { ...stormPuffs[0] } : null, strengthAt: (x: number, z: number) => stormStrengthAt(storms, x, z), list: storms.list.map((t) => ({ ...t })), next: storms.next }),
    spawnStorm: (kind: 'coming' | 'top', tier: StormTier = 'dust') => { if (!stormsOn) return false; if (kind === 'top') spawnStormOnTop(storms, sim.x, sim.z, windNow(), tier); else spawnStormComing(storms, sim, windNow(), tier); return true },
    /** Q558 S5: the Fury's state for checks and screenshots: the pick-up (`carry`), the rings waiting, the bolts drawn, the flash. `lift` starts the pick-up now (once per Fury); `strike(dx, dz)` puts a ring that far from the ship (the bolt falls TUNING.fury.ringTime s later). */
    fury: () => ({ carry: carry ? { t: carry.t, dur: carry.dur, x0: carry.x0, z0: carry.z0, x1: carry.x1, z1: carry.z1, lift: carryPoseNow.lift } : null, rings: lightning.rings.map((r) => ({ ...r })), bolts: bolts.map((b) => ({ ...b })), flash: flashK, hull: playerHull, ok: furyOk() }),
    furyLift: () => { const f = storms.list.find((q) => q.tier === 'fury'); if (!f || carry) return false; f.carried = false; beginCarry(f); return true },
    furyStrike: (fwd: number, side: number, t: number = TUNING.fury.ringTime) => { const [fx, fz] = forward(sim.heading), [rx, rz] = right(sim.heading); lightning.rings.push({ id: ++lightning.n, x: sim.x + fx * fwd + rx * side, z: sim.z + fz * fwd + rz * side, t }); return lightning.rings.length },
    /** A bolt drawn now `fwd` m ahead and `right` m to the right of the ship (screenshots; no damage, no sound). */
    furyBolt: (fwd: number, side: number) => { const [fx, fz] = forward(sim.heading), [rx, rz] = right(sim.heading), x = sim.x + fx * fwd + rx * side, z = sim.z + fz * fwd + rz * side; bolts.push({ x, z, y: heightAt(SEED, x, z), age: 0.02, id: ++lightning.n }); return bolts.length },
    setFreeze: (on: boolean) => { if (freeze.frozen !== on) toggleFreeze(freeze); return freeze.frozen },
    /** Steps the scene's script without rendering (for screenshots at a given scene time). */
    advance: (seconds: number) => { for (let i = 0; i < seconds * 60; i++) { if (propStream && i % 10 === 0) updatePropSets(Infinity); updateTraffic(); updateGhost(); stepAgents(ghostClock()); stepAnimalsNow(ghostClock()); stepPetsNow(ghostClock()); if (trainsState && trainCtx) { trainCtx.viewer = { x: sim.x, z: sim.z }; trainCtx.eye = endingEye(); trainCtx.served = lifeNow()?.served; trainCtx.slowFor = trainSlowFor(); trainCtx.holdTrain = trainHold(); stepTrains(trainsState, trainCtx, worldDt(freeze, 1 / 60)) }; applyTrainPilot(); const lapse = trainsState && trainLapsing(trainDock) && !freeze.frozen ? catchLapseTicks() : 0; const tr = trainKinematic(trainDock) || trainPilot ? runTrainFlow({ offer: undefined, holdDown: false, busy: false, skip: takeSkip() && trainKinematic(trainDock), lapse }) : undefined; if (tr?.pose) { applyDockPose(tr.pose); if (lapse > 0 || tr.events.some((e) => e.type === 'aborted')) jumpWatch.respawn('player') }; if (tr) for (const e of tr.events) onTrainEvent(e); if (trainKinematic(trainDock) || tr?.pose) { /* the train flow has the ship */ } else if (kinematic(dock)) { const dr = stepDock(dock, { offer: undefined, holdDown: false, busy: false, skip: takeSkip(), plan: () => 'blocked', unplan: () => planUndockingNow(dock.frame!), blocked: false, ship: { x: sim.x, z: sim.z, heading: sim.heading, speed: speedOf(sim) }, dt: 1 / 60 }); if (dr.pose) applyDockPose(dr.pose); for (const e of dr.events) onDockEvent(e) } else stepShip(sim, SCENE ? SCENE.script(simTime) : { steer: 0, gearDelta: 0, brake: 0 }, windNow(), SEED, 1 / 60, colliders); updateSandFish(1 / 60); spinLighthouses(1 / 60); paintTrails(trails, fxVessels(), 1 / 60); paintAnimals(); simTime += 1 / 60; fellBroken(); pickUpLogsNow(dock.phase === 'idle'); tickRegrow(1 / 60) } },
    /** For screenshots and checks (Q261): the animals now (groups with their mode and position, the pastures' grass, the school) and a way to hold the sim for `s` seconds (without rendering). */
    animals: () => agents.animals ? { herds: agents.animals.herds.map((h) => ({ id: h.id, species: h.species, mode: h.mode, count: h.count, x: Math.round(h.x), z: Math.round(h.z), pasture: h.pasture })), cats: agents.animals.cats.map((c) => ({ id: c.id, species: c.species, mode: c.mode, count: c.count, hunger: Math.round(c.hunger * 100) / 100, cool: Math.round(c.cool), x: Math.round(c.x), z: Math.round(c.z) })), grass: agents.animals.grass.map((g) => Math.round(g * 100) / 100), pastures: getPastures(SEED), drawn: animalView?.alive(), fish: schoolState.school?.fish.map((f) => ({ x: Math.round(f.x), z: Math.round(f.z), leap: f.leap })) } : undefined,
    /** For screenshots: the first n travellers are aboard at once (in memory; nothing saved). */
    setRescued: (n: number) => { applyRescue({ aboard: strandedList.slice(0, n).map((t) => t.id), home: [] }); boarding = undefined; landing = undefined },
    /** For screenshots and checks (Q280): sets who is aboard and who is home (site ids; in memory only), and reports the homecoming now: the hint, the landing in progress, each village's people count. */
    setRescue: (aboard: number[], home: number[]) => { applyRescue({ aboard, home }); boarding = undefined; landing = undefined },
    homecoming: () => ({ aboard: [...rescued], home: [...homeList], landing, hint: landHint, villages: (world?.villages ?? []).map((_, vi) => ({ vi, people: agentPeople[vi]?.length ?? 0, agents: agents.villages[vi]?.agents.length ?? 0, ...(villageProgress(SEED, vi, { home: homeList })) })), homes: strandedList.map((s) => s.home), piers: (world?.villages ?? []).map((w) => { const v = w.village, pier = ofKind(v, 'pierEnd')[0], st = pier ? standsOf(v, pier)[0] : undefined; return st ? { x: st.x, y: st.y, z: st.z } : undefined }) }),
    /** For screenshots and checks: the stranded camps, who is aboard, who is boarding, and what Interact would do now. */
    /** The rifts of this scene's seed (Q258), for the screenshots: the widest point of each. */
    /** Q758: starts the swallow now at the ship's place, as if it had gone into a lip it faces (tools and tests). */
    swallow: () => { if (fall || outScene) return false; const [fx, fz] = forward(sim.heading); startSwallow({ x: sim.x, z: sim.z, nx: -fx, nz: -fz }); return true },
    /** Q758: the swallow's state for checks: the fall, the hull, the scene, the dock, where the ship is. */
    riftFall: () => ({ fall: fall ? { t: fall.t, dur: fall.dur, lift: fallShown.lift } : null, hull: playerHull, scene: outScene?.swallow ? { vi: outScene.swallow.vi, woke: outScene.s.woke !== undefined, i: outScene.s.i, black: sceneBlack(outScene.s), text: outScene.s.beats[outScene.s.i]?.text, sub: outScene.s.beats[outScene.s.i]?.sub } : null, dock: dock.phase, dockVi: dock.vi, x: sim.x, z: sim.z, speed: Math.hypot(sim.vx, sim.vz), villages: world ? world.villages.map((w, vi) => ({ vi, x: w.village.cx, z: w.village.cz, docks: w.village.docks.length })) : [] }),
    rifts: () => getRifts(SEED).map((r) => { const i = r.hw.indexOf(Math.max(...r.hw)); return { x: r.x[i]!, z: r.z[i]!, hw: r.hw[i]!, index: r.index } }),
    /** The Ridge Line (Q260) of this scene's world, for the screenshots: the line's ends and middle, the trains and the passengers' census. */
    trains: () => trainsState ? { trains: trainsState.trains.map((t) => ({ kind: t.kind, x: Math.round(t.x), z: Math.round(t.z), v: Math.round(trainSpeed(t) * 100) / 100, wx: Math.round(t.wx), wz: Math.round(t.wz), plan: t.plan ? t.plan.pts.length / 4 : 0 })), runners: trainsState.runners.map((r) => ({ vi: r.vi, ph: r.ph, x: Math.round(r.x), z: Math.round(r.z), v: Math.round(r.v * 10) / 10 })), census: census(trainsState), clock: Math.round(trainsState.clock) } : undefined,
    /** Q238 (screenshots): puts train `i`'s head at (x, z) heading `h` (the routes are replanned from there); false without trains. */
    placeTrain: (i: number, x: number, z: number, h: number) => { const t = trainsState?.trains[i]; if (!t || !trainCtx) return false; placeTrain(trainCtx, t, x, z, h, 300); return true },
    /** Where train `i`'s middle is (for the screenshots' camera focus). */
    trainAt: (i: number, d = 20) => { const t = trainsState?.trains[i]; if (!t) return undefined; const p = bodyPoint(t, d); return { x: p.x, z: p.z, y: heightAt(SEED, p.x, p.z) } },
    /** The lighthouses (Q268) of this scene's seed, for the screenshots: position, tower base height, lamp position and where the beam points now. */
    /** Q769 slice 1: sets the in-memory repaired state of the broken lighthouse(s) (the builder's save is slice 2): the lamp room and roof stand on the tower again (no tilt, no fallen colliders), and the ruins photo requests are withdrawn silently. */
    repair: () => ({ offer: repairOfferNow, interact: interactNow, pile: repairPile, aboard: dockProg.timber, stage: builderStage(charStates), scene: repairScene ? { t: repairScene.t, bars: repairScene.bars, knocked: repairScene.knocked } : undefined, opStage: operatorStage(charStates), lamp: lampScene ? { t: lampScene.t, bars: lampScene.bars, lit: lampScene.lit } : undefined, nwSpot: (() => { const l = nightWatchNow(); return l ? nightWatchSpotNow(l) : undefined })(), spot: (() => { const l = fallenNow(); return l ? repairSpotNow(l) : undefined })(), cam: { yaw: cam.yaw, pitch: cam.pitch, distance: cam.distance } }), // Q769 slice 3: the work spot's offer and the cinematic, for tests and screenshots
    setNightWatchLit: (on: boolean) => { nightWatchLit = on; applyRepairNow(); return { lit: allLitNow(), want: liftWant, region: !!storms.region } }, // (Q768: lights the whole lighthouse in memory; with the other rebuilt, the storm lifts)
    setLighthouseRepaired: (on: boolean) => { charStates = withBuilderStage(charStates, on ? 3 : 0); if (world) keepersChanged([builderOf(world)?.vi ?? 0]); applyRepairNow(); if (on) withdrawRuinsPhotos(); return builderStage(charStates) },
    lighthouses: () => lighthouseList.map((l) => ({ id: l.id, source: l.source, x: l.x, z: l.z, baseY: l.baseY, lamp: lampPos(l), angle: beamAngle(l, lighthouseSpin()), lit: l.lit, broken: l.broken, repaired: l.repaired })),
    /** Q238: the houseboat villages (marinas) of this scene's seed, for the screenshots and tests: place, size, the walkway's end, the mooring, the houseboats and the marks the maps show now. */
    race: () => ({ phase: race?.phase, vi: race?.vi, next: race?.next, t: race?.t, voided: race?.voided, vessel: race?.vessel, hud: raceHudNow(), quitT: raceQuitT, offer: interactNow?.kind, mark: raceMarkNow(), want: raceWant, book: raceBook, courses: TERRAIN_DUNES() ? [] : getCourses(SEED).map((c) => ({ vi: c.vi, name: c.name, length: Math.round(c.length), marks: c.marks.map((m) => ({ x: Math.round(m.x), z: Math.round(m.z), heading: m.heading, half: m.half, kind: m.kind })) })) }), // Q239: the race state for tests and screenshots
    raceGates: () => raceGates?.count() ?? 0, // (Q239 gates redesign: how many race pieces stand)
    raceArm: (vi: number) => { race = armRace(vi, playerVessel); raceQuitT = 0; raceQuitLatch = false }, // (Q239: arm a race at once, as the Mayor's row does at the undocking)
    raceSet: (p: Partial<Race>) => { if (race) Object.assign(race, p) },
    raceBookSet: (b: RaceBook) => { raceBook = b },
    photoRequests: () => ({ book: photoBook, kinds: [...photoKindsNow()], ladders: world ? world.villages.map((_, vi) => (marinaOfVi(vi) === undefined ? photoLadderNow(vi) : [])) : [], camera: cameraNow(), night: daylightAt(ghostClock()).night }),
    /** Q802 (tests, screenshots): the world's trophies (fixed spots; a liner's with where it is now), what is found and paid, and the spyglass's candidates among them. */
    trophies: () => ({ list: world ? getTrophies(world.seed) : [], places: trophyPlacesNow(), book: trophyBook, info: trophyInfoNow(), status: trophyStatus() }),
    trophyBookSet: (b: TrophyBook) => { trophyBook = b },
    /** Q802 (tuning a liner's deck spot from a screenshot run): sets where the trophy rides on a liner hull (the placement is rebuilt). */
    /** Q802 (debugging a cup that the glass does not name): is trophy `id` hidden from the glass's eye now with the colliders, for each own radius in `owns`? */
    trophyHides: (id: number, owns: number[]) => { const t = world ? getTrophies(world.seed)[id] : undefined, eye = glassEyeNow(), p = trophyPlacesNow().find((q) => q.id === id); return t && p ? owns.map((o) => sightHidden(SEED, eye.x, eye.y, eye.z, { x: p.x, y: p.y + cupMid(), z: p.z }, colliders, -1, o)) : [] },
    trophyTune: (hull: 'liner' | 'linerSmall', v: { bow?: number; side?: number; up?: number }) => { Object.assign(TUNING.trophies.liner[hull], v) },
    /** Q801 (screenshots): what the glass could name right now (key, name, distance). */
    glassCands: () => glassCandidates().map((c) => ({ key: c.key, name: c.name, d: Math.round(Math.hypot(c.x - sim.x, c.z - sim.z)) })),
    marinas: () => ({ list: TERRAIN_DUNES() ? [] : getMarinas(SEED).map((m) => ({ index: m.index, name: m.name, size: m.size, x: m.x, z: m.z, yaw: m.yaw, cx: m.cx, cz: m.cz, reach: m.reach, uEnd: m.uEnd, harbor: m.harbor, quay: m.quay, walkEnd: m.walkEnd, houses: m.houses.map((h) => { const [x, z] = marinaPoint(m, h.u, h.v); return { model: h.model, u: h.u, v: h.v, side: h.side, length: h.length, x, z, y: heightAt(SEED, x, z) } }), lanterns: m.lanterns, groundY: heightAt(SEED, m.cx, m.cz) })), marks: marinaMarks() }),
    /** The outcrops (rock villages, Q286) of this scene's seed, for the screenshots: centre, size, top height, the foot of the staircase and the spots. */
    outcrops: () => getOutcrops(SEED).map((o) => ({ index: o.index, x: o.x, z: o.z, w: o.w, d: o.d, tiers: o.tiers, baseY: o.baseY, top: outcropGround(o, o.x, o.z), stairs: o.stairs, spots: o.spots })),
    /** For screenshots and checks (tools/screenshots.mjs `outcrop-life`): the rock villages' people now (pose, goal, node ids) and each outcrop's walk graph. */
    outcropLife: () => outcropFolk.map((ctx, oi) => { const sv = agents.outcrops?.[oi]; return { index: ctx.o.index, nodes: walkGraphOf(ctx.o).nodes, people: (sv?.agents ?? []).map((a, i) => { const q = inhabitantPose(a, ctx.people[i]!, ctx, ghostClock(), 0); return { key: q.key, model: q.model, goal: a.goal, from: a.from, to: a.to, clip: q.clip.name, x: q.x, y: q.y, z: q.z, rotY: q.rotY } }) } }),
    /** The forests (Q289) of this scene's seed, for the screenshots: centre, widest reach, vertex radii and the posts. */
    forests: () => getForests(SEED).map((f) => ({ index: f.index, x: f.x, z: f.z, rMax: f.rMax, R: f.R, posts: f.posts })),
    /** For screenshots and checks (tools/screenshots.mjs `forest-life`): the people on the forests' posts now (goal, clip, turn). */
    /** For screenshots and checks (Q238 slice 3): the people of the houseboat villages now (goal, node, clip, whether she is drawn). */
    marinaLife: () => marinaFolk.map((ctx, mi) => { const sv = agents.marinas?.[mi]; return { index: ctx.m.index, nodes: ctx.graph.nodes.length, people: (sv?.agents ?? []).map((a, i) => { const q = marinaPose(a, ctx.people[i]!, ctx, villageClock(marinaVi(ctx.m.index)), 0); return { key: q.key, model: q.model, role: ctx.people[i]!.role, goal: a.goal, tired: a.tired, clip: q.clip.name, visible: q.visible, x: q.x, y: q.y, z: q.z, rotY: q.rotY } }) } }),
    forestLife: () => forestFolk.map((ctx, fi) => { const sv = agents.forests?.[fi]; return { index: ctx.f.index, people: (sv?.agents ?? []).map((a, i) => { const q = folkPose(a, ctx.people[i]!, ctx, sim); return { key: q.key, model: q.model, kind: ctx.people[i]!.kind, goal: a.goal, clip: q.clip.name, x: q.x, y: q.y, z: q.z, rotY: q.rotY } }) } }),
    stranded: () => ({ sites: strandedList.map((t) => ({ id: t.id, x: t.x, y: t.y, z: t.z, face: t.face })), rescued: [...rescued], home: [...homeList], boarding, hint: boardHint }),
    /** For screenshots: put the camera `yaw` radians round from behind the ship, at `pitch` and `distance`, and keep it there. */
    // Pavel 2026-11-30 (src/sim/clearView.ts): stand the ship where the camera sees (tx, ty, tz) past the ground and the big rocks, and point the camera at it. `o` overrides the search (ranges, pitches,
    // distance, prefer, stopShort...); `apply` false only reports. Returns the view (clear < 1 when nothing tried was clear) or undefined (nowhere to stand).
    clearView: (tx: number, ty: number, tz: number, o: Partial<ClearViewOpts> = {}, apply = true) => {
      const K = TUNING.camera
      const v = findClearView({
        groundAt: (x, z) => heightAt(SEED, x, z),
        occluders: colliders,
        canStand: (x, z) => isOpen(SEED, x, z) && !(colliders && nearby(colliders, x, z, 6).some((c) => c.kind !== 'ship' && c.kind !== 'rift' && Math.hypot(c.x - x, c.z - z) < c.r + 6)),
      }, { target: { x: tx, y: ty, z: tz }, ranges: [34, 45, 60, 80], pitches: [0.15, 0.25, 0.35, 0.45, 0.55, 0.7, 0.85, 1], distance: 34, pivotUp: cam.pivotOffset.y, fovHalf: (fovShownNow ?? fovNow ?? TUNING.spyglass.fovBase) * Math.PI / 360, groundClearance: K.groundClearance, minRadius: K.occlusionMinRadius, occlusionMargin: K.occlusionMargin, ...o })
      if (v && apply) {
        resetDock(); sim.x = v.x; sim.z = v.z; sim.heading = v.yaw; sim.vx = sim.vz = 0
        TUNING.camera.swingDelay = 1e9; TUNING.camera.distanceMin = Math.min(TUNING.camera.distanceMin, o.distance ?? 34)
        cam.yaw = v.yaw; cam.pitch = v.pitch; cam.distance = o.distance ?? 34; lift = 0; occlusion.occl = 1; shotAim = v.aim; cam.snap()
      }
      return v
    },
    /** Q818 S2 shots: the orbit camera looks at the ground point (x, z) instead of at the ship; the render centre follows it (cleared by the next camera reset or teleport). Harmless in production: like clearView it is only reachable from the console. */
    aimView: (x: number, z: number) => { shotAim = { x, y: heightAt(SEED, x, z) + 6, z } },
    view: (yaw: number, pitch: number, distance: number) => { shotAim = undefined; TUNING.camera.swingDelay = 1e9; TUNING.camera.distanceMin = Math.min(TUNING.camera.distanceMin, distance); cam.yaw = sim.heading + yaw; cam.pitch = pitch; cam.distance = distance; lift = 0; occlusion.occl = 1; cam.snap() },
  }
  loadingMark('ready')
}

// Rumble must never outlive the page being in view (PLAN §4 haptics).
const haptics = createHaptics({
  actuators: () => (navigator.getGamepads?.() ?? []).flatMap((p) => (p?.vibrationActuator ? [p.vibrationActuator as unknown as Actuator] : [])),
  now: () => performance.now(),
})
let stopLog = 0
/** Player settings (src/settings.ts): rumble strength (0 % = off), invert look, controls panel. Changed by the pause menu and Triangle / C (panel). */
let settings: Settings = loadSettings()
const menu = newMenu()
/** The menu layout for the rows shown now (the report row comes and goes). */
const menuLay = (touch = touchWidgets()): ReturnType<typeof menuLayout> => menuLayout(mainCanvasSize.x, mainCanvasSize.y, touch, touchDom?.layout().scale ?? 1, layoutRows(touch, pauseItems(touch)), menu.scroll, layoutTail(pauseItems(touch)))
/** Mouse in the menus (Pavel, 2026-11-15; not in ?touch mode, where the mouse is a finger and touchDom reads it). `mouseSwallow`: a click went to a menu or the map, so until the button is up it must not orbit the camera. Hover moves the selection only on real pointer MOVEMENT (a stationary pointer never fights the keys). */
let mouseSwallow = false
let lastFocusT = -1e9 // when the window last gained focus: the click that focuses it must not also resume the game (review L2)
try { window.addEventListener('focus', () => { lastFocusT = performance.now() }) } catch { /* no DOM */ }
try { window.addEventListener('keydown', (e) => { if (e.code === 'Tab' && (pause.paused || questsOpen)) e.preventDefault() }) } catch { /* no DOM */ } // Q362: Tab / Shift+Tab switch the pause menu's tabs, not the browser's focus
const mouseMoved = (): boolean => mouseDeltaScreen.x !== 0 || mouseDeltaScreen.y !== 0
/** Q646: the About text's row in the open tab's list (-1 = another tab): menuPick takes its whole box as the row. */
const aboutRow = (touch = touchWidgets()): number => pauseItems(touch).indexOf('aboutText')
/** Q646: a drag on the About text (mouse button or finger went down on it): where it started and the first line shown then; `live` once it moved past the tap slop (a finger that wobbles while tapping must not scroll). */
let aboutDrag: { y: number; top: number; live: boolean } | null = null
const wheelStep = (): -1 | 0 | 1 => (mouseWheel > 0 ? 1 : mouseWheel < 0 ? -1 : 0)
/** The pointer cursor over a clickable menu row, the normal arrow elsewhere (the canvas shows no custom cursor; only written when it changes). */
let cursorNow = '', cursorWant = ''
/** Pavel 2026-11-26: "hide the mouse on desktop once the game starts": no pointer while sailing / walking / a cinematic / looking round (a drag still orbits the camera). It comes back for 2 s whenever the mouse moves with no button down (to reach a clickable thing), over a clickable row (`cursorWant` set), and in every menu, the map and the Logbook (their own modes). */
const CURSOR_SHOW = 2000
let cursorSeenAt = -1e9
const HIDE_MODES = new Set(['play', 'debug', 'cinematic', 'look'])
function cursorFor(want: string): string {
  if (want || touchWidgets() || titleUp || !HIDE_MODES.has(claudeMode)) return want
  if (mouseMoved() && !mouseIsDown(0) && !mouseIsDown(2)) cursorSeenAt = performance.now()
  return performance.now() - cursorSeenAt < CURSOR_SHOW ? '' : 'none'
}
const setCursor = (c: string): void => { if (c !== cursorNow) { cursorNow = c; try { document.body.style.cursor = c } catch { /* no DOM */ } } }
let menuListPrev = menuItems(false, false, 0, false, DEBUG_OK, updateReady()), menuTabPrev = 0 // the row list the selection index refers to (and the tab it belongs to)
const pauseItems = (touch = touchWidgets()): ReturnType<typeof menuItems> => menuItems(touch, reportAvail(), menu.tab, soundRows(settings), DEBUG_OK, updateReady(), travelPlacesNow().length > 0) // the rows of the open tab (Q655: the Travel row only while there is a place to go)
/** Rumble strength (percent) times the tuning master gain, while the window is in front. */
const hapticsScale = (): number => (document.hasFocus() && !document.hidden ? TUNING.haptics.master * settings.rumbleStrength / 100 : 0)
/** Makes `next` the current settings: applies them to the game and saves them when they changed. */
function setSettings(next: Settings): void {
  const prev = settings
  settings = next
  haptics.muted = next.rumbleStrength === 0 // the Rumble row at 0 % is the off switch
  if (prev.rumbleStrength > 0 && next.rumbleStrength === 0) stopRumble()
  TUNING.camera.invertY = next.invertY
  showControls = next.touchHelp
  haptics.scale = hapticsScale()
  if (next.rumbleStrength > 0 && next.rumbleStrength !== prev.rumbleStrength) rumblePulse(0.6, 0.6, 180) // lets the player feel the new strength (also while paused)
  if (!prev.tiltSteering && next.tiltSteering) void enableTilt()
  qualitySaved = savedQuality(prev.quality, next.quality, qualitySaved)
  if (next.quality !== prev.quality) applyQualityMode(next.quality) // (a URL ?quality= override stops here: the player has chosen)
  if (JSON.stringify(prev) !== JSON.stringify(next)) saveSettings({ ...next, quality: qualitySaved }) // (a URL ?quality= override is never written)
}
const applySettings = (): void => setSettings({ ...settings })
/** Q759 (the pause menu's Reset settings row, pressed twice): clears the saved settings, the performance monitor's remembered quality and the music's resume point, then makes the defaults the live settings through setSettings (rumble, look, sound and music, minimap, quality...: everything reads `settings`) and starts the quality monitor over (level 0, no barred levels, no history). The saved game is not touched. */
let quietQuality = false // Q759: set while Reset settings applies the default quality: applyQualityMode says nothing
function resetAllSettings(): void {
  const defaults = resetSettings()
  audio.forgetResume()
  qualitySaved = defaults.quality // (a URL ?quality= override ends here: the player asked for the defaults)
  if (perf) { // the monitor starts over, at the level the default mode begins at (before setSettings, whose quality change reads it)
    perf.failedUntil = {}; perf.backoff = {}; perf.history = []
    perfAutoLevel = 0
    setMode(perf, defaults.quality, defaults.quality === 'auto' ? 0 : PRESET_LEVEL[defaults.quality], performance.now() / 1000)
    applyQualityCaps()
  }
  quietQuality = true // (no "Quality: ..." toast: the menu shows the row)
  setSettings(defaults)
  quietQuality = false
  if (fight?.aim) fight.aim.ui.ammo = defaults.cannonAmmo // (the aiming panel's remembered ammunition: else it would write the old one back)
  saveSettings(defaults) // (setSettings writes only a change; the entry is written afresh either way)
}
/** Tilt steering (src/input/tilt.ts): the neutral pose is wherever the phone is when it is switched on and each time the game resumes. */
const tilt = newTilt()
let tiltDom: ReturnType<typeof installTilt> | undefined
/** A finger lifted (a user gesture): where iOS may be asked for the motion permission, when tilt is saved as on or this tap hits the pause menu's Tilt row (the row's own toggle runs a frame later, outside the gesture). */
function tiltGesture(x: number, y: number): void {
  if (!tiltDom?.needsGesture() || !touchDom) return
  const onRow = pause.paused && !pause.map && touchWidgets() && (() => { const t = menuPick(menuLay(), mainCanvasSize.x, x, y, false, true, pauseItems(true).length, aboutRow(true)); return t.kind === 'row' && pauseItems(true)[t.row] === 'tilt' })()
  if (settings.tiltSteering || onRow) void enableTilt()
}
async function enableTilt(): Promise<void> {
  const st = (await tiltDom?.enable()) ?? 'unsupported'
  if (st !== 'ok') { notify(toastText(st === 'denied' ? 'tiltDenied' : 'tiltNoSensor'), 3); return }
  setTimeout(() => { if (settings.tiltSteering && !tiltDom?.got()) { notify(toastText('tiltNoMotion'), 3) } }, 1500)
}
/**
 * Q668: New game row is gone; New game (the main menu) and the test hook call this (was Reset map). Forgets every save of the current seed (free sailing only; a test scene never saved): the map and discoveries, the felled palms,
 * the trade ships' positions, the rescued travellers, the ship's place, the day clock and the vessel (Q374). Then the world is set up again exactly as at a first visit (docked at the home village in the sailboat with the intro, every
 * palm standing, fresh ships) through the same path as a scene switch.
 */
function resetEverything(): void {
  noticeHold = newNoticeHold()
  pendingRide = undefined // (Q597: a new world starts on no train)
  if (SCENE) { // a test scene never saved anything: restart the scene (not free sailing, which would load every save again)
    loadScene(SCENE)
    notify('Scene restarted', 2.5)
    return
  }
  const seed = world?.seed
  shelfNow = undefined; closeRetake()
  if (persistent && seed !== undefined) void photoStore.clear(seed) // (Q660 S1c: the world's kept photos go with the rest; async, nothing waits for it)
  const cleared = !persistent || seed === undefined ? true : [clearProgress(seed), clearFelled(seed), clearLogs(seed), clearRun(seed), clearTraffic(seed), clearRescue(seed), clearTrails(seed), clearAgents(seed), clearWeather(seed), clearTrains(seed), clearWaypoint(seed), clearDockProgress(seed), clearEvents(seed), clearPlayerLogo(seed), clearVessel(seed), clearPirates(seed), clearFight(seed), clearLossPending(seed), clearScatter(seed), clearPurse(seed), clearSkills(seed), clearStorms(seed), clearFinds(seed), clearStory(seed), clearAlmanac(seed), clearCargo(seed), clearCharacters(seed), clearRaces(seed), clearPhotoRequests(seed), clearTrophies(seed), clearRepairPile(seed), clearNamed(seed), clearBase(seed)].every(Boolean) // all thirty-three run, whatever one returns
  persistent = false // setVillage's own save of the world being left must not write the old state back
  felledDirty = false
  progressDirty = false
  trailsDirty = false
  trailsSeed = undefined // the held trails belong to the world just wiped: the rebuild below loads (nothing)
  dockProgLoaded = undefined // (the dock progression too: back to the start, home's one dock)
  storyFlags = { intro: false } // (Q536: the first-sighting scenes play again in a reset world)
  namedBook = emptyNamedBook() // (Q771)
  almanac = emptyAlmanac() // (Q544: the Almanac starts empty again; loadScene backfills the home village)
  introPending = !UTOPIA_URL && !NO_INTRO // (Q475: a reset world plays the mayor's intro again; Q773: the opening's own Utopia is not the URL's)
  loadScene(undefined)
  notify(toastText(cleared ? 'resetDone' : 'resetFailed'), 2.5)
}
const stopRumble = (): void => { stopLog++; haptics.stopAll(); try { if (touchShown(devices)) navigator.vibrate?.(0) } catch { /* no vibration */ } }
/** A haptic pulse for the pad (haptics) and, while the touch widgets are the active device, the phone's vibration (Firefox Android has navigator.vibrate): min(ms, 80 x strong x strength), nothing when muted. */
function rumblePulse(strong: number, weak: number, ms: number): void {
  haptics.pulse(strong, weak, ms)
  if (!touchShown(devices) || !('vibrate' in navigator) || !document.hasFocus()) return
  const v = vibrationMs(strong, ms, haptics.muted, settings.rumbleStrength / 100)
  if (v > 0) try { navigator.vibrate(v) } catch { /* ignore */ }
}
window.addEventListener('blur', stopRumble)
window.addEventListener('gamepadconnected', stopRumble)
document.addEventListener('visibilitychange', () => { perfSkip = true; if (document.hidden) savePerfNow(); if (perf) noteDiscontinuity(perf, performance.now() / 1000); if (document.hidden) { stopRumble(); audio.suspend(); if (!titleUp) { if (!pause.paused && !pause.map) { autoPaused = true; autoPausedSel = menu.sel }; pause.paused = true }; saveMap(); uiSync() } else audio.resume() }) // a hidden tab pauses the game (and saves the map and the screen: no frame runs while hidden, so uiSync would never see the pause)
window.addEventListener('pagehide', () => saveMap())

/** Touch controls (Q251 stage 1, src/input/touch.ts): the widgets show only while the last input was a touch; pad or keys hide them, a touch brings them back. */
const touch = newTouch()
let touchDom: TouchDom | undefined
const devices = newDevices(navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys', FORCE_TOUCH)
const padWatch = newPadWatch()
let touchOut: TouchOut = consumeTouch(touch)
window.addEventListener('keydown', (e) => { if (isGameKey(e.code)) useDevice(devices, 'keys', touch) }) // not volume / media / modifier keys
const touchWidgets = (): boolean => touchShown(devices)
/** The legend page to show now: the saved choice, or by the active device while there is none (a phone starts with it hidden). */
const legendNow = (): LegendPage => resolveLegend(settings.mapLegend, touchWidgets())
/** The part of a legend page that is split into parts (Q370; not saved: a page opens on its first part). */
let legendPart = 0, legendPartPage: LegendPage = 'off'
let legendPanelKey = '', legendPanelNow: MapLayout | undefined
/** The map screen's layout now (Q449: the parchment, the map rectangle inside it, the legend written on its right, the footer; Q370: the legend never covers the map); recomputed only when the screen, the page, the part or the scale changes. */
function mapLayoutNow(): MapLayout {
  const page = legendNow(), touch = touchWidgets() && !!touchDom, tl = touch ? touchDom!.layout() : undefined, sc = tl ? tl.scale : 1, opts = { wind: TUNING.ship.windEnabled, trainPlan: TUNING.trains.showPlan }
  if (page !== legendPartPage) { legendPartPage = page; legendPart = 0 } // (another page: its first part)
  const key = `${mainCanvasSize.x}|${mainCanvasSize.y}|${page}|${legendPart}|${sc}|${opts.wind}|${opts.trainPlan}|${touch}`
  if (!legendPanelNow || key !== legendPanelKey) {
    legendPanelKey = key
    const btns = tl ? { x: tl.legend.x, y: tl.mapClose.y, w: tl.mapClose.x + tl.mapClose.w - tl.legend.x, h: tl.mapClose.h } : undefined
    legendPanelNow = mapLayout(mainCanvasSize.x, mainCanvasSize.y, page, legendPart, opts, tl?.mapClose, btns, sc)
  }
  return legendPanelNow
}

// --- Performance monitor and quality levers (Q294; src/sim/perf.ts decides, src/sim/quality.ts holds the ladder, src/render/perfProbe.ts measures) ---
/** ?quality=high|medium|low|auto forces a quality mode for testing (a debug override of the Quality setting): it holds from the start and is never saved; the player choosing a mode in the pause menu replaces it. */
const QUALITY_PARAM = PARAMS.get('quality')
const urlQuality: QualityMode | undefined = QUALITY_PARAM === 'high' || QUALITY_PARAM === 'medium' || QUALITY_PARAM === 'low' || QUALITY_PARAM === 'auto' ? QUALITY_PARAM : undefined
let qualitySaved: QualityMode = settings.quality // what is written to localStorage while a URL override is active
if (urlQuality) settings = { ...settings, quality: urlQuality }
const qualityMode: QualityMode = settings.quality
/** The canvas pixel ratio the game draws at with no cap. The engine's own default is 1 (NOT the device ratio), so that is today's look and the ladder's pixel-ratio steps change nothing until this is the device ratio: ?dpr=device tries that (what the steps are for). */
const DPR_BASE = PARAMS.get('dpr') === 'device' ? window.devicePixelRatio || 1 : 1
let pixelRatioApplied = 1 // what the engine is set to now (its default)
let forestKeepApplied = 1
const perfSaved = loadPerfSave() // (the level a fixed mode leaves in the save is what auto resumes from)
const perfBudget = (): number => (touchWidgets() ? TUNING.perf.budgetTouch : TUNING.perf.budgetDesktop)
perf = newPerf({ budgetMs: perfBudget(), mode: qualityMode, level: qualityMode === 'auto' ? perfSaved?.level ?? 0 : PRESET_LEVEL[qualityMode], failed: perfSaved?.failed ?? {}, history: perfSaved?.history })
let perfAutoLevel = perfSaved?.level ?? 0 // the level auto resumes at after a fixed mode
Object.assign(CAPS, capsFor(perf.level))
let qualityReduced = levelReduces(perf.level, DPR_BASE) // some effective cap is really lower than at level 0 (a pixel-ratio step does nothing while the base ratio is 1): the HUD label and the toasts care
if (CAPS.forestInteriorKeep !== forestKeepApplied) { forestKeepApplied = CAPS.forestInteriorKeep; setForestInteriorKeep(forestKeepApplied) } // (before the first tile is laid out)
/** The caps that live in the 3D renderer and the canvas: shadows (on, map size, range) and the pixel ratio (only touched when it changes). Level 0 = TUNING's own values. */
function applyRenderCaps(): void {
  render3D.shadows = CAPS.shadows
  render3D.shadowMapSize = Math.min(TUNING.render.shadowMapSize, CAPS.shadowMapSize)
  render3D.shadowRange = Math.min(TUNING.render.shadowRange, CAPS.shadowRange)
  const r = pixelRatioFor(DPR_BASE, CAPS.dprMax)
  if (r !== pixelRatioApplied) { pixelRatioApplied = r; setCanvasPixelRatio(r) }
}
/** Copies the current level's caps into CAPS and applies the ones that need an action (forest thinning, shadows, pixel ratio). */
function applyQualityCaps(): boolean {
  if (!perf) return false
  const next = capsFor(perf.level)
  const changed = capsDiffer(CAPS, next, DPR_BASE) // false for a step that changes nothing the player gets (the pixel ratio step while the base ratio is 1)
  Object.assign(CAPS, next)
  qualityReduced = levelReduces(perf.level, DPR_BASE)
  if (CAPS.forestInteriorKeep !== forestKeepApplied) { forestKeepApplied = CAPS.forestInteriorKeep; setForestInteriorKeep(forestKeepApplied) }
  applyRenderCaps()
  return changed
}
/** Writes the monitor's memory (the level AUTO is at, never a fixed mode's preset; the barred levels; the history). Also on a timer and when the page is hidden, so a reload keeps the backoff. */
const savePerfNow = (): void => { if (perf) { const sn = snapshot(perf); savePerfSave({ level: perf.mode === 'auto' ? sn.level : perfAutoLevel, failed: sn.failed, history: sn.history }) } }
window.addEventListener('pagehide', savePerfNow)
/** A report is ready (once per session, from the monitor): in a LOCAL run the pause menu offers 'Send performance report' (Q615: it goes to Claude) and a toast says so once; debug mode or ?perfreport offers it at any time. The published game offers neither (Pavel 2026-11-22: "keep it local for now"; a player-facing version is Q616). */
let reportReady = false
let debugSeen = false // debug mode (L1 / `) was held at some point this session: the report row stays available then (a latch, so the menu rows do not change while L1 is held)
/** Q631: the report was sent (or is on its way) this session: the row is gone (it comes back if the send failed). */
let reportSent = false
const reportAvail = (): boolean => !reportSent && reportOffered(DEBUG_OK, reportReady, debugSeen, PARAMS.has('perfreport'))
/** The monitor moved the level: copy the caps, apply the ones that need an action, tell the player, remember it. */
function onPerfEvent(ev: PerfEvent): void {
  if (!perf) return
  if (ev.kind === 'reportReady') { reportReady = true; if (DEBUG_OK) notify('Performance report ready: see the pause menu', 4); return } // (Q615: local runs only)
  if (applyQualityCaps() && import.meta.env.DEV) { notify(qualityToast(ev), 3) } // (a step that changes nothing visible says nothing; Pavel 2026-11-18: the quality toasts and the HUD label only in local runs)
  if (perf.mode === 'auto') { perfAutoLevel = perf.level; savePerfNow() }
}
/** The Quality setting changed (the pause menu row): fixed modes jump to their level and never move; auto resumes at the level it had and the monitor moves it again. */
function applyQualityMode(mode: QualityMode): void {
  if (!perf) return
  const sw = modeSwitch(perf, perfAutoLevel, mode)
  perfAutoLevel = sw.autoLevel
  setMode(perf, mode, sw.level, performance.now() / 1000)
  applyQualityCaps()
  if (mode === 'auto') savePerfNow()
  if (!quietQuality) notify(PAUSE_VALUE_TEXT.qualityChanged.replaceAll('{value}', qualityLabel(mode, perf.level).toLowerCase()), 2.5)
}
/** One reused sample and context (no per-frame allocation): filled by perfFrame at the end of every drawn frame. */
const perfCtx: FrameCtx = { key: '', chunks: 0, propTiles: 0, chars: 0, lights: 0, torches: 0, particles: 0, ships: 0, draws: 0, remesh: 0 }
const perfSample: FrameSample = { t: 0, dt: 0, cpu: 0, phases: probe.phases, ctx: perfCtx, measured: false }
let perfFrames = 0
let perfSkip = true // the first frame after a start or a tab switch is not fed (its dt spans the gap)
let perfDebug = '' // the quality line of a "send to Claude" drop's `debug` (Q614; local runs, rebuilt twice a second)
/** The place key for the per-place percentiles: the scene, or biome / day or night (/ village near one). Rebuilt twice a second. */
const perfKey = (): string => SCENE ? SCENE.name : `${dominantBiome(SEED, sim.x, sim.z)}/${daylight.night > 0.5 ? 'night' : 'day'}${aliveVillages.size ? '/village' : ''}`
function perfFrame(): void {
  if (!perf) return
  perfFrames++
  if (perfFrames % 1800 === 0) savePerfNow() // about every 30 s: the barred levels survive a reload
  if ((perfFrames & 31) === 1) { perfCtx.key = perfKey(); perfCtx.lights = lightsOn() + shipLightsOn() + lighthouseLightOn() + trainLightOn(); perf.budget = perfBudget() }
  if (perfSkip) { perfSkip = false; return }
  const f = perfSample
  f.t = probe.t; f.dt = probe.dt; f.cpu = probe.cpu
  f.gpu = Number.isNaN(probe.gpu) ? undefined : probe.gpu
  f.measured = probe.dt > 0 && !pause.paused && !pause.map && !document.hidden && dock.phase !== 'waiting' // (Q365: the time-lapse runs several world ticks a frame on purpose)
  perfCtx.chunks = chunks.size; perfCtx.propTiles = propStream?.tiles.size ?? 0; perfCtx.chars = characterView?.alive() ?? 0
  perfCtx.torches = torchesOn(); perfCtx.particles = shipFx?.particleCount() ?? 0; perfCtx.ships = fleetItems.length; perfCtx.draws = probe.draws
  const ev = feed(perf, f)
  if (ev) onPerfEvent(ev)
  if ((perfFrames & 31) === 2 && DEBUG_OK) { // (local runs: the line goes into a "send to Claude" drop's `debug`, Q614)
    const w = windowStats(perf), c = likelyCause(perf)
    perfDebug = `quality ${perf.level}/${LADDER.length} (${perf.mode}${perf.frozen ? ', frozen' : ''})   p95 ${w.p95.toFixed(1)} ms of ${perf.budget.toFixed(1)}   cpu p95 ${w.cpuP95.toFixed(1)}   gpu ${hasGpuTimer() ? probe.gpu.toFixed(1) : 'n/a'}   draws ${probe.draws}   cause ${c ? `${c.text} [${c.confidence}]` : '-'}`
  }
}

/** What the pad and keys are doing, as the logical controls of src/input/controlMode.ts (the physical-to-logical table lives here, the rules there). */
const held = new Set<Ctl>(), pressed = new Set<Ctl>()
const menuRep = newMenuRepeat() // (Q627: the held up / down's repeat timer)
const currentPadFamily = (): ReturnType<typeof padFamilyOf> | null => (FORCE_PAD || gamepadConnected() ? padFamilyOf(FORCE_PAD || (navigator.getGamepads()[gamepadPrimary]?.id ?? '')) : null)
/** Q615 (local runs): the pause menu row 'Send performance report' sends a "send to Claude" drop (the paused game's picture, the state, the debug lines) with the WHOLE report text as `perfReport`; no panel (the DOM panel and its email link are gone). */
function sendReport(): void {
  if (!DEBUG_OK || !perf || reportSent) return
  // Q631 (Pavel 2026-11-22: "the button didn't react ... make it clear that something happened, then hide the button so i can't click it again"): a toast at once, and the row goes until the send fails
  if (requestClaudeShot(false, { perfReport: formatReport(snapshot(perf), deviceInfo(touchWidgets())) }, (ok) => { if (!ok) reportSent = false })) { reportSent = true; notify('Sending the performance report to Claude...', 6) }
}
/** The About tab's Source code row (Cross / Enter / click / tap): opens the link in a new tab. A pad press is no user gesture, so the browser may block it: then a toast says to click it. */
let sourceGestureT = -1e9 // when a touch tap last opened the link inside its own gesture (the same tap reaches the menu a frame later and must not open it twice)
/** Q574: the What's new row opens this version's developer-diary page, on GitHub in every build (Pavel 2026-11-28). */
const diaryUrl = (): string => `${DIARY_URL}${__VERSION__}.md`
function openSource(fromGesture = false, url = SOURCE_URL): void {
  if (!fromGesture && performance.now() - sourceGestureT < 800) return
  if (fromGesture) sourceGestureT = performance.now()
  let w: Window | null = null
  try { w = window.open(url, '_blank') } catch { /* blocked */ }
  if (w) w.opener = null
  else { notify(touchWidgets() ? fillAbout(ABOUT_TEXT.blockedTouch, { url }) : ABOUT_TEXT.padNote, 5) }
}
/** The Game tab's Version row, pressed twice (Q371): saves, then loads the other copy of the game in this tab (stable <-> upcoming). Both copies share this origin's saves. Same-tab navigation, so no pop-up blocker is involved (a pad press works too). */
let leavingCopy = false // set by switchChannel: the page is about to go, nothing may write the open-screen record again (the hidden-tab handler would save 'paused')
function switchChannel(): void {
  saveMap()
  uiForget() // the other copy shares this tab's sessionStorage: without this it would reopen paused on the same row index, which an older copy's Game tab maps to a different row
  leavingCopy = true
  location.assign(channelUrl(otherChannel(THIS_CHANNEL)))
}
/** A finger lifted (a user gesture; iOS Safari blocks window.open from the update tick): a tap on the About tab's Source code row opens the link right here. */
function sourceGesture(x: number, y: number): void {
  if (!pause.paused || pause.map || !touchWidgets() || menu.tab !== MENU_TABS.indexOf('about')) return
  const t = menuPick(menuLay(), mainCanvasSize.x, x, y, false, true, pauseItems(true).length, aboutRow(true))
  const item = t.kind === 'row' ? pauseItems(true)[t.row] : undefined
  if (item === 'source') openSource(true)
  else if (item === 'diary') openSource(true, diaryUrl())
}
let aboutHoldPrev = false // Q646: a finger was down last frame (a drag on the About text starts where it went down)
let mapFromMenu = false // the World map row opened the map this frame (Q419)
let controlsT = 0 // seconds the Controls tab has been open (Auto alternates regular / debug by it)
const CONTROLS_TAB = MENU_TABS.indexOf('controls') // the controls panel (pad diagram / key list) shows on this pause-menu tab only
function readControls(): Frame {
  held.clear()
  pressed.clear()
  const gp = navigator.getGamepads()[gamepadPrimary]
  const pad = gamepadConnected()
  for (const [name, src] of Object.entries(PHYSICAL.held) as [Ctl, { pad?: keyof typeof PAD_BUTTON; keys: string[] }][])
    if ((src.pad !== undefined && gamepadIsDown(PAD_BUTTON[src.pad])) || src.keys.some((k) => keyIsDown(k))) held.add(name)
  for (const [name, src] of Object.entries(PHYSICAL.pressed) as [Ctl, { pad?: keyof typeof PAD_BUTTON; keys: string[] }][])
    if ((src.pad !== undefined && gamepadWasPressed(PAD_BUTTON[src.pad])) || src.keys.some((k) => keyWasPressed(k))) pressed.add(name)
  if ((pause.paused || questsOpen) && keyWasPressed('Tab')) { pressed.delete('tabNext'); pressed.add(keyIsDown('ShiftLeft') || keyIsDown('ShiftRight') ? 'tabPrev' : 'tabNext') } // Q362: Tab = next tab, Shift+Tab = previous (L1 / R1 / Q / E are in PHYSICAL)
  if ((fight?.aim) && !titleUp && !pause.paused && pad && gp) { const st = gamepadStick(0), d = Math.abs(st.x) > Math.abs(st.y) ? (st.x > 0.6 ? 'r' : st.x < -0.6 ? 'l' : '') : (st.y > 0.6 ? 'u' : st.y < -0.6 ? 'd' : ''); if (d !== '' && d !== aimStickDir) pressed.add(d === 'u' ? 'aimUp' : d === 'd' ? 'aimDown' : d === 'l' ? 'aimLeft' : 'aimRight'); aimStickDir = d } else aimStickDir = '' // Q388 / Q497: the left stick moves over the panel's labels, one step per push
  if (titleUp && pad && gp) { const y = gamepadStick(0).y, d: -1 | 0 | 1 = y > 0.6 ? -1 : y < -0.6 ? 1 : 0; if (d !== 0 && d !== titleStick) pressed.add(d < 0 ? 'menuUp' : 'menuDown'); titleStick = d } // Q373: the left stick moves the main menu's selection like the D-pad (one step per push; y is up-positive)
  if (titleUp || (anyMenu() || questsOpen || (pause.paused && !pause.map)) && !fight?.aim) { // Q627 (Pavel 2026-11-23: "holding D-pad / arrow keys up / down REPEATS the step in EVERY menu"): the held direction re-presses after 0.35 s, then every 0.07 s (the first press is the normal one)
    const heldDir = (c: Ctl): boolean => { const src = PHYSICAL.pressed[c]; return !!src && ((src.pad !== undefined && gamepadIsDown(PAD_BUTTON[src.pad])) || src.keys.some((k) => keyIsDown(k))) }
    const up = heldDir('menuUp'), down = heldDir('menuDown')
    if (menuRepeat(menuRep, up === down ? 0 : up ? -1 : 1, 1 / 60, pressed.has(up ? 'menuUp' : 'menuDown')) && !pressed.has('menuUp') && !pressed.has('menuDown')) pressed.add(up ? 'menuUp' : 'menuDown')
  } else menuRepeat(menuRep, 0, 1 / 60)
  if (pressed.size > 0 && pad) audio.unlock() // a pad press is not a user gesture, so browsers may refuse: harmless (the pause menu and a one-time toast say how to start sound)
  if (padActive(padWatch, pad && gp ? gp.id : null, gp?.axes ?? [], gp?.buttons.map((b) => b.pressed) ?? [])) useDevice(devices, 'pad', touch)
  touch.minimapOn = settings.minimap !== 'off'
  const lineNow = interactNow?.kind === 'dock' && !freeze.frozen && canQueue(dockOfferNow, speedOf(sim)) // Q365: hold the button to get in line
  touch.skipOn = openingRun ? true : talk ? canShowAll(talk) : dock.phase !== 'waiting' // Q488: the conversation's SKIP button only while show all is offered; Q737 (Pavel: Skip did nothing in line): none while waiting in line
  touch.interactOn = ((interactNow?.state === 'ok' || (interactNow?.kind === 'repair' && (interactNow.state === 'unload' || interactNow.state === 'rebuild' || interactNow.state === 'light')) || lineNow || catchNow()) && !shipKin()) || trainRiding(trainDock) // (Q597: riding, the button leaves the train) a stranded traveller beats a dock beats bringing one home (src/sim/dockFlow.ts interactOffer)
  touch.interactLabel = trainRiding(trainDock) ? TOUCH_LABEL.leave : lineNow ? TOUCH_LABEL.line : catchNow() ? TOUCH_LABEL.catch : interactNow?.kind === 'repair' && interactNow.state === 'light' ? TOUCH_LABEL.light : touchLabel(interactNow?.kind)
  touch.viewOn = lookAllowed() // Q630: riding a train: the VIEW button (where AIM sits) goes into look-around
  touch.glassOn = !glass.on && glassGate() // Q677: the GLASS button (left of AIM) whenever the spyglass may open
  touch.glassChoice = glass.on && !!retake?.ready // Q674: the retake panel's rows take the fingers
  touch.photoOn = glass.on && cameraNow() && !retake // Q678: the PHOTO button of the spyglass, only with Harold's camera (Q660 S2)
  touch.aimOn = (!!aimNow || aimBase) && !glass.on && !fight?.aim && !fight?.show && !outScene && !titleUp && !pause.paused && !touch.viewOn // Q497: the AIM button only while Square would work
  touch.holdProgress = raceQuitT > 0 ? Math.min(1, raceQuitT / TUNING.races.quitHold) : actHoldT > 0 ? Math.min(1, actHoldT / TUNING.dock.actionHold) : interactNow?.kind === 'shout' ? Math.min(1, shoutHoldT / TUNING.dock.holdSeconds) : dock.phase === 'holding' ? Math.min(1, dock.hold / TUNING.dock.holdSeconds) : trainDock.phase === 'holding' || trainRiding(trainDock) ? Math.min(1, trainDock.hold / TUNING.dock.holdSeconds) : 0
  setTouchMode(touch, titleUp ? 'menu' : pause.map ? 'map' : pause.paused ? 'menu' : (fight?.aim || fight?.show || outScene) ? 'battle' : glass.on ? 'glass' : questsOpen ? 'quests' : lookS.on ? 'look' : anyCine() ? 'cinematic' : anyMenu() ? (talkUp() ? 'talk' : 'dock') : 'play')
  touchOut = consumeTouch(touch) // taps and drags since the last tick (zero while the pad or keys are in use: their fingers were released)
  for (const c of touchOut.pressed) pressed.add(c)
  for (const c of touchOut.held) held.add(c) // the DOCK button held down (Q302)
  l1Raw = held.has('debug') // (L1 / ` as pressed, before the local-runs rule: a TAP toggles the controller overlay everywhere)
  if (!DEBUG_OK) held.delete('debug') // Pavel, 2026-11-18 (0.2.1): debug mode only in local runs (npm run dev), never on the published sites
  const kd = keyDirection() // arrows / WASD, y up-positive
  const trig = (i: number): number => triggerValue(gp?.buttons[i]?.value ?? 0) // analog triggers, with a dead zone
  const m = mergeControls({ throttle: Math.max(pad ? trig(PAD_BUTTON.r2) : 0, kd.y > 0 ? 1 : 0), brake: Math.max(pad ? trig(PAD_BUTTON.l2) : 0, kd.y < 0 || keyIsDown('Space') ? 1 : 0), steerX: 0 }, touchOut) // R2 / Up, W + the touch lever; L2 / Down, S, Space + the lever below its notch
  return { title: titleUp, mapOpen: pause.map, paused: pause.paused, quests: questsOpen && !pause.paused, battle: outScene ? 'scene' : fight?.show ? 'show' : fight?.aim ? 'aim' : undefined, dock: anyCine() ? 'cinematic' : anyMenu() ? 'menu' : undefined, talk: talkUp(), look: lookS.on, lookGlass: lookS.on && lookS.view !== 'trackside', glass: glass.on, held, pressed, throttle: m.throttle, brake: m.brake }
}
let claudeMode = 'play' // Q609: the last tick's control mode (for a "send to Claude" drop's state)
/** Q614 (local runs): the pause menu's and the Logbook's tab when L1 was last pressed. L1 + Share sends a picture, but that L1 press already moved to the previous tab
 *  (L1 = 'previous tab' there), so the send puts the tab back first (silently: no second click), and the picture shows the tab Pavel was on. */
let l1TabAt: { menu: number; sel: number; book: number; bookSel: number } | undefined
function undoL1Tab(): void {
  const t = l1TabAt
  l1TabAt = undefined
  if (!t) return
  if (pause.paused && menu.tab !== t.menu) { menu.tab = t.menu; menu.sel = t.sel; menu.armed = undefined }
  if (questsOpen && bookTab !== t.book) { const q = questWorldNow(); bookTab = t.book; logOpen = undefined; almanacView = undefined; crewPick = undefined; skillsOpen = false; skillPage = undefined; bookList.first = 0; if (curBookTab() === 'photos') loadPhotos(); else releasePhotos(); setBookFocus(q && t.bookSel >= questMenuRows(q).length ? firstRowOf(questMenuRows(q)) : t.bookSel) }
}
let forceDebugView = false // screenshots: the __spike hook turns the collision view on without a held key
let musicHoldT = 0, musicHoldFired = false // D-pad right: how long held, and whether the hold already turned the music off
let l1Raw = false, l1T = 0, l1Used = false, padOverlay = false // L1: held now (raw), how long, another button pressed during it, the tap-toggled controller overlay
let debugHold = false // L1 / ` held past the tap time in a local run: debug mode's panel (a tap toggles the overlay instead)
let showControlsDebug = false // debug mode held (L1 / `, in play): the collision circles and the frame-time graph

/** The ship's three lanterns (posts, lights, glow) follows the ship; `dt` 0 while paused (no fade: the brightness jumps to its target, so a menu change or time scrub shows at once). */
function updateShipLanternsNow(dt: number): void {
  updateShipLanterns(shipPoseNow(), settings.shipLanterns, lanternNight(daylight.night, stormHere), dt, playerVessel === 'dinghy' ? TUNING.dinghy.lantern : playerVessel === 'sailboat' ? TUNING.sailboat.lantern : undefined, shipLanternMounts(playerVessel))
}

/** One tick, timed for the performance monitor (the update time counts toward the frame's CPU time). */
function gameUpdate(): void { updateBegin(); cursorWant = ''; setPointerHold(false) /* (Q680: set again by a menu whose row a finger / the mouse holds) */; gameUpdateBody(); setCursor(cursorFor(cursorWant)); uiSync(); updateEnd() }
/** Q350 regional music (Pavel, 2026-11-27): the instrument of the area under the ship, with the hold that keeps a border from flickering (src/sim/musicArea.ts). The area is looked up twice a second at most (a wall clock, so it runs while the game is paused too); the title screen and a world without terrain are the dunes of home. */
const musicAreaState = newMusicAreaState()
let musicAreaAt = performance.now() / 1000, musicAreaAcc = 0
let musicAreaWorld: World | null = null // (the world the area state follows: null = the title screen / no terrain = home)
function updateMusicArea(): void {
  const now = performance.now() / 1000
  musicAreaAcc += Math.min(1, Math.max(0, now - musicAreaAt)); musicAreaAt = now // (a long stall counts as one second at most)
  if (musicAreaAcc < 0.5) return
  const dt = musicAreaAcc
  musicAreaAcc = 0
  const live = world && !titleUp && !TERRAIN_DUNES() ? world : null
  const target = live ? areaKindAt(SEED, sim.x, sim.z) : AREA_HOME
  if (live !== musicAreaWorld) { musicAreaWorld = live; seedMusicArea(musicAreaState, target) } // (a world has just loaded, or the title screen was left: start in the ground's own instrument, no 6 s of harp first)
  const heard = instrumentFor(stepMusicArea(musicAreaState, target, dt), settings.musicInstrument, settings.musicRegions) // (the area's own state keeps stepping through the credits)
  audio.setMusicArea(endingPiano(endingRun?.e) ? 'piano' : heard) // (Q772 S5: the credits play on the piano) // (Q735: the player's instrument for the area, or one for the whole game; a change in the menu crossfades at the next lookup)
}
function gameUpdateBody(): void {
  // LittleJS calls gameUpdate at a fixed 60 Hz, so one update = one sim tick.
  uiRestore()
  if (!fight && !fightStarted && SCENE?.battle && battleView && !titleUp && pirates.ships[0]) { const p = pirates.ships[0], f = sceneFight(SCENE, playerVessel, p.id); if (f) { fightStarted = true; const [rx, rz] = right(sim.heading); p.x = sim.x + rx * 30; p.z = sim.z + rz * 30; p.heading = sim.heading; p.speed = 0; p.vx = p.vz = 0; noteRelocation(p); makeFight(p, f.seed, f); openAim(p) } } // (side-on: the pirate 30 m to starboard, the same heading: the cannons face it and the first thing to do is fire) } // (Q497: a scene with `battle` opens the panel on its pirate on the first tick: nothing is on until a shot or hail)
  if (pendingLoss && !blackout && !outScene && !titleUp && !SCENE && world) { pendingLoss = false; startLoss() } // (Q518: the loss a reload cut short begins again)
  if (pendingFight && !fight && battleView && !titleUp && !SCENE) resumeFight()
  if (!SCENE && persistent && world && baseView && !fight && !pendingFight && baseState.hull <= 0 && !baseDown(storyFlags) && baseSpot(world.seed)) { const had = new Set(baseState.fallen); endingWant = 'fall'; finishBaseFall(); endingHad = had } // (belt and braces: a base saved at 0 walls whose fall never finished) // (Q376 slice 2: a fight saved before a reload starts again where it was)
  if (padsActive(navigator.getGamepads?.() ?? [])) noteActive(afk, performance.now() / 1000)
  if (!SCENE && !titleUp && !endingRun && !openingRun && !pause.paused && !pause.map && dock.phase !== 'waiting' && afkStill() && afkShouldPause(afkIdle())) { autoPaused = true; autoPausedSel = menu.sel; pause.paused = true } // Q441: away for a while: the game pauses itself (an automatic pause, like a hidden tab)
  const frame = readControls()
  if (DEBUG_OK) { // Q609 / Q614 (local runs): "send to Claude": F8 (then a note box), or a pad: L1 held + Share / View / Minus pressed (that Share press then does nothing else: no map)
    const gp = navigator.getGamepads?.()[gamepadPrimary]
    if (gp && gamepadWasPressed(PAD_BUTTON.l1)) l1TabAt = { menu: menu.tab, sel: menu.sel, book: bookTab, bookSel: bookList.focus } // (the tabs before this L1 press: in the pause menu and the Logbook L1 is 'previous tab')
    if (keyWasPressed('F8')) requestClaudeShot(true)
    else if (gp && padSend(!!gp.buttons[PAD_BUTTON.l1]?.pressed, gamepadWasPressed(PAD_BUTTON.share))) { requestClaudeShot(false); consumeSendPress(pressed as Set<string>); l1Used = true; undoL1Tab() } // (l1Used: this L1 press is not a tap, so the controller overlay does not toggle) // (`pressed` is the set this tick's frame reads)
  }
  const act = decide(frame)
  claudeMode = act.mode
  if (act.mode === 'title') stepTitleMenu(act)
  if (act.toggleAttack) { debugAttack = !debugAttack; try { if (debugAttack) localStorage.setItem(ATTACK_KEY, '1'); else localStorage.removeItem(ATTACK_KEY) } catch { /* blocked storage: this session only */ } notify(debugAttack ? 'Attack mode on: your ship cannot be hurt, every shot hits and wipes out what it hits (debug)' : 'Attack mode off: normal fights (debug)', 2) } // L1 + L2 / ` + K (Q790)
  if (act.toggleBase) devToggleBase() // L1 + R1 / ` + J (Q794 groundwork)
  if (act.baseReady) devBaseReady() // L1 + R3 / ` + H (Q772 S3b)
  if (act.playEnding) devPlayEnding() // L1 + L3 / ` + U (Q772 S5)
  if (act.cycleVessel) devCycleVessel() // L1 + R2 / ` + V
  if (act.togglePirates) { piratePeace = !piratePeace; try { if (piratePeace) localStorage.setItem(PEACE_KEY, '1'); else localStorage.removeItem(PEACE_KEY) } catch { /* blocked storage: this session only */ } notify(piratePeace ? 'Pirates leave you alone (debug)' : 'Pirates hunt again (debug)', 2) } // L1 + Options / ` + O (Q441)
  debugHold = act.mode === 'debug' && l1T > TUNING.input.l1Tap
  showControlsDebug = debugHold || forceDebugView // (only once it is a HOLD: a tap is the overlay toggle and must not flash the debug view)
  // Pavel, 2026-11-18: a TAP of L1 (`) while sailing turns the controller overlay on / off (every build); HOLDING it is debug mode (local runs only). A tap = released within
  // TUNING.input.l1Tap s with no other button pressed meanwhile (an L1 + button debug combo is not a tap).
  if (l1Raw && (act.mode === 'play' || act.mode === 'debug')) { l1T += 1 / 60; for (const c of pressed) if (c !== 'tabPrev') l1Used = true } // (L1 itself is also the menus' 'tabPrev': not another button)
  else { if (l1T > 0 && l1T <= TUNING.input.l1Tap && !l1Used) { padOverlay = !padOverlay } l1T = 0; l1Used = false } // (no toast on the toggle: Pavel 2026-11-18, the overlay itself shows it)
  if (act.mode === 'debug') debugSeen = true
  if (act.toggleMapReveal) toggleMapReveal() // Q565
  if (act.debugStorm) { stormKeyT += 1 / 60; if (!stormKeyFired && stormKeyT >= TUNING.storms.debugHold) { stormKeyFired = true; if (stormsOn) { spawnStormOnTop(storms, sim.x, sim.z, windNow(), debugTier); notify(stormText('debugHere', { tier: debugTier }), 2) } else notify(stormText('debugOff'), 2) } } // Q439: L1 + D-pad down / ` + G held 1 s: a storm on top of you
  else { if (stormKeyT > 0 && !stormKeyFired) { if (stormsOn) { spawnStormComing(storms, sim, windNow(), debugTier); notify(stormText('debugComing', { tier: debugTier }), 2) } else notify(stormText('debugOff'), 2) } stormKeyT = 0; stormKeyFired = false } // a press: one coming
  if (act.cycleStormTier) { debugTier = TIER_ORDER[(TIER_ORDER.indexOf(debugTier) + 1) % TIER_ORDER.length]!; notify(stormText('debugTier', { tier: debugTier }), 2) } // Q558 S5: L1 + D-pad up / ` + I
  // Debug (L1 / ` held): time scrub (Square / Circle, `,` `.`), scene stepping (D-pad left / right, `[` `]`).
  if (act.scrub !== 0) { dayTime += act.scrub * TUNING.day.scrubSpeed / 60; advanceTrails(trails, Math.max(0, act.scrub) * TUNING.day.scrubSpeed / 60); advanceSand(Math.max(0, act.scrub) * TUNING.day.scrubSpeed / 60); /* (Q681: a forward scrub drifts the dunes; backward leaves them) */ if (!SCENE) dayTime = Math.max(0, dayTime) }
  if (act.stepScene !== 0) stepScene(act.stepScene)
  daylight = applyDaylight(dayTime, false, localDust(), camDistNow())
  refreshStormHide() // Q760
  if (stormsOn && (storms.list.length || storms.region)) { const c = render3D.camera.pos; wallView.camY = c.y; wallView.shell = TUNING.stormLook.shell; setStormWall(stormWallPuffs(storms, c.x, c.z, wallGround, Math.round(TUNING.storms.wallPuffs * CAPS.particleScale), stormPuffs, wallView), wallBright(baseDaylight()), 1 - stormHere) } else setStormWall(stormPuffs, 1, 0) // Q439: the storm seen from outside
  { // Q558 S5: the Fury's lightning as drawn: the rings waiting (on the dunes' tops), the bolts falling, the flash fading (real frames: a bolt stays in view while time is frozen), the fleet tossed
    const vis = TUNING.fury.seen, c = render3D.camera.pos
    for (let i = bolts.length - 1; i >= 0; i--) { bolts[i]!.age += 1 / 60; if (bolts[i]!.age > BOLT_LIFE) bolts.splice(i, 1) }
    flashT = Math.max(0, flashT - 1 / 60); if (flashT <= 0) flashK = 0
    ringViews.length = 0
    for (const r of lightning.rings) { if (Math.hypot(r.x - c.x, r.z - c.z) > vis) continue; const R = TUNING.fury.ringRadius; ringViews.push({ x: r.x, z: r.z, y: Math.max(heightAt(SEED, r.x, r.z), heightAt(SEED, r.x + R, r.z), heightAt(SEED, r.x - R, r.z), heightAt(SEED, r.x, r.z + R), heightAt(SEED, r.x, r.z - R)), t: r.t }) }
    setLightning(ringViews, bolts)
    furyShaking = stormsOn ? storms.list.find((q) => q.tier === 'fury') : undefined
    setStormToss(furyShaking ? furyShakeAt : undefined, simTime)
  }
  const worldShown = !(pause.paused || questsOpen || titleUp) // Q632: the world behind the pause menu, the Logbook and the main menu stands still: every timer drawn as world time (the motes' drift, the lighthouse beam) stops with it
  { const w = windNow(); updateDustMotes(worldShown ? worldDt(freeze, 1 / 60) : 0, render3D.camera.pos.x, render3D.camera.pos.y, render3D.camera.pos.z, w.dx, w.dz, w.speed * (1 + TUNING.storms.moteWind * stormHere), localDust(), daylight.fog, Math.min(1, Math.max(daylight.fog[0], daylight.fog[1], daylight.fog[2]))) }
  wantCentreDepth(glass.on)
  stepGlassFx(glassFx, 1 / 60, { on: glass.on, moving: glassFxMoving, hold: photoFlash >= 0 || !!retake, target: glassFxTarget })
  updatePostFx(aoActive(settings.ambientOcclusion, touchShown(devices)) && CAPS.ao, (glassFxOff ? undefined : glassFxValues(glassFx, glass.zoom, mainCanvasSize.y, glassSwayScale())))
  lapSkip() // (the input and menu work above belongs to no phase)
  fireGlows.length = 0
  const vc = viewCentre() // (Q818 S2: everything below follows the render centre: the fire glows, the lantern and vessel lights, the lighthouse pool)
  for (const s of campList) if (!rescuedSet.has(s.id) && s.camp[0] && Math.hypot(s.x - vc.x, s.z - vc.z) < 600) { const f = s.camp[0]; fireGlows.push({ x: f.x, y: s.y + 0.3, z: f.z }) } // an unrescued camp's fire is a night signal; a rescued one stays cold
  for (const ctx of marinaFolk) if (Math.hypot(ctx.m.cx - vc.x, ctx.m.cz - vc.z) < 600) for (const l of ctx.m.lanterns) fireGlows.push(l) // the houseboat villages' spear torches burn at night (Q238 slice 3: the village flames and glows, no light slot of their own)
  const lampNight = lanternNight(daylight.night, stormHere) // (Q558 S4: lanterns come on in a storm too)
  let lamps = lampsNow(), lampVillages = lanternVillages
  if (stormHideActive(stormHide)) { // Q760 slice 2: a hidden village's lamps and light, and a camp's fire, light nothing
    stormLamps.length = 0; for (const l of lamps) if (!hiddenByStorm(stormHide, l.x, l.z)) stormLamps.push(l)
    stormVillages.length = 0; for (const v of lanternVillages) if (!hiddenByStorm(stormHide, v.cx, v.cz)) stormVillages.push(v)
    lamps = stormLamps; lampVillages = stormVillages
  }
  updateLanterns(lamps, lampVillages, vc.x, vc.z, lampNight)
  setNightLevel(lanternLevel(lampNight)) // the fleet's lit windows
  vesselLights?.update(lightVessels(), vc.x, vc.z, lampNight)
  updateHighlights(highlightList, (x, z) => heightAt(SEED, x, z), 1 / 60, SEED, colliders) // the waypoint's light column (its far beacon hides behind the ground, walls and rocks: a line of sight on the colliders, as the lighthouses do) (constant glow; its shimmer runs on its own timer)
  updateLighthouses(repairScene && repairLh ? lighthouseList.map((l) => (l === repairLh ? { ...l, lit: false } : l)) : lampScene && lampLh && !lampScene.lit ? lighthouseList.map((l) => (l === lampLh ? { ...l, lit: false } : l)) : lighthouseList, vc.x, vc.z, daylight.night, worldShown ? worldDt(freeze, 1 / 60) : 0, SEED, colliders) // the beam turns on its own spin timer (world seconds: stops while frozen; not the day clock)
  lap('lights')
  if ((toastInBand() || talkUp() || kinematic(dock) || dock.phase === 'waiting') && msgs.list.some((m) => m.tag === 'arrived')) msgs = { ...msgs, list: msgs.list.filter((m) => m.tag !== 'arrived') } // (Q331: the arrival toast is dropped under a touch menu: the menu's title already names the village; Q470: and under the welcome, which names it too)
  msgs = trimMessages(stepMessages(msgs, 1 / 60))
  noticeHold = ageNotices(noticeHold, 1 / 60); { const r = releaseNotice(noticeHold, msgs, noticeHeld()); noticeHold = r.hold; msgs = r.log } // (Q824: the notices that waited for a cinematic come one at a time once it is over)
  if (act.toggleFreeze) { notify(freezeToast(toggleFreeze(freeze)), 2) } // Cross / B in debug mode
  const changeMusic = (): void => { if (fightMusicOn() || audio.fightMusicHeld()) return; /* (Q774: the fight's piece is not skipped) */ const stem = settings.musicOn ? audio.nextMusic() : null, t = stem ? TRACKS[stem] : undefined, allOff = Object.keys(TRACKS).every((k) => settings.musicOff.includes(k)); notify(t ? toastText('musicNow', { title: t.title, composer: t.composer }) : toastText(settings.musicOn && allOff ? 'musicAllOff' : settings.musicOn ? 'musicWaiting' : 'musicIsOff'), 3) }
  // D-pad right (Pavel, 2026-11-18): a short press = the next piece (or, with the music off, music ON again); HELD TUNING.audio.musicHold s = music OFF. Acts on release / when the hold completes.
  if (act.musicHeld) { musicHoldT += 1 / 60; if (!musicHoldFired && musicHoldT >= TUNING.audio.musicHold) { musicHoldFired = true; if (settings.musicOn) { setSettings({ ...settings, musicOn: false }); notify(toastText('musicOff'), 2.5) } } }
  else { if (musicHoldT > 0 && !musicHoldFired) { if (settings.musicOn) changeMusic(); else { setSettings({ ...settings, musicOn: true, musicVolume: settings.musicVolume === 0 ? DEFAULT_SETTINGS.musicVolume : settings.musicVolume }); notify(toastText('musicOn'), 2) } } musicHoldT = 0; musicHoldFired = false }
  if (act.toggleControls) { // C / the touch '?' button. Q328: the controls panel is shown in menus only; in a village menu and on touch (the '?' callouts) it flips the setting
    if ((act.mode === 'play' || act.mode === 'look') && !touchWidgets()) { // Pavel, 2026-11-16: the controls panel lives in the pause menu only; C in play changes the music (the pad's Triangle did too until 2026-11-18: now D-pad right)
      changeMusic()
    } else if (touchWidgets()) setSettings({ ...settings, touchHelp: !showControls }) // touch: the '?' button shows / hides the help callouts
  }
  if (act.toggleNorthUp) { setSettings({ ...settings, minimapNorthUp: !settings.minimapNorthUp }); notify(toastText(settings.minimapNorthUp ? 'minimapNorth' : 'minimapHeading'), 2) } // R3 / Z (play mode only)
  // Pause: Options / P / Esc (the LittleJS debug overlay was moved from Esc to F2). Nothing moves, no rumble; the controls panel is shown while paused.
  if (touchWidgets() && !portraitToasted && mainCanvasSize.y > mainCanvasSize.x) { portraitToasted = true; notify(toastText('portrait'), 4) } // once
  controlsT = pause.paused && menu.tab === CONTROLS_TAB ? controlsT + 1 / 60 : 0
  if (!pause.paused) Object.assign(menu, newMenu()) // the menu starts at Resume, nothing pending
  { const items = pauseItems(); if (menu.tab !== menuTabPrev) { menuTabPrev = menu.tab; menuListPrev = items } else if (items !== menuListPrev) { const gone = menuListPrev[menu.sel] === 'perfReport' && !items.includes('perfReport'); menu.sel = gone ? Math.max(0, menu.sel - 1) : keepSelection(menu.sel, menuListPrev, items); menuListPrev = items } } // (Q631: the sent report's row goes: the selection moves UP, not onto Reset everything below it) // a device switch while paused changes the row list: keep the selected ITEM, not its index (Q255c); a tab switch (stepMenu) already chose its row
  if (act.mode === 'menu') {
    // The pause menu (src/sim/pauseMenu.ts): D-pad / arrows move and change, Cross / Enter activates, Circle / Options / P resume (or cancel a pending Reset map).
    const menuBefore = { sel: menu.sel, armed: menu.armed, tab: menu.tab, panel: menu.panel, aboutTop: menu.aboutTop, device: menu.device }
    const mouseOn = !touchWidgets(), mt = mouseOn ? menuPick(menuLay(false), mainCanvasSize.x, mousePosScreen.x, mousePosScreen.y, true, false, pauseItems(false).length, aboutRow(false)) : undefined, mouseClick = mouseOn && mouseWasPressed(0) && !(mt?.kind === 'resume' && performance.now() - lastFocusT < 400) // the mouse (desktop): hover selects, a left click picks like a touch tap
    if (mt && mouseMoved() && !aboutDrag) menuHover(menu, mt, pauseItems(false).length) // (Q646: not while dragging the About text) // (menuSound below ticks once when the hovered row changed)
    if (mouseOn) cursorWant = mt?.kind === 'row' || mt?.kind === 'tab' ? 'pointer' : ''
    const tap = mouseClick && mt ? mt : touchOut.menuTap && touchDom ? menuPick(menuLay(true), mainCanvasSize.x, touchOut.menuTap.x, touchOut.menuTap.y, false, true, pauseItems(true).length, aboutRow(true)) : undefined
    if (mouseClick) mouseSwallow = true // (this click must not leak into play: orbit)
    const wheel = mouseOn ? wheelStep() : 0
    const tapX = mouseClick && mt ? mousePosScreen.x : touchOut.menuTap?.x ?? 0
    // Q527: a slider (Sound, Music, Rumble and the stepped rows): a click or tap on it sets the value there, and a mouse drag follows the pointer until the button is let go (touch has taps only)
    const tapY = mouseClick && mt ? mousePosScreen.y : touchOut.menuTap?.y ?? 0
    const fingerHold = mouseOn ? null : touchOut.menuHold // Q527: touch: a finger that went DOWN on a slider drags it (only the pause menu reads menuHold here); it follows the finger's x until it lifts, and the lift's tap sets the value where it landed
    if (mouseOn ? !mouseIsDown(0) : !fingerHold) menuSliderDrag = -1
    if (fingerHold && !menuHoldPrev && touchDom) { const pk = menuPick(menuLay(true), mainCanvasSize.x, fingerHold.x, fingerHold.y, false, true, pauseItems(true).length, aboutRow(true)); if (pk.kind === 'row' && menuSliderAt(pauseView(), pk.row, fingerHold.x, fingerHold.y) !== undefined) menuSliderDrag = pk.row }
    menuHoldPrev = fingerHold !== null
    const dragX = fingerHold ? fingerHold.x : mousePosScreen.x, dragY = fingerHold ? fingerHold.y : mousePosScreen.y
    const grab = tap?.kind === 'row' ? menuSliderAt(pauseView(), tap.row, tapX, tapY) : undefined
    if (mouseClick && tap?.kind === 'row' && grab !== undefined) menuSliderDrag = tap.row
    const dragFrac = menuSliderDrag >= 0 && !(mouseClick && tap?.kind === 'row') ? menuSliderAt(pauseView(), menuSliderDrag, dragX, dragY, true) : undefined
    // Q646: the About text scrolls with the wheel over it and with a drag on it (mouse or finger; a finger that moves is no tap, src/input/touch.ts tapSlop)
    const aboutM = aboutRow() >= 0 ? aboutTextMetrics(pauseView()) : undefined, inBox = (x: number, y: number): boolean => !!aboutM && x >= aboutM.box.x && x <= aboutM.box.x + aboutM.box.w && y >= aboutM.box.y && y <= aboutM.box.y + aboutM.box.h
    const dragDown = mouseOn ? (mouseWasPressed(0) ? { x: mousePosScreen.x, y: mousePosScreen.y } : null) : fingerHold && !aboutHoldPrev ? fingerHold : null
    if (dragDown && inBox(dragDown.x, dragDown.y)) aboutDrag = { y: dragDown.y, top: menu.aboutTop, live: false }
    if (!aboutM || (mouseOn ? !mouseIsDown(0) : !fingerHold)) aboutDrag = null
    aboutHoldPrev = fingerHold !== null
    if (aboutDrag && !aboutDrag.live && Math.abs(dragY - aboutDrag.y) > (mouseOn ? 4 : TOUCH.tapSlop * (touchDom?.layout().scale ?? 1))) aboutDrag = { y: dragY, top: menu.aboutTop, live: true } // (it counts from where it went live)
    const dragTo = aboutDrag?.live && aboutM ? aboutDrag.top + Math.trunc((aboutDrag.y - dragY) / aboutM.lineH) : undefined
    const textScroll = dragTo !== undefined ? dragTo - menu.aboutTop : aboutDrag ? 0 : wheel !== 0 && inBox(mousePosScreen.x, mousePosScreen.y) ? wheel * ABOUT_SCROLL_STEP : 0
    const menuIn: MenuInput = textScroll !== 0 && !tap ? { ...act.menu, textScroll } : tap?.kind === 'tab' ? { ...act.menu, pickTab: tap.tab } : tap && tap.kind === 'row' && grab !== undefined ? { ...act.menu, pick: tap.row, pickSide: 0, pickFrac: grab } : tap && tap.kind !== 'none' ? { ...act.menu, pick: tap.kind === 'row' ? tap.row : -1, pickSide: tap.kind === 'row' ? menuArrowAt(pauseView(), tap.row, tapX) : 1 } : dragFrac !== undefined ? { ...act.menu, pick: menuSliderDrag, pickSide: 0, pickFrac: dragFrac } : wheel !== 0 && !aboutDrag ? { ...act.menu, move: wheel } : act.menu // (value rows: only the < and > arrows and the slider change the value, Pavel 2026-11-16)
    const r = stepMenu(menu, aboutM ? { ...menuIn, textMax: aboutM.max } : menuIn, settings, pauseItems())
    if (aboutDrag?.live && dragTo !== undefined && menu.aboutTop !== dragTo) aboutDrag = { y: dragY, top: menu.aboutTop, live: true } // (dragged past an end: start again from here, no dead zone on the way back)
    if (!touchWidgets()) menu.scroll = followScroll(menu.sel, menuLay(false)) // Q596: the wheel / keys / pad move the selection; a long list scrolls to keep it in view
    audio.setUi(uiGain(r.settings, document.hidden)) // the click is played at the loudness the Sound setting will have AFTER this frame: turning Sound on clicks, turning it off is silent
    uiPlay(menuSound(menuBefore, menu, settings, r, menuIn))
    if (r.report) sendReport()
    if (r.source) openSource()
    if (r.diary) openSource(false, diaryUrl())
    if (r.fullscreen) toggleFullscreen()
    if (JSON.stringify(r.settings) !== JSON.stringify(settings)) setSettings(r.settings) // only on a change: it also writes TUNING.camera.invertY (the T panel's live edit survives otherwise)
    if (r.scene !== 0) stepScene(r.scene)
    if (r.travelStep !== 0) travelChoice = stepTravelChoice(travelPlacesNow(), travelNow()?.vi, r.travelStep) // Q655: the Travel row's arrows
    const travelled = r.travel && (() => { const t = travelNow(); return !!t && fastTravel(t.vi) })() // Q655: Cross (a tap off the arrows): travel there; the pause menu ends with it
    if (r.channel) switchChannel()
    if (r.resetSettings) { resetAllSettings(); audio.setUi(uiGain(settings, document.hidden)); uiPlay('select') } // (the click follows the NEW settings)
    if (r.reload) location.reload() // Q490 (dev only): pick up the code changed since the page loaded
    if (r.exit) exitToTitle()
    if (r.map) { if (fight?.aim || fight?.show || outScene || anyCine()) notify(toastText('mapLater'), 2); else { openMap(); mapFromMenu = true } } // the World map row (Q419): closing the map returns to the pause menu (toggleMap keeps pausedBeforeMap); not during a Standoff, its outcome scene or a docking scene (the map was never reachable there)
    if (r.travel) uiPlay(travelled ? 'select' : 'back') // (review: the sound says whether it worked: no free berth = nothing happens)
    if (r.resume && !travelled) { togglePause(pause); tiltCalibrate(tilt) }
  } else if (act.togglePause) {
    togglePause(pause) // with the map open this closes the map and resumes
    if (pause.paused) stopRumble()
  }
  // World map: touchpad press (Standard Gamepad button 17; Pavel confirmed it reaches Chrome on Mac) or M. The map has its own controls (Circle / Backspace / M / touchpad close it); see controlMode.ts.
  if (act.openMap) {
    openMap()
    if (pause.paused) stopRumble()
  } else if (act.closeMap) { closeMap(); tiltCalibrate(tilt) }
  if (pause.map && !mapFromMenu) updateMapView(act) // (not on the frame the World map row opened it: that click would also move the map cursor)
  mapFromMenu = false
  if (act.mode === 'quests') stepQuests(act)
  else if (act.openQuests && !anyCine()) openQuests() // R1 / Q / the QUEST button (play or the village / train menu; Q346)
  if (act.cycleLanterns) { // D-pad left / N (play and look-around modes): auto -> on -> off
    setSettings({ ...settings, shipLanterns: nextLanternMode(settings.shipLanterns) })
    notify(toastText('lanterns', { mode: LANTERN_MODE_TEXT[settings.shipLanterns] }), 2)
  }
  if (act.cycleMinimap) { // Triangle / V (Triangle since 2026-11-18; from Q346 the pad had only the pause-menu row): near -> mid -> far -> off; a tap on the minimap (touch): near -> mid -> far (never off)
    const tapped = touchOut.pressed.includes('minimap')
    setSettings({ ...settings, minimap: tapped ? nextTapMode(settings.minimap) : nextMinimapMode(settings.minimap) })
    notify(toastText('minimapRange', { mode: MINIMAP_MODE_TEXT[settings.minimap] }), 2)
  }
  audio.setUi(uiGain(settings, document.hidden))
  audio.setMusicOff(settings.musicOff)
  audio.setMusicEngine(settings.musicEngine) // (Q349 S2: switches at the same piece and position when the Music engine row changes)
  updateMusicArea()
  audio.setMusic(musicGain(settings, document.hidden)) // (Q333: also while paused and on the map)
  audio.setStorm(titleUp ? 0 : stormHere, 1 / 60, titleUp ? 0 : stormNear) // (Q558 S3: the storm music + the playlist's duck, every tick like the rest of the music: pause, map and Quests keep them; the title has none)
  audio.setFight(fightMusicOn(), 1 / 60) // (Q774/Q788: the fight pieces on strings, every tick like the storm music: a fight is on from its first action until the outcome; the title has none)
  audio.setMaster(audioMasterNow = masterGain(settings, pause.paused || questsOpen || titleUp, pause.map, document.hidden)) // (also while paused: the master ramps to 0)
  if (!soundToasted && feelT > 1 && (settings.soundOn || settings.musicOn) && audio.state() === 'locked' && devices.last === 'pad') { soundToasted = true; notify(toastText('soundStart'), 4) } // a pad press is no user gesture: say how to start it, once
  if (pause.paused || questsOpen || titleUp) { lookH.armed = false; lookH.t = 0; /* (Q630: the Circle that resumes must be let go before it counts) */ listsOff(); photoFlash = -1; if (fight?.aim) { const u = fight.aim.ui; holdOff(u); if (u.ask) holdOff(u.ask); if (u.out) holdOff(u.out) } /* (Q585 review: Cross pressed on Resume and kept down must not fill a fight row) */ updateShipLanternsNow(0); shipGuns?.update(shipPoseNow(), isShipTier(playerVessel) && !fight && !ownBoatHidden(), playerVessel); updateRaceGatesNow(); updateGardens(); updateCharacters(0); updateAnimals(); updateTrains(); haptics.update(); return } // (the characters keep animating while paused: the sword must keep following its hand) // the watchdog keeps running (a menu test pulse may be playing)
  if (buildScene()) { /* (the rebuild / dock-build scene: the waypoint and quest checks wait until it ends, so no toast lands on it) */ } else if (waypointReached(waypoint, sim.x, sim.z)) { setWaypointNow(null); notify(toastText('waypointReached'), 3) } // sailing within 30 m clears it (Q833, Pavel 2026-11-30: "please clear edith's waypoint once the player gets there": Edith's too, which Q715 had kept for the wait)
  else if (waypoint?.quest && (questCheckT = (questCheckT + 1) % 30) === 0) checkQuestWaypoint(waypoint.quest) // Q353: a quest waypoint whose step is done moves on (Cut timber -> the village) or clears itself (checked twice a second)
  freeze.village = dock.phase === 'docked' && !!world // Q540: docked at a village (the village list, a conversation, the menu): the world clock, weather, traffic, pirates and storms hold still; not the docking / undocking cinematic
  villageExtra = freeze.village && !blackout?.sleep ? villageExtra + 1 / 60 : 0
  const wdt = worldDt(freeze, 1 / 60) // 0 while the time is frozen
  stepFireworks(fireworks, 1 / 60) // (Q347: real seconds, also while the world clock is frozen: a show is never left hanging)
  feelT += 1 / 60
  if (!SCENE) { dayTime += wdt; advanceSand(wdt); stepWeather(weather, wdt) } // (Q681: the sand time too) the day and the dust weather run in free sailing (both stand still while frozen)
  const padStick = gamepadConnected() ? gamepadStick(0) : keyDirection()
  const stick = { x: mergeControls({ throttle: 0, brake: 0, steerX: padStick.x }, { throttle: 0, brake: 0, steer: touchOut.steer + (settings.tiltSteering && touchWidgets() ? tiltSteer(tilt, TUNING.touch.tiltDead, TUNING.touch.tiltMax, TUNING.touch.tiltSign) : 0) }).steerX, y: padStick.y } // + the touch stick
  const brake = act.brake
  lastIn = { sx: stick.x, brake, thr: act.throttle, pad: gamepadConnected() }
  // &auto: the scene's script drives until its time is up, then the player has the ship.
  const scripted = AUTO && SCENE !== undefined && simTime < SCENE.seconds
  let input = scripted ? SCENE!.script(simTime) : { steer: stick.x, gearDelta: 0, brake, boost: act.boost, throttle: act.throttle } // the gears are removed for now: R2 is the throttle (decisions.md)
  lapSkip() // (the toast, menu, settings and map handling above belongs to no phase)
  aimNow = canFight() ? (fight ? foePirate(fight.foe) : aimTarget(pirates, sim)) : undefined // Q497: the pirate Square aims at (in sight within 120 m)
  aimBase = !aimNow && canMeetAny() && vesselCls().guns && baseFightsVessel(playerVessel) && (fight ? fight.foe.kind === 'base' : baseStandingNow() && baseDistNow() <= TUNING.battle.aimRange) // Q772 S3b: or the pirate base (within the same 120 m)
  { // the shutter's flash runs down (Q678: photos are taken in the spyglass)
    if (photoFlash >= 0 && !photoFlashHold && (photoFlash += 1 / 60) > PHOTO_FLASH) photoFlash = -1
  }
  if (act.openGlass) openGlass() // Q677 (R3 / Y / the GLASS button)
  if (glass.on && retake && act.glass.close) resolveRetake(false) // (Q674: Circle / Esc / Backspace / Y / the touch Back: keep the old photo; the glass stays up)
  else if (glass.on && (act.glass.close || (!pause.paused && !pause.map && !glassGate()))) closeGlass() // (closed by its own key, or by something the glass must not stay open over: a fight, a scene, a blackout)
  if (act.openAim && !glass.on && !fight?.aim && !fight?.show) { if (aimNow) openAim(aimNow); else if (aimBase) openAim('base'); else uiPlay('back') } // (nothing in reach: only the soft sound, no text)
  if (fight?.aim) stepAim(act)
  else if (fight?.show) stepFightShow(act)
  else if (fight) stepFightLive(wdt)
  if (outScene) stepOutScene(act) // (Q395)
  if (blackout && !blackout.loss) { blackout.t += 1 / 60; if (!blackout.done && blackout.t >= fadeSwitchAt()) { if (blackout.sleep) { sleepNow(); if (!blackout.done) blackout.t = fadeSwitchAt() } else wakeUp() } if (blackout && blackout.t >= fadeLength()) blackout = undefined } // (the loss: the world changes under the black)
  updateTraffic(wdt)
  stepDustStorms(wdt, !blackout && dock.phase !== 'waiting' && !trainLapsing(trainDock))
  stepFindLies(); seeFinds(); seeEdith()
  if (stormsOn && !blackout && wdt > 0 && (stormWarnT -= 1 / 60) <= 0) { stormWarnT = 1; const w = stormToWarn(storms, sim.x, sim.z); if (w) { notify(stormText(w.here ? 'here' : 'coming', { dir: w.dir, tier: w.tier }), 5, 'storm'); unlockAlmanac('storms', true) } } // Q439: a forecast once a second, no countdown
  lap('traffic')
  stepAgents(ghostClock()) // (the same clock the ghost and the characters read; frozen time repeats it, so nobody moves)
  stepAnimalsNow(ghostClock()); stepPetsNow(ghostClock())
  if (trainsState && trainCtx) { trainCtx.viewer = { x: sim.x, z: sim.z }; trainCtx.eye = endingEye(); trainCtx.served = lifeNow()?.served; trainCtx.slowFor = trainSlowFor(); trainCtx.holdTrain = trainHold(); stepTrains(trainsState, trainCtx, wdt) } // (the viewer: a train in view never pops: src/sim/trains.ts)
  lap('agents')
  updateGhost(wdt)
  watchJumps(wdt)
  lap('traffic')
  { // Auto-dock (Q302): offer a dock, run the state machine; from docking until the undocking ends the ship is KINEMATIC (the pose below, no physics)
    if (dock.phase !== 'waiting') { if (queueCam) { cam.distance = queueCam.distance; cam.pitch = queueCam.pitch; queueCam = undefined } } // (Q737: Skip does nothing in line: the world must really run until the dock is free, and the frame budget already runs it as fast as it can) (a line aborted (scene change, teleport) gives the camera back too)
    if ((dock.phase === 'waiting') !== wasWaiting) { wasWaiting = dock.phase === 'waiting'; if (perf) noteDiscontinuity(perf, performance.now() / 1000) } // (the time-lapse frames decide nothing for the performance monitor)
    const queued = dock.phase === 'waiting' ? queueTicks() : 0 // Q365: the time-lapse, world seconds beyond the normal tick above
    const trainLapse = trainsState && trainLapsing(trainDock) && !freeze.frozen ? catchLapseTicks() : 0 // Q639: the catch-up's hidden lapse: the world really runs until the train is free (the ship carried along)
    if (trainLapsing(trainDock) !== wasLapsing) { wasLapsing = trainLapsing(trainDock); if (perf) noteDiscontinuity(perf, performance.now() / 1000) }
    const idleish = dock.phase === 'idle' || dock.phase === 'prompt' || dock.phase === 'holding'
    const trainOn = trainKinematic(trainDock) // (a train lock has the ship: the village dock flow stays idle)
    if (world && dockOfferNow) { const sp = speakerForNow(dockOfferNow.vi, 'mayor'); if (sp) preloadPortrait(sp.model) } // (the mayor's atlas is fetched while the offer is up, ready by the time the menu opens)
    const fighting = !!fight || !!blackout || !!outScene // (Q376 / Q497: no dock, shout, train or traveller offer during a fight)
    if (undockLock >= 0 && (!TUNING.dock.undockLock || !world?.villages[undockLock] || !nearVillage(world.villages[undockLock]!.village, sim.x, sim.z, TUNING.dock.offerRange + TUNING.dock.rearmMargin, SHOUT_RANGE + TUNING.dock.rearmMargin))) undockLock = -1 // out of reach of the village's offers: it may be docked at again on the way back (2026-11-23: just past the offer ranges)
    const racingNow = raceOffersOff(race) // Q239: a race is running: every sailing offer is off, Cross means 'quit'
    dockOfferNow = world && idleish && !trainOn && !boardHint && !pause.map && !fighting && !racingNow ? offerDock(dockPlaces().filter((e) => e.vi !== undockLock), sim, claimsOf) : undefined
    if (dock.phase !== 'holding') dockOfferNow = applyAvailability(dockOfferNow, !!boarding || !!landing, dockFeasible) // busy / no way from here: said instead of 'hold to dock' (a running hold keeps its offer)
    shoutOfferNow = world && !SCENE && idleish && !trainOn && !boardHint && !pause.map && !boarding && !landing && !fighting && !racingNow ? shoutOffer(foundVillages().filter((e) => e.vi !== undockLock), sim) : undefined // (the village just left is skipped, so a neighbour in reach is still offered; Q343: free sailing only; test scenes are the perfect world)
    repairOfferNow = world && idleish && !trainOn && !boardHint && !pause.map && !boarding && !landing && !fighting && !racingNow ? (repairOfferHere() ?? lampOfferHere()) : undefined // (Q770: or the Night Watch's lamp; Q769: beside the fallen lighthouse's pieces; the same gates as the shout; scenes too)
    applyTrainPilot()
    const trainFree = !fighting && !racingNow && !kinematic(dock) && !!world && !pause.map && !boardHint && !!trainsState && trainDock.cooldown <= 0 && (trainDock.phase === 'idle' || trainDock.phase === 'prompt' || trainDock.phase === 'holding') // (stranded travellers and docks come first: src/sim/dockFlow.ts interactOffer)
    const trainCand = trainFree ? trainOffer(trainsState!, sim, freeze.frozen) : undefined
    const fightOk = canFight() // (a wreck within reach can be salvaged)
    wreckOfferNow = fightOk && !racingNow ? wreckNear(pirates, sim.x, sim.z, 18, SEED) : undefined // (Q681: not one under the sand)
    { const n = findsOn && !shipKin() && !fighting && !vig && !racingNow ? findNear(findList, sim.x, sim.z, findExposed) : undefined; findOfferNow = n ? { find: n.find, state: speedOf(sim) > TUNING.finds.offerSpeed ? 'tooFast' : 'ok' } : undefined } // Q440
    const offerBase = shipKin() || dock.phase === 'waiting' || fighting ? undefined : interactOffer(boardHint, dockOfferNow, undockLock >= 0 && homecomingVillage() === undockLock ? undefined : landHint, trainCand, shoutOfferNow, { wreck: !!wreckOfferNow }, findOfferNow ? { kind: findAction(findOfferNow.find.kind), state: findOfferNow.state } : undefined, repairOfferNow ? { state: repairOfferNow.state } : undefined)
    interactNow = (racingNow || (race && !offerBase && !fighting && !shipKin() && dock.phase !== 'waiting')) ? { kind: 'quitRace', state: 'ok' } : offerBase // (Q239: while racing the one offer is QUIT; an armed race with no other offer showing can be quit the same way)
    stepRaceQuit(act.dockHold && !shipKin(), !!offerBase && !racingNow)
    const trainWants = interactNow?.kind === 'train', trainMenu = trainDock.phase === 'locked'
    const listMode = act.mode === 'dock' && visitListUp() && !trainMenu // Q471: the village list (not the train menu)
    const hasSpeaker = act.mode === 'dock' && !trainMenu && !!speakerViewNow(SCREEN_ROLE[visitScreen]) // (the same flag for the pointer and the drawing: the rows must be where they are drawn; the train menu has no speaker in this phase)
    if (dock.phase === 'docked') stepVisit() // Q472: the conversations waiting
    if (talk && (dock.phase !== 'docked' || (!nodeOf(talk).message && !speakerViewNow(nodeOf(talk).speaker.role, nodeOf(talk).speaker.vi)))) dropTalk() // (no speaker to show: no conversation; a MESSAGE needs none, Q549 review)
    if (talk && act.mode === 'talk') { // Q469: the conversation has the controls (the menu's input is off in this mode); a click or a tap anywhere = Cross
      const spec = syncTalkList()
      if (spec) { // (Q591 slice 8: 2..4 replies = a list on the shared core: the D-pad steps, Cross / the mouse / a finger chooses (Q679: a press; HELD only for a `hold` reply), a greyed one is refused; Circle does nothing here)
        const r = runMenu(talkList, spec, { rows: talkLayoutNow(talk).replies }, { move: act.talk.move ?? 0, hold: !!act.talk.hold }, { pointer: talkPointer })
        if (r.kind === 'picked' || r.kind === 'refused') { if (r.kind === 'picked' && touchWidgets()) spendMenuFingers(touch); stepTalkNow({ confirm: false, skip: false, pick: spec.rows.findIndex((x) => x.id === r.row.id) }) }
      } else {
        const click = !touchWidgets() && !pause.paused && mouseWasPressed(0)
        if (click) mouseSwallow = true
        stepTalkNow({ confirm: act.talk.confirm || click || (touchWidgets() && !!touchOut.menuTap), skip: act.talk.skip })
        syncTalkList() // (the reply just came up: the list is opened now, so this frame draws it fresh)
      }
    } else holdOff(talkList) // (the reply list off screen (pause, map, Logbook): a Cross held into it again does nothing; the focus stays)
    if (listMode) { // Q471 / Q472 / Q583: the village list: the D-pad / arrow keys step the focus, Cross / Enter / Space (or the mouse button, a finger, on a row) chooses it (Q679: a press; the commit rows `VISIT_HOLD` are HELD for TUNING.holdList.hold s); Circle / Backspace / Esc do nothing (Q591: the Back row goes up a level, a press since Q679; Set sail is a row)
      const spec = visitSpecNow()
      if (listScreen !== visitScreen) { openMenu(visitList, spec, listScreen); listScreen = visitScreen } // (a new screen: the first row that can be chosen; back up to the top: the category just left)
      const r = runMenu(visitList, spec, visitRectsNow(hasSpeaker), act.dockMenu)
      if (r.kind === 'refused') { uiPlay('back'); onDockEvent({ type: 'refused', row: r.row.id as VillageRowId }) } // (the refusal sound is the menu's 'back' clip)
      else if (r.kind === 'adjust') adjustDockRow(r.row.id as VillageRowId, r.dir) // (Q591: the sail logo's Emblem / Colour value rows, at once: Left / Right, Cross, or a row's arrow)
      else if ((r.kind === 'picked' || r.kind === 'back') && r.row) { uiPlay(r.kind === 'back' ? 'back' : 'select'); if (touchWidgets()) spendMenuFingers(touch); onDockEvent({ type: 'row', row: r.row.id as VillageRowId }) } // (the finger that picked is spent: its lift must not tap the list the pick opened; Q591: Circle / Backspace / Esc do nothing here, the held Back row goes up a level)
      { const info = villageInfoNow(); if (info && categoryEmpty(visitScreen, info)) { visitScreen = parentScreen(visitScreen) ?? 'top'; holdOff(visitList) } } // (the last row of a category was used up: back up a level)
    } else if (act.mode === 'dock' && trainMenu && !blackout) { // Q584: the train menu is a list too (Pavel 2026-11-21: expensive choices are held; Q679: a press list, only Repair is held): the same controls; the last row Undock is the ONLY way off (Circle / Backspace / Esc do nothing, like the village's Set sail)
      const spec = trainSpec(trainRowsNow())
      if (!trainListOpen) { openMenu(trainList, spec); trainListOpen = true }
      const r = runMenu(trainList, spec, trainListRectsNow(), act.dockMenu)
      if (r.kind === 'refused') uiPlay('back')
      else if (r.kind === 'picked') {
        uiPlay('select'); if (touchWidgets()) spendMenuFingers(touch)
        if (r.row.id === 'undock') { if (trainsState) { onTrainEvent(beginUndock(trainDock, trainsState)); freeze.menu = false } }
        else onTrainEvent({ type: 'row', row: r.row.id as TrainRow['id'] })
      }
      holdOff(visitList)
    } else listsOff() // (review: a Cross held through the map or a scene must not resume filling a train row) 
    if (!trainMenu) { holdOff(trainList); trainListOpen = false } // (the next lock opens on its first usable row, with a Cross still held from the approach latched)
    const skipNow = act.skipCinematic || takeSkip()
    const dr = stepDock(dock, {
      offer: trainWants || (dockOfferNow?.state === 'taken' && (interactNow?.kind !== 'dock' || freeze.frozen)) ? undefined : dockOfferNow, holdDown: act.dockHold && !pause.paused && !trainWants, busy: !!boarding || !!landing || trainOn, skip: skipNow && !trainOn, // (Q365: a 'taken' dock is held to get in line only while the button means it: not while it means Bring home; and not while the time is frozen, the line could never end)
      plan: () => dock.phase === 'waiting' ? dockPlanFor(dock.vi, dock.slot) : dockOfferNow ? dockPlanFor(dockOfferNow.vi, dockOfferNow.slot) : 'blocked',
      inTheWay: dock.phase === 'waiting' && !!world && !!waitsForPlayer(traffic, world.routes, dock.vi),
      makeWay: () => { // Q443: a ship leaving this dock cannot get past the waiting boat: move the boat aside
        const t = world ? waitsForPlayer(traffic, world.routes, dock.vi) : undefined, f = t && world?.villages[dock.vi] ? dockFrame(world.villages[dock.vi]!.village, dock.vi, dock.slot) : undefined
        return t && f && world ? planMakeWay({ x: sim.x, z: sim.z, heading: sim.heading, speed: speedOf(sim) }, f, [...hullColliders(t, t.hull), ...shipsNear(sim.x, sim.z)], [...leavingLane(t, world.routes), ...shipsNear(sim.x, sim.z)], staticColliders, SEED) : undefined
      },
      free: dock.phase === 'waiting' && queueFreeNow(), worldDt: wdt + queued, moorFrame: () => dockFrameOf(dock.vi, dock.slot),
      endClear: (p) => poseClearOfShips(p, shipsNear(p.x, p.z)),
      unplan: () => planUndockingNow(dock.frame!),
      blocked: cinematic(dock) && !dock.makingWay && dockBlocked(), ship: { x: sim.x, z: sim.z, heading: sim.heading, speed: speedOf(sim) }, dt: 1 / 60,
    })
    const tr = runTrainFlow({ offer: trainWants ? trainCand : undefined, holdDown: act.dockHold && !pause.paused, busy: !!boarding || !!landing || kinematic(dock), skip: skipNow && trainOn, lapse: trainLapse, steer: leaveSteerNow(padStick.x) }) // (Q584: the train menu is run as a hold list above)
    const racePrev = { x: sim.x, z: sim.z } // (Q239: the race follows the segment the ship sails this tick)
    if (dr.pose) applyDockPose(dr.pose)
    else if (tr.pose) { applyDockPose(tr.pose); if (trainLapse > 0 || tr.events.some((e) => e.type === 'aborted')) jumpWatch.respawn('player') } // (Q639: the catch-up's ship was carried tick by tick; the lapse's end is a declared relocation all the same)
    else if (carry) stepCarryNow(wdt) // (Q558 S5: a Fury has the ship: it does not sail)
    else if (fall) stepFallNow() // (Q758: a rift has the ship)
    else if (!trainKinematic(trainDock) && !glass.on && !fight?.aim && !fight?.show && !freeze.scene && !endingRun && !openingRun) { const mine = fight ? shipOf(fight.f, 'you:0') : undefined, pm = skillMuls(mine ? mine.skills : crewNow()).speed; sim.speedMul = pm; sim.turnMul = pm; stepShip(sim, vig || buildScene() || dock.phase === 'waiting' ? { steer: 0, gearDelta: 0, brake: 1, boost: 0, throttle: 0 } : fight?.on ? { ...input, throttle: (input.throttle ?? 0) * (shipOf(fight.f, 'you:0') ? sailMulOf(shipOf(fight.f, 'you:0')!) : 1) } : input, windNow(), SEED, 1 / 60, colliders, shipGaleNow()) } // (Q347: during a scene the controls are off and the ship brakes to a stop; Q657 S2: the Pilot sets speedMul / turnMul: the crew's, or in a fight the fight's saved skills, the one source gunnery reads too)
    stepRaceNow(racePrev, input.boost ?? 0, wdt > 0 ? 1 / 60 : 0)
    { const hit = sim.rift; sim.rift = undefined; if (hit && !fall && swallowOk()) startSwallow(hit) } // Q758: the player's ship that went into a rift's lip fast (an NPC ship never gets here: it bounces)
    if (!carry && wdt > 0 && furyOk()) { const f = furyCoreAt(storms, sim.x, sim.z); if (f && !f.carried && lightningRand(lightning) < pickChance(wdt)) beginCarry(f) } // Q558 S5: the unlucky ship in a Fury's core, once per Fury
    for (const e of dr.events) onDockEvent(e)
    if (world) { const h = takeHail(traffic, world.routes, dock.phase === 'waiting', anyCine() || anyMenu()); if (h) notify(dockText('hail', { village: world.villages[originOf(world.routes[h.route]!, h.leg)]?.name }), 4) } // Q455: a leaving ship the parked boat holds hails once (nothing moves the boat)
    for (const e of tr.events) onTrainEvent(e)
    if (dr.events.some((e) => e.type === 'row')) uiPlay('select')
    if (shipKin()) input = { steer: 0, gearDelta: 0, brake: 0, boost: 0, throttle: 0 } // the autopilot has the ship: no input, no rumble from the controls
    holdHintT = Math.max(0, holdHintT - 1 / 60)
    catchBlack = catchBlackStep(catchBlack, trainDock, 1 / 60) // Q639: black before the lapse begins, back after the cut
  }
  updateSandFish(carry || fall ? 0 : wdt) // (after the ship's step: the school follows where the ship is now)
  simTime += wdt
  fellBroken()
  pickUpLogsNow(dock.phase === 'idle' && !vig && !buildScene() && !fight && !pause.paused && wdt > 0)
  tickRegrow(wdt) // 0 while frozen: the palms wait too
  lap('ship')
  // A hit: rumble in proportion to how hard (scrapes along a wall are quiet), at most one every quarter second.
  const hit = hitPulse(sim.impact, feelT, hitState, haptics.muted)
  if (hit) rumblePulse(hit.strong, hit.weak, hit.ms)
  // The Kenney model faces +Z (hence the +PI yaw), so a positive X rotation tips the bow DOWN: negate the sim's nose-up pitch.
  ship.rotation3D = vec3(-sim.pitch - (poseOff()?.pitch ?? 0), sim.heading + Math.PI + (poseOff()?.yaw ?? 0), sim.roll + (poseOff()?.roll ?? 0))
  ship.pos3D = vec3(sim.x, heightAt(SEED, sim.x, sim.z) - sinkNow() + (poseOff()?.lift ?? 0), sim.z) // (Q758: a rift's fall too; Q558 S5: carried by a Fury, the ship hangs in the air and wobbles)
  if (fight && battleView) { const k = battleView.sinkOf('you:0'); ship.pos3D = vec3(sim.x, ship.pos3D.y - k.drop, sim.z); ship.rotation3D = vec3(-sim.pitch + k.pitch, sim.heading + Math.PI, sim.roll + k.roll) } // (a sinking ship drops and tips)
  updateShipLanternsNow(1 / 60)
  updateRaceGatesNow()
  shipGuns?.update(shipPoseNow(), isShipTier(playerVessel) && !fight && !ownBoatHidden(), playerVessel) // (Q376: the sand ship's cannons stand on its deck always; a fight mounts its own)
  // Pavel, 2026-11-18: every out-sailing action that a tap used to do (take aboard, bring home, salvage, dig / search) now needs Interact HELD TUNING.dock.actionHold s (the ring fills); one action per hold (release to do the next). Fights are not affected.
  { const k = interactNow?.kind, ok = (k === 'board' || k === 'land') ? interactNow?.state === 'ok' : k === 'wreck' ? !!wreckOfferNow : (k === 'dig' || k === 'search') ? findOfferNow?.state === 'ok' : k === 'repair' ? (interactNow?.state === 'unload' || interactNow?.state === 'rebuild' || interactNow?.state === 'light') : false
    if (ok && act.dockHold && !actLatch && !pause.paused && !shipKin()) { if (actHoldKind !== k) { actHoldKind = k ?? ''; actHoldT = 0 } actHoldT += 1 / 60 } else { actHoldT = 0; actHoldKind = '' }
    actDone = actHoldT >= TUNING.dock.actionHold
    if (actDone) { actHoldT = 0; actLatch = true }
    if (!act.dockHold) actLatch = false
    else if (!k) actLatch = true // (a Cross still held from elsewhere, e.g. a scene's next line or Sail on, must be released before a new hold counts)
    if (act.interact && ok) holdHintT = 1 } // (a tap only reminds)
  if (fight || blackout || outScene) { boardHint = undefined; boardFull = false; landHint = undefined } else updateStranded((actDone && (interactNow?.kind === 'board' || interactNow?.kind === 'land') && !shipKin()) || (interactNow?.kind === 'board' && takeForceInteract()))
  if (act.interact && interactNow?.kind === 'dock' && dockOfferNow) { // a tap on a usable dock only reminds (docking takes the hold); anything else says why not (the hold shows the same text on the HUD)
    if (!freeze.frozen && canQueue(dockOfferNow, speedOf(sim))) { if (dock.phase === 'prompt' && !dock.latch) { holdHintT = 1; if (!touchWidgets()) { notify(dockText('lineTap'), 1) } } } // Q365
    else if (dockOfferNow.state !== 'ok') { notify(dockText(dockHint(dockOfferNow)), 2.5) }
    else if (dock.phase === 'prompt' && !dock.latch) { holdHintT = 1; if (!touchWidgets()) { notify(dockText('tapReminder'), 1) } }
  }
  if ((interactNow?.kind === 'dig' || interactNow?.kind === 'search') && findOfferNow && !pause.paused) { if (act.interact && findOfferNow.state === 'tooFast') notify(findText('tooFast'), 2.5); else if (actDone) startFind(findOfferNow.find) } // Q440 (a 1 s hold)
  if (actDone && interactNow?.kind === 'wreck' && wreckOfferNow) { // (a 1 s hold, Pavel 2026-11-18) // Q376 slice 2: a sunk pirate's wreck gives its timber once
    if (salvageWreck(wreckOfferNow)) { let n = 0; while (n < TUNING.pirates.salvage && loadTimber(dockProg, timberCapNow())) n++; if (n > 0) { const rep = isShipTier(playerVessel) ? repairedHull(playerHull, hullMax(playerVessel), TUNING.pirates.salvageRepair) : { hull: playerHull, healed: 0 }; const mended = rep.healed > 0 ? `  ${battleText('salvageMend', { d: rep.healed, a: playerHull, b: rep.hull })}` : ''; playerHull = rep.hull; saveDockProgressNow(); savePiratesNow(); saveRunNow(); notify(`${battleText('salvaged', { n })}${mended}  ${earnCoins('salvage', TUNING.money.salvage).text}`, 3); uiPlay('select') } else { wreckOfferNow.salvaged = false; notify(battleText('cargoFull'), 3) } }
  }
  if (actDone && interactNow?.kind === 'repair' && repairOfferNow && !pause.paused) { if (repairOfferNow.state === 'unload') unloadLumber(); else if (repairOfferNow.state === 'rebuild') startRepair(); else if (repairOfferNow.state === 'light') startLamp() } // Q769 (a 1 s hold)
  if (interactNow?.kind === 'shout' && shoutOfferNow && !shipKin() && !pause.paused) { // Q343; Pavel, 2026-11-18: HOLD Interact like docking (the ring fills over TUNING.dock.holdSeconds); a tap only reminds, too fast says so; a button still held from the menu's Sail on must be released first (dock.latch)
    if (shoutOfferNow.state === 'ok' && act.dockHold && !dock.latch) { shoutHoldT += 1 / 60; if (shoutHoldT >= TUNING.dock.holdSeconds) { shoutHoldT = 0; startShout(shoutOfferNow.vi); uiPlay('select') } } else shoutHoldT = 0
    if (act.interact) { if (shoutOfferNow.state !== 'ok') notify(shoutText('tooFast'), 2.5); else if (!dock.latch) { holdHintT = 1; if (!touchWidgets()) notify(shoutText('holdTap'), 1) } }
  } else shoutHoldT = 0
  if (act.interact && interactNow?.kind === 'train' && trainOfferNow) { // the same for a train: a tap only reminds, or says why not (the hold shows the same text on the HUD)
    if (catchNow()) { if (trainDock.phase === 'prompt' && !trainDock.latch) { holdHintT = 1; if (!touchWidgets()) notify(trainText('catchTap'), 1) } } // Q639: a tap on a busy train only reminds that the hold catches up
    else if (trainOfferNow.state !== 'ok') { notify(trainText(trainHint(trainOfferNow.state), { train: trainName(trainsState?.trains[trainOfferNow.train]?.kind ?? 'passenger') }), 2.5) }
    else if (trainDock.phase === 'prompt' && !trainDock.latch) { holdHintT = 1; if (!touchWidgets()) { notify(trainText('tapReminder'), 1) } }
  }
  updateGardens()
  updateCharacters(1 / 60)
  updateAnimals(wdt)
  updateTrains()
  lap('chars')
  const fv = fxVessels()
  shipFx?.update(fv, 1 / 60, windNow())
  stepBaseFalls() // (Q772 S4)
  lap('fx')
  erodeTrails(trails, wdt, trailWear) // Q438: dust and storms fill the furrows in faster
  if (!carry && !fall && paintTrails(trails, fxVessels(true), wdt)) trailsDirty = true // (Q558 S5: no furrow under a ship in the air)
  if (paintAnimals()) trailsDirty = true
  trailView?.update()
  lap('trails')
  {
    // Sails and flags follow the wind as seen from the ship.
    const w = windNow(), [fx, fz] = forward(sim.heading)
    // Q586: the damage the player's ship shows: in a fight the fight's (as drawn: the battle view's), else the scorch of the saved hull (until it is repaired at a village); a lost sail is lowered only in a fight
    const shown = fight ? battleView?.look('you:0') : undefined
    if (isShipTier(playerVessel)) shipSet[playerVessel]?.marks.set(shown ?? damageLook({ hull: playerHull, hullMax: hullMax(playerVessel), sailHp: [] }, false))
    rig.update(w.dx * fx + w.dz * fz, w.dx * -fz + w.dz * fx, 1 / 60, simTime, shown?.sails.map((x) => x === 'lost'))
  }
  { // Q630 (Pavel 2026-11-22: "hold Circle for a short time to enable cinematic mode"): look around while riding a train: Circle / Backspace HELD 0.5 s (the touch VIEW button) goes in and back out
    if (lookS.on && !lookAllowed()) endLook() // (uncoupling, a train that sank, a fight, a scene, a new world; the pause menu, the map and the Logbook never end it: the update returns before this while they are up)
    if (!trainRiding(trainDock)) lookH = newLookHold()
    else if (act.mode === 'play' || act.mode === 'look') {
      const fire = stepLookHold(lookH, act.look.hold, 1 / 60) || act.look.toggle
      if (fire) { if (lookS.on) endLook(); else if (lookAllowed()) startLook() }
    } else { lookH.armed = false; lookH.t = 0 } // (debug mode and the like: Circle means something else there; a Circle still down when it ends must be let go first)
  }
  const kin = (shipKin() && !trainRiding(trainDock)) || !!fight?.aim || !!fight?.show || !!tour || !!sight // (Q597: riding a train, the camera is the player's: orbit, zoom, mouse look)
  cam.autoSwing = !kin && !lookS.on && !glass.on && dock.phase !== 'waiting' // the docking scene's camera is scripted (updateDockCamera): the engine must not swing it
  if (act.resetCamera && !kin) { shotAim = undefined; cam.yaw = sim.heading; lift = 0; occlusion.occl = 1; cam.snap() } // R3 / R: back behind the ship (R1 until Q346)
  const look = glass.on || kin || lookS.on || dock.phase === 'waiting' ? { x: 0, y: 0 } : gamepadStick(1) // (Q630: look-around turns its own view)
  const k = TUNING.camera.stickSpeed / 60
  // turn() restarts the auto-swing timer, so only call it while the stick is actually pushed.
  if (Math.hypot(look.x, look.y) > TUNING.camera.lookDeadzone) cam.turn(-look.x * k, (TUNING.camera.invertY ? 1 : -1) * look.y * k)
  // A finger dragged over a free area acts like the right stick (the same directions, so invert look applies); CSS px x radians per px.
  if (!kin && !lookS.on && (touchOut.lookDx !== 0 || touchOut.lookDy !== 0) && !glass.on) cam.turn(-touchOut.lookDx * TUNING.touch.look, (TUNING.camera.invertY ? 1 : -1) * -touchOut.lookDy * TUNING.touch.look)
  // Left-button mouse drag orbits like the stick (turn() restarts the swing-back timer, so it swings back after the usual delay once released). Not in touch mode (?touch: the mouse is a finger).
  if (!mouseIsDown(0)) mouseSwallow = false
  if (!kin && !lookS.on && !touchWidgets() && !mouseSwallow && mouseIsDown(0) && (mouseDeltaScreen.x !== 0 || mouseDeltaScreen.y !== 0) && !glass.on) { const t = mouseLookTurn(mouseDeltaScreen.x, mouseDeltaScreen.y, TUNING.camera.mouseLook, TUNING.camera.invertY); cam.turn(t.yaw, t.pitch) }
  lookBars = stepBars(lookBars, lookShown(), 1 / 60)
  if (lookS.on) { // Q630: the look-around camera: the view's eye (on the deck / on the tug) and the point it looks at; the stick, a drag or the mouse turns it (the same directions as the orbit camera's, so inverted vertical look applies)
    const K = TUNING.lookAround, dt = 1 / 60
    if (act.look.step !== 0) stepView(lookS, act.look.step)
    if (act.look.reset) resetLook(lookS)
    let tx = 0, ty = 0 // right / up positive, rad
    const st = glass.on ? { x: 0, y: 0 } : gamepadStick(1) // (Q697: the spyglass opened from here turns itself; the view waits under it)
    if (Math.hypot(st.x, st.y) > TUNING.camera.lookDeadzone) { tx += st.x * K.turn * dt; ty += st.y * K.turn * dt }
    if (!glass.on && (touchOut.lookDx !== 0 || touchOut.lookDy !== 0)) { tx += touchOut.lookDx * TUNING.touch.look; ty -= touchOut.lookDy * TUNING.touch.look }
    if (!glass.on && !touchWidgets() && !mouseSwallow && mouseIsDown(0) && (mouseDeltaScreen.x !== 0 || mouseDeltaScreen.y !== 0)) { const t = mouseLookTurn(mouseDeltaScreen.x, mouseDeltaScreen.y, TUNING.camera.mouseLook, true); tx -= t.yaw; ty += t.pitch }
    if (tx !== 0 || ty !== 0) turnLook(lookS, tx, ty, lookS.view, TUNING.camera.invertY) // (Q652: trackside with no ground shot shows the aerial camera, with the trackside clamp, spring back and field of view)
    else if (lookS.view === 'trackside') relaxLook(lookS, dt) // (trackside: the turn springs back to the shot's own aim)
    lookS.cutT += dt
    cam.yaw = sim.heading + lookRel // (the orbit follows the boat's heading, so the run save keeps its angle to the boat and leaving brings it back at that angle)
    const rt = trainsState?.trains[trainDock.train]
    const path = lookS.view === 'trackside' && rt && trainsState ? trainPath(rt, trainsState.clock) : undefined
    const sh = path ? stepTrackside(lookS, path, lookEnv, dt) : undefined // (a fixed camera beside the track ahead, panning to follow the train)
    const shot = sh ?? (path ? { eye: aerialEye(lookS, path, lookEnv.ground, dt, lookEnv) } : undefined) // (Q652: none planned yet, or between shots: the aerial camera, at once)
    const tug = lookS.view !== 'boat' ? rt : undefined
    const e = shot ? shot.eye : tug ? tugEye(carPoseOf(tug, trainDock.train, 0, SEED), carFrame(tug, 0)) : boatEye({ x: sim.x, y: ship.pos3D.y, z: sim.z, heading: sim.heading, pitch: sim.pitch }, playerVessel, (x, z) => heightAt(SEED, x, z))
    lookS.eyeY = undefined
    const eye = shot || tug ? e : { ...e, y: Math.max(e.y, heightAt(SEED, e.x, e.z) + TUNING.lookAround.eyeFloor) } // (Pavel 2026-11-25: the boat's eye is rigid with its hull now, turning with its pitch, like the tug's: the low-pass lagged a tilt and let the stern rise into the view) // (Q642: the floor again after the low-pass: on a quickly rising dune the smoothed eye lags below it) (the tug's eye is rigid with its hull, Pavel 2026-11-23: a low-passed height lagged a climbing bow and sank into it; the boat's eye keeps the low-pass)
    lookPose = { eye, at: lookTarget(eye, lookS.yaw, lookS.pitch) }
  } else lookPose = undefined
  if (glass.on) stepGlassView(act) // Q677: the spyglass's view (after look-around's: never both)
  const fovTarget = glass.on ? glass.fov! : lookS.on ? TUNING.lookAround.fov[lookS.view] : fight?.aim || fight?.show ? TUNING.battle.cam.fov : kin ? TUNING.camera.fovMin : fovForSpeed(speedOf(sim))
  fovNow = glass.on || lookS.on || fovNow === undefined ? fovTarget : smoothFov(fovNow, fovTarget, 1 / 60) // low-passed: a sudden speed change (a felled palm) must not jerk the view
  let fovShown = fovNow
  if (glassFly) { // the spyglass's flight (Pavel 2026-11-25): the field of view drawn between the two (fovNow itself keeps its own low-pass); the boat hides near the masthead; on arrival the flight ends
    fovShown = glassFly.from.fov + (fovNow - glassFly.from.fov) * flyK(glassFly)
    hideOwnBoat(boatHidden(glassFly))
    glassFly.t += 1 / 60
    if (flyDone(glassFly)) { const d = glassFly.dir; glassFly = undefined; hideOwnBoat(d === 'in') } // (the flight cleared first: flying down, the lantern comes back on last, now)
  }
  fovShownNow = fovShown
  render3D.camera.fov = fovShown * Math.PI / 180
  // Zoom: D-pad down / '-' / wheel down = out, D-pad up / '=' / wheel up = in (multiplicative, so it feels even).
  const dpadZoom = !glass.on && !gamepadIsDown(PAD_BUTTON.l1) // the D-pad up / down zoom in play (the spyglass zooms itself; with L1 held they are the debug storm keys, Pavel 2026-11-28)
  const zoomOut = ((dpadZoom && gamepadIsDown(PAD_BUTTON.dpadDown)) || keyIsDown('Minus') ? 1 : 0) - ((dpadZoom && gamepadIsDown(PAD_BUTTON.dpadUp)) || keyIsDown('Equal') ? 1 : 0)
  const factor = Math.exp(zoomOut * TUNING.camera.zoomSpeed / 60 + mouseWheel * TUNING.camera.wheelZoom) / touchOut.zoom // fingers apart = closer (the spyglass zooms itself: its own pinch and wheel)
  if (ownCut) { ownCut = false; if (!kin) cutCamera({ yaw: sim.heading, pitch: cam.pitch, distance: cam.distance }) } // (Q436: an undocking cut short: straight behind the ship)
  if (fight?.aim || fight?.show) { /* Q497: the panel cut the camera (updateAimCamera, every tick of stepAim); Q585: an action's show cuts it every tick (stepFightShow) */ }
  else if (vig || buildScene()) { /* Q347 / Q769: a scene frames the camera itself (no zoom either) */ } else if (kin) updateDockCamera()
  else if (dock.phase === 'waiting') updateQueueCamera() // Q365
  else if (!lookS.on && !glass.on) cam.distance = Math.min(TUNING.camera.distanceMax, Math.max(TUNING.camera.distanceMin, cam.distance * factor)) // (Q630: no zoom while looking around)
  // Continuous feel: sand hiss, sliding, braking. Pulses (gear shifts, hits) take priority inside haptics.
  haptics.scale = hapticsScale() // no rumble while the window is not in front
  const feel = shipFeel(sim, input.brake, SEED, input.boost ?? 0)
  shipQuiet = stepQuiet(shipQuiet, wdt <= 0 || !!endingRun || !!openingRun, 1 / 60) // (the world frozen: the sand hiss fades out, then back in; the ending: the ship is parked, world time runs in its flight)
  worldQuiet = stepQuiet(worldQuiet, freeze.village, 1 / 60) // (Q541: docked at a village the wind / dust and the train fade out too)
  rumbleQuiet = stepQuiet(rumbleQuiet, wdt <= 0 || !!endingRun || !!openingRun || !!fight?.on || trainRiding(trainDock), 1 / 60) // (the rumble: also off for the whole fight; Q630, Pavel 2026-11-23: "turn it off": and while riding a train, the boat is carried, not sailing (coupling on and leaving still rumble; pulses still come through))
  for (const [name, lv] of Object.entries(feel)) haptics.setContinuous(name, lv.strong * rumbleQuiet, lv.weak * rumbleQuiet)
  haptics.update()
  { // sound (Q195): the continuous voices follow the ship; hits and felled palms are one-shot (fellBroken)
    const mo = shipMotion(sim, SEED)
    audioMixNow = audioMix({ ...mo, brake: input.brake, scrape: sim.scrape ?? 0, dust: localDust(), gust: Math.max(stormHere, Math.min(1, gustAt(SEED, sim.x, sim.z, simTime))), throttle: shipKin() ? (speedOf(sim) > 0.3 ? 0.3 : 0) : input.throttle ?? 0, trainDist: trainsState && wdt > 0 ? nearestTrain(trainsState, sim.x, sim.z) : undefined, storm: stormHere })
    audioMixNow = quietWorld(quietShip(audioMixNow, shipQuiet), worldQuiet)
    audio.update(audioMixNow)
    const th = thumpFor(sim.impact, feelT, thumpState)
    if (th) audio.thump(th)
  }
  updateTweakables()
  render3D.shadowSoftness = TUNING.render.shadowSoftness // live from the T panel
  render3D.shadowRange = Math.min(TUNING.render.shadowRange, CAPS.shadowRange)
  render3D.shadowBias = shadowBiasFor(TUNING.render.shadowBias, TUNING.render.shadowBiasLowSun, daylight.lightDir) // the engine's bias is constant: a bit more with a low sun (long, grazing shadows speckle), the T-panel value at noon
  stormShadowsOff = shadowsOffFor(stormHere, stormShadowsOff); render3D.shadows = CAPS.shadows && !stormShadowsOff // Q558 S1: in a storm the sun is gone: no sun shadows (in the weakest dust the storm's own light is already half)
  cam.swingDelay = TUNING.camera.swingDelay // live-tunable
  cam.pitchRange = vec2(TUNING.camera.pitchMin, TUNING.camera.pitchMax)
  cam.swingSmoothing = TUNING.camera.swingSmoothing
  lapSkip() // (camera, haptics and panel work above belongs to no phase)
  updateViewFocus()
  updateChunks()
  lap('chunks')
  perfCtx.remesh = remeshDunes(act.scrub > 0); rideSand(act.scrub > 0) // (Q681 slice 4: the dunes drift)
  lap('sand')
  updateVillageSets()
  updatePropSets()
  if (vig) stepVig(act.skipCinematic) // (Q347 slice 2: the action scene)
  introBars = stepBars(introBars, !!tour || !!sight || endingOn(endingRun?.e) || openingOn(openingRun?.o), 1 / 60) // (Q620: the bars go once the scene is over and the time runs again)
  stepTallWarmFrame() // (Q820)
  if (tour) stepTour_(act.skipCinematic) // (Q375: the first-arrival tour)
  else if (sight) stepSight_(act.skipCinematic) // (Q536: the first-sighting scene)
  else if (endingRun) stepEndingRun(act.skipCinematic) // (Q772 S5: the ending after the pirate base falls)
  else if (openingRun) stepOpeningRun(act.skipCinematic) // (Q773: the opening of a new game)
  else if (openingWant && !titleUp && world) { openingWant = false; startOpening() } // (dev: ?opening)
  else if (endingWant && endingFree()) { const had = endingHad ?? new Set(baseState.fallen); endingHad = undefined; startBaseEnding(had, endingWant) } // (Q772 S5: a reload with the ending unfinished, or a scene that plays it)
  else if (tourWant !== undefined && !glass.on && !anyCine() && !anyMenu() && !pause.map && !questsOpen && !fight && !blackout && !outScene && !boarding && !landing && !talk) { startTour(tourWant); tourWant = undefined } // (review, Q620: a frozen 8 s flight must not start in a fight or a scene)
  if (courseWant !== undefined) { const vi = courseWant; courseWant = undefined; if (!tour && !sight && race?.vi === vi && race.phase === 'armed' && !glass.on && !anyCine() && !anyMenu() && !pause.map && !questsOpen && !fight && !blackout && !outScene && !boarding && !landing && !talk) startCourseTour(vi) } // (Q239: the course fly-over, after this tick's scene step: keep this line BELOW `if (tour) stepTour_(`)
  if (!tour && !sight && !endingRun && !openingRun) updateSights()
  pollAlmanac()
  skillsTipPoll()
  tradeStartsPoll()
  stepAlmanacNotice()
  if (repairScene) stepRepair(act.skipCinematic)
  if (lampScene) stepLamp(act.skipCinematic)
  if (dockBuild) stepBuild(act.skipCinematic) // (Q347: after the village sets: the new dock's pieces are posed in the frame their set is made)
  lap('props')
  if (reveal(explored, sim.x, sim.z) > 0) { progressDirty = true; fogVersion++ }
  if (world) {
    const fresh = discover(discovery, world.villages.map((v) => v.village), sim.x, sim.z)
    for (const v of fresh) addEvent({ kind: 'found', v }) // (Q354)
    if (fresh.length) { unlockAlmanac('villages'); progressDirty = true; if (SCENE || !TUNING.arrival.tour) { notify(toastText('arrived', { village: world.villages[fresh[0]!]!.name }), 3.5, 'arrived') } else tourWant = fresh[0] } // (Q375: in free sailing the tour names the village; test scenes keep the toast)
  }
  saveT += 1 / 60
  trailSaveT += 1 / 60
  if (saveT >= TUNING.map.saveInterval) { saveT = 0; saveMap(false) }
  saveCameraSoon()
}

/** Map open: right stick / arrows pan, D-pad up/down or -/= zoom (the sim is paused, so nothing else uses these). */
function updateMapView(act: Actions): void {
  let lay = mapLayoutNow(), W = lay.map.w, H = lay.map.h // (the map's own rectangle on the parchment, Q449: the maths work in its coordinates)
  const pad = gamepadConnected()
  const st = pad ? gamepadStick(1) : { x: 0, y: 0 }
  const arrow = (k: string): number => (keyIsDown(k) ? 1 : 0)
  const kd = { x: arrow('ArrowRight') - arrow('ArrowLeft'), y: arrow('ArrowUp') - arrow('ArrowDown') } // arrows pan; y is up-positive (W A S D move the cursor)
  const sx = Math.abs(st.x) > TUNING.camera.lookDeadzone ? st.x : 0, sy = Math.abs(st.y) > TUNING.camera.lookDeadzone ? st.y : 0
  const px = TUNING.map.panSpeed / 60
  panView(mapView, W, H, (sx + kd.x) * px + touchOut.mapPanDx, -(sy + kd.y) * px + touchOut.mapPanDy)
  if (touchOut.mapZoom !== 1) { // pinch: zoom about the midpoint of the fingers (the world point under it stays put)
    const [zx, zy] = toMap(lay.map, touchOut.mapZoomX, touchOut.mapZoomY), [wx, wz] = mapToWorld(mapView, W, H, zx, zy)
    zoomView(mapView, W, H, touchOut.mapZoom)
    const [wx2, wz2] = mapToWorld(mapView, W, H, zx, zy)
    mapView.cx += wx - wx2; mapView.cz += wz - wz2
    clampView(mapView, W, H)
  }
  const out = (gamepadIsDown(PAD_BUTTON.dpadDown) || keyIsDown('Minus') ? 1 : 0) - (gamepadIsDown(PAD_BUTTON.dpadUp) || keyIsDown('Equal') ? 1 : 0)
  if (out !== 0 || mouseWheel !== 0) { // Pavel, 2026-11-18: zoom about the CURSOR (the world point under it stays where it is on the map, so zooming in closes on it)
    const [cx0, cy0] = worldToMap(mapView, W, H, mapCursor.x, mapCursor.z)
    zoomView(mapView, W, H, Math.exp(-out * TUNING.map.zoomSpeed / 60 - mouseWheel * TUNING.camera.wheelZoom))
    const [wx2, wz2] = mapToWorld(mapView, W, H, cx0, cy0)
    mapView.cx += mapCursor.x - wx2; mapView.cz += mapCursor.z - wz2
    clampView(mapView, W, H)
  }
  // The cursor: the left stick (or W A S D) moves it; a click or a tap puts it there (a second one on the cursor sets the waypoint); Cross / Enter / Space / the WP button set the waypoint at it, Square / Delete clear it.
  const ls = pad ? gamepadStick(0) : { x: 0, y: 0 }
  const dz = TUNING.camera.lookDeadzone, lx = (Math.abs(ls.x) > dz ? ls.x : 0) + arrow('KeyD') - arrow('KeyA'), ly = (Math.abs(ls.y) > dz ? ls.y : 0) + arrow('KeyW') - arrow('KeyS')
  moveCursor(mapCursor, mapView, W, H, Math.max(-1, Math.min(1, lx)), Math.max(-1, Math.min(1, ly)), 1 / 60)
  if (act.cycleLegend) { // Triangle / L / the touch LEGEND button (Q299)
    const before = lay.legend, next = nextLegendStep(legendNow(), legendPart, before.parts)
    legendPart = next.part
    setSettings({ ...settings, mapLegend: next.page })
    notify(LEGEND_TOAST[next.page], 2)
    lay = mapLayoutNow(); W = lay.map.w; H = lay.map.h // (the map's rectangle changes with the legend: keep the view inside it and the cursor on the map)
    clampView(mapView, W, H)
    followCursor(mapView, W, H, mapCursor)
  }
  let place = act.placeWaypoint
  let tap = touchOut.mapTap ?? (!touchWidgets() && mouseWasPressed(0) ? { x: mousePosScreen.x, y: mousePosScreen.y } : null)
  if (tap && !inRect(lay.map, tap.x, tap.y)) tap = null // a tap on the parchment outside the map rectangle (the legend, the footer) is not a tap on the map
  let tapOnCursor = false
  if (tap) {
    const [tx, ty] = toMap(lay.map, tap.x, tap.y)
    if (onCursor(mapCursor, mapView, W, H, tx, ty)) place = tapOnCursor = true
    else { mapCursor = cursorAt(mapView, W, H, tx, ty); followCursor(mapView, W, H, mapCursor) }
  }
  // Q655 (Pavel 2026-11-23: fast travel "from within the map"): HOLD Cross / Enter / Space (the cursor on a village with a dock), the mouse button (on the village), a finger (on the village) or the WP button (cursor on the village) for TUNING.holdList.hold seconds: a ring fills at the cursor; full, the boat travels there (free).
  // A SHORT press still sets the waypoint as before: the press is held back while the village is under it and set on release if the hold did not finish (so travelling leaves no stray waypoint and no 'Waypoint set' toast). The finger and the WP button set theirs on lift, as before.
  {
    const near = (p: { x: number; y: number } | null): number | undefined => (p && inRect(lay.map, p.x, p.y) ? travelVillageNear(...toMap(lay.map, p.x, p.y), W, H) : undefined)
    const cv = travelVillageNear(...worldToMap(mapView, W, H, mapCursor.x, mapCursor.z), W, H)
    const keyDown = held.has('doHold'), mouseDown = !touchWidgets() && mouseIsDown(0), finger = touchWidgets() ? touchOut.mapHold : null, wpDown = held.has('waypointHold')
    let begin: Omit<MapHold, 't'> | undefined
    if (!mapHold) {
      if (act.placeWaypoint && keyDown && cv !== undefined) begin = { src: 'key', vi: cv, place: true }
      else if (tap && !touchWidgets() && mouseWasPressed(0) && near(tap) !== undefined) begin = { src: 'mouse', vi: near(tap)!, place: tapOnCursor }
      else if (finger && !mapFingerPrev && near(finger) !== undefined) begin = { src: 'finger', vi: near(finger)!, place: false }
      else if (wpDown && !mapWpPrev && cv !== undefined) begin = { src: 'wp', vi: cv, place: false }
      if (begin?.place) place = false
    }
    mapFingerPrev = !!finger; mapWpPrev = wpDown
    if (mapHold) {
      const h = mapHold, down = h.src === 'key' ? keyDown : h.src === 'mouse' ? mouseDown : h.src === 'finger' ? !!finger : wpDown
      const r = stepMapHold(h, down, h.src === 'mouse' ? near(mousePosScreen) : h.src === 'finger' ? near(finger) : cv, 1 / 60, TUNING.holdList.hold)
      mapHold = r.hold
      if (r.end === 'place') place = true
      if (r.end === 'travel' && fastTravel(h.vi)) { uiPlay('select'); if (h.src === 'mouse') mouseSwallow = true; return }
    } else if (begin) mapHold = { ...begin, t: 0 }
  }
  if (place) {
    const r = setWaypoint(waypoint, mapCursor.x, mapCursor.z)
    setWaypointNow(r.wp)
    notify(toastText(r.event === 'removed' ? 'waypointRemoved' : r.event === 'replaced' ? 'waypointMoved' : 'waypointSet'), 2)
  }
  if (act.clearWaypoint && waypoint) { setWaypointNow(null); notify(toastText('waypointCleared'), 2) }
}

/** Q655: the village with a dock the player can travel to nearest the map point (sx, sy) (the map's own coordinates, as `toMap` gives) within CURSOR_TAP_R px of its mark, or undefined. */
function travelVillageNear(sx: number, sy: number, W: number, H: number): number | undefined {
  let best: number | undefined, bd = CURSOR_TAP_R
  for (const vi of travelPlacesNow()) {
    const v = world?.villages[vi]
    if (!v) continue
    const [x, y] = worldToMap(mapView, W, H, v.village.cx, v.village.cz), d = Math.hypot(x - sx, y - sy)
    if (d <= bd) { bd = d; best = vi }
  }
  return best
}
/** Q655: what the map's readout says about fast travel: while the cursor is on a village with a dock (or a hold is on one) 'Hold: travel to <village>', and how far the hold has got (0..1, the ring at the cursor). */
function mapTravelNow(): { text: string; share: number } | undefined {
  const lay = mapLayoutNow(), W = lay.map.w, H = lay.map.h
  const vi = mapHold ? mapHold.vi : travelVillageNear(...worldToMap(mapView, W, H, mapCursor.x, mapCursor.z), W, H)
  return vi === undefined ? undefined : { text: TRAVEL_TEXT.mapHint.replaceAll('{village}', world?.villages[vi]?.name ?? ''), share: mapHold ? Math.min(1, mapHold.t / TUNING.holdList.hold) : 0 }
}

/** Which d-pad arm is held (up wins over down, left over right), or null. Up/down zoom; left/right change scene (debug mode only). */
function dpadDirection(): 'up' | 'down' | 'left' | 'right' | null {
  return gamepadIsDown(12) ? 'up' : gamepadIsDown(13) ? 'down' : gamepadIsDown(14) ? 'left' : gamepadIsDown(15) ? 'right' : null
}

/** Is this pad control being used right now (for the controls panel)? */
const FACE: Partial<Record<PadSlot, number>> = { south: 0, east: 1, west: 2, north: 3, l1: 4, r1: 5, l2: 6, r2: 7, share: 8, options: 9 }
function padPressed(slot: PadSlot): boolean {
  const b = FACE[slot]
  if (b !== undefined) return gamepadIsDown(b) || (navigator.getGamepads()[gamepadPrimary]?.buttons[b]?.value ?? 0) > 0.3
  if (slot === 'dpad') return [12, 13, 14, 15].some((i) => gamepadIsDown(i))
  const st = gamepadStick(slot === 'lstick' ? 0 : 1)
  return Math.hypot(st.x, st.y) > TUNING.camera.lookDeadzone
}
let showControls = settings.touchHelp // touch only: the "?" button shows / hides the help callouts (the pad / key panel is the pause menu Controls tab, always). Saved in the settings

const WHITE = new Color(1, 1, 1), BLACK = new Color(0, 0, 0)

/** Wind compass (bottom-left): bow is up, the blue arrow is the way the wind blows relative to the ship, length = strength. */
function drawWindCompass(cx: number, cy: number): void {
  const w = windNow()
  const [fx, fz] = forward(sim.heading)
  const ahead = w.dx * fx + w.dz * fz // + = blowing toward the bow
  const side = w.dx * -fz + w.dz * fx // + = blowing toward the right side
  const R = 64
  drawCircle(vec2(cx, cy), R * 2, new Color(0, 0, 0, 0.35), 3, new Color(1, 1, 1, 0.6), false, true)
  // drawPoly's local y is flipped relative to the screen-space position (y down), so `P` mirrors y.
  const P = (x: number, y: number) => vec2(x, -y)
  // Ship (bow up).
  drawPoly([P(0, -14), P(8, 12), P(-8, 12)], new Color(1, 1, 1, 0.9), 0, BLACK, vec2(cx, cy), 0, false, true)
  // Wind arrow: shaft from the tail (upwind) to the head (downwind), centred on the ship, with a pointed head.
  const len = 18 + w.speed * 2.6
  const d = vec2(side, -ahead).normalize() // unit direction on screen (y down)
  const n = vec2(-d.y, d.x)
  const tail = d.scale(-len * 0.5), head = d.scale(len * 0.5)
  const blue = new Color(0.35, 0.65, 1)
  drawLine(vec2(cx + tail.x, cy + tail.y), vec2(cx + head.x - d.x * 4, cy + head.y - d.y * 4), 7, blue, vec2(), 0, false, true)
  const tip = d.scale(14), b1 = d.scale(-8).add(n.scale(11)), b2 = d.scale(-8).add(n.scale(-11))
  drawPoly([P(tip.x, tip.y), P(b1.x, b1.y), P(b2.x, b2.y)], blue, 0, BLACK, vec2(cx + head.x, cy + head.y), 0, false, true)
  drawTextScreen(`${w.speed.toFixed(0)} m/s`, vec2(cx, cy + R + 22), 20, WHITE, 3, BLACK, 'center')
  drawTextScreen('wind', vec2(cx, cy - R - 14), 18, new Color(1, 1, 1, 0.8), 3, BLACK, 'center')
}

/** The HUD layout for the current canvas (src/sim/hudLayout.ts, Q328): cached while the canvas, the touch layout and the debug flag stay as they are. */
let hudCache: { w: number; h: number; tl: unknown; compass: boolean; layout: HudLayout } | undefined
function hudNow(): HudLayout {
  const w = mainCanvasSize.x, h = mainCanvasSize.y, tl = touchWidgets() && touchDom ? touchDom.layout() : undefined
  if (!hudCache || hudCache.w !== w || hudCache.h !== h || hudCache.tl !== tl || hudCache.compass !== settings.compass) hudCache = { w, h, tl, compass: settings.compass, layout: hudLayout(w, h, { touch: tl, compass: settings.compass }) }
  return hudCache.layout
}

/** Q717 (Pavel 2026-11-27): the marks for the compass strip: the minimap's own sources with the same known / explored / in-sight rules (villages found, places in explored fog, trains in explored fog, trade ships on
 *  known routes, pirates / storms in sight, finds seen, Edith once told of), plus the waypoint and the race's next gate. The places hardly change: rebuilt twice a second; the moving things every frame. No animals, no photo subjects. */
let compassPlaces: { at: number; world: unknown; fog: number; pts: CompassPoint[] } | undefined
const compassPool: CompassPoint[] = [], compassOut: CompassPoint[] = []
const compassPt = (kind: CompassPoint['kind'], x: number, z: number, alpha?: number, heading?: number): CompassPoint => {
  const p = (compassPool[compassOut.length] ??= { kind, x, z })
  p.kind = kind; p.x = x; p.z = z; p.alpha = alpha; p.heading = heading
  compassOut.push(p)
  return p
}
/** One frame's value of a HUD source (the minimap and the compass strip both read the trains, trade ships, pirates and storms in the same frame: worked out once). `hudFrame` counts the HUD passes. */
let hudFrame = 0
const frameMemo = <T,>(f: () => T): (() => T) => { let at = -1, v: T; return () => { if (at !== hudFrame) { v = f(); at = hudFrame } return v } }
const hudTrains = frameMemo(trainDots), hudTraders = frameMemo(minimapTraders), hudPirates = frameMemo(piratePoints), hudStorms = frameMemo(stormPoints)
function compassPoints(): CompassPoint[] {
  const t = performance.now()
  if (!compassPlaces || compassPlaces.world !== world || compassPlaces.fog !== fogVersion || t - compassPlaces.at > 500) { // (a new game / scene = another world; new fog = new places seen; else twice a second)
    const pts: CompassPoint[] = []
    if (world) world.villages.forEach((v, i) => { if (mapKnown(i)) pts.push({ kind: 'village', x: v.village.cx, z: v.village.cz }) })
    for (const m of marinaMarks()) pts.push({ kind: 'marina', x: m.x, z: m.z })
    for (const m of outcropMarks()) pts.push({ kind: 'outcrop', x: m.x, z: m.z })
    for (const m of lighthouseMarks()) pts.push({ kind: 'lighthouse', x: m.x, z: m.z })
    for (const m of forestMarks()) pts.push({ kind: 'forestPost', x: m.x, z: m.z })
    for (const m of strandedMarks()) pts.push({ kind: 'stranded', x: m.x, z: m.z })
    if (findsOn) for (const m of findMarks) pts.push({ kind: 'find', x: m.x, z: m.z })
    const e = edithMark(); if (e) pts.push({ kind: 'statue', x: e.x, z: e.z })
    compassPlaces = { at: t, world, fog: fogVersion, pts }
  }
  const out = compassOut; out.length = 0 // (REUSED, as are its points: the strip draws them this frame)
  for (const p of compassPlaces.pts) compassPt(p.kind, p.x, p.z)
  for (const m of hudTrains()) compassPt(m.kind === 'cargo' ? 'trainCargo' : 'trainPassenger', m.x, m.z)
  for (const m of hudTraders()) compassPt('trader', m.x, m.z, undefined, m.heading)
  for (const m of hudPirates()) compassPt('pirate', m.x, m.z, m.alpha, m.heading)
  for (const m of hudStorms()) compassPt('storm', m.x, m.z)
  if (ghostOn && ghostNow) { const a = ghostMarkStrength(ghostNow.alpha); if (a > 0) compassPt('ghost', ghostNow.x, ghostNow.z, a) }
  if (waypoint) compassPt('waypoint', waypoint.x, waypoint.z)
  const g = raceGuideNow(); if (g) compassPt('raceGate', g.x, g.z)
  return out
}

/** Time of day (Q328: top right on a desktop, top left under the minimap on touch): the time, white by day, gold at dawn and dusk, blue at night, and the phase word (no day count, no date). With the debug text on the clock moves to the bottom right (above the speed). */
function drawClock(): void {
  const c = clockColor(dayTime), tod = wrapDay(dayTime), L = hudNow(), r = L.clock, right = !L.touch
  const x = right ? r.x + r.w : r.x, align = right ? 'right' : 'left'
  const words = TIME_WORDS[timeWords(tod)] // (Pavel, 2026-11-16: no clock time on the HUD, a description like 'Dusk')
  drawTextScreen(words, vec2(x, r.y + 0.42 * r.h), fitSize(words.length, r.w, L.size.clockTime, 12), new Color(c[0], c[1], c[2]), 3, BLACK, align)
  const e = L.clockExtra, ex = right ? e.x + e.w : e.x
  const ql = perf && import.meta.env.DEV ? qualityHud(perf.mode, perf.level, qualityReduced) : null // Q294: only while the monitor has really lowered something in auto mode
  if (ql) drawTextScreen(ql, vec2(ex, e.y + (freeze.frozen ? 0.78 : 0.25) * e.h), fitSize(ql.length, e.w, L.size.extra, 9), new Color(1, 1, 1, 0.55), 3, BLACK, align)
  if (freeze.frozen) drawTextScreen('TIME FROZEN', vec2(ex, e.y + 0.25 * e.h), fitSize(11, e.w, L.size.extra * 1.4, 9), new Color(0.45, 0.85, 1), 3, BLACK, align) // debug time freeze (Cross / B + L1): stays up until toggled
}

/** Q791: the debug modes that are on (pirates ignore you, attack, maps revealed, time frozen, utopia) as one small line bottom left, always (local runs only); nothing drawn when none is on. */
function drawDevModes(): void {
  const text = devModesLabel({ piratePeace, attack: debugAttack, mapReveal, frozen: freeze.frozen, baseDestroyed: baseDown(storyFlags), utopia: UTOPIA_URL })
  if (!text) return
  drawTextScreen(text, vec2(12, mainCanvasSize.y - 60), 15, new Color(1, 0.8, 0.3, 0.9), 3, BLACK, 'left')
}

/** Q239: the race timer ('0:24.6 · Mark 3 of 6', 'Start' while armed): the HUD layout's `race` rect, centred, gold-white on a dark backing (nothing in the centre of the screen: the top band). */
function drawRaceTimer(): void {
  const text = raceHudNow()
  if (!text) return
  const L = hudNow(), r = L.race, size = fitSize(text.length, r.w, L.touch ? 20 * L.scale : 34 * L.scale, 11), w = Math.min(r.w, textWidth(text.length, size) + 28 * L.scale)
  drawRect(vec2(r.x + r.w / 2, r.y + r.h / 2), vec2(w, Math.min(r.h, size * 1.5)), new Color(0.04, 0.05, 0.09, 0.45), 0, false, true)
  drawTextScreen(text, vec2(r.x + r.w / 2, r.y + r.h / 2), size, new Color(1, 0.9, 0.45), 3, BLACK, 'center', undefined, undefined, r.w)
  const mk = raceGuideNow() // (Pavel's play-test 2026-11-26: which way is the gate? A gold arrow under the line points at the next gate / mark as seen from the camera: up = straight ahead on screen)
  if (!mk || !cam) return
  const dd = raceArrowDir(sim.x, sim.z, mk.x, mk.z, cam.yaw)
  if (!dd) return
  const d = vec2(dd.x, dd.y), n = vec2(-d.y, d.x), k = (L.touch ? 0.7 : 1) * L.scale, ax = r.x + r.w / 2, ay = r.y + r.h / 2 + Math.min(r.h, size * 1.5) / 2 + 40 * k
  const P = (x: number, y: number) => vec2(x, -y) // (drawPoly's local y is flipped against the screen's)
  // (Pavel 2026-11-26: "the yellow arrow is hard to see, please give it borders": a dark disc behind it, a black outline round the shaft and the head, a little larger)
  const gold = new Color(1, 0.84, 0.3), q = 1.35 * k, tail = d.scale(-14 * q), head = d.scale(8 * q)
  drawCircle(vec2(ax, ay), 52 * q, new Color(0.04, 0.05, 0.09, 0.45), 0, BLACK, false, true)
  const tail0 = d.scale(-16.5 * q), neck = d.scale(2.5 * q) // (the black shaft starts 2.5 q further back: a border at the tail too; the gold shaft stops at the head's base, so the head's outline does not cross it)
  drawLine(vec2(ax + tail0.x, ay + tail0.y), vec2(ax + head.x, ay + head.y), 11 * q, BLACK, vec2(), 0, false, true)
  const tip = d.scale(12 * q), b1 = d.scale(-6 * q).add(n.scale(10 * q)), b2 = d.scale(-6 * q).add(n.scale(-10 * q))
  drawPoly([P(tip.x, tip.y), P(b1.x, b1.y), P(b2.x, b2.y)], gold, 3 * q, BLACK, vec2(ax + head.x, ay + head.y), 0, false, true)
  drawLine(vec2(ax + tail.x, ay + tail.y), vec2(ax + neck.x, ay + neck.y), 6 * q, gold, vec2(), 0, false, true)
}

/** Q239 slice 2: the split line (Mark 2 of 5: 0:31.4 and, coloured, -1.2 against your best run) under the timer and its arrow for 4 s after a mark; no toast, the same line also stays a moment after the finish. */
function drawRaceSplit(): void {
  if (!raceSplit || performance.now() > raceSplit.until) { raceSplit = undefined; return }
  const L = hudNow(), r = L.race, k = (L.touch ? 0.7 : 1) * L.scale, size = fitSize(raceSplit.text.length + (raceSplit.delta?.length ?? 0) + 3, r.w, L.touch ? 18 * L.scale : 28 * L.scale, 11)
  const w1 = textWidth(raceSplit.text.length, size), w2 = raceSplit.delta ? textWidth(raceSplit.delta.length + 2, size) : 0, total = w1 + w2, y = r.y + r.h / 2 + (race ? 140 : 40) * k, cx = r.x + r.w / 2
  drawRect(vec2(cx, y), vec2(total + 28 * L.scale, size * 1.5), new Color(0.04, 0.05, 0.09, 0.45), 0, false, true)
  drawTextScreen(raceSplit.text, vec2(cx - total / 2 + w1 / 2, y), size, new Color(1, 0.9, 0.45), 3, BLACK, 'center')
  if (raceSplit.delta) drawTextScreen(`(${raceSplit.delta})`, vec2(cx - total / 2 + w1 + w2 / 2, y), size, raceSplit.ahead ? new Color(0.45, 1, 0.55) : new Color(1, 0.45, 0.4), 3, BLACK, 'center')
}

/** Speed (bottom right; Q328: knots only, one line). The gears are removed for now: R2 is the throttle. */
function drawSpeed(): void { // Q364: a bar like the touch throttle lever (dark backing, a pale track, the yellow fill and thumb), 0 to the top gear's speed; no number
  const L = hudNow(), b = speedBar(L.speed, speedOf(sim), vesselCls().speed, L.scale)
  const box = (r: { x: number; y: number; w: number; h: number }, c: Color): void => drawRect(vec2(r.x + r.w / 2, r.y + r.h / 2), vec2(r.w, r.h), c, 0, false, true)
  box(b.back, new Color(0.04, 0.05, 0.09, 0.38))
  box(b.track, new Color(1, 1, 1, 0.18))
  const prompted = !shipKin() && !fight && !pause.paused && !pause.map && !questsOpen && !tour && !sight && !lookShown() // (Q624 review: only while the prompt itself shows, the same flags as drawBoardHint's)
  const win = prompted ? speedWindow(interactNow, trainOfferNow && trainsState?.trains[trainOfferNow.train] ? trainSpeed(trainsState.trains[trainOfferNow.train]!) : undefined) : undefined, band = win && speedBand(b, win.lo, win.hi, vesselCls().speed, L.scale) // Q624: the speeds the offered action needs, in blue (brighter while the ship is inside them)
  if (win && band) { const v = speedOf(sim), inside = v >= win.lo && v <= win.hi; box(band, new Color(0.3, 0.6, 1, inside ? 0.85 : 0.5)) }
  if (b.f > 0) box(b.fill, new Color(1, 0.85, 0.3, 0.75))
  drawIcon('steps', b.thumb.x + b.thumb.w / 2, b.thumb.y + b.thumb.h / 2, Math.max(b.thumb.h, b.back.h) * 0.95, new Color(1, 0.85, 0.3, 1), { outline: '#2a1a05' }) // (Pavel 2026-11-20: footsteps instead of a plain bar)
  // the hull above it (Pavel 2026-11-20): in a fight the fight's own number (it changes with every hit), else the saved one; a vessel with no hull (the dinghy) shows none
  const max = hasHull(playerVessel) ? hullMax(playerVessel) : 0
  if (max <= 0) return
  const live = fight?.f ? shipOf(fight.f, 'you:0') : undefined, hull = live ? live.stats.hull : playerHull, hmax = live ? live.stats.hullMax : max
  const h = hullBar(L.speed, hull, hmax, L.scale), col = h.f > 0.5 ? new Color(0.35, 0.75, 0.3, 0.9) : h.f > 0.25 ? new Color(1, 0.75, 0.2, 0.9) : new Color(0.95, 0.3, 0.2, 0.95)
  box(h.back, new Color(0.04, 0.05, 0.09, 0.38))
  drawIcon('shield', h.icon.x, h.icon.y, h.icon.size, new Color(1, 1, 1, 0.9))
  box(h.track, new Color(1, 1, 1, 0.18))
  if (h.f > 0) box(h.fill, col)
  drawTextScreen(`${hull}/${hmax}`, vec2(h.text.x, h.text.y), h.text.size, new Color(1, 1, 1, 0.95), 3, BLACK, 'right')
}

/** Q331: on touch an open village / train / Quests menu fills the screen from the top band to the bottom (800x330: its rows reach the last pixels), so a toast at the bottom printed over its rows (e.g. 'Arrived at X' over Undock). Then the toast goes into the top band instead, between the corner buttons, smaller (toastBandSize); the menu starts below that band. */
function toastInBand(): boolean { return touchWidgets() && !!touchDom && (anyMenu() || questsOpen) && !pause.paused && !pause.map }
/** Q527: the row whose slider the mouse is dragging (-1 = none). */
let menuSliderDrag = -1
let menuHoldPrev = false // (touch: a menu finger was down last frame)
/** What the pause menu shows this frame (the drawing and the arrow hit test, menuArrowAt, use the same view). */
const pauseView = () => ({ menu, settings, scene: SCENE?.name, family: null, w: mainCanvasSize.x, h: mainCanvasSize.y, touch: touchWidgets(), scale: touchDom?.layout().scale, fullscreen: isFullscreen(), about: { version: __VERSION__, build: __BUILD__, date: __BUILD_DATE__ }, items: pauseItems(), qualityLevel: perf?.level ?? 0, audioState: audio.state(), travel: travelNow() })
/** Where a toast goes (Q328): the bottom band in play (a desktop's centre-bottom, a touch's band left of the speed); a menu on touch: the top band (toastInBand, Q331); a cinematic: the top letterbox bar; the map: the top; paused: under the menu (desktop: below its footer; touch: in the free band under the rows, never on them). See messageSlot in src/sim/hudLayout.ts. */
function toastSlot(W: number, H: number, toast: string): MessageSlot {
  const L = hudNow()
  if (pause.map) return messageSlot(L, 'map', toast)
  if (talkUp()) return messageSlot(L, 'map', toast) // (Q469: a conversation fills the bottom: toasts go to the top, like on the map)
  if (anyCine() || fight?.show) return messageSlot(L, 'cine', toast, barHeight(H, barsNow())) // (Q585: an action's show has the letterbox too)
  if (lookShown()) return messageSlot(L, 'cine', toast, barHeight(H, lookBars, TUNING.lookAround.bars)) // (Q630: look-around's thin bars)
  if (fight?.on && !fight.aim && !pause.paused && !questsOpen) return messageSlot(L, 'fight', toast) // Q497: the fight's HUD block stands at the bottom: a toast goes to the top, like on the map; Q525: on touch the 'map' spot lies over the top-right buttons, so it goes into the free band between the minimap and the first button (fightBand)
  if (fight?.aim && !pause.paused) { const st = fight.aim.layout.stage, k = battleScale(); return { cx: st.x + st.w / 2, cy: H - 22 * k, maxW: st.w - 16 * k, text: toast, size: (touchWidgets() ? 20 : 28) * k, lines: 1 } } // Q497: the targeting panel covers the left: a toast goes along the bottom of the free stage, never over the parchment
  if (pause.paused) {
    if (touchWidgets() && touchDom) return { cx: W / 2, cy: Math.min(H - 20, (menuBounds(menuLay(true)).bottom + H) / 2), maxW: W, text: toast, size: 34, lines: 1 }
    const l = menuLay(false), below = Math.max(420 * l.s, l.top + l.count * l.rowH + 52 * l.s)
    if (below + 20 > H) return messageSlot(L, 'map', toast) // (Q596: a scrolled tab (the Music tab's pieces) fills the window: no room under the panel, so the toast goes to the top)
    return { cx: W / 2, cy: below, maxW: W, text: toast, size: 34, lines: 1 } // below the footer line
  }
  return messageSlot(L, anyMenu() || questsOpen ? 'hub' : 'play', toast)
}

/** The hint while a stranded traveller or a dock is in reach: the Interact glyph and 'Take aboard' (pad: the south button, keyboard: E; touch shows the ABOARD button instead), 'Hold to dock at <village>' with the ring that fills while it is held (Q302; touch: the DOCK button's own ring), or 'Slow down' when the ship is too fast. At a village's pier with one of its people aboard (Q280) and no free dock it reads 'Bring home (n)' with the same glyph (touch: the HOME button). */
function drawBoardHint(family: ReturnType<typeof padFamilyOf> | null): void {
  const L = hudNow(), pr = L.prompt, k = L.scale, cx = pr.x + pr.w / 2, y = L.touch ? pr.y + pr.h / 2 : pr.y + 33 * k // Q328: the prompt slot of the bottom band (above the toast slot); touch: only reasons are text (the button and its ring are the prompt)
  const io = interactNow
  const say = (text: string): void => { const f = fitText(text, pr.w, pr.h, L.size.prompt); drawTextScreen(f.text, vec2(cx, pr.y + pr.h / 2), f.size, WHITE, 3, BLACK, 'center', undefined, undefined, pr.w) } // (a reason: no glyph, no ring)
  /** The glyph + text group, centred in the slot: the glyph's centre x and the text's left x. */
  const group = (text: string): { gx: number; tx: number; size: number } => {
    const size = fitSize(text.length, pr.w - 56 * k, L.size.prompt, 14), total = 56 * k + textWidth(text.length, size), left = cx - total / 2
    return { gx: left + 22 * k, tx: left + 56 * k, size }
  }
  const sub = (text: string, tx: number): void => drawTextScreen(text, vec2(tx, y + 30 * k), 16 * k, new Color(1, 1, 1, 0.85), 3, BLACK, 'left')
  if (trainRiding(trainDock)) { // Q597: riding: hold Interact to leave the train (touch: the LEAVE button and its ring)
    if (L.touch) return
    const text = trainText('holdLeave', { train: trainName(trainsState?.trains[trainDock.train]?.kind ?? 'passenger') }), g = group(text)
    drawGlyph(family ? padGlyphId(family, 'south') : 'key_e', g.gx, y, 44 * k, 1)
    if (trainDock.hold > 0) drawHoldRing(g.gx, y, 32 * k, trainDock.hold / TUNING.dock.holdSeconds)
    drawTextScreen(text, vec2(g.tx, y + 2 * k), g.size, WHITE, 3, BLACK, 'left')
    { // Q630: the second line: Circle / Backspace held goes into look-around (its ring fills while held)
      const lt = trainText('holdLook'), lg = group(lt), ly = y + 40 * k
      drawGlyph(family ? padGlyphId(family, 'east') : 'key_backspace', lg.gx, ly, 34 * k, 1)
      if (lookHoldShare(lookH) > 0) drawHoldRing(lg.gx, ly, 24 * k, lookHoldShare(lookH))
      drawTextScreen(lt, vec2(lg.tx, ly + 2 * k), Math.min(lg.size, 22 * k), WHITE, 3, BLACK, 'left')
    }
    return
  }
  if (!io) { if (boardFull && !boarding) say(vesselText(boardWhy === 'lumber' ? 'noRoomLumber' : boardWhy === 'goods' ? 'noRoomGoods' : 'noRoomFull')); return } // (Q607 / Q608: a traveller in reach and no room aboard: nothing is offered, so say why)
  if (io.kind === 'dock' && !freeze.frozen && canQueue(dockOfferNow, speedOf(sim))) { // Q365: hold to get in line (the glyph and the ring, like Hold to dock)
    if (touchWidgets()) return
    const o = dockOfferNow!, text = dockText('line', { village: placeNameOf(o.vi) }), g = group(text)
    drawGlyph(family ? padGlyphId(family, 'south') : 'key_e', g.gx, y, 44 * k, 1)
    if (dock.phase === 'holding') drawHoldRing(g.gx, y, 32 * k, dock.hold / TUNING.dock.holdSeconds)
    drawTextScreen(text, vec2(g.tx, y + 2 * k), g.size, WHITE, 3, BLACK, 'left')
    return
  }
  if (io.kind === 'dock' && io.state !== 'ok') { say(dockText(dockHint({ state: io.state, dist: dockOfferNow?.dist ?? Infinity }))); return }
  if (io.kind === 'train') {
    const name = trainName(trainsState?.trains[trainDock.phase === 'idle' ? (trainOfferNow?.train ?? 0) : trainDock.train]?.kind ?? 'passenger')
    if (catchNow()) { // Q639: a busy train: hold to catch up (the glyph and the ring, like Hold to come alongside)
      if (touchWidgets()) return
      const ct = trainText('catchHold'), cg = group(ct)
      drawGlyph(family ? padGlyphId(family, 'south') : 'key_e', cg.gx, y, 44 * k, 1)
      if (trainDock.phase === 'holding') drawHoldRing(cg.gx, y, 32 * k, trainDock.hold / TUNING.dock.holdSeconds)
      drawTextScreen(ct, vec2(cg.tx, y + 2 * k), cg.size, WHITE, 3, BLACK, 'left')
      return
    }
    if (io.state !== 'ok') { say(trainText(trainHint(io.state), { train: name })); return }
    if (touchWidgets()) return
    const text = trainText('hold', { train: name }), g = group(text)
    drawGlyph(family ? padGlyphId(family, 'south') : 'key_e', g.gx, y, 44 * k, 1)
    if (trainDock.phase === 'holding') drawHoldRing(g.gx, y, 32 * k, trainDock.hold / TUNING.dock.holdSeconds)
    drawTextScreen(text, vec2(g.tx, y + 2 * k), g.size, WHITE, 3, BLACK, 'left')
    return
  }
  if ((io.kind === 'dig' || io.kind === 'search') && findOfferNow) { // Q440: a half-buried find within reach
    if (touchWidgets()) return
    const k0 = findOfferNow.find.kind, text = findOfferNow.state === 'tooFast' ? findText('tooFast') : holdTo(findText(k0 === 'chest' ? 'digChest' : k0 === 'crate' ? 'digCrate' : 'searchWreck')), g = group(text)
    if (findOfferNow.state === 'ok') drawGlyph(family ? padGlyphId(family, 'south') : 'key_e', g.gx, y, 44 * k, 1)
    if (actHoldT > 0) drawHoldRing(g.gx, y, 32 * k, actHoldT / TUNING.dock.actionHold)
    drawTextScreen(text, vec2(g.tx, y + 2 * k), g.size, WHITE, 3, BLACK, 'left')
    return
  }
  if (io.kind === 'wreck') { // Q376 slice 2: a sunk pirate's wreck within reach
    if (touchWidgets()) return
    const text = holdTo(battleText('salvageHint')), g = group(text)
    drawGlyph(family ? padGlyphId(family, 'south') : 'key_e', g.gx, y, 44 * k, 1)
    if (actHoldT > 0) drawHoldRing(g.gx, y, 32 * k, actHoldT / TUNING.dock.actionHold)
    drawTextScreen(text, vec2(g.tx, y + 2 * k), g.size, WHITE, 3, BLACK, 'left')
    return
  }
  if (io.kind === 'repair') { // Q769: the fallen lighthouse's work spot: hold to unload lumber / to rebuild, or the reason (no glyph, no ring)
    const o = repairOfferNow, nm = builderNameNow()
    if (!o) return
    if (o.state === 'tooFast') { say(characterText('repairTooFast')); return }
    if (o.state === 'daytime') { say(characterText('lampDay')); return } // (Q770: the keeper is aboard but it is day)
    if (o.state === 'needLumber') { say(characterText('repairNeed', { name: nm, n: TUNING.lighthouses.repairLumber, done: o.pile })); return }
    if (o.state === 'needBuilder') { say(characterText('repairNoBuilder', { name: nm })); return }
    if (touchWidgets()) return
    const text = holdTo(characterText(o.state === 'unload' ? 'unloadHint' : o.state === 'light' ? 'lampHint' : 'repairHint')), g = group(text)
    drawGlyph(family ? padGlyphId(family, 'south') : 'key_e', g.gx, y, 44 * k, 1)
    if (actHoldT > 0) drawHoldRing(g.gx, y, 32 * k, actHoldT / TUNING.dock.actionHold)
    drawTextScreen(text, vec2(g.tx, y + 2 * k), g.size, WHITE, 3, BLACK, 'left')
    return
  }
  if (io.kind === 'shout') { // Q343
    if (io.state !== 'ok') { say(shoutText('tooFast')); return }
    if (touchWidgets()) return
    const name = shoutOfferNow && world ? world.villages[shoutOfferNow.vi]?.name : undefined, text = shoutText('hint', { village: name }), g = group(text)
    drawGlyph(family ? padGlyphId(family, 'south') : 'key_e', g.gx, y, 44 * k, 1)
    if (shoutHoldT > 0) drawHoldRing(g.gx, y, 32 * k, shoutHoldT / TUNING.dock.holdSeconds) // (the same ring as the dock's hold)
    drawTextScreen(text, vec2(g.tx, y + 2 * k), g.size, WHITE, 3, BLACK, 'left')
    return
  }
  if (io.kind === 'quitRace') { // Q239: a race (armed with no other offer, or running): hold to quit it (touch: the QUIT button and its ring)
    if (touchWidgets()) return
    const text = raceText('quitHint'), g = group(text)
    drawGlyph(family ? padGlyphId(family, 'south') : 'key_e', g.gx, y, 44 * k, 1)
    if (raceQuitT > 0) drawHoldRing(g.gx, y, 32 * k, raceQuitT / TUNING.races.quitHold)
    drawTextScreen(text, vec2(g.tx, y + 2 * k), g.size, WHITE, 3, BLACK, 'left')
    return
  }
  const slow = io.state === 'tooFast'
  if (slow) { say(dockText(io.kind === 'land' ? 'slowLand' : 'slowBoard')); return }
  if (touchWidgets()) return
  if (io.kind === 'dock') {
    const o = dockOfferNow, name = o && world ? placeNameOf(o.vi) : undefined, aboard = o ? aboardFor(strandedList, rescued, o.vi).length : 0
    const text = dockText('hold', { village: name }), g = group(text)
    drawGlyph(family ? padGlyphId(family, 'south') : 'key_e', g.gx, y, 44 * k, 1)
    if (dock.phase === 'holding') drawHoldRing(g.gx, y, 32 * k, dock.hold / TUNING.dock.holdSeconds)
    drawTextScreen(text, vec2(g.tx, y + 2 * k), g.size, WHITE, 3, BLACK, 'left')
    if (aboard) sub(dockText('peopleAboard', { count: aboard }), g.tx)
    return
  }
  const text = holdTo(io.kind === 'land' ? dockText('holdLand', { count: io.count ?? 1 }) : dockText('holdBoard')), g = group(text)
  drawGlyph(family ? padGlyphId(family, 'south') : 'key_e', g.gx, y, 44 * k, 1)
  if (actHoldT > 0) drawHoldRing(g.gx, y, 32 * k, actHoldT / TUNING.dock.actionHold)
  drawTextScreen(text, vec2(g.tx, y + 2 * k), g.size, WHITE, 3, BLACK, 'left')
}

/** The HUD pass, then the performance monitor's burn hook (TUNING.perf.burnMs) and the end of the 'hud' phase. */
function gameRenderPost(): void { gameRenderPostBody(); if (TUNING.perf.burnMs > 0) burn(TUNING.perf.burnMs); lap('hud') }
/** The messages (Q414, after the letterbox). In play: a stack whose newest line sits just above the prompt slot (Pavel's choice c, 2026-11-18), the older ones pushed up toward the
 *  centre, dimmer and smaller with age. Anywhere else (a menu, a cinematic's top bar, the map, the pause menu) only the newest line, at the old toast place. */
function drawToast(W: number, H: number): void {
  if (SHOT || !msgs.list.length) return
  setInlinePadFamily(currentPadFamily()) // (Q547: the Almanac notice names the Logbook button as the pad's picture)
  const lines = messageLines(msgs)
  const play = !pause.map && !pause.paused && !fight && !anyCine() && !anyMenu() && !questsOpen && !titleUp
  if (!play) {
    const m = lines.find((l) => l.slot === 0)
    if (!m || (pause.map && m.text === sightedToast)) return // (the pirate sighting never covers the world map's title and legend)
    const sl = toastSlot(W, H, m.text), n = pause.map || pause.paused ? 2 : Math.max(1, sl.lines)
    const f = fitMsg(m.text, sl.maxW, sl.size * 1.2 * n, sl.size, n) // (the map and the pause menu give a fixed size: fitted here to their width)
    drawMsgLines(f.text, sl.cx, sl.cy, f.size, m.alpha)
    return
  }
  // play: each line wraps to at most 3 rows (a long quest line stays readable), and the stack is built from the bottom by each entry's own height
  const L = hudNow(), size = L.size.toast, yb = L.prompt.y - size * 0.1, cx = L.toast.x + L.toast.w / 2
  const fit = lines.map((m) => { const f = fitMsg(m.text, L.toast.w, size * m.scale * 1.2 * 3, size * m.scale, 3); return { m, f, h: f.lines * f.size * 1.15 + size * 0.2 } })
  const hOf = (slot: number): number => fit.find((e) => e.m.slot === slot)?.h ?? 0
  for (const { m, f, h } of fit) {
    let bottom = yb
    if (m.slot > 0) { bottom -= (m.pos - (m.slot - 1)) * hOf(0); for (let j = 1; j < m.slot; j++) bottom -= hOf(j) } // (the newest's height slides in; the ones between are whole)
    drawMsgLines(f.text, cx, bottom - h / 2, f.size, m.alpha)
  }
}
/** Q412: fitText with the coin icon counted as two characters (it is drawn about that wide; Q547: a pad glyph too; Q692: the hull shield too). The padding is U+E00F, a private-use character no icon uses (U+E001 is the hull since Q692). */
function fitMsg(text: string, w: number, h: number, max: number, lines: number): { text: string; size: number; lines: number } {
  const r = fitText(Array.from(text).map((ch) => (ch === COIN || ch === HULL || ch === LUMBER || glyphSlotOf(ch) ? `${ch}\uE00F` : ch)).join(''), w, h, max, lines) // (Q547: a pad button's picture counts as two characters too)
  return { text: r.text.replaceAll('\uE00F', ''), size: r.size, lines: r.lines }
}
/** Fitted text line by line, centred on (cx, cy) (one drawUiText per line: the coin icon is placed within its own line). */
function drawMsgLines(text: string, cx: number, cy: number, size: number, alpha: number): void {
  const ls = text.split('\n'), lh = size * 1.15, c = new Color(1, 1, 1, alpha)
  ls.forEach((t, i) => drawUiText(t, cx, cy + (i - (ls.length - 1) / 2) * lh, size, c, 'center', size < 24 ? 3 : 4, BLACK))
}
function gameRenderPostBody(): void {
  if (SHOT_CLEAN) return // (Q385: key-art backgrounds: the 3D world only, no HUD)
  const [W, H] = [mainCanvasSize.x, mainCanvasSize.y]
  sampleFrame(performance.now())
  hudFrame++
  if (showControlsDebug && !claudeShotWanted() && !pause.map) drawFpsGraph(20, H - 24) // (Q614: never in a "send to Claude" picture)
  const family = currentPadFamily()
  if ((pause.paused || pause.map || questsOpen) && !titleUp && (catchBlack > 0.002 || trainLapsing(trainDock))) drawRect(vec2(W / 2, H / 2), vec2(W, H), new Color(0, 0, 0, trainLapsing(trainDock) ? 1 : catchBlack), 0, false, true) // Q639: a pause (the menu, the map, the Logbook) in the middle of the hidden lapse: the world behind it stays hidden, the black is drawn under the menus
  if (titleUp) { // Q373: the main menu: the frozen world behind it, no HUD (minimap, speed, clock, hints, touch widgets)
    const t = touchWidgets(), l = t && touchDom ? touchDom.layout() : undefined
    drawTitle({ rows: titleRowsNow(), fullscreen: isFullscreen(), ride: titleRideNow(), resume: titleResumeNow(), state: title, version: `v${__VERSION__}${THIS_CHANNEL === 'stable' ? '' : ` (${CHANNEL_TEXT[THIS_CHANNEL]})`}`, family, w: W, h: H, touch: t, scale: l?.scale ?? Math.max(0.5, Math.min(W / 1280, H / 720)), safe: l ? menuSafe(l) : undefined })
    drawToast(W, H)
    return
  }
  if (pause.map) {
    drawWorldMap({
      w: W, h: H, layout: mapLayoutNow(), view: mapView, seed: SEED, dunesOnly: TERRAIN_DUNES(), explored: mapEx(),
      villages: world ? world.villages.map((v, i) => ({ name: v.name, cx: v.village.cx, cz: v.village.cz, size: v.village.size, known: mapKnown(i), rescue: villageRescue(i), logo: logoAtlas && villageLogoList[i] ? { tile: logoAtlas.tile(villageLogoList[i]!.icon), color: logoColor(villageLogoList[i]!.colour) } : undefined })) : [],
      routes: routeLines().filter((r) => mapKnown(r.from) && mapKnown(r.to)), raceCourse: raceLineNow(),
      ship: { x: sim.x, z: sim.z, heading: sim.heading }, padConnected: gamepadConnected(), family,
      cursor: mapCursor, readout: { coord: cursorDescription(), fromShip: '', village: '', waypoint: '', travel: mapTravelNow() }, waypoint, // (Pavel, 2026-11-18: no position: what the cursor points at)
      stranded: strandedMarks(), outcrops: outcropMarks(), marinas: marinaMarks(), lighthouses: lighthouseMarks(), rail: railMarks(), trains: trainDots(), forestPosts: forestMarks(), animals: animalDots(), traders: minimapTraders(), pirates: piratePoints(), storms: stormPoints(), finds: findsOn ? findMarks : undefined, statue: edithMark(), pirateBase: pirateBaseMark(), warnRoutes: warnLines(), ghost: ghostOn && ghostNow ? ghostNow : undefined, wind: TUNING.ship.windEnabled ? windNow() : undefined, closeRect: touchWidgets() && touchDom ? touchDom.layout().mapClose : undefined,
      legend: { page: legendNow(), part: legendPart, wind: TUNING.ship.windEnabled, trainPlan: TUNING.trains.showPlan, scale: touchWidgets() && touchDom ? touchDom.layout().scale : 1 },
    })
  }
  const questsUp = questsOpen && !pause.paused && !pause.map, cine = (anyCine() || !!outScene || !!fight?.show || lookShown()) && !pause.paused, docked = (anyMenu() && !pause.paused && !vig && !outScene) || questsUp
  const controlsPanelNow = (): void => {
    if (!pause.map && !touchWidgets() && !pause.paused && ((debugHold && !claudeShotWanted()) || padOverlay) && !titleUp) drawControlsPanel(family, padPressed, dpadDirection, debugHold && !claudeShotWanted(), glass.on ? 'glass' : lookS.on ? 'look' : undefined, false, undefined, cameraNow()) // (no 'Regular / Debug controls' heading over the sailing overlay: Pavel 2026-11-18) // Pavel, 2026-11-18: holding L1 (`) shows the pad picture (or the key list) with the debug buttons
  }
  if (!glass.on) controlsPanelNow() // (with the glass up it is drawn after the glass: the barrel would hide it)
  if (pause.paused && !pause.map) drawPauseMenu({ ...pauseView(), family, w: W, h: H }) // after the controls panel: the menu panel and its footer are opaque and cover the part of that panel they overlap (desktop: the footer sits at its top edge)
  if (pause.paused && !pause.map && !touchWidgets() && menu.tab === CONTROLS_TAB) { // Q606: the Controls tab's diagram inside the panel, under its rows (it used to lie behind the panel at the bottom of the screen)
    const items = pauseItems(false), l = menuLay(false)
    const box = menuSpareRect(l, W, items.length)
    if (box.h > 4 * l.rowH) drawControlsPanel(shownFamily(menu.device, family), padPressed, dpadDirection, DEBUG_OK && shownControls(menu.panel, controlsT) === 'debug', undefined, DEBUG_OK, box, cameraNow()) // (a window too short for the room: no picture)
  }
  { const tr = pause.paused && !pause.map ? audio.musicPlaying() : null, track = tr ? (fightTrackOf(tr) ?? TRACKS[tr]) : undefined // the piece playing, upper left of the pause screen (Pavel, 2026-11-16; Q774: or the fight's Scherzo)
    const inst = track ? audio.musicInstrument() : null, area = inst ? (fightTrackOf(tr) ? MUSIC_INSTRUMENT_TEXT[inst] : `${MUSIC_INSTRUMENT_TEXT[inst]} · ${MUSIC_AREA_NAME[musicAreaState.shown]}`) : undefined // (Q730: the instrument heard and the area the music follows; the piano heard in the dunes on a fallback says so)
    if (track) { const touch = touchWidgets(); drawNowPlaying(W, H, menuPanel(menuLay(touch), W, touch), touch ? (touchDom?.layout().scale ?? 1) : Math.max(0.5, Math.min(W / 1280, H / 720)), track, area) } }
  if (TUNING.ship.windEnabled && !pause.map && !cine) drawWindCompass(110, H - 120)
  const touchPaused = touchWidgets() && pause.paused // the touch pause menu fills the screen: no clock or speed over its rows
  if (!pause.map && !touchPaused && !cine && !fight?.aim && !glass.on && !(docked && touchWidgets())) { drawSpeed(); drawClock() }
  if (DEBUG_OK && !claudeShotWanted()) drawDevModes() // Q791: the debug modes that are on, local runs only
  if (!pause.paused && !pause.map && !cine && !fight?.aim && !glass.on && !questsUp && !docked && !talk && !anyMenu()) { drawRaceTimer(); drawRaceSplit() } // (Pavel's play-test 2026-11-26: the race line and arrow showed over the pause menu: only over the open world, like the waypoint hint)
  if (settings.compass && !fight && !pause.paused && !pause.map && !cine && !glass.on && !questsUp && !docked && !talk && !anyMenu() && cam) { // Q717: the compass strip (not in a fight, nor over a menu / the spyglass / a scene: the race line's conditions)
    const strip = hudNow().compass
    if (strip) drawCompass({ strip, yaw: cam.yaw, scale: hudNow().scale, marks: stripMarks(compassPoints(), sim.x, sim.z, cam.yaw), now: performance.now() / 1000 })
  }
  if (!pause.map && !pause.paused && !cine && !docked && !fight?.aim && !glass.on && settings.minimap !== 'off') {
    drawMinimap({
      rect: hudNow().minimap, mode: settings.minimap, northUp: settings.minimapNorthUp,
      seed: SEED, dunesOnly: TERRAIN_DUNES(), explored: mapEx(), fogVersion, found: mapReveal ? -1 - discovery.found.length : discovery.found.length, ship: sim, now: performance.now() / 1000,
      data: minimapData, waypoint, raceMark: raceGuideNow(), raceCourse: raceLineNow(), traders: hudTraders(), pirates: hudPirates(), storms: hudStorms(), finds: findsOn ? findMarks : undefined, statue: edithMark(), pirateBase: pirateBaseMark(), ghost: ghostOn && ghostNow ? ghostNow : undefined, stranded: strandedMarks(), homeBound: homeBoundMarks(), outcrops: outcropMarks(), marinas: marinaMarks(), lighthouses: lighthouseMarks(), rail: railMarks(), trains: hudTrains(), forestPosts: forestMarks(), animals: animalDots(), wind: TUNING.ship.windEnabled ? windNow() : undefined,
    })
  }
  if (!pause.map && !pause.paused && !cine && !docked && !fight?.aim && !glass.on && settings.minimap === 'off') drawPosition(hudNow().minimap, sim.x, sim.z, false, hudNow().safe) // Q275: the position stays when the minimap is off (Q434: bottom-left corner)
  const touchUi = (): void => {
  if (touchWidgets() && touchDom) drawTouchOverlay(touchDom.layout(), touchView(touch), touch.mode, touchOut.throttle, touchOut.brake, { skipOn: touch.skipOn, tilt: settings.tiltSteering, minimapOn: settings.minimap !== 'off', interactOn: touch.interactOn, glassOn: touch.glassOn, aimOn: touch.aimOn, photoOn: touch.photoOn, viewOn: touch.viewOn, interactLabel: touch.interactLabel, holdProgress: touch.holdProgress, talkSkip: touch.skipOn, avoid: fightHudUp ? fightHudRect({ k: battleScale(), touch: true, ...fightHudBox() }) : undefined }, showControls && touch.mode === 'play')
  }
  if (questsUp) drawQuests(family)
  else if (trainDock.phase === 'locked' && !pause.paused && !pause.map) { const info = trainInfoNow(); if (info) { const tv = menuView(trainList, trainSpec(trainRowsNow())); drawTrainMenu({ info, rows: tv.rows, focus: tv.focus, ...(tv.marks ? { scroll: tv.marks } : {}), progress: holdShare(trainList, TUNING.holdList.hold), hideCard: msgs.list.length > 0, family, w: W, h: H, touch: touchWidgets(), scale: touchDom?.layout().scale, safe: touchWidgets() && touchDom ? menuSafe(touchDom.layout()) : undefined, avoid: touchWidgets() && touchDom ? menuButtons(touchDom.layout()) : undefined }) } }
  else if (docked && world && !pause.map && talk && talkUp()) { const n = nodeOf(talk), sv = n.message ? undefined : speakerViewNow(n.speaker.role, n.speaker.vi); if (sv || n.message) { setInlinePadFamily(family); drawTalk({ state: talk, speaker: sv, family, ...(replySpec(talk) ? { menu: { focus: talkList.focus, progress: holdShare(talkList, TUNING.holdList.hold) } } : {}), w: W, h: H, touch: touchWidgets(), scale: touchDom?.layout().scale, safe: touchWidgets() && touchDom ? menuSafe(touchDom.layout()) : undefined, now: performance.now() / 1000 }) } }
  // (the sleep fade: nothing is drawn, not an old list footer without the list)
  else if (docked && world && !pause.map && !visitPending() && !blackout) { const info = villageInfoNow(), listOn = visitListUp(), vv = menuView(visitList, visitSpecNow()); if (info) drawVillageMenu({ info, rows: [], ...(listOn ? { list: { rows: vv.rows, focus: vv.focus, slots: visitPlaces(vv.total, touchWidgets()), progress: holdShare(visitList, TUNING.holdList.hold), hideCard: msgs.list.length > 0, ...(vv.marks ? { scroll: vv.marks } : {}) } } : {}), screen: visitScreen, preview: info.logo?.editing && logoAtlas ? { tile: logoAtlas.tile(playerLogo.icon), color: logoColor(playerLogo.colour) } : undefined, family, w: W, h: H, touch: touchWidgets(), scale: touchDom?.layout().scale, speaker: speakerViewNow(SCREEN_ROLE[visitScreen]), safe: touchWidgets() && touchDom ? menuSafe(touchDom.layout()) : undefined, avoid: touchWidgets() && touchDom ? menuButtons(touchDom.layout()) : undefined }) }
  const fightHudUp = !!fight && !pause.paused && !pause.map && !fight.aim && !fight.show && fight.on && !!vesselCls().guns && !questsOpen // (the fight HUD's block: the touch help keeps clear of it, Q529)
  if (fight && !pause.paused && !pause.map) {
    const F = fight, burn = (text: string, p: { x: number; y: number; z: number }): void => { const sp = render3D.worldToScreen(vec3(p.x, p.y, p.z)); if (sp) drawTextScreen(text, vec2(sp.x, sp.y), Math.max(14, 20 * battleScale()), new Color(1, 0.55, 0.2), 4, BLACK, 'center') } // (Q497: the fire's countdown over the burning ship)
    const shown = F.show ? shownLooks(F.show.s) : {} // (Pavel 2026-11-30: "the 'pirate ship is burning' message and countdown appear before the fatal canonballs land": while our volley is shown, a ship still wears its old look, not burning, until its last ball lands)
    for (const sh of F.f.ships) if (sh.fire !== undefined && sh.status === 'in' && battleView && (shown[sh.id]?.burning ?? true)) burn(battleText('burnLeft', { n: fightSecs(sh.fire) }), sh.id === 'you:0' ? { x: sim.x, y: ship.pos3D.y + 9, z: sim.z } : { ...battleView.ends()[2], y: battleView.ends()[2].y + 5 })
    if (F.aim) {
      const A = F.aim
      if (A.mode === 'aim') A.grid = buildAimGrid(F, A) // (worked out from this frame's picture: it moves with a ship that is moved or a screen that is resized)
      drawAim({ f: F.f, ui: A.ui, ctx: { f: F.f, poses: fightPoses(F), grid: A.grid, fightOn: F.on, coins: purse.coins, skillFrom: fightSays() }, layout: A.layout, mode: A.mode, ending: A.ending, family, mouse: touchWidgets() ? null : { x: mousePosScreen.x, y: mousePosScreen.y }, doDown: A.doDown || A.ui.hold > 0 })
    } else if (fightHudUp) drawFightHud({ f: F.f, actor: 'you:0', foe: foeId(F.foe), k: battleScale(), touch: touchWidgets(), family, aimHint: !!aimNow || aimBase, ...fightHudBox() })
  } else if ((aimNow || aimBase) && vesselCls().guns && !touchWidgets() && !glass.on && !pause.paused && !pause.map && !outScene) drawFightHud({ actor: 'you:0', k: battleScale(), touch: false, family, aimHint: true, ...fightHudBox() })

  if (glass.on && !glassFly && !pause.paused && !pause.map) drawSpyglass({ W: mainCanvasSize.x, H: mainCanvasSize.y, k: battleScale(), layout: glassLayoutNow(), zoomLabel: glassText('zoom', { n: Math.round(glass.zoom * 10) / 10 }), lines: glassLines, touch: touchWidgets(), camera: cameraNow(), family, choosing: !!retake?.ready }) // Q677: the glass (a 2D overlay: never in a photo's 3D picture)
  if (glass.on && retake?.ready && !pause.paused && !pause.map) drawRetake(family) // (Q674)
  if (glass.on) controlsPanelNow() // (after the retake panel: the L1 overlay stays on top)
  if (photoFlash >= 0 && !pause.paused && !pause.map) drawFlash(mainCanvasSize.x, mainCanvasSize.y, flashAlpha(photoFlash)) // (Q660: the shutter's white flash, over everything)
  if (!cine) touchUi()
  if (((interactNow || boardFull) && !shipKin()) || trainRiding(trainDock)) { if (!fight && !glass.on && !pause.paused && !pause.map && !questsOpen && !tour && !sight && !lookShown()) drawBoardHint(family) } // (Q597: riding, the hold-to-leave prompt)
  if (waypoint && !glass.on && !fight?.aim && !pause.paused && !pause.map && !cine && !questsUp) { const wl = hudNow(), wr = wl.waypoint, wt = waypointHint(waypoint, sim.x, sim.z); drawTextScreen(wt, vec2(wr.x, wr.y + wr.h / 2), fitSize(wt.length, wr.w, wl.size.waypoint, 10), new Color(0.45, 1, 0.85), 3, BLACK, 'left', undefined, undefined, wr.w) } // the HUD line, e.g. 'Waypoint 420 m NE' (Q328: under the minimap, top left)
  if (SCENE && !cine && !docked && !fight && !SHOT) { // Q328: desktop right of the minimap (debug: top left); touch in the left column under the waypoint line
    const sl = hudNow(), sr = sl.scene, st = `scene ${SCENE.name}${AUTO ? ' (auto)' : ''}: ${SCENE.description}`
    const sf = fitText(st, sr.w, sr.h, sl.size.scene, 2); drawTextScreen(sf.text, vec2(sr.x, sr.y + sr.h / 2), Math.max(sf.size, 9 * sl.scale), new Color(1, 1, 1, 0.9), 3, BLACK, 'left', undefined, undefined, sr.w)
  }
  if (flashK > 0.01 && flashT > 0 && !pause.map && !pause.paused && !questsOpen && !titleUp) drawRect(vec2(W / 2, H / 2), vec2(W, H), new Color(0.86, 0.9, 1, 0.42 * flashK * Math.min(1, flashT / TUNING.fury.flash)), 0, false, true) // Q558 S5: the lightning's flash (one soft white pulse, never a strobe)
  if (catchBlack > 0.002 && !pause.map && !pause.paused && !questsOpen) drawRect(vec2(W / 2, H / 2), vec2(W, H), new Color(0, 0, 0, catchBlack), 0, false, true) // Q639: the hidden lapse of a catch-up (under the letterbox and the caption: the bars stay)
  if (endingRun?.e.phase === 'tour' && !pause.map && !pause.paused) drawCredits(endingRun.credits, creditsU(endingRun.e.t, ENDING_TEXT.tour.length), W, H, touchWidgets()) // (Q772 S5: the white credits roll over the flight; the bars come over them)
  if (openingRun && !pause.paused && !pause.map && !questsOpen) { const card = cardAt(openingRun.o.phase, openingRun.o.t); if (card) drawOpeningCard(card, W, H, barHeight(H, barsNow())) } // (Q825: the credit cards over the first three shots; they end with the phase, so Skip clears them)
  if (!pause.paused && !pause.map && !questsOpen) drawOpeningCover(W, H) // (Q773: the dust over the world and the HUD, UNDER the bars, the Skip hint, the touch buttons and the toast; never over the pause menu, the map or the Logbook)
  if (barsNow() > 0.001 && !pause.map) { // the docking / leaving / coming alongside scene: the letterbox over everything, the caption and the Skip hint in the bottom bar
    const trainBars = trainDock.bars > dock.bars, bars = barsNow()
    drawLetterbox(W, H, bars)
    const name = placeNameOf(dock.vi) ?? 'the village', tn = trainName(trainsState?.trains[trainDock.train]?.kind ?? 'passenger')
    if (vig) captionKept = vignetteLine(vig) || captionKept
    else if (dockBuild) captionKept = buildCaptionStage(dockBuild) === 'built' ? (buildRoutes.length ? sceneText('routeOpen', { other: buildRoutes.join(' and ') }) : shoutText('buildDone', { village: world?.villages[dockBuild.vi]?.name })) : '' // (Q542: no announcer's line while it is built: the caption comes when the dock stands)
    else if (lampScene) captionKept = characterText(lampCaptionStage(lampScene) === 'lit' ? 'captionLit' : 'captionClimb', { name: operatorNameNow() }) // (Q770: the keeper's climb, then the lit tower)
    else if (repairScene) captionKept = characterText(repairCaptionStage(repairScene) === 'done' ? 'captionDone' : 'captionWork', { name: builderNameNow() }) // (Q769: the work, then the tower; no toast after)
    else if (fight?.show) captionKept = fight.show.s.phase === 'result' ? fight.show.s.text : '' // (Q585: the result of the action just shown)
    else if (endingRun) captionKept = endingCaption() // (Q772 S5: the storm dying, the lines of the flight round the world)
    else if (openingRun) captionKept = '' // (Q773: the opening has no caption)
    else if (tour || sight) captionKept = '' // (Q375: the tour has the big title, no caption; Q536: nor the sighting scene)
    else if (trainBars ? trainDock.phase !== 'idle' : dock.phase !== 'idle') captionKept = trainBars ? (trainText(trainDock.phase === 'undocking' ? 'captionUndock' : trainDock.phase === 'coupling' ? 'captionCouple' : trainDock.phase === 'uncoupling' ? 'captionUncouple' : trainDock.phase === 'catchup' ? 'captionCatch' : 'captionApproach', { train: tn })) : dockCaption(name) // (Q347: the second half of each scene is a person talking) // (once the flow is idle the bars fade out 0.6 s: they keep the last words)
    if (endingRun?.e.phase === 'tour') { const tc = tourCaptionAt(endingRun.e.t, ENDING_TEXT.tour), bh = barHeight(H, bars); if (tc && tc.alpha > 0.01 && bh >= 8) drawTextScreen(tc.text, vec2(W / 2, H - bh / 2), Math.min(30, bh * 0.5), new Color(1, 1, 1, tc.alpha * Math.min(1, bars)), 0, new Color(0, 0, 0, tc.alpha), 'center', undefined, undefined, Math.max(200, W - 420)) } // (Q772 S5: the flight's captions at its start, each fading in and out; none once the credits roll)
    if (!(trainBars && trainDock.phase === 'locked')) drawCaption(captionKept, W, H, bars, captionLogo) // (Q639 review: the train menu is up: the closing bars' last words are gone)
    const title = tour ? sightTitle(tour.course ? 'course' : 'village', tour.name) : sight?.title, sc = (tour ?? sight)?.show
    if (title && sc) drawTitleCard(title.head, title.name, introTitleAlpha(sc), W, H, bars) // Q375: the village's name in big white letters between the bars; Q536: the same for the first pirate and each train: the small head over the big name
    if (endingRun) drawTitleCard('', ENDING_TEXT.endName, endCardAlpha(endingRun.e), W, H, bars, true) // (Q772 S5: the end card on the flight home)
    if (!touchWidgets() && ((anyCine() && dock.phase !== 'waiting') || fight?.show)) drawSkipHint(family, W, H, bars) // (Q586: an action's show can be skipped in every phase; Q620 review: not while the bars only fade out after a scene)
  }
  if (barsNow() <= 0.001 && lookBars > 0.001 && !pause.map && !pause.paused && !questsOpen) { // Q630: look-around's thin letterbox (not part of barsNow: the scenes' captions and Skip hint read that); its hint in the bottom bar
    drawLetterbox(W, H, lookBars, TUNING.lookAround.bars)
    if (lookS.on && !touchWidgets()) drawLookHint(family, W, H, lookBars, TUNING.lookAround.bars, lookViewName(lookS.view), lookS.cutT, lookHoldShare(lookH), trainText('lookView'), trainText('lookBack'), { turn: trainText('lookTurn'), r3: trainText(lookS.view === 'trackside' ? 'lookReset' : 'lookGlass'), glass: lookS.view !== 'trackside' })
  }
  if (cine) touchUi() // (Pause and SKIP over the top bar)
  drawToast(W, H) // (after the letterbox: a toast in a docking scene sits in the top bar)
  const menuOver = pause.paused || questsOpen || pause.map // (review: the pause menu, the book and the map are never hidden under the outcome scene's or the sleep's black: they draw before it, so it steps aside while they are up)
  if (outScene && !menuOver) drawOutcome(outScene.s, W, H, { touch: touchWidgets(), scale: touchDom?.layout().scale ?? 1, family }) // Q395
  if (blackout && !blackout.loss && !menuOver) { const a = fadeAlpha(blackout.t); if (a > 0.002) drawRect(vec2(W / 2, H / 2), vec2(W, H), new Color(0, 0, 0, a), 0, false, true); if (blackout.sleep && a > 0.6) { const c = new Color(1, 0.95, 0.85, (a - 0.6) / 0.4), f = sleepTarget === undefined ? (blackout.done ? 1 : 0) : Math.max(0, Math.min(1, (dayTime - sleepFrom) / Math.max(1e-6, sleepTarget - sleepFrom))), bw = Math.min(W * 0.4, 320), by = H / 2 + Math.min(H * 0.06, 34); drawTextScreen(sleepText('asleep'), vec2(W / 2, H / 2), Math.min(H * 0.06, 34), c, 0, BLACK, 'center'); drawRect(vec2(W / 2, by), vec2(bw, 4), new Color(1, 1, 1, 0.15 * c.a), 0, false, true); drawRect(vec2(W / 2 - bw / 2 + bw * f / 2, by), vec2(bw * f, 4), new Color(1, 0.8, 0.3, 0.9 * c.a), 0, false, true) } } // (Q400: the night passing, as a thin bar under the words) // (Q376 slice 2: the fade of a loss)
}

/** The big white title card between the bars (the village's name, a sighting, the ending's end card): the small `head` over the big `name`, at opacity `a`. */
function drawTitleCard(head: string, name: string, a: number, W: number, H: number, bars: number, spaced = false): void {
  if (a <= 0) return
  const em = (t: string): number => measure(t, 100, titleFont()) / 100, size = Math.min(W * 0.8 / Math.max(2.2, em(name)), H * 0.14, 110), hs = Math.min(size * 0.42, W * 0.9 / Math.max(4.4, em(head))), // (Q682: Special Elite, measured, not the old 0.55 em a letter of the device font)
    top = barHeight(H, bars) + H * 0.03
  drawTextScreen(head, vec2(W / 2, top + hs * 0.75), hs, new Color(1, 1, 1, a), hs * 0.07, new Color(0, 0, 0, 0.55 * a), 'center', titleFont())
  drawTextScreen(name, vec2(W / 2, top + hs * (spaced ? 2.1 : 1.5) + size * 0.75), size, new Color(1, 1, 1, a), size * 0.06, new Color(0, 0, 0, 0.55 * a), 'center', titleFont())
}

/** Q614 (local runs): what the old debug info text showed (chunks, lights, dust / fog, camera, perf, jumps, trains, animals, audio, rumble, steer), now saved as `debug` in a "send to Claude" drop instead of drawn. */
function debugLines(): string[] {
  const w = windNow()
  const [fx, fz] = forward(sim.heading)
  const rel = Math.atan2(w.dx * -fz + w.dz * fx, w.dx * fx + w.dz * fz)
  const lines = [
    `chunks ${chunks.size}   camera ${cam.distance.toFixed(0)} m   ${TERRAIN_DUNES() ? 'dunes (scene)' : dominantBiome(SEED, sim.x, sim.z)}   villages alive ${villageSets.size}/${world?.villages.length ?? 0}, found ${discovery.found.length}   islands ${world?.islands.length ?? 0}   prop tiles ${propStream?.tiles.size ?? 0}   felled palms ${felled.size}`,
    `time ${formatClock(dayTime)} (${wrapDay(dayTime).toFixed(0)} s)   lights ${lightsOn()}/${LIGHT_SLOTS_VILLAGE} village, ${shipLightsOn()}/${LIGHT_SLOTS_SHIP} ship, ${lighthouseLightOn()}/${LIGHT_SLOTS_LIGHTHOUSE} lighthouse, ${trainLightOn()}/1 train (${lighthouseBeams()} beams)   speed ${speedOf(sim).toFixed(1)} m/s   throttle ${lastIn.thr.toFixed(2)}${TUNING.ship.windEnabled ? `   wind ${w.speed.toFixed(0)} m/s, ${(Math.abs(rel) * 180 / Math.PI).toFixed(0)}° off the stern${Math.abs(rel) > Math.PI - TUNING.ship.irons ? ' (head-on: in irons)' : ''}` : '   powered (wind off)'}`,
    `sand ${sandTime().toFixed(0)} s   drift ${sandDriftAt(sandTime()).toFixed(1)} m   remesh ${perfCtx.remesh}   riders ${riders.size} tiles`, // (Q681)
    `dust ${currentDust().toFixed(2)}${dustOverride !== undefined ? ' (debug override)' : SCENE ? ' (scene)' : ` -> ${weather.target.toFixed(2)} (hold ${weather.hold.toFixed(0)} s)`}   fog ${daylight.fogStart.toFixed(0)}-${daylight.fogEnd.toFixed(0)} m   sky r ${daylight.skyRadius.toFixed(0)}   motes ${dustMoteCount()}   storm ${stormHere.toFixed(2)}`,
    `camera pole ${cam.distance.toFixed(0)} m   pull-in ${occlusion.occl.toFixed(2)} (min ${TUNING.camera.occlusionMinDistance} m)   collision circles drawn while L1 / \` is held`,
    perfDebug,
    `jumps ${jumpWatch.counts().total} (in view ${jumpWatch.counts().inView})${jumpWatch.log().length ? `   last: ${jumpWatch.log()[jumpWatch.log().length - 1]!.id} ${jumpWatch.log()[jumpWatch.log().length - 1]!.dist.toFixed(0)} m` : ''}`,
    trainsState ? trainStats(trainsState) : 'no trains in this world',
    animalsOn && agents.animals ? (() => { const a = animalStats(agents.animals!), d = animalView?.alive(); return `animals herds ${a.herds} (cows ${a.cows} deer ${a.deer}) cats ${a.cats} (hunting ${a.hunting}, fighting ${a.fighting}) drawn ${d?.animated ?? 0}/${Math.min(TUNING.animals.maxAlive, CAPS.animalMax)} + ${d?.instanced ?? 0} far   fish ${schoolState.school?.fish.length ?? 0}` })() : 'animals off',
    `audio ${audio.state()}   master ${audioMasterNow.toFixed(2)}   wind ${(audioMixNow?.wind.gain ?? 0).toFixed(2)}   hiss ${(audioMixNow?.hiss.gain ?? 0).toFixed(2)}   scrape ${(audioMixNow?.scrape.gain ?? 0).toFixed(2)}`,
    `rumble ${haptics.muted ? 'MUTED' : haptics.active() ? 'ON' : 'off'}   watchdog stops ${haptics.watchdogStops}   manual/blur stops ${stopLog}`,
    `steer ${lastIn.sx.toFixed(2)}   throttle ${lastIn.thr.toFixed(2)}   brake ${lastIn.brake.toFixed(2)}   slope ${(Math.atan(Math.hypot(...gradientAt(SEED, sim.x, sim.z))) * 180 / Math.PI).toFixed(0)}°   heading ${(sim.heading * 180 / Math.PI).toFixed(0)}°`,
  ]
  return lines
}

setShowSplashScreen(false)
setLoadingScreen(drawLoading) // Q372: our own screen, from the startup steps (src/ui/loading.ts), not the engine's load count
loadingStep('images')
setDebugKey('F2') // the LittleJS debug overlay (debug builds only) was on Esc; Esc is the game's pause / back key now (Pavel, 2026-11-15)
setDebugWatermark(false) // hide the 'LittleJS v1.29.1 / ...' FPS line (debug builds only; Shift has its own perf panel)
{ const q = new URLSearchParams(location.search).get('terminator'); (globalThis as { __terminatorFade?: number }).__terminatorFade = q !== null && Number.isFinite(Number(q)) ? Number(q) : TUNING.render.terminatorFade } // Q363: read by the engine's patched shader (vite.config.ts) when it is built
void engineInit(gameInit, gameUpdate, () => {}, probeAfter3D, gameRenderPost, [...glyphUrls(import.meta.env.BASE_URL), ...uiSpriteUrls(import.meta.env.BASE_URL)])
