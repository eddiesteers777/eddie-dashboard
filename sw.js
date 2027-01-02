// Southbound billing cache sync marker — generated precache block follows.
/* ==========================================
   Southbound Service Worker

   Goal: open instantly, work offline, and never trap anyone on an old
   version.

   - The app itself (every page, script, stylesheet, font, icon, the
     logo and reaction drawings) is kept as one VERSION, listed below
     with a fingerprint per file (written by `npm run manifest`). Those
     files are served from this device first: no waiting on a slow or
     missing connection. Pages ignore their ?query (workout.html?date=…
     is workout.html).
   - A new deploy changes the list, so the browser sees a new sw.js,
     downloads only the files whose fingerprint changed (the rest are
     copied from the old version) and holds the new version as
     "waiting". The page offers "A new version of Southbound is
     available. Refresh", and the next page the person opens switches to
     it (switchVersion below), so nobody stays on an old version.
     Old versions are deleted once the new one takes over. A version
     only takes over complete: a failed download leaves the old one in
     place and the browser tries again on the next visit.
   - The Firebase SDK (gstatic, versioned URLs) is kept too, so the app
     can start offline. Photos and CDN libraries (EmailJS, the exercise
     library) are served from the device and refreshed in the background.
   - Never touched: Firestore, sign-in, COROS and every other API call
     (they always go to the network, and Firestore keeps its own offline
     copy of the account's data, js/firebase.js), and anything that
     isn't a GET.
========================================== */

// ---- precache (written by `npm run manifest`; don't edit by hand) ----
const VERSION = "eacb005e4986";
const PRECACHE = { "404.html": "511751ac7d53", "75.html": "610a12c85720", "75day.html": "8ff1f2dffb7e", "about.html": "ce335dc5c1c3", "admin-coaches.html": "f7f88bcbf419", "analytics.html": "3be20b359755", "apply.html": "fad2eb77fd82", "auth-return.html": "ab2baaa48dfe", "bible.html": "89dfa3d5cf98", "brand/sb-mark-forest.svg": "d43790d35354", "brand/sb-mark.svg": "514909d552cd", "brand/sb-tile.svg": "885ad18744dd", "brand/southbound-logo-forest.svg": "1b10da8a6bbb", "brand/southbound-logo.svg": "78623ab3f63c", "camp.html": "75feece3dbbc", "checkin.html": "9b076f970f0d", "client.html": "de36d1b3d089", "clients.html": "c7cd8ee419bd", "coach-messages.html": "f654f5fbf1d6", "coach.html": "014eceae0129", "coaching.html": "95fd9c2a3634", "components/header.html": "b7b486e7ca96", "components/publicHeader.html": "d7d52157ae4f", "contact.html": "b3ffee7d791e", "cross-training.html": "4c647795d304", "css/analytics.css": "2ac43a9bf25b", "css/athlete-state.css": "1940cec1c90d", "css/booking.css": "86a91f926c76", "css/camp.css": "dc699240a523", "css/checkin.css": "815488e41d40", "css/client-hub.css": "2afc76d8469f", "css/client-model.css": "4020f45d7e4c", "css/client-profile.css": "f82bdb0b1494", "css/clients.css": "81fc2ec785c6", "css/coach.css": "114622c18d35", "css/coachMessages.css": "317baa63098c", "css/corosData.css": "e07af7831b0c", "css/corosIntegration.css": "d7ad24217e58", "css/cross-training.css": "25a5c2e14146", "css/dashboard.css": "7a50c347b123", "css/demo.css": "5dd7dbc19306", "css/execution.css": "999669299749", "css/faithPages.css": "9669203b8287", "css/faithSheets.css": "688f674c1d39", "css/fueling.css": "fbd4461817e3", "css/greeting.css": "867132ac1a26", "css/habitScenes.css": "9cb4a9164dbf", "css/habits.css": "c255333b9931", "css/habitsBoard.css": "c1d4fd8ebbae", "css/home.css": "9a3c48365c64", "css/homeSoccer.css": "8057a86a9ed8", "css/homeStoryMotion.css": "171b80b4f6aa", "css/homeTop.css": "b573442b6fcc", "css/homework.css": "c7e61cb2e758", "css/homeworkMoment.css": "076dc1e19806", "css/homeworkSend.css": "f22114965778", "css/install.css": "cf102f801abb", "css/installPhone.css": "f323811a7642", "css/intake.css": "65462b8f1d9b", "css/marathonSetup.css": "77ebbfa13417", "css/messages.css": "03b37830cced", "css/more.css": "d866370e1217", "css/muscle-map.css": "2d1bedec6c9a", "css/my-plan.css": "aadb402d62e2", "css/myPlan.css": "4fae474d895e", "css/nutrition.css": "66b0b759ffac", "css/pace-calculator.css": "ecfc0b2ebecd", "css/parent.css": "1f9f45c3b5ff", "css/planScreen.css": "606c6e4cdcd5", "css/planning.css": "02435ffa0076", "css/playbook.css": "3c80b19a6981", "css/playerHome.css": "ea0fcb22d57b", "css/programs.css": "b59ccac6a1d1", "css/progress.css": "c1447f5c7d96", "css/public-example.css": "819193b212fa", "css/public.css": "53f5d7f7bb77", "css/publicFog.css": "ae2846bfadeb", "css/publicLook.css": "a5fad88cc78f", "css/publicMotion.css": "c5fbd0bcdaa8", "css/race-plans.css": "52fd15fcf33f", "css/readiness.css": "29d45b417491", "css/routes.css": "34a6f8e52057", "css/routesBigMap.css": "cdc9331bb03d", "css/running.css": "a39df418a332", "css/schedule.css": "9a2d0e56a5c6", "css/settings.css": "e67f4e61d28d", "css/seventyfive.css": "fafe8121b1a2", "css/share.css": "a54a5a542195", "css/skin.css": "d341c341da6a", "css/soccerPage.css": "c28b53610ab8", "css/soccerToday.css": "b28e35f06041", "css/start.css": "0eadef4b073a", "css/stravaIntegration.css": "7160cf911029", "css/strength-progress.css": "1361412fe81f", "css/strength.css": "8e1050e77680", "css/strengthLibrary.css": "de794127cdb5", "css/style.css": "c4ad9d395644", "css/todayEvergreen.css": "d072412da1ac", "css/tools.css": "6601d888b7e8", "css/train.css": "21e339ebe404", "css/trainingGrid.css": "42b82f79bd9e", "css/trends.css": "a3d445af0e8a", "css/updates.css": "2d48d1815f78", "css/waterSheet.css": "74e752045fd1", "css/week.css": "984455d7df8d", "css/weekly-review.css": "c1398d040c95", "css/workout.css": "7698ae24b323", "css/yearPanel.css": "592dc358b26c", "css/yearSports.css": "671cdd7dca6f", "data/runglobe/world-relief.webp": "2cc2b6e678af", "data/runglobe/world.webp": "8ffda5df308f", "emoji/sb_adjust.svg": "e35874a966b5", "emoji/sb_big_effort.svg": "6495a31ba8b1", "emoji/sb_campfire.svg": "00ee94acdf83", "emoji/sb_check.svg": "6232cb731332", "emoji/sb_coach_eye.svg": "1f9ae7782bd3", "emoji/sb_coffee.svg": "1355b2a60960", "emoji/sb_early_miles.svg": "55b25f9e0162", "emoji/sb_easy_day.svg": "c2b366ee1f4c", "emoji/sb_finish.svg": "bb12d963250e", "emoji/sb_foam_roll.svg": "5af6ddfc78fb", "emoji/sb_forest_miles.svg": "bbc8e3fd1cb5", "emoji/sb_fuel.svg": "5f18990d25d2", "emoji/sb_gel.svg": "f79f7e535f6e", "emoji/sb_great_work.svg": "bb039468e003", "emoji/sb_heading_south.svg": "bfb3e7e08ad4", "emoji/sb_high_five.svg": "5bab60223e88", "emoji/sb_hill_repeats.svg": "1563a9449a42", "emoji/sb_hydrate.svg": "a1424a085604", "emoji/sb_ice_bath.svg": "520765127e33", "emoji/sb_lets_go.svg": "a5609b470a49", "emoji/sb_locked_in.svg": "cc5cd52b6587", "emoji/sb_long_run.svg": "bd34b16d3d08", "emoji/sb_negative_split.svg": "e9f321bfa967", "emoji/sb_pr.svg": "5f8e047c6ac6", "emoji/sb_race_day.svg": "36e5fde643d1", "emoji/sb_rain_run.svg": "da12bf8a0005", "emoji/sb_recovery.svg": "25722d40ea7e", "emoji/sb_scheduled.svg": "2272b9444a0f", "emoji/sb_sleep.svg": "22d45ac24d4d", "emoji/sb_soccer.svg": "0291223a631e", "emoji/sb_southbound.svg": "b1afe8ac46ea", "emoji/sb_strong.svg": "e59440821973", "emoji/sb_survived.svg": "b604942a81ce", "emoji/sb_tired_proud.svg": "300fef72cdcf", "emoji/sb_trail.svg": "c54c37c78e1e", "emoji/sb_trail_blaze.svg": "e3b86685bf6c", "fonts/albert-sans-latin-var.woff2": "c2fb6fda415c", "fonts/big-shoulders-display-latin-var.woff2": "698f9960927e", "fonts/ibm-plex-mono-latin-500.woff2": "01d285447409", "fonts/ibm-plex-mono-latin-600.woff2": "0d1f0b8d0722", "fonts/instrument-sans-latin-var.woff2": "2ee17598a98d", "fonts/inter-latin-var.woff2": "3100e775e861", "fonts/pdf/BigShouldersDisplay-Bold.ttf": "2494a54b4e60", "fonts/pdf/IBMPlexMono-Medium.ttf": "c0af3193c312", "fonts/pdf/InstrumentSans-Bold.ttf": "b8b1cd8ca50e", "fonts/pdf/InstrumentSans-Regular.ttf": "84a515acb294", "fonts/pdf/Saira-ExtraBold.ttf": "7dc280d344a5", "fonts/saira-latin-800.woff2": "ca7a9220a7b6", "fonts/saira-latin-900-italic.woff2": "41db7434e28b", "fuel.html": "418913a14fab", "fueling.html": "c835a519f777", "google40072741a539d5b7.html": "46e0008c68b6", "habit-icons/ball.svg": "dfe072d0d184", "habit-icons/bible.svg": "3673dc278d2b", "habit-icons/bike.svg": "0924056d4214", "habit-icons/breathe.svg": "c42fe0e5bf5a", "habit-icons/check.svg": "6232cb731332", "habit-icons/coffee.svg": "716b3960d6cf", "habit-icons/cold.svg": "8863dd839ba6", "habit-icons/core.svg": "01f55967dc1e", "habit-icons/dog.svg": "11ff79c6295d", "habit-icons/family.svg": "c9079107a588", "habit-icons/fasting.svg": "3cb0c83a2032", "habit-icons/friends.svg": "d927f37953ee", "habit-icons/fruit.svg": "0883e51f41e9", "habit-icons/goal.svg": "e88e34bfc4cd", "habit-icons/gratitude.svg": "0944f76de211", "habit-icons/journal.svg": "b400c66f0f0e", "habit-icons/love.svg": "6ddfa4ff34d4", "habit-icons/mealprep.svg": "14d835a4dc53", "habit-icons/meals.svg": "15588d8e9661", "habit-icons/meditate.svg": "6968cd959f22", "habit-icons/money.svg": "476cbb25e8c9", "habit-icons/music.svg": "002d6ed3b01e", "habit-icons/nature.svg": "a4cabbe150bc", "habit-icons/noalcohol.svg": "0ff0cce39da8", "habit-icons/nosugar.svg": "546357099fc7", "habit-icons/pray.svg": "58833e69b510", "habit-icons/protein.svg": "49252ed9717b", "habit-icons/read.svg": "74df63280210", "habit-icons/run.svg": "86e44a548dfb", "habit-icons/sauna.svg": "04add853735d", "habit-icons/screens.svg": "5cbb3c31e31f", "habit-icons/sleep.svg": "639bda34583e", "habit-icons/star.svg": "a514134b76c9", "habit-icons/steps.svg": "b8d940eef6aa", "habit-icons/strength.svg": "e59440821973", "habit-icons/stretch.svg": "970b9de7cfc2", "habit-icons/study.svg": "226dd19a88c3", "habit-icons/sun.svg": "5f42cd693cd6", "habit-icons/swim.svg": "5610c3300e76", "habit-icons/teeth.svg": "943e045c0c1a", "habit-icons/tidy.svg": "61fd17587396", "habit-icons/veggies.svg": "aaeced722a0b", "habit-icons/vitamins.svg": "a2eb2116f338", "habit-icons/water.svg": "333957146a64", "habit-icons/weigh.svg": "3cd851367c92", "habit-icons/work.svg": "b170559704b2", "habit-icons/workout.svg": "105a25014658", "habits.html": "257ba60ffbf8", "home.html": "265149fd53e0", "homework.html": "a69a213fa379", "icons/apple-touch-icon.png": "1e9ce56e6f01", "icons/favicon-32.png": "4d168376fece", "icons/icon-192.png": "3efc8dd35c60", "icons/icon-512.png": "fa5fa9926216", "icons/icon-maskable-512.png": "8d9bfc964b14", "icons/install-qr.svg": "cc50ce72bf4c", "icons/running-bg-map.svg": "e51158d2f6a5", "index.html": "3dedafcb209d", "install.html": "3cdf27f89474", "js/account.js": "756f9aaaf0ee", "js/accountModel.js": "59c4c86c401d", "js/activeProgramSources.js": "41e70c513b9b", "js/adminCoaches.js": "0c501cdf2b69", "js/adminCoachesPage.js": "ac1ce5fd0f20", "js/analytics.js": "cf91853a8563", "js/analyticsLayout.js": "f58c27638760", "js/analyticsSummary.js": "0bf2de2c2718", "js/app.js": "0b4b8ac29c87", "js/appLook.js": "dbd6cccdbc19", "js/appLookBoot.js": "8b28b8799570", "js/appMotion.js": "40c0a6d81dc4", "js/applicationForm.js": "07d88abaf885", "js/applications.js": "297b7245d283", "js/athleteData.js": "dcbc419ad3e7", "js/athleteLedger.js": "3b58b2a94ec4", "js/athleteParams.js": "3b71d513f6f8", "js/athleteShare.js": "e036a8128fe4", "js/athleteSources.js": "4814dee154c4", "js/athleteState.js": "cdb95f39ab84", "js/athleteStateView.js": "a1c78fc8888b", "js/auth.js": "57a1b7861fab", "js/authReturn.js": "c6c14934e367", "js/barcodeScanner.js": "a86e81304ef8", "js/bibleNotes.js": "affae7256da0", "js/biblePage.js": "e644a7d7d436", "js/biblePlan.js": "1129b9824626", "js/bodyModel.js": "69c15346dea7", "js/bodyView.js": "1fb4ef851421", "js/bookingWords.js": "f21ecc67f4a3", "js/brandLockup.js": "65ddf0233f23", "js/calendarButton.js": "a79ca36b8a80", "js/calendarExport.js": "56ab26f237dc", "js/campInfo.js": "3ef5a2424fca", "js/campInfoModel.js": "0d41aa16ef72", "js/campModel.js": "0ab6e7e74134", "js/campPage.js": "b4a703a6caa1", "js/camps.js": "54a7d2c58cce", "js/celebrate.js": "b813c455935c", "js/celebrateWeek.js": "e4608ffbacd6", "js/changeRequestDialog.js": "7ab9817c2a2b", "js/changeRequests.js": "903a08d57667", "js/chartTips.js": "1ab7bbbf610e", "js/checkin.js": "caa6f542eda0", "js/checkinView.js": "79bb7ddf3c88", "js/checkins.js": "6737f2c9bc30", "js/clientAssignmentModel.js": "32028f62e116", "js/clientDirectory.js": "e99885fb8ff3", "js/clientHub.js": "197903191e7f", "js/clientModel.js": "47ca6ed70a96", "js/clientModelTab.js": "66516d3ef666", "js/clientNotes.js": "2bb358050921", "js/clientPackageCard.js": "c16a9f65876f", "js/clientPackageModel.js": "41f54580980e", "js/clientPackages.js": "fdc54fd0ff5b", "js/clientProfileForm.js": "82a6f99805e5", "js/clientProgress.js": "27221b1ca3a3", "js/clientRecordSchema.js": "f011ed188c79", "js/clientRecords.js": "3b5173020bd1", "js/clientSummary.js": "ce695f9f379c", "js/clientTimeline.js": "bcf911282ba9", "js/clients.js": "b4bf5e580e59", "js/cloudSync.js": "7f6e3561aa84", "js/coach.js": "dc75f0e8ff3e", "js/coachAccess.js": "534f95cb1fee", "js/coachAlerts.js": "8213be13453d", "js/coachCard.js": "5b908e420244", "js/coachInbox.js": "a983b6be4d88", "js/coachInvite.js": "387265953e1a", "js/coachLibrary.js": "57b7348440a8", "js/coachMessages.js": "7a09ba33a789", "js/coachNotesLocal.js": "eee6fc4a43d7", "js/coachPlanGenerator.js": "e7b47586bd67", "js/coachPlanRemoval.js": "c904de833600", "js/coachPlanStore.js": "62c2dd9fb7e7", "js/coachPlanSync.js": "089aa096064b", "js/coachPlansCard.js": "ae635f14a844", "js/coachPlaybook.js": "f1e2b0c8c8ac", "js/coachToday.js": "03809006328e", "js/coachingPlanModel.js": "600f2185c235", "js/coachingPlans.js": "738650d3ff8e", "js/completedSessions.js": "ce2587fb94c7", "js/contact.js": "3f51475fc3c4", "js/contactRequests.js": "0497d88c196c", "js/corosAuth.js": "d62a7089233a", "js/corosAutoSend.js": "8a97725b2d2e", "js/corosClient.js": "12cff09eec0f", "js/corosData.js": "06e7a926a51a", "js/corosDiagnostic.js": "63bca757fd49", "js/corosHealth.js": "94610cda7b2b", "js/corosHistory.js": "694aee1e1b41", "js/corosMetrics.js": "c6e41c7ac5d2", "js/corosParse.js": "a46158b23fdc", "js/corosPlanDay.js": "ddb848f2a9e5", "js/corosRuns.js": "a39d32ffd72f", "js/corosSend.js": "d76a8accc06d", "js/corosSettings.js": "ff2354e8f87c", "js/corosStatus.js": "2766d6e56868", "js/corosTools.js": "0c04c87ba3f7", "js/corosWorkout.js": "47b1f31e4d9a", "js/cross-training.js": "ad302f68004c", "js/dashboardData.js": "3a03ede06efa", "js/decisionCard.js": "5c9cf840f6d3", "js/demoFigure.js": "4541dbf94562", "js/effortCard.js": "d508295e1653", "js/effortScale.js": "7f7188c5e058", "js/emailNotify.js": "545eb00e3707", "js/emergencyInfo.js": "5afa282acc6b", "js/emergencySheet.js": "5563b2085e5e", "js/emoji.js": "b53783c2daa2", "js/emojiPicker.js": "1bd998bf9862", "js/executionShare.js": "8f38beacd9d4", "js/executionView.js": "7248067eb41b", "js/exerciseClips.js": "2012dbcec871", "js/exerciseDemoConfig.js": "812e7dfd2939", "js/exerciseDemoRemote.js": "02716be0d378", "js/exerciseDemoSheet.js": "e00c0b458cd8", "js/exerciseDemos.js": "0d35fb54909b", "js/exerciseMuscles.js": "e2c6cb1f5473", "js/exerciseSearch.js": "0be94a6dc23b", "js/faithCard.js": "547a39ce8b7a", "js/faithSheets.js": "a499a008c250", "js/faithStore.js": "adbd1d0a713e", "js/featuredTraining.js": "eddf07ba2503", "js/featuredTrainingModel.js": "52db59c26251", "js/feedbackModel.js": "16ea7ec5bf0c", "js/firebase.js": "b1ad783dd0d6", "js/firestore.js": "a39d3ceb6608", "js/fitParse.js": "8cb656a3df5b", "js/fitWorkout.js": "b745a134cac3", "js/fluidUnits.js": "322aebc41e02", "js/foodSearch.js": "c7176be4e502", "js/footerRail.js": "4b555aaccf8b", "js/formDraft.js": "29bda0a2850c", "js/fuelClock.js": "2ae68c41a2cf", "js/fuelClockModel.js": "efa7846ef2e7", "js/fuelCourse.js": "0f721ca958c2", "js/fuelDetails.js": "8175768b7430", "js/fuelDrafts.js": "efa6a59a8476", "js/fuelPdf.js": "9a5bb92b52a7", "js/fuelPdfModel.js": "2854c5eb5da7", "js/fuelProfile.js": "22e0ecb45aa3", "js/fuelSchedule.js": "44da8400a587", "js/fuelScheduleView.js": "a66fc3a8349e", "js/fuelSources.js": "acfad160469c", "js/fuelSteps.js": "cc17ae73b007", "js/fuelStepsModel.js": "cc1640a9e4f3", "js/fuelTargets.js": "60a2dc192265", "js/fueling.js": "6eba48c81473", "js/fuelingPlans.js": "3163d4e945cc", "js/googleRedirect.js": "410ee04a05d7", "js/googleSignIn.js": "a0ec669a5e08", "js/greetingTrail.js": "23a793fa0b47", "js/guestFuel.js": "b55edf0cd830", "js/habitBoard.js": "1d62cc212ff9", "js/habitDefaults.js": "7625d8d5c8aa", "js/habitIconPicker.js": "909b9b93a037", "js/habitIconSet.js": "e898f2e319c4", "js/habitImpact.js": "9421367d4d9b", "js/habitLineIcons.js": "3f7a406a3237", "js/habitProgress.js": "1c7bd0b18fa5", "js/habitScenes.js": "6550359c0057", "js/habits.js": "b811c6e9c6aa", "js/habitsCard.js": "8f7fb2cb8490", "js/healthReviewed.js": "95455d7e64ee", "js/healthStatsSetting.js": "9c228dd8ad53", "js/heatCard.js": "94e89c0ac010", "js/homeEvents.js": "5b6c02e86b5d", "js/homeHero.js": "da3a225c835f", "js/homeSky.js": "fc840b0cfd24", "js/homeSkyModel.js": "9104e8b5fe34", "js/homeStoryModel.js": "92a254783a29", "js/homeTop.js": "ff4b4d37ff20", "js/homeTopModel.js": "e3251fdb8ac1", "js/homework.js": "9d7ae06481e6", "js/homeworkClient.js": "f002e3d30b8d", "js/homeworkCoach.js": "b05a0a503a3e", "js/homeworkDeliver.js": "9ca672582f5b", "js/homeworkModel.js": "fcc6720b7c3d", "js/homeworkMoment.js": "621802a16144", "js/homeworkOverview.js": "75b709d39a51", "js/homeworkPicks.js": "17ea5b4b38e8", "js/homeworkQuality.js": "70dc82236b3f", "js/homeworkSend.js": "7ae26d101e34", "js/homeworkView.js": "d90111d0a759", "js/hrZones.js": "676e335a5576", "js/hrZonesTool.js": "a6795fd0d526", "js/icons.js": "0ce1abc6d583", "js/inquiries.js": "f356cdce1691", "js/install.js": "6896f68d20b6", "js/installPhone.js": "6325ac7cf5e9", "js/installVideo.js": "2d4286e638d2", "js/installWalkthrough.js": "3046632cc88d", "js/intakeFlow.js": "869aa4fff64a", "js/intakeGuide.js": "9dcf52a7e78c", "js/interestPicker.js": "a5f98061ac02", "js/inviteSheet.js": "24780382c471", "js/loadCard.js": "0e751aa2aeda", "js/loadCheck.js": "3bb6568b1571", "js/loadHeader.js": "83db11667467", "js/loadPublicHeader.js": "52dbfa2ac676", "js/loadState.js": "2aa574ac19c7", "js/loadTrail.js": "178f2a336873", "js/lookSetting.js": "18cc0826081a", "js/marathonCoros.js": "c99c6e0515b3", "js/marathonCorosButton.js": "fe91f1ff3541", "js/marathonData.js": "d14d6160f411", "js/marathonEngine.js": "0b3167b8b873", "js/marathonProfile.js": "4580ab330cf7", "js/marathonSetup.js": "d236cf4b280c", "js/marathonSwap.js": "217659bae2f9", "js/marathonToday.js": "9facb30b7586", "js/marathonWeek.js": "02ec6264dbb5", "js/messageThread.js": "18c4f8a9e1c3", "js/messageView.js": "999a7716c0e6", "js/messages.js": "dd21d35438d3", "js/messagesPage.js": "c3259d24318a", "js/monthModel.js": "13f11a969a05", "js/muscleMap.js": "295573e58e18", "js/myPlan.js": "b4386c77cd36", "js/myPlanTab.js": "2e056e4fa6c8", "js/navAccess.js": "0cb9dd7fc51b", "js/netStatus.js": "d4e8fada44a1", "js/notifications.js": "0e936c4e6920", "js/notificationsModel.js": "b260b4955785", "js/nutrition.js": "9b9c7d815541", "js/nutritionGoals.js": "fdc181c33f1a", "js/offlineWrite.js": "49f551296a50", "js/ownPlan.js": "07266e0eeaff", "js/pace-calculator.js": "407f4daa6bea", "js/paceSegments.js": "9e9317c2ac21", "js/paceSuggestions.js": "f979bd67bc8f", "js/packageCatalog.js": "cd485d74c6e0", "js/packageModel.js": "40997d508774", "js/packagePicker.js": "c333facdbd4c", "js/painLog.js": "d264c8eba657", "js/parentCopy.js": "e6dce6de7360", "js/parentLink.js": "cdacc6ec697a", "js/parentPage.js": "7ec5bd1e1358", "js/parentShare.js": "234a4fbd00eb", "js/peoplePicker.js": "93220bf2e1e6", "js/personalRecords.js": "de469471b9f1", "js/planGenerateDialogs.js": "bb253b0043af", "js/planKeep.js": "381b43e4ea2f", "js/planLaps.js": "7ed9bd5d5e29", "js/planLoadState.js": "d1737453c5d4", "js/planOps.js": "84288ac16423", "js/planOutcome.js": "82a4f800a722", "js/planPrompt.js": "071a4ca221b4", "js/planPromptDialogs.js": "fdfb4e38f7b9", "js/planRelease.js": "289e67c5041c", "js/planRules.js": "5eb58134f466", "js/planScreen.js": "03019e4680a2", "js/planScreenModel.js": "eb12a9feb909", "js/planShape.js": "aec764cc7040", "js/planSuggestions.js": "4d7431cb34f3", "js/planSuggestionsView.js": "566df83f9e39", "js/planWindow.js": "45188cbb26a4", "js/planWorkspace.js": "191a1941b334", "js/planningBrief.js": "ef9b322bf6e9", "js/planningContext.js": "1d6275de8408", "js/planningCycle.js": "b3b1dff54a37", "js/planningCycles.js": "aa5ddf2f0880", "js/planningData.js": "40bb440884d4", "js/planningPage.js": "2915740d4282", "js/planningView.js": "3c6a4b497613", "js/playbook/audioUnlock.js": "3a9533a07c93", "js/playbook/board.js": "3eed033287c9", "js/playbook/boardLibrary.js": "52971569f054", "js/playbook/boardModel.js": "c65527c5957e", "js/playbook/boardThumb.js": "b328f3056f25", "js/playbook/boot.js": "281631faae50", "js/playbook/cloud.js": "924ee80e4674", "js/playbook/conditioning.js": "f927067d46df", "js/playbook/conditioningModel.js": "3f6c4a8f63b7", "js/playbook/continueModel.js": "cb4cfcca90e9", "js/playbook/dash.js": "34b9e488d7ae", "js/playbook/drillDiagram.js": "509bf4deaf19", "js/playbook/drillDiagramData.js": "0d89fe6d11dd", "js/playbook/drillDiagramModel.js": "fdcfa36c91d9", "js/playbook/drillHomework.js": "8d7b5c23625a", "js/playbook/drillModel.js": "6404d6ffb078", "js/playbook/drillSeed.js": "74305dc6a4f0", "js/playbook/drillSeedMore.js": "f15f17400e7c", "js/playbook/drillSeedSolo.js": "da1b1d34573a", "js/playbook/drillTags.js": "91e140d4f47e", "js/playbook/drills.js": "fef9895cb2d4", "js/playbook/fitness.js": "cfe5d0c22a99", "js/playbook/fitnessModel.js": "c0019bfd7c0f", "js/playbook/game.js": "97cea1893c8e", "js/playbook/gameInfoModel.js": "bed71a0a6ce1", "js/playbook/gameLogModel.js": "adb7e0cf755c", "js/playbook/gameModel.js": "ea7b1d05be93", "js/playbook/glance.js": "3b290427fc26", "js/playbook/hub.js": "1aff82486403", "js/playbook/live.js": "dfb20e41bf4a", "js/playbook/liveModel.js": "668bfca34c97", "js/playbook/mergeModel.js": "9720c74c917e", "js/playbook/nav.js": "7385d1272f37", "js/playbook/navModel.js": "2b1133444e15", "js/playbook/pfData.js": "60a3967988e6", "js/playbook/pitchArt.js": "469ba493204b", "js/playbook/player.js": "2307110ce08a", "js/playbook/players.js": "98ca9d13d835", "js/playbook/practice.js": "47a26464af38", "js/playbook/practiceModel.js": "30e1a5b1d11d", "js/playbook/profileModel.js": "ae14edc422a1", "js/playbook/results.js": "b637d4568355", "js/playbook/roster.js": "f48e9108f3ac", "js/playbook/rosterModel.js": "3e09df498689", "js/playbook/run.js": "f186564dd69e", "js/playbook/runModel.js": "483ce5ed0658", "js/playbook/sampleModel.js": "234cbcf586dc", "js/playbook/season.js": "d3106b2cb4b3", "js/playbook/seasonModel.js": "5c1b38026dc4", "js/playbook/seasonRules.js": "ba6fa4505557", "js/playbook/shareModel.js": "0cf480940beb", "js/playbook/shareUi.js": "fc5524893e3d", "js/playbook/shell.js": "37f1f5b7fff5", "js/playbook/skillModel.js": "91b7dace54e1", "js/playbook/skills.js": "5c045bdb71fc", "js/playbook/store.js": "4e849c0bb1ae", "js/playbook/syncCheck.js": "853e9ee5f4f3", "js/playbook/syncCheckModel.js": "46334d0e0f5d", "js/playbook/syncModel.js": "4713c4cc4970", "js/playbook/team.js": "b65fd463b4cf", "js/playbook/teamModel.js": "5474c7aafcf0", "js/playbook/theme.js": "95c48f55d208", "js/playbook/tonightModel.js": "d8bccda1a538", "js/playbook/trackModel.js": "c770cef744c4", "js/playbook/unsentModel.js": "ecf0c61daf58", "js/playbook/view.js": "f5cd5b7bc75a", "js/playbook/weekModel.js": "cf4b7c5c0a0b", "js/playerHome.js": "e1d7a216ae55", "js/playerHomeView.js": "04e759f91a68", "js/postSession.js": "6bb08c189aa4", "js/prayerModel.js": "003bf04d1a0c", "js/prayerPage.js": "ad477713ce71", "js/prayerRequests.js": "6973fe5018ba", "js/prepModel.js": "f40f71ad19d1", "js/profile.js": "1ca2b9db681a", "js/profileCheckCard.js": "aea566895dbd", "js/profileChecks.js": "55d0c20df72c", "js/programDayEdit.js": "8c1989183d80", "js/programPrecedence.js": "06f42400d856", "js/programs.js": "f2bbfbeb4601", "js/programsView.js": "8ec89c8c5305", "js/progressView.js": "64c013a69d9f", "js/publicLook.js": "fee0810832ba", "js/publicMotion.js": "c9dcf600a495", "js/publicMotionMath.js": "d78267492ca0", "js/publicTour.js": "33730c9f43eb", "js/raceBacktest.js": "a2296165b6a0", "js/raceCapability.js": "befc59dc1daa", "js/raceCapabilityCard.js": "a59ed5be8f81", "js/raceCountdown.js": "1fc1f38cbba3", "js/racePlanEditor.js": "6bcb58060cac", "js/racePlanGenerator.js": "b1a5f567ec36", "js/racePlanStrengthIntegration.js": "3260d2f3f2a7", "js/racePlans.js": "e19ef15b443a", "js/raceStrip.js": "4fd7b8353d3f", "js/racesCard.js": "ae47d4c8d943", "js/readiness.js": "0b6f1d856b42", "js/readinessBacktest.js": "73f636e12b59", "js/readinessCard.js": "2b4703cdb615", "js/readinessData.js": "51c5afdafb6b", "js/readinessLedger.js": "09c8750cb037", "js/readinessRead.js": "c701e5787b6d", "js/readinessV2.js": "a5bcad0a6586", "js/readinessV2Data.js": "21bcef754c77", "js/recoveryPlan.js": "5c1227b8e765", "js/recoverySetup.js": "3e64a79bbb8a", "js/registerSW.js": "790992fae5bb", "js/requestInbox.js": "a1ef11e8211f", "js/role.js": "44a2794e95f2", "js/routeApi.js": "07512f1dace3", "js/routeCoros.js": "266de65ec897", "js/routeElevation.js": "117b52c8f63c", "js/routeExplain.js": "3ff175ca4274", "js/routeFuel.js": "d7cb60da6a06", "js/routeGeo.js": "06a206730f0c", "js/routeGlobe.js": "bf9916c00caf", "js/routeGpx.js": "7c21bd9d1791", "js/routeLibrary.js": "eb434fe5a78c", "js/routeLoop.js": "2cc98a75cb8c", "js/routeMapLook.js": "7b0cac6df498", "js/routeOptimise.js": "8433d6ff0356", "js/routePrefs.js": "783b1b711105", "js/routeProfile.js": "6127f1ec3294", "js/routeSafety.js": "22cdadd75cb0", "js/routeSafetyStrip.js": "b6bca215b800", "js/routeScore.js": "32681c4e4a9c", "js/routeSettings.js": "8e3d3fd5f793", "js/routeStore.js": "d339f7017dd1", "js/routeSun.js": "0d7ff42be6dd", "js/routes.js": "62d3bb771065", "js/routesLayout.js": "038061a3878e", "js/routesShell.js": "fc8e00ee018b", "js/routesTabs.js": "082ae1beb8cc", "js/runCard.js": "3d2f545f8e29", "js/runCardData.js": "9d3b9e3f717b", "js/runConditions.js": "c658cd7cbb1b", "js/runGlobe.js": "ee3ffa3a9520", "js/runGraphic.js": "d163460e39fe", "js/runGround.js": "69f0307928a9", "js/runGroundWorker.js": "69a702fa0f77", "js/runScene.js": "1398826f7cd2", "js/runShare.js": "745b22bd46d9", "js/runWalk.js": "54a8543a474f", "js/runWorkout.js": "9bf2760d6783", "js/runningCalendar.js": "16a8f920dd12", "js/runningLog.js": "93e44aa09100", "js/runningPlanned.js": "33cfb3e9e778", "js/runningProgramCalendar.js": "c47324317701", "js/runningPrograms.js": "746cfdef0844", "js/schedule.js": "4deaee3275ab", "js/scheduleWeek.js": "b22492036bf6", "js/scheduling.js": "f36c8669ffce", "js/screenCheck.js": "4a9d08ecd938", "js/services.js": "05d203827d73", "js/sessionBuild.js": "25bfd3aa3ee0", "js/sessionCountSheet.js": "86d02e8653dd", "js/sessionCounts.js": "d46dccfec466", "js/sessionDialogs.js": "eaf0fa6cb714", "js/sessionDose.js": "0cc9d4751e3e", "js/sessionLogs.js": "3a29918ba46a", "js/sessionModel.js": "06b6bb3e5c27", "js/sessionPlanCoach.js": "c80aa64f48ce", "js/sessionPlanModel.js": "8ec154a1d91e", "js/sessionPlans.js": "da5a262c253a", "js/sessionReport.js": "efce0de5d5ad", "js/sessionShare.js": "a7f57ae1aba8", "js/sessionStore.js": "5c291da4c598", "js/sessionSummaries.js": "5f8531f6070b", "js/sessionSummariesPage.js": "46a3c3b4a2ad", "js/sessionTemplates.js": "f685ff752470", "js/sessionWrap.js": "fba7b1ae463f", "js/setRunner.js": "2d3615c9b1b0", "js/settings.js": "3ee46915f490", "js/seventyFive.js": "e8e3d7529917", "js/seventyFiveCloud.js": "ffa3709b1f1e", "js/seventyFivePage.js": "135204c1defb", "js/sideMenu.js": "9ce004d0cd47", "js/signInCheck.js": "c3b2967546fd", "js/signInErrors.js": "c846f8c99cf7", "js/signInRetry.js": "f281bd423af4", "js/signInTrail.js": "6d4b264f2182", "js/slotBookings.js": "74c62a3d6ff3", "js/soccerBooking.js": "ae7bb3df428e", "js/soccerCoach.js": "a212579834b3", "js/soccerCoachModel.js": "4ccd06110be6", "js/soccerFocus.js": "5da67abc619b", "js/soccerHomework.js": "14fbab8ed2f6", "js/soccerPage.js": "021027c57c88", "js/soccerPlayers.js": "8cb8a23489af", "js/soccerPreview.js": "268faffe731f", "js/soccerProgress.js": "b415733e4657", "js/soccerRequest.js": "37221cf9206f", "js/soccerRoster.js": "5a75b3f622f5", "js/soccerSend.js": "1b35bf3de446", "js/soccerSession.js": "daa6b5dd3806", "js/soccerToday.js": "3ade4dd37f5b", "js/soccerWeek.js": "afbdab625002", "js/start.js": "e42fcddf09af", "js/startCarry.js": "c74c3a1629de", "js/startFlow.js": "8fb88dc224d5", "js/startPage.js": "22516f7dc4a8", "js/startSoccer.js": "5483612b7a1b", "js/stravaArchive.js": "a0ea013d81fd", "js/stravaAuth.js": "71c62ea997c4", "js/stravaConfig.js": "a0d7645995e2", "js/stravaData.js": "5686f818edcc", "js/stravaHistory.js": "f1ff33e66fad", "js/stravaImport.js": "9a589541fd40", "js/stravaIngest.js": "eedfb3cc966e", "js/stravaStore.js": "490124b613b9", "js/strength.js": "dd96930f7e2e", "js/strengthBuilder.js": "3961cd9f798e", "js/strengthBuilderModel.js": "c2a137634fc2", "js/strengthHistory.js": "72284754d885", "js/strengthLibrary.js": "f8743d844f45", "js/strengthLibraryData.js": "a0885a3f9b4e", "js/strengthProgress.js": "74ed179ad206", "js/strengthProgressHtml.js": "be21be491676", "js/strengthProgressView.js": "64b2c7797e4e", "js/strengthRunSteps.js": "8b3df1850852", "js/strengthSchedule.js": "44b4343e0cb0", "js/strengthSession.js": "4b7fe39e6268", "js/strengthUnits.js": "064e15a6ce20", "js/strengthWorkout.js": "648540d18cdc", "js/strengthWorkoutList.js": "be9cfa60d943", "js/strengthWorkoutMode.js": "7119409c8824", "js/stripeBilling.js": "35b86b6e6e6e", "js/subnavSwipe.js": "7960997f19cb", "js/svgCharts.js": "bbc7a997059e", "js/syncGuard.js": "da0a6b93ead1", "js/syncMerge.js": "f9db84793d27", "js/syncTimeout.js": "14545124f1b8", "js/testedRuns.js": "c6795fc4382b", "js/testedRunsView.js": "6229758ef074", "js/thisWeekCard.js": "e5e79b019552", "js/todayCamp.js": "7f296fb163a1", "js/todayCarry.js": "cf910a292edf", "js/todayClient.js": "ec47ece1bcbd", "js/todayColumns.js": "c33b13649da4", "js/todayCues.js": "1188ac678bd8", "js/todayGlance.js": "f1a7c14d15a4", "js/todayHabits.js": "18119cf3bcae", "js/todayHomework.js": "c7458c218ace", "js/todayLayout.js": "a613a3d2209e", "js/tools.js": "dd11c78bb4c6", "js/train.js": "600f23b6ac2d", "js/trainShapes.js": "255226932235", "js/trainingGrid.js": "685eba85b5fe", "js/trainingGridView.js": "6d9d618d4acc", "js/trainingPlanGenerator.js": "ec1828c914c0", "js/trainingPlanStrengthIntegration.js": "b3d9b7d065bb", "js/trainingPrograms.js": "23256fee56d2", "js/trainingResponse.js": "8f0362886713", "js/trends.js": "492b7c554ff5", "js/trendsData.js": "a3c2260cb16b", "js/trendsView.js": "7fd8ef93e42e", "js/ui.js": "b248e92b4065", "js/upcomingEvents.js": "b342279028dd", "js/updates.js": "f63d042625ec", "js/userProfile.js": "832f8713463f", "js/userSettings.js": "ce787b73ba2a", "js/vdot.js": "ae8846a72964", "js/viewportFix.js": "910275ec6ece", "js/viewportFixModel.js": "b46802d195d9", "js/waterModel.js": "c9b6d5bdc8e7", "js/waterPresets.js": "37b8045b1ad9", "js/waterSea.js": "0c2dfd29db9d", "js/waterSheet.js": "64795b232fc0", "js/waterSound.js": "ccd377f2055a", "js/waterTide.js": "402fda14707d", "js/wearableActivity.js": "6e35ce095abf", "js/wearablePerformance.js": "e4e9a8023554", "js/wearableRecovery.js": "2e0323509c08", "js/weekChangeData.js": "9a52b286258f", "js/weekChangeDialogs.js": "ee0cd8decaf7", "js/weekChanges.js": "48d430411110", "js/weekData.js": "1dfc02fdf229", "js/weekModel.js": "ecd69ba5a5db", "js/weekRidge.js": "89c247c6d252", "js/weekStory.js": "4cda07fa76fa", "js/weekTrail.js": "a207fe4c3270", "js/weekView.js": "fcd097c8cf3e", "js/weekly-review.js": "ebe6f2eb0030", "js/weeklyDecision.js": "d400f4adb037", "js/weeklyDecisionData.js": "c57ecc678bec", "js/weeklyLoad.js": "4057ca4a2362", "js/weeklyStory.js": "fc272ac18115", "js/workoutBuilder.js": "7f251f124842", "js/workoutContour.js": "e7e3aac592e5", "js/workoutExecution.js": "14f89b9da437", "js/workoutFuel.js": "46b5e3769a17", "js/workoutPage.js": "3dd065314c48", "js/workoutQuestions.js": "7e89e527ac9b", "js/workoutResults.js": "c98896328431", "js/workoutRibbon.js": "3b5d8494cf1e", "js/yearCoords.js": "d60b296be270", "js/yearDeck.js": "575d29faab8f", "js/yearLine.js": "c5c8b55ddcb0", "js/yearRecap.js": "a633c3df3a54", "js/yearReel.js": "7936ff6b9ca7", "js/yearRuns.js": "0eadc56ad31a", "js/yearScenes.js": "6fae6cb9a6dd", "js/yearSports.js": "678a2c23f02b", "js/yearSportsData.js": "a4d08939e8a3", "manifest.json": "464767717e8e", "marathon.html": "c6453e28211e", "messages.html": "ed5a06d69b5e", "more.html": "2e401b4ab80c", "nutrition.html": "95c60bc09e27", "pace-calculator.html": "9389f3cbff05", "pace.html": "f739d778a603", "packages.html": "2c38d7f25c3b", "parent.html": "36b7e2f68057", "plan.html": "df978848001c", "planning.html": "674f97132f60", "playbook-board.html": "3d64e050332d", "playbook-conditioning.html": "f757241fe467", "playbook-drills.html": "31777a48bf68", "playbook-fitness.html": "09249129848c", "playbook-game.html": "bf0c3b343d70", "playbook-live.html": "99db2a4b5aa9", "playbook-player.html": "bb5972015066", "playbook-players.html": "d4b4f730ea59", "playbook-practice.html": "3c162c6d9de8", "playbook-results.html": "40345a0122d8", "playbook-roster.html": "efc2418b75ad", "playbook-run.html": "ce7e307cb535", "playbook-season.html": "f572dd5dde7f", "playbook-skills.html": "cafb06023f02", "playbook-team.html": "f75782800e60", "playbook-view.html": "eda3912db9c0", "playbook.html": "ff012a483152", "prayer.html": "bcbdb46827c6", "privacy.html": "2c1f40e19283", "profile.html": "b5e3c4005e35", "programs.html": "203b58204a39", "progress.html": "e37cd76e9dd9", "routes.html": "d3def6cafa8c", "running.html": "005f222f7d78", "schedule.html": "85da99743c95", "session-summaries.html": "ee04f45cd95a", "settings.html": "0d71a4aaf72d", "site-check.html": "091ee1d3994e", "soccer-coach.html": "9abfc08577dd", "soccer-homework.html": "9f2903add8cd", "soccer-players.html": "a84ead6d4b0e", "soccer-preview.html": "f44e691d2e0a", "soccer-session.html": "812267a9f737", "soccer.html": "6aa4bf4b4452", "start.html": "fe78d163af4e", "strength.html": "8e20135f69ca", "terms.html": "153c4a74763f", "tools.html": "3a5c6bad0bc3", "train.html": "b5da3826d1ba", "updates.html": "e769a8ebe7eb", "vendor/leaflet/images/layers-2x.png": "066daca850d8", "vendor/leaflet/images/layers.png": "1dbbe9d028e2", "vendor/leaflet/images/marker-icon-2x.png": "00179c4c1ee8", "vendor/leaflet/images/marker-icon.png": "574c3a5cca85", "vendor/leaflet/images/marker-shadow.png": "264f5c640339", "vendor/leaflet/leaflet.css": "a78371028241", "vendor/leaflet/leaflet.js": "db49d009c841", "vendor/sortable/sortable.core.esm.js": "b2688c5bd707", "weekly-review.html": "57005e7cab52", "workout.html": "7370c310c8f9", "year-sports.html": "62bf367fda19" };
const CDN_PRECACHE = ["https://www.gstatic.com/firebasejs/12.1.0/firebase-app.js","https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js","https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js","https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js"];
// ---- end precache ----

const APP_CACHE = `sb-app-${VERSION}`;
const RUNTIME_CACHE = "sb-runtime";
const CDN_CACHE = "sb-cdn";
const RUNTIME_MAX = 80;

// Shown instead of a browser error page when a page that isn't saved on
// this device is opened offline. Self-contained (no network needed).
const OFFLINE_PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Offline | Southbound</title><meta name="theme-color" content="#1c2834">
<style>
@font-face{font-family:'Inter';font-weight:100 900;src:url('fonts/inter-latin-var.woff2') format('woff2');}
html,body{margin:0;height:100%;background:#1c2834;color:#F2EEE4;font-family:'Inter',system-ui,sans-serif;}
main{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;box-sizing:border-box;}
img{width:72px;height:auto;}
h1{margin:0;font-size:22px;}
p{margin:0;max-width:320px;color:#C6D2DE;line-height:1.55;}
a{display:inline-block;margin-top:6px;padding:12px 22px;border-radius:999px;background:#C7D6E4;color:#13202B;font-weight:700;text-decoration:none;}
</style></head><body><main>
<img src="brand/sb-tile.svg" alt="">
<h1>You're offline</h1>
<p>This page hasn't been saved on this device yet. Reconnect and try again, or go back to Today.</p>
<a href="index.html">Go to Today</a>
</main></body></html>`;

const scopeUrl = () => new URL(self.registration.scope);
const keyFor = rel => new URL(rel, self.registration.scope).href;

// "workout.html?x" -> "workout.html"; "" -> "index.html". null if outside scope.
function relPath(url) {
    const base = scopeUrl().pathname;
    if (!url.pathname.startsWith(base)) return null;
    const rel = decodeURIComponent(url.pathname.slice(base.length));
    return rel === "" ? "index.html" : rel;
}

async function withHash(response, hash) {
    const headers = new Headers(response.headers);
    headers.set("X-SB-Hash", hash);
    return new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers });
}

async function installVersion() {
    const names = await caches.keys();
    const older = names.filter(n => n.startsWith("sb-app-") && n !== APP_CACHE);
    const cache = await caches.open(APP_CACHE);
    const entries = Object.entries(PRECACHE);
    let next = 0;
    async function worker() {
        while (next < entries.length) {
            const [rel, hash] = entries[next++];
            const key = keyFor(rel);
            const have = await cache.match(key);
            if (have && have.headers.get("X-SB-Hash") === hash) continue;
            let copied = false;
            for (const name of older) {
                const old = await (await caches.open(name)).match(key);
                if (old && old.headers.get("X-SB-Hash") === hash) { await cache.put(key, old); copied = true; break; }
            }
            if (copied) continue;
            // no-cache: revalidate with the server, never a stale HTTP-cache copy.
            const response = await fetch(key, { cache: "no-cache" });
            if (response.status === 404) { console.warn("Service worker: missing file", rel); continue; }
            if (!response.ok) throw new Error(`${rel}: ${response.status}`);
            await cache.put(key, await withHash(response, hash));
        }
    }
    await Promise.all(Array.from({ length: 6 }, worker));
    // The SDK: fetched once, kept (its URL changes when its version does).
    const cdn = await caches.open(CDN_CACHE);
    await Promise.all(CDN_PRECACHE.map(async url => {
        if (await cdn.match(url)) return;
        try {
            const response = await fetch(url, { mode: "cors" });
            if (response.ok) await cdn.put(url, response);
        } catch { /* offline for this bit: it's fetched the first time it's used */ }
    }));
    return older.length === 0;
}

self.addEventListener("install", event => {
    event.waitUntil(installVersion().then(firstVersion => {
        // First install, or replacing the old always-from-the-network worker:
        // nothing to swap mid-page, so take over straight away.
        if (firstVersion) return self.skipWaiting();
    }));
});

self.addEventListener("activate", event => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        const legacy = names.some(n => n.startsWith("eddieos-shell-"));
        const hadApp = names.some(n => n.startsWith("sb-app-") && n !== APP_CACHE);
        await Promise.all(names
            .filter(n => (n.startsWith("sb-app-") && n !== APP_CACHE) || n.startsWith("eddieos-shell-"))
            .map(n => caches.delete(n)));
        if (legacy || !hadApp) await self.clients.claim();
    })());
});

self.addEventListener("message", event => {
    if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

async function trim(cache) {
    const keys = await cache.keys();
    for (const key of keys.slice(0, Math.max(0, keys.length - RUNTIME_MAX))) await cache.delete(key);
}

const offlineResponse = request => (request.mode === "navigate" || (request.headers.get("accept") || "").includes("text/html"))
    ? new Response(OFFLINE_PAGE, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } })
    : new Response("", { status: 503 });

async function fromApp(rel, request) {
    const cached = await caches.match(keyFor(rel), { cacheName: APP_CACHE });
    if (cached) return cached;
    try {
        return await fetch(request);
    } catch {
        return offlineResponse(request);
    }
}

async function networkFirst(request, cacheName) {
    try {
        const response = await fetch(request);
        if (response.ok) {
            const cache = await caches.open(cacheName);
            await cache.put(request, response.clone());
            trim(cache);
        }
        return response;
    } catch {
        return (await caches.match(request, { cacheName })) || offlineResponse(request);
    }
}

async function staleWhileRevalidate(request, cacheName) {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);
    const refresh = fetch(request).then(response => {
        if (response.ok || response.type === "opaque") {
            cache.put(request, response.clone()).then(() => trim(cache));
        }
        return response;
    }).catch(() => null);
    return cached || (await refresh) || offlineResponse(request);
}

async function cacheFirst(request, cacheName) {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
}

// A new version finished downloading and someone opens a page: that's the
// safe moment to switch (nothing typed on the new page yet). Answer at once
// with a tiny page that reloads itself, and let the new version take over;
// the reload is served by it. (Switching from the page being left, on
// pagehide, raced the new page's own request and could leave it loading
// forever, 2026-09-28.) Not while another Southbound tab is open: that tab
// keeps its version until the person taps Refresh there.
// At most one switch per half minute: if a new version never takes over, the next page opens
// normally instead of getting the reload page again and again.
let lastSwitchAt = 0;
async function switchVersion() {
    const waiting = self.registration.waiting;
    if (!waiting) return null;
    if (Date.now() - lastSwitchAt < 30000) return null;
    lastSwitchAt = Date.now();
    const windows = await self.clients.matchAll({ type: "window" });
    if (windows.length > 1) return null;
    waiting.postMessage({ type: "SKIP_WAITING" });
    return new Response("<!DOCTYPE html><meta charset=\"utf-8\"><meta http-equiv=\"refresh\" content=\"0\"><title>Southbound</title><body style=\"margin:0;background:#1c2834;color:#C6D2DE;font:15px system-ui,sans-serif\"><p style=\"margin:45vh 24px 0;text-align:center\">Updating Southbound…</p><script>setTimeout(function(){location.reload()},1500)</script></body>", {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Refresh": "0" }
    });
}

self.addEventListener("fetch", event => {
    const request = event.request;
    if (request.method !== "GET") return;
    const url = new URL(request.url);

    if (url.origin === self.location.origin) {
        const rel = relPath(url);
        if (request.mode === "navigate" && self.registration.waiting) {
            event.respondWith(switchVersion().then(r => r || (rel !== null && Object.prototype.hasOwnProperty.call(PRECACHE, rel) ? fromApp(rel, request) : networkFirst(request, RUNTIME_CACHE))));
        } else if (rel !== null && Object.prototype.hasOwnProperty.call(PRECACHE, rel)) {
            event.respondWith(fromApp(rel, request));
        } else if (/\.(jpe?g|png|webp|avif|gif|svg)$/i.test(url.pathname)) {
            event.respondWith(staleWhileRevalidate(request, RUNTIME_CACHE));
        } else {
            event.respondWith(networkFirst(request, RUNTIME_CACHE));
        }
        return;
    }

    if (url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/")) {
        event.respondWith(cacheFirst(request, CDN_CACHE));
        return;
    }
    if (url.hostname === "cdn.jsdelivr.net" || url.hostname === "cdnjs.cloudflare.com") {
        event.respondWith(staleWhileRevalidate(request, CDN_CACHE));
    }
    // Everything else (Firestore, sign-in, COROS...) goes straight to the network.
});
