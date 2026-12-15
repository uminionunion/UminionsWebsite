<?php
// README 21.013 (V3.06, Salem J): the top of this page used to hold the legacy UnionRadio PHP accounts (its own MySQL table,
// plain-text passwords and SQL built from form fields, so open to SQL injection) and the picture-version filter.
// The legacy accounts are gone (everyone uses the uHub Log In; the uHub has its own accounts and sessions); the old
// db.Conn.Ver01.php include is no longer loaded by this page. The picture-version filter moved, unchanged, to
// inc/uminion-picture-versions.php. Undo: git show <commit before 21.013>:wp-content/themes/astra-child/front-page.php
// and copy its first 124 lines back.
require_once get_stylesheet_directory() . '/inc/uminion-picture-versions.php';
ob_start('uminion_site_picture_versions');
?>



<!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <?php /* ===== OUT OF DATE, COMMENTED OUT (README 13.054): the Quest 50 "UnionRadio PAUSED" guard. The legacy front-page radio it blocked is commented out below, and the new uHub UnionRadio plays freely, so nothing is paused any more. To be DELETED before the push once the UnionRadio upgrade is concluded. =====
        <script>
        // ===== UnionRadio PAUSED (Quest 50, 2026-12-12; to be reopened in Quest 48) =====
        // Salem: UnionRadio "is not ready for prime time"; it must not upload, play or cause lag until Quest 48.
        // TO TURN UNIONRADIO BACK ON: set UNIONRADIO_PAUSED to false (here, and UNION_RADIO_PAUSED in the uHub
        // MainUhubFeatureV001ForMyProfileModal.tsx), rebuild includes/uhub, and test.
        window.UNIONRADIO_PAUSED = true;
        (function () {
            if (!window.UNIONRADIO_PAUSED) return;
            var note = 'UnionRadio is paused while we upgrade it. Uploads and playback are turned off for now.';
            // 1. Uploads and recording: the legacy forms, record buttons and upload endpoints do nothing.
            var uploadEndpoint = /includes\/(submitMp3|uploadRecordedAudio|videosubmit|VideoSubmit)\.php/i;
            var scheduleEndpoint = /includes\/(getScheduledVideos|getUpcomingVideos|getScheduledMp3s|AudioScheduledTimeBackUp|checkAudioPlayed|updateAudio\w*|updateVideo\w*|updateSkippedAudio|fetchFiles)\.php/i;
            var realFetch = window.fetch.bind(window);
            window.fetch = function (input, init) {
                var url = typeof input === 'string' ? input : (input && input.url) || '';
                if (uploadEndpoint.test(url)) {
                    return Promise.resolve(new Response(JSON.stringify({ status: 'error', message: note }), { status: 503, headers: { 'Content-Type': 'application/json' } }));
                }
                if (scheduleEndpoint.test(url)) {
                    return Promise.resolve(new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } }));
                }
                return realFetch(input, init);
            };
            var realOpen = XMLHttpRequest.prototype.open;
            XMLHttpRequest.prototype.open = function (method, url) {
                if (uploadEndpoint.test(String(url)) || scheduleEndpoint.test(String(url))) { this.__unionRadioPaused = true; }
                return realOpen.apply(this, arguments);
            };
            var realSend = XMLHttpRequest.prototype.send;
            XMLHttpRequest.prototype.send = function () {
                if (this.__unionRadioPaused) return;
                return realSend.apply(this, arguments);
            };
            document.addEventListener('submit', function (event) {
                var form = event.target;
                if (form && (form.id === 'mp3Form' || form.id === 'videoForm')) {
                    event.preventDefault(); event.stopImmediatePropagation(); alert(note);
                }
            }, true);
            document.addEventListener('click', function (event) {
                var target = event.target && event.target.closest && event.target.closest('#recordButton, #recordButton02, #mp3Form button, #mp3Form input[type="submit"], #videoForm button, #videoForm input[type="submit"]');
                if (target) { event.preventDefault(); event.stopImmediatePropagation(); alert(note); }
            }, true);
            // 2. Playback: legacy page audio/video (UnionRadio) won't start. Media inside the uHub and the MemeBox is not affected.
            // README 13.053: the NEW UnionRadio (uHub lib/radio-engine.ts) keeps one <audio data-union-radio-player="engine">
            // on <body> so it plays on across the hub; it is let through. Only the legacy front-page radio stays paused.
            var realPlay = HTMLMediaElement.prototype.play;
            HTMLMediaElement.prototype.play = function () {
                var inReactApp = this.closest && this.closest('#emojiLineForGitHubQuest34onFrontPage, #TheReactMemeImplementationConnection001, #root');
                var isNewUnionRadio = this.getAttribute && this.getAttribute('data-union-radio-player') === 'engine';
                if (!inReactApp && !isNewUnionRadio && this.id !== 'preview') { return Promise.resolve(); }
                return realPlay.apply(this, arguments);
            };
        })();
        </script>
        ===== END of out-of-date UnionRadio pause guard ===== */ ?>
         <meta name="viewport" content="width=device-width, initial-scale=1.0"> 
        <title>Uminion Radio</title>

		<!-- This Code BELOW is part of: "GitHub Quest#34's Part 2 of Z: (part of 'making the React Code work by making our html/main code page, start expecting some react code' of:) 'inserting the ROOT-id-code that our react will use for creating the 'MainHub' of our ReactNavBar"-->

        <!-- Pantry Finder is rendered by the uHub lion toggle. -->
        <script>
            window.PANTRY_API_BASE_URL = '/pantry-api';
        </script>

        <?php
            $uhubCssPath = ABSPATH . 'uhub/dist/uhub.css';
            $uhubJsPath = ABSPATH . 'uhub/dist/uhub.js';
            $uhubCssVersion = is_file($uhubCssPath) ? filemtime($uhubCssPath) : '1';
            $uhubJsVersion = is_file($uhubJsPath) ? filemtime($uhubJsPath) : '1';
        ?>
        <link rel="stylesheet" href="/uhub/dist/uhub.css?ver=<?php echo esc_attr((string) $uhubCssVersion); ?>">
        <script type="module" src="/uhub/dist/uhub.js?ver=<?php echo esc_attr((string) $uhubJsVersion); ?>"></script>

        <style>
            #uhub-launcher-layout {
                display: grid;
                grid-template-columns: max-content max-content;
                grid-template-rows: repeat(3, minmax(0, auto));
                align-items: center;
                gap: 4px 6px;
                width: max-content;
            }
            #uhub-launcher-layout #emojiLineForGitHubQuest54onFrontPage { grid-column: 1; grid-row: 1; }
            #uhub-launcher-layout #emojiLineForGitHubQuest34onFrontPage { display: contents; }
            #uhub-launcher-layout .uhub-app-root { display: contents; }
            #uhub-launcher-layout #emojiLineForGitHubQuest34onFrontPage002,
            #uhub-launcher-layout #emojiLineForGitHubQuest34onFrontPage003,
            #uhub-launcher-layout #emojiLineForGitHubQuest34onFrontPage004,
            #uhub-launcher-layout #emojiLineForGitHubQuest34onFrontPage005 { display: none; }
            #uhub-launcher-layout .uhub-launcher-uhub { grid-column: 1; grid-row: 2; }
            #uhub-launcher-layout .uhub-launcher-login { grid-column: 2; grid-row: 2; }
            #uhub-launcher-layout .uhub-launcher-facebook { grid-column: 1; grid-row: 3; }
            #uhub-launcher-layout .uhub-launcher-signup { grid-column: 2; grid-row: 3; }
            #uhub-launcher-layout .uhub-launcher-avatar { grid-column: 2; grid-row: 1; }
            #uhub-launcher-layout .uhub-launcher-uhub,
            #uhub-launcher-layout .uhub-launcher-facebook { width: 100px; }
            #uhub-launcher-layout .uhub-launcher-facebook > button { width: 100%; }

            /* The retired menu location is now the uHub entry point. */
            #uhub-launcher-layout .uhub-launcher-uhub {
                position: absolute;
                top: 50%;
                left: 18px;
                transform: translateY(-50%);
                z-index: 10000;
            }
            #uhub-launcher-layout .uhub-launcher-avatar {
                position: absolute;
                top: 50%;
                right: max(18px, calc(100% - 100vw + 36px));
                transform: translateY(-50%);
                z-index: 10000;
            }

            /* Outdated Feature as of 9/1/2026: superseded by the uHub experience. */
            #headerRightContainer000,
            #headerRightContainer001,
            #headerRightContainer002,
            #headerRightContainer002\.01,
            #headerRightContainer002\.02,
            #headerRightContainer003,
            #headerRightContainer004,
            #headerRightContainer005,
            #headerRightContainer006,
            .innerDivAbovePlacard,
            .innerDivBelowPlacard,
            #BannerAtTopOfPage,
            #BannerAtBottomOfPage,
            .scene00002,
            .scene0000002,
            .scene,
            .BetaButtonV001-root,
            #uhub-launcher-layout .uhub-launcher-facebook {
                display: none !important;
            }
        </style>

		<!-- This Code ABOVE is part of: "GitHub Quest#34's Part 2 of Z: (part of 'making the React Code work by making our html/main code page, start expecting some react code' of:) 'inserting the ROOT-id-code that our react will use for creating the 'MainHub' of our ReactNavBar"-->


		
        <style>
			
			
/* This code here, is part of CELLPHONECODEXXXPart001of003 revolves around: "What should happen, when the screen goes from desktop to cellphone." (if you change width, change for all CELLPHONECODEXXXPartXofY please) */
  
  @media (max-width: 775px) {
    /* Moves #headerRightContainerPre000 and the image inside it 600px to the right */
    #headerRightContainerPre000 {
      position: relative; /* Ensures the element is positioned relative to its normal flow */
      left: 500px; /* Moves the container to the right */
    }
    #headerRightContainerPre000 img {
      position: relative; /* Ensures the image is also positioned relative to its normal flow */
      left: 500px; /* Moves the image to the right */
    }

    /* Moves the Banner001 image 500px to the right */
    #BannerAtTopOfPage {
      position: relative; /* Ensures the image is positioned relative to its normal flow */
      left: 525px; /* Moves the image to the right */
    }

    /* Moves the Banner002 image 500px to the right */
    #BannerAtBottomOfPage {
      position: relative; /* Ensures the image is positioned relative to its normal flow */
      left: 525px; /* Moves the image to the right */
    }

    /* Adjusts the min-height for containerForTopLeftSection DO I NEED THIS? SO FAR LOOKS LIKE MAYBE NO, CAUSE WHEN I DID NEED IT (when my cellphone viewport didnt look right) IT WAS ADDED IN. BUT NOW (that my cellphone viewport, DOES, look right;) I MIGHT NOT NEED THIS NO MORE:>>>>>>>>
    .containerForTopLeftSection {
      min-height: 750px; 
    } <<<<<<<<<<<*/

    /* Moves the div.scene0000002 200px to the right */
    .scene0000002 {
      position: relative; /* Ensures the element is positioned relative to its normal flow */
      left: 400px; /* Moves the element to the right */
    }
	  
	  .header-left-bottom-container img{
      position: relative;
	top: -225px;
    } 

    /* Moves collectionOfNowPlayingComingUpNextAndRecentlyPlayedSection 500px to the right */
    .collectionOfNowPlayingComingUpNextAndRecentlyPlayedSection {
      position: relative; /* Ensures the element is positioned relative to its normal flow */
      left: 950px; /* Moves the container to the right */
    }

	  /* Moves the #mp3Details div 200px down */
    #mp3Details {
      position: relative; /* Ensures the element is positioned relative to its normal flow */
      top: 200px; /* Moves the element 200px down */
    }
	  
  } /* <<<< closing bracket for @Media (the cellphone/smartphone one)*/


   

	
			
			
			
            body {
                font-family: Arial, sans-serif;
                background-color: #000000; /* Dark mode background */
                color: #FFFFFF; /* White font color */
                display: flex;
                flex-direction: column;
                min-height: calc(100vh - 16px);
				min-width: 1275px;
				overflow-x: auto;
            }
			
            .header-container {
                display: flex;
                justify-content: space-between; /* <<<<<<<<<<<<<<<<<<<< do i want this? Flex row layout */
                position: relative;
                padding: 10px;
                background-color: #111827; /* Header: same dark blue-gray as the top-left uHub carousel placeholder */
                border-bottom: 2px solid transparent;
                border-image: linear-gradient(90deg, #b8f1ff 0%, #1683ff 100%) 1;
				min-width: 1275px;
				overflow-x: auto;
                overflow-y: hidden;
            }

            @media (max-width: 767px) {
                html,
                body {
                    overflow-x: hidden;
                }

                body {
                    box-sizing: border-box;
                    width: 100%;
                    min-width: 0;
                    min-height: 100vh;
                    margin: 0;
                }

                .header-container {
                    box-sizing: border-box;
                    width: 100%;
                    min-width: 0;
                    overflow-x: hidden;
                }
            }

            .header-container .header-left-container {
                top: 0 !important;
            }
            .header-container .header-right-container {
                min-height: 0 !important;
                height: 0;
                overflow: hidden;
            }

            .header-left-top-container {
                display: flex;
                flex-direction: column;
                align-items: center;
            }

            .header-left-container h1 { /*Note to self: CTRL+F "header-left-container" and you'll notice TWO CSSs of this. so, careful o that */
                margin: 0;
                background: linear-gradient(60deg, hsl(202deg 100% 75%), hsl(205deg 100% 64%), hsl(230deg 100% 75%), hsl(270deg 100% 72%));
                -webkit-background-clip: text;
                color: transparent;
            }

            .header-center-container button, 
            .extra-content-container button {
                margin: 5px;
                padding: 10px;
                border: none;
                border-radius: 5px;
                cursor: pointer;
                background-color: #ff9800; /* Matching colors for all buttons (orange)*/
                color: white;
            }

            


                /* General button styling for consistency */
                .button-style {
                    background-color: #4CAF50; /* Green background */
                    color: white; /* White text */
                    padding: 10px 20px; /* Padding */
                    border: none; /* No border */
                    border-radius: 5px; /* Rounded corners */
                    cursor: pointer; /* Pointer cursor on hover */
                    text-align: center;
                    display: inline-block;
                    font-size: 16px;
                }

                .button-style:hover {
                    background-color: #45a049; /* Darker green on hover */
                }


          





            .header-center-container div {
                display: none; /* Initially hidden */
                margin-top: 10px;
            }

            /* Override for SignUpAndLoginContainer */
            .header-center-container .SignUpAndLoginContainer {
                display: block; /* Ensure this container is always visible */
            }

            .header-right-container {
                display: flex;
                flex-direction: column;
            }

                .header-right-container div {
                    margin: 5px 0;
                }

                .header-right-container h2 {
                    background: linear-gradient(10deg, #f7ec9c, #ff8651);
                    -webkit-background-clip: text;
                    color: transparent;
                }

                .header-right-container h3 {
                    background: linear-gradient(70deg, #c51574, #97389b);
                    -webkit-background-clip: text;
                    color: transparent;
                }

            .body-container {
                padding: 20px;
            }

            .schedule-container {
                display: grid;
                grid-template-columns: repeat(7, 1fr);
                gap: 10px;
                margin-top: 20px;
            }

                .schedule-container div {
                    padding: 10px;
                    border: 1px solid #ccc;
                    text-align: center;
                    background-color: #1a1a1a; /* Darker background for schedule entries */
                    color: white;
                    overflow-y: auto; /* Enable scrolling */
                    position: relative; /* Ensure positioning context */
                    display: flex; /* Flexbox for alignment */
                    flex-direction: column; /* Column direction to keep order of elements */
                    max-height: 250px; /* Set a max-height for the calendar entries */
                }

                .schedule-container p,
                .schedule-container img,
                .schedule-container audio {
                    margin: 5px 0; /* Space out elements */
                }

                .schedule-container img {
                    max-width: 100%;
                    max-height: 150px; /* Limit the image size */
                    /* vertical-align: middle; <<<<<<<<<<<<<<<<<<commented this out. is that okay? */
                    display: contain; /* Ensure images take full width */
                }

            .current-day {
                background: linear-gradient(10deg, #f7ec9c, #ff8651);
                -webkit-background-clip: text;
                
                color: transparent;
            }

            /*>>>>>>>>>>>>>>>>>> turned this color off; but this is the thang to modify to change future colors:>>>>>>>>>>>>>>>>> .past-day { background: linear-gradient(10deg, #02ce85, #02ceab); -webkit-background-clip: text; -webkit-text-fill-color: transparent; color: transparent; } <<<<<<<<<<<<<<<<<<< */

            /*>>>>>>>>>>>>>>>>>> turned this color off; but this is the thang to modify to change future colors:>>>>>>>>>>>>>>>>> .future-day { background: linear-gradient(70deg, #c51574, #97389b); -webkit-background-clip: text; -webkit-text-fill-color: transparent; color: transparent; } <<<<<<<<<<<<<<<<<<< */

            .footer-container {
                display: flex;
                position: relative;
                margin-top: auto;
                
                padding-top: 0;
                background-color: #1f2937; /* Footer: same dark blue-gray as the bottom-left uHub carousel placeholder */
                border-top: 2px solid transparent;
                border-image: linear-gradient(90deg, #1683ff 0%, #b8f1ff 100%) 1;
            }

            #uhub-footer-launcher {
                position: absolute;
                bottom: 2px;
                left: 18px;
                z-index: 10000;
            }
            #uhub-footer-launcher .uhub-launcher-uhub {
                position: static;
                transform: none;
                width: 100px;
            }

            #BodyContainer {
                display: flex;
                flex: 1 1 0;
                min-height: 0;
                box-sizing: border-box;
            }
            #uhub-body-avatar {
                display: flex;
                flex: 1;
                align-items: center;
                justify-content: center;
                min-height: 0;
                /* 13.049 (Salem, 2026-12-14): the page is at least 1275px wide (body/header min-width), so on narrower windows
                   (or 150% display scaling) the big U was centred on the whole 1275px and looked pushed right. Never wider than
                   the window (minus this box's 28px on each side), so the U stays centred in what the visitor can see.
                   Undo: delete the max-width line below. */
                max-width: calc(100vw - 56px);
            }
            #uhub-body-avatar .uhub-body-avatar-image {
                display: block;
                height: 100%;
                max-width: 100%;
                width: auto;
                object-fit: contain;
                opacity: 0.5;
                transform: translateY(-20px);
            }

            .archive-container, .extra-content-container {
                display: flex;
                flex-direction: column;
                flex: 1;
                
            }

            .archive-container {
                
            }

            .extra-content-container {
                display: flex;
                
            padding-top: 0;
            align-items: center;
            height: 48px;
            box-sizing: border-box;
            background-color: #1f2937; /* Footer inner strip: matches footer blue-gray (was #333333) */
            color: #fff;
            margin: 0px;
            overflow: hidden;
            

            }

            .top-archive-container {
                margin-bottom: 10px;
            }

                .top-archive-container h3 {
                    background: linear-gradient(10deg, #02ce85, #02ceab);
                    -webkit-background-clip: text;
                    color: transparent;
                }

            .bottom-archive-container { /* <<<<Note:> This doesnt exist anymore, i believe it was replaced with popup, i think its safe to delete -10:20pm on 11/9/24 <<< */
                display: flex;
                flex-direction: column;
            }



            /* Scrollbar Width */
            * {
                scrollbar-width: thin;
                scrollbar-color: #535659 #282c30;
            }

                /* Scrollbar for WebKit browsers */
                *::-webkit-scrollbar {
                    width: 12px;
                    height: 12px;
                    background-color: #0d1012; /* Scrollbar width color */
                }

                *::-webkit-scrollbar-track {
                    background-color: #282c30; /* Track color */
                }

                *::-webkit-scrollbar-thumb {
                    background-color: #535659; /* Thumb color */
                    border-radius: 6px;
                }



            /* Creating a Menu Icon- contents, found below*/

            .menu-icon {
                width: 35px;
                height: 5px;
                background-color: black;
                margin: 6px 0;
                cursor: pointer;
            }

            .dropdown {
                display: none;
                position: absolute;
                background-color: #f9f9f9;
                box-shadow: 0 8px 16px rgba(0,0,0,0.2);
                z-index: 1;
                margin-top: 10px;
                list-style-type: none;
                padding: 0;
            }

                .dropdown a {
                    color: black;
                    padding: 12px 16px;
                    text-decoration: none;
                    display: block;
                }

                    .dropdown a:hover {
                        background-color: #f1f1f1;
                    }

            .show {
                display: block;
            }

            /* Creating a Menu Icon, contents, found above */

            /* this somehow hides the signup below, found below*/
            .hidden {
                display: none;
            }


            /* Creating the Popup Archive Section */
                    .popup {
                        width: 100%;
                        height: 80%;
                        min-height: 480px;
                        max-height: 60vh; /* Set a maximum height */
                        border-radius: 48px;
                        box-sizing: border-box;
                        border: 16px solid #3c3c3c; /* Dark mode border color */
                        background-color: #2c2c2c; /* Dark mode popup background */
                        overflow: hidden; /* Prevent the popup from scrolling */
                        box-shadow: 16px 16px 48px #121212; /* Dark mode box shadow */
                        position: relative;
                        display: flex;
                        flex-direction: column;
                    }

                    .tabs {
                        width: 100%;
                        max-width: 200px;
                        height: 100%;
                        display: flex;
                        flex-direction: column;
                        justify-content: space-between; /* Ensure even spacing */
                        position: relative;
                        
                    }

                    




                    .tab-container {
                    height: 100%;
                    overflow-y: auto; /* Enable vertical scrolling for tabs */
                    z-index: 101; /* Move the z-index forward */
                    direction: rtl; /* Move scrollbar to the left side */
                }

                .tab-container::-webkit-scrollbar {
                    width: 12px; /* Width of the scrollbar */
                }

                .tab-container::-webkit-scrollbar-track {
                    background: #3c3c3c; /* Dark mode scrollbar track color */
                }

                .tab-container::-webkit-scrollbar-thumb {
                    background-color: #888; /* Dark mode scrollbar thumb color */
                    border-radius: 10px; /* Rounded edges */
                    border: 3px solid #3c3c3c; /* Padding around the thumb */
                }



                .tabs label {
                    height: calc(100% / 6); /* Make each label take up 1/6th of the height */
                    display: flex;
                    
                    align-items: center; /* Center text vertically */
                }

                #tab1:checked ~ .marker {
                    transform: translateY(calc(calc(100% / 10) * 0));
                }

                #tab1:checked + label + .text-container-1 {
                    display: block;
                }

                #tab2:checked ~ .marker {
                    transform: translateY(calc(calc(100% / 10) * 1));
                }

                #tab2:checked + label + .text-container-2 {
                    display: block;
                }

                #tab3:checked ~ .marker {
                    transform: translateY(calc(calc(100% / 10) * 2));
                }

                #tab3:checked + label + .text-container-3 {
                    display: block;
                }

                #tab4:checked ~ .marker {
                    transform: translateY(calc(calc(100% / 10) * 3));
                }

                #tab4:checked + label + .text-container-4 {
                    display: block;
                }

                #tab5:checked ~ .marker {
                    transform: translateY(calc(calc(100% / 10) * 4));
                }

                #tab5:checked + label + .text-container-5 {
                    display: block;
                }

                #tab6:checked ~ .marker {
                    transform: translateY(calc(calc(100% / 10) * 5));
                }

                #tab6:checked + label + .text-container-6 {
                    display: block;
                }

                #tab7:checked ~ .marker {
                    transform: translateY(calc(calc(100% / 10) * 6));
                }

                #tab7:checked + label + .text-container-7 {
                    display: block;
                }

                #tab8:checked ~ .marker {
                    transform: translateY(calc(calc(100% / 10) * 7));
                }

                #tab8:checked + label + .text-container-8 {
                    display: block;
                }

                #tab9:checked ~ .marker {
                    transform: translateY(calc(calc(100% / 10) * 8));
                }

                #tab9:checked + label + .text-container-9 {
                    display: block;
                }

                #tab10:checked ~ .marker {
                    transform: translateY(calc(calc(100% / 10) * 9));
                }

                #tab10:checked + label + .text-container-10 {
                    display: block;
                }

                input[type="radio"] {
                    display: none;
                    width: 0;
                }

                label:hover,
                input[type="radio"]:checked + label {
                    opacity: 1;
                }


                label {
                    font-size: 24px;
                    font-weight: 700;
                    cursor: pointer;
                    color: #a1a1a1; /* Dark mode label color */
                    opacity: 0.4;
                    transition: opacity 0.4s ease-in-out;
                    display: block;
                    width: calc(100% - 48px);
                    text-align: left; /* Align text to the left */
                    z-index: 100;
                    user-select: none;
                    position: relative; /* Needed for absolute positioning of text containers */
                    direction: ltr; /* Ensure the text direction is left to right */
                }




                .text-container {
                    display: none;
                    text-align: left;
                    font-size: 24px;
                    font-weight: 700;
                    color: #d3d3d3; /* Dark mode text container color */
                    opacity: 0.8;
                    transition: opacity 0.4s ease-in-out;
                    position: absolute;
                    top: 0; /* Ensure it starts at the top */
                    left: calc(100% + 12px); /* Align next to the tabs */
                    width: calc(80% - 36px); /* Adjust the width as needed */
                    white-space: normal; /* Ensures text wraps within container */
                    word-wrap: break-word;
                    height: 100%; /* Ensure it takes the full height */
                    overflow-y: auto; /* Enable vertical scrolling within the text container */
                }


                .text-container {
                    display: none;
                    text-align: left;
                    font-size: 24px;
                    font-weight: 700;
                    color: #d3d3d3; /* Dark mode text container color */
                    opacity: 0.8;
                    transition: opacity 0.4s ease-in-out;
                    position: absolute;
                    top: 0; /* Ensure it starts at the top */
                    left: 100%; /* Ensure it is to the right of the tabs */
                    
                    width: 175%; /* Adjust the width as needed */
                    white-space: normal; /* Ensures text wraps within container */
                    word-wrap: break-word;
                    height: 100%; /* Ensure it takes the full height */
                    overflow-y: scroll; /* Enable vertical scrolling within the text container */
                    direction: ltr; /* Ensure the scrollbar is on the right side */
                }

                .text-container::-webkit-scrollbar {
                    width: 12px; /* Width of the scrollbar */
                    direction: ltr; /* Ensure scrollbar is usable */
                }

                /* Custom scrollbar styling */
                .text-container::-webkit-scrollbar-track {
                    background: #3c3c3c; /* Dark mode scrollbar track color */
                }

                .text-container::-webkit-scrollbar-thumb {
                    background-color: #888; /* Dark mode scrollbar thumb color */
                    border-radius: 10px; /* Rounded edges */
                    border: 3px solid #2c2c2c; /* Padding around the thumb */
                }





                /* The CSS content below, is for the store */

                .scene {
                    width: 150px;
                    height: 150px;
                    perspective: 900px; /* Increased perspective to create more depth */
                    
                    
                }

                .placard-container {
                    width: 100%;
                    height: 100%;
                    position: relative;
                    transform-style: preserve-3d;
                    transition: transform 1s ease;
                }
                .placard {
                    position: absolute;
                    width: 100%;
                    height: 100%;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    font-size: 20px;
                    background-color: rgba(255, 255, 255, 0.1);
                    border: 1px solid #fff;
                    backface-visibility: hidden;
                    display: flex;
                    flex-direction: column;
                }
                /* Positions for each placard */
                .placard:nth-of-type(1) { transform: rotateY(0deg) translateZ(625px); } /* Adjust this translate Z value for spacing between the placards */
                .placard:nth-of-type(2) { transform: rotateY(18deg) translateZ(625px); }
                .placard:nth-of-type(3) { transform: rotateY(36deg) translateZ(625px); }
                .placard:nth-of-type(4) { transform: rotateY(54deg) translateZ(625px); }
                .placard:nth-of-type(5) { transform: rotateY(72deg) translateZ(625px); }
                .placard:nth-of-type(6) { transform: rotateY(90deg) translateZ(625px); }
                .placard:nth-of-type(7) { transform: rotateY(108deg) translateZ(625px); }
                .placard:nth-of-type(8) { transform: rotateY(126deg) translateZ(625px); }
                .placard:nth-of-type(9) { transform: rotateY(144deg) translateZ(625px); }
                .placard:nth-of-type(10) { transform: rotateY(162deg) translateZ(625px); }
                .placard:nth-of-type(11) { transform: rotateY(180deg) translateZ(625px); }
                .placard:nth-of-type(12) { transform: rotateY(198deg) translateZ(625px); }
                .placard:nth-of-type(13) { transform: rotateY(216deg) translateZ(625px); }
                .placard:nth-of-type(14) { transform: rotateY(234deg) translateZ(625px); }
                .placard:nth-of-type(15) { transform: rotateY(252deg) translateZ(625px); }
                .placard:nth-of-type(16) { transform: rotateY(270deg) translateZ(625px); }
                .placard:nth-of-type(17) { transform: rotateY(288deg) translateZ(625px); }
                .placard:nth-of-type(18) { transform: rotateY(306deg) translateZ(625px); }
                .placard:nth-of-type(19) { transform: rotateY(324deg) translateZ(625px); }
                .placard:nth-of-type(20) { transform: rotateY(342deg) translateZ(625px); }



                /* MainStoreContainers */
                .MainStoreContainer {
                    display: flex;
                    flex-direction: column;
                    width: 100%;
                    height: 100%;
                    position: relative;
                }

                /* Top and Bottom Containers */
                .TopStoreContainer,
                .BottomStoreContainer {
                    flex: 1;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                }
                .BottomStoreContainer {
                    flex-direction: row;
                }

                /* Left and Right Bottom Containers */
                .LeftBottomStoreContainer,
                .RightBottomStoreContainer {
                    flex: 1;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    padding: 10px;
                }

                /* Right Bottom Containers for Cost */
                .RightBottomStoreContainer {
                    justify-content: flex-end;
                }

                /* Hide broken image icon until an image is uploaded */
                .TopStoreContainer img {
                    display: none;
                }
                .TopStoreContainer img[src] {
                    display: block;
                }

                /* Styles for arrows */
                .arrow {
                    position: absolute;
                    top: 50%;
                    transform: translateY(-50%);
                    font-size: 2rem;
                    color: white;
                    cursor: pointer;
                }
                .left-arrow {
                    left: 10px;
                }
                .right-arrow {
                    right: 10px;
                }


                /* This code below has to do with both the click and hold to record button and i believe the profile image too */


                /* This code changes the color of the upload mp3 button when someone uploads an mp3 through the click and hold method */


                /* Uncomment out when ready to plug in please =)

                #removeAudioBtn {
                    position: absolute;
                    top: 10px; */ /* Adjust vertical position */
                /*    right: 5px; */ /* Adjust horizontal position */
                /*    background-color: red;
                    color: white;
                    border: none;
                    cursor: pointer;
                }

                button:disabled {
                    background-color: gray;
                    cursor: not-allowed;
                }


                */




                /* Additional styles */



                /* Uncomment out when ready to plug in please =)


                .smallcontainer {
                    display: flex;
                    flex-direction: row;
                    justify-content: space-between;
                    gap: 20px;
                }

                .container {
                    flex: 1;
                    padding: 20px;
                    border: 1px solid #ccc;
                    border-radius: 5px;
                }

                #rightyrightcontainer img {
                    max-width: 100%;
                    cursor: pointer;
                }

                #centercentercentercontainer audio {
                    display: block;
                    margin-top: 20px;
                }

                */






                /* Styles for profile image upload */

                

                .profile-image-container {
                    position: absolute;
                    top: 10px;
                    left: 10px;
                    width: 200px;
                    height: 200px;
                    background-color: rgba(255, 255, 255, 0.1);
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    cursor: pointer;
                }

                .profile-image-placeholder {
                    width: 100%;
                    height: 100%;
                    background-size: cover;
                    background-position: center;
                    text-align: center;
                    line-height: 200px;
                    color: white;
                    font-size: 16px;
                } 





                /* Uncomment out when ready to plug in please =)
                .delete-button {
                    position: absolute;
                    top: 0;
                    right: 0;
                    background-color: red;
                    color: white;
                    border: none;
                    cursor: pointer;
                }


                */



                /* Uncomment out when ready to plug in please =)

                .extra-entry {
                    margin: 10px 0;
                    padding: 10px;
                    background-color: #444;
                    border-radius: 5px;
                }

                */




                /* This code here, is for, zooming in: */

                /* CSS for modal overlay */
.modal-overlay {
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-color: rgba(0, 0, 0, 0.7); /* Semi-transparent background */
    display: flex;
    justify-content: center;
    align-items: center;
    z-index: 9999; /* Ensure it is above other elements */
    visibility: hidden; /* Initially hidden */
    opacity: 0;
    transition: visibility 0s, opacity 0.3s; /* Smooth transition */
}

.modal-overlay.visible {
    visibility: visible;
    opacity: 1;
}

/* CSS for modal image */
.modal-img {
    max-width: 600px;
    max-height: 600px;
    transition: max-width 0.3s, max-height 0.3s;
}




/* this code below is for the audio media player, which, i learned, can be activated by:>>>>>>>>>> audioElement.controls = true; // Enable media player controls <<<<<<<<<< */

audio {
    --background-color: #333;
    --button-color: #ccc;
    --button-hover-color: #fff;
    --track-color: #333;
    --track-filled-color: #ccc;
    background-color: var(--background-color);
    color: var(--button-color);
}

audio::-webkit-media-controls-panel {
    background-color: var(--background-color);
}

audio::-webkit-media-controls-play-button,
audio::-webkit-media-controls-current-time-display,
audio::-webkit-media-controls-time-remaining-display,
audio::-webkit-media-controls-timeline,
audio::-webkit-media-controls-volume-slider,
audio::-webkit-media-controls-mute-button,
audio::-webkit-media-controls-fullscreen-button,
audio::-webkit-media-controls-cast-button,
audio::-webkit-media-controls-rewind-button,
audio::-webkit-media-controls-return-to-realtime-button,
audio::-webkit-media-controls-overflow-menu-button {
    color: var(--button-color);
}

audio::-webkit-media-controls-play-button:hover,
audio::-webkit-media-controls-current-time-display:hover,
audio::-webkit-media-controls-time-remaining-display:hover,
audio::-webkit-media-controls-timeline:hover,
audio::-webkit-media-controls-volume-slider:hover,
audio::-webkit-media-controls-mute-button:hover,
audio::-webkit-media-controls-fullscreen-button:hover,
audio::-webkit-media-controls-cast-button:hover,
audio::-webkit-media-controls-rewind-button:hover,
audio::-webkit-media-controls-return-to-realtime-button:hover,
audio::-webkit-media-controls-overflow-menu-button:hover {
    color: var(--button-hover-color);
}

audio::-webkit-media-controls-timeline,
audio::-webkit-media-controls-timeline-container {
    background-color: var(--track-color);
}

audio::-webkit-media-controls-timeline:-webkit-media-controls-timeline,
audio::-webkit-media-controls-timeline::-webkit-media-controls-timeline-container {
    color: var(--track-filled-color);
}

/* this section below is the CSS for the channel numbering */

/* Container for the Now Playing and Channel Section */

.NowPlayingAndChannelContainer {
    display: flex;
    flex-direction: row;
    align-items: center; /* Ensure items are centered vertically */
}

/* Now Playing Section */
#headerRightContainer002 {
    flex: 1;
    margin-right: 20px; /* Add some margin to separate from channels */
}

/* Coming Up Next Section */
#headerRightContainer004 {
    flex: 1;
    margin-right: 20px; /* Add some margin to separate from channels */
}

/* Recently Played Section */
.RecentlyPlayedContainer {
    flex: 1;
    margin-right: 20px; /* Add some margin to separate from channels */
}

/* Audio/video submission now lives in uHub MyBroadcasts. Keep legacy markup for archival compatibility,
   but do not expose or run the retired controls. */
#recordButton,
#recordButton02,
#submitMp3,
#uploadMp3Btn,
#uploadLogoBtn,
#headerLeftBottomContainer,
#videoForm {
    display: none !important;
}

/* Retired MySQL calendar/archive. New broadcast calendar and archives are rendered in uHub UnionRadio. */
#scheduleContainer,
.archive-container {
    display: none !important;
}

/* Channel Section */
#Channels {
    display: flex;
    align-items: center; /* Ensure items are centered vertically */
    font-size: 18px; /* Adjust font size as needed */
}

/* Channel Number */
#currentChannelNumber {
    margin: 0 10px; /* Add some margin to separate from arrows */
}

/* Channel Navigation Arrows */
button#prevChannel, button#nextChannel {
    background-color: #f0f0f0; /* Light background color */
    border: none;
    color: #000; /* Arrow color */
    font-size: 20px; /* Adjust font size as needed */
    cursor: pointer;
}

button#prevChannel:hover, button#nextChannel:hover {
    background-color: #e0e0e0; /* Slightly darker on hover */
}

button#prevChannel:focus, button#nextChannel:focus {
    outline: none; /* Remove focus outline */
}

/* Upvote and Downvote Buttons */
.upvote, .downvote {
    color: gray;
    cursor: pointer;
}

.upvote.clicked {
    color: orange;
}

.downvote.clicked {
    color: purple;
}



/* This code is to implement the video feature */

.header-left-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 10px;
}

#recordButton02 {
    cursor: pointer;
    max-width: 200px;
    max-height: 200px;
}

#headerRightContainer002.01 { /* Basic styling for the video container */
    width: 100%;
    height: auto;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    position: relative; /* For positioning the "X" button */
    margin-top: 20px;
    max-width: 600px;
    margin: 0 auto;
    
}




    


#videoPlayer {
    width: 100%;
    height: auto;
    margin-top: 20px;
}


#VideoTitle, #VideoDescription, #mp3Time002 {
    margin-top: 10px;
    padding: 10px;
    width: 100%;
    box-sizing: border-box;
}

#VideoDescription {
    height: 100px;
}

#uploadLogoBtn02 {
    margin-top: 10px;
}


.close-btn {
    position: absolute;
    top: 10px;
    right: 10px;
    background-color: red;
    color: white;
    border: none;
    border-radius: 50%;
    padding: 5px 10px;
    cursor: pointer;
    font-size: 20px;
}







/* do i want?:> 
button {
    margin-top: 10px;
    padding: 10px 20px;
    background-color: #007bff;
    color: white;
    border: none;
    cursor: pointer;
    font-size: 16px;
}

<<<<<<<<<<< ? */

button:hover {
    background-color: #0056b3;
}













/* Styling for control buttons */
/* 
do i want this? 
button {
    margin: 5px;
    padding: 10px 20px;
    font-size: 16px;
    cursor: pointer;
} 
    */

/* Close button styling */

/* Input field styling */


/* this section below here is to add CSS too limit Logo Size inside headerRightContainer002 (the image) */

#headerRightContainer002 img {
    max-width: 150px;
    max-height: 150px;
}

/* this section above here is to add CSS too limit Logo Size inside headerRightContainer002 (the image) */

/* preview containers styling */


  /* Add any necessary styles here */
  #previewContainer video {
            width: 100%;
            margin-bottom: 10px;
        }
        #previewContainer label {
            display: block;
            margin-top: 10px;
        }
        #previewContainer input[type="checkbox"] {
            margin-right: 10px;
        }



/* THIS CODE HERE BELOW IS FOR COLORING THE PRESENT, PAST, & FUTURE DAYS OF THE CALENDAR TO ANOTHER COLOR! */
#scheduleContainer .date-header.past-day .header-text {
    background: linear-gradient(45deg, #e6e6fa, #dda0dd); /* <Note 1 of 2 for part YYY002 < The only diff between this and the other note is the degrees; and i love that! ***Updated this from YYY to YYY002 cause apparently i created another YYY hahahaha -7:02pm on 2/5/25 */ 
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    font-weight: bold;
}

#scheduleContainer .date-header.future-day .header-text {
    background: linear-gradient(180deg, #e6e6fa, #dda0dd); /* <Note 2 of 2 for part YYY002 < The only diff between this and the other note is the degrees; and i love that! ***Updated this from YYY to YYY002 cause apparently i created another YYY hahahaha -7:02pm on 2/5/25 */
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    font-weight: bold;
}


#scheduleContainer .date-header.current-day .header-text {
    background: linear-gradient(180deg, #ffd700, #ffeb3b);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    font-weight: bold;
}

/* THIS CODE HERE ABOVE IS FOR COLORING THE PRESENT, PAST, & FUTURE DAYS OF THE CALENDAR TO ANOTHER COLOR! */


/* the code below here is for AD00002 */

.scene00002 {
            width: 150px; /* Set max width to 150px */
            height: 150px; /* Adjust height proportionally */
            perspective: 600px;
        }
        .placard-container00002 {
            width: 100%;
            height: 100%;
            position: relative;
            transform-style: preserve-3d;
            transition: transform 1s ease; /* Smooth transition */
        }
        .placard00002 {
            position: absolute;
            width: 100%;
            height: 100%;
            display: flex;
            justify-content: center;
            align-items: center;
            font-size: 20px;
            background-color: rgba(255, 255, 255, 0.1);
            border: 1px solid #fff;
            backface-visibility: hidden;
            /* Flex column for MainStoreContainers */
            display: flex;
            flex-direction: column;
        }
        /* Positions for each placard */
        .front00002  { transform: rotateY(0deg) translateZ(75px); } /* Adjust translateZ for new size */
        .right00002  { transform: rotateY(-90deg) translateZ(75px); }
        .back00002   { transform: rotateY(-180deg) translateZ(75px); }
        .left00002   { transform: rotateY(-270deg) translateZ(75px); }

        /* MainStoreContainers */
        .MainStoreContainer00002 {
            display: flex;
            flex-direction: column;
            width: 100%;
            height: 100%;
            position: relative; /* Ensure relative positioning for arrow placement */
        }

        /* Top and Bottom Containers */
        .TopStoreContainer00002,
        .BottomStoreContainer00002 {
            flex: 1;
            display: flex;
            justify-content: center;
            align-items: center;
        }
        .BottomStoreContainer00002 {
            flex-direction: row; /* Display flex row */
        }

        /* Left and Right Bottom Containers */
        .LeftBottomStoreContainer00002,
        .RightBottomStoreContainer00002 {
            flex: 1;
            display: flex;
            justify-content: center;
            align-items: center;
            padding: 10px;
        }

        /* Right Bottom Containers for Cost */
        .RightBottomStoreContainer00002 {
            justify-content: flex-end; /* Align text to the right */
        }

        /* Hide broken image icon until an image is uploaded */
        .TopStoreContainer00002 img {
            display: none;
        }
        .TopStoreContainer00002 img[src] {
            display: block;
        }

        /* Styles for arrows */
        .arrow00002 {
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            font-size: 2rem;
            color: white;
            cursor: pointer;
        }
        .left-arrow00002 {
            left: 10px;
        }
        .right-arrow00002 {
            right: 10px;
        }


/* the code above here is for AD00002 */




/* the code below here is for AD00003 */



.scene00003 {
    width: 150px; /* Set max width to 150px */
    height: 150px; /* Adjust height proportionally */
    perspective: 600px;
}
.placard-container00003 {
    width: 100%;
    height: 100%;
    position: relative;
    transform-style: preserve-3d;
    transition: transform 1s ease; /* Smooth transition */
}
.placard00003 {
    position: absolute;
    width: 100%;
    height: 100%;
    display: flex;
    justify-content: center;
    align-items: center;
    font-size: 20px;
    background-color: rgba(255, 255, 255, 0.1);
    border: 1px solid #fff;
    backface-visibility: hidden;
    /* Flex column for MainStoreContainers */
    display: flex;
    flex-direction: column;
}
/* Positions for each placard */
.front00003  { transform: rotateY(0deg) translateZ(75px); } /* Adjust translateZ for new size */
.right00003  { transform: rotateY(-90deg) translateZ(75px); }
.back00003   { transform: rotateY(-180deg) translateZ(75px); }
.left00003   { transform: rotateY(-270deg) translateZ(75px); }

/* MainStoreContainers */
.MainStoreContainer00003 {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    position: relative; /* Ensure relative positioning for arrow placement */
}

/* Top and Bottom Containers */
.TopStoreContainer00003,
.BottomStoreContainer00003 {
    flex: 1;
    display: flex;
    justify-content: center;
    align-items: center;
}
.BottomStoreContainer00003 {
    flex-direction: row; /* Display flex row */
}

/* Left and Right Bottom Containers */
.LeftBottomStoreContainer00003,
.RightBottomStoreContainer00003 {
    flex: 1;
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 10px;
}

/* Right Bottom Containers for Cost */
.RightBottomStoreContainer00003 {
    justify-content: flex-end; /* Align text to the right */
}

/* Hide broken image icon until an image is uploaded */
.TopStoreContainer00003 img {
    display: none;
}
.TopStoreContainer00003 img[src] {
    display: block;
}

/* Styles for arrows */
.arrow00003 {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    font-size: 2rem;
    color: white;
    cursor: pointer;
}
.left-arrow00003 {
    left: 10px;
}
.right-arrow00003 {
    right: 10px;
}


/* the code above here is for AD00003 */


/*the code below is for the toast */

/* Toast notification styling */
/* QUEST:>>>>>>>>>>>>>>>>>>>>>>>> NOTE: THIS CSS TOASTS IS NOT SHOWING ALL OF MY TOASTS CORRECTLY. LIKE IF MULTIPLE SHOULD BE SHOWING UP; ONLY ONE IS SHOWING UP. THEY SHOULD BE SHOWING UP STACKED ON TOP OF ONE ANOTHER. THATS THIS QUEST. I HAVE IT, RIGHT NOW, SET UP, THAT IT HIDES THE BAD ERRORS, BUT I NEED EM VISIBLE, TO KNOW WHICH ERRORS I GOTTA FIX. LIKE I THINK 05 KEEPS SHOWING UP BUT NOW DONT. MOVING FORWARD CAUSE IT DONT SHOW UP! -10:01PM on 11/30/25*/
.toast {
    position: fixed;
    right: 20px;
    padding: 10px 20px;
    background-color: #333;
    color: #fff;
    border-radius: 5px;
    z-index: 1000;
    opacity: 0.9;
}

.toast-1 {
    bottom: 20px !important;
}

.toast-2 {
    bottom: 40px !important;
}

.toast-3 {
    bottom: 60px !important;
}

.toast-4 {
    bottom: 80px !important;
}

.toast-5 {
    bottom: 100px !important;
}

.toast-6 {
    bottom: 120px !important;
}


/* the code above is for the toast */

/* the code below is for found a bug? in footer- thang */

.footer-container-for-bug-and-neighbors {
    display: flex;
    align-items: center; /* Align items vertically in the center */
    justify-content: flex-start; /* Align items to the start */
    gap: 1px; /* Control the space between items */
    
}


#descriptionboxforbug {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    bottom: 70px;
    background-color: white;
    border: 1px solid #ccc;
    padding: 10px;
    border-radius: 5px;
    box-shadow: 0 0 10px rgba(0,0,0,0.1);
}



.toast-container-for-bug-image {
    position: fixed;
    bottom: 20px;
    right: 20px;
    display: flex;
    flex-direction: column-reverse; /* Stack upwards */
    align-items: flex-end;
    gap: 10px; /* Space between toasts */
    z-index: 1000;
}

.toast-for-bug-image {
    padding: 10px 20px;
    background-color: #333;
    color: #fff;
    border-radius: 5px;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
    margin-bottom: 10px;
    opacity: 0.9;
}


/* the code above is for found a bug? in footer- thang */

/* the code below is for 3sidedplacard */

.scene0000002 {
    width: 200px;
    height: 200px;
    perspective: 1000px; /* Increased perspective to create more depth */
}
.placard-container0000002 {
    width: 100%;
    height: 100%;
    position: relative;
    transform-style: preserve-3d;
    transition: transform 1s ease;
}
.placard0000002 {
    position: absolute;
    width: 100%;
    height: 100%;
    display: flex;
    justify-content: center;
    align-items: center;
    font-size: 20px;
    background-color: rgba(255, 255, 255, 0.1);
    border: 1px solid #fff;
    backface-visibility: hidden;
    display: flex;
    flex-direction: column;
}
/* Positions for each placard */
.placard0000002:nth-of-type(1) { transform: rotateY(0deg) translateZ(300px); } /* Adjust this translate Z value for spacing between the placards */
.placard0000002:nth-of-type(2) { transform: rotateY(36deg) translateZ(300px); }
.placard0000002:nth-of-type(3) { transform: rotateY(72deg) translateZ(300px); }
.placard0000002:nth-of-type(4) { transform: rotateY(108deg) translateZ(300px); }
.placard0000002:nth-of-type(5) { transform: rotateY(144deg) translateZ(300px); }
.placard0000002:nth-of-type(6) { transform: rotateY(180deg) translateZ(300px); }
.placard0000002:nth-of-type(7) { transform: rotateY(216deg) translateZ(300px); }
.placard0000002:nth-of-type(8) { transform: rotateY(252deg) translateZ(300px); }
.placard0000002:nth-of-type(9) { transform: rotateY(288deg) translateZ(300px); }
.placard0000002:nth-of-type(10) { transform: rotateY(324deg) translateZ(300px); }

/* MainStoreContainers */
.MainStoreContainer0000002 {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    position: relative;
}

/* Top and Bottom Containers */
.TopStoreContainer0000002,
.BottomStoreContainer0000002 {
    flex: 1;
    display: flex;
    justify-content: center;
    align-items: center;
}
.BottomStoreContainer0000002 {
    flex-direction: row;
}

/* Left and Right Bottom Containers */
.LeftBottomStoreContainer0000002,
.RightBottomStoreContainer0000002 {
    flex: 1;
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 10px;
}

/* Right Bottom Containers for Cost */
.RightBottomStoreContainer0000002 {
    justify-content: flex-end;
}

/* Hide broken image icon until an image is uploaded */
.TopStoreContainer0000002 img0000002 {
    display: none;
}
.TopStoreContainer0000002 img0000002[src] {
    display: block;
}

/* Styles for arrows */
.arrow0000002 {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    font-size: 2rem;
    color: white;
    cursor: pointer;
}
.left-arrow0000002 {
    left: 10px;
}
.right-arrow0000002 {
    right: 10px;
}


/* the code above is for 3sidedplacard */

/* The code below is for the toast for security purposes */

<style>
.toast-security {
    position: fixed;
    right: 20px;
    padding: 10px 20px;
    background-color: #333;
    color: #fff;
    border-radius: 5px;
    z-index: 1000;
    opacity: 0.9;
    visibility: hidden;
    max-width: 250px;
    bottom: 30px;
    text-align: center;
    font-size: 17px;
    white-space: nowrap;
}

.toast-security.show {
    visibility: visible;
    /* Add animation: Take 0.5 seconds to fade in and out the snackbar. */
    -webkit-animation: fadein-security 0.5s, fadeout-security 0.5s 2.5s;
    animation: fadein-security 0.5s, fadeout-security 0.5s 2.5s;
}

@-webkit-keyframes fadein-security {
    from {bottom: 0; opacity: 0;}
    to {bottom: 30px; opacity: 1;}
}

@keyframes fadein-security {
    from {bottom: 0; opacity: 0;}
    to {bottom: 30px; opacity: 1;}
}

@-webkit-keyframes fadeout-security {
    from {bottom: 30px; opacity: 1;}
    to {bottom: 0; opacity: 0;}
}

@keyframes fadeout-security {
    from {bottom: 30px; opacity: 1;}
    to {bottom: 0; opacity: 0;}
}

/* The code above is for the toast for security purposes */



/* The code below is for GitHubIssue#35 Part 1 of 3 */

			/* stylesForLogoBar.css */

.CarouselContainerForLogoBar {
  width: 600px;
  height: 55px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: transparent;
  position: relative;
  border: 1px solid transparent;
}

.CarouselButtonForLogoBar {
  width: 20px;
  height: 55px;
  background: none;
  border: none;
  font-size: 18px;
  cursor: pointer;
  color: black;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1;
}

.LogoStripForLogoBar {
  display: flex;
  gap: 5px;
  flex: 1;
  justify-content: space-evenly;
  align-items: center;
  background: transparent;
  overflow: hidden;
}

.LogoForLogoBar {
  width: 50px;
  height: 50px;
  cursor: pointer;
}

.LogoForLogoBar img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

/* the code below is for modal share thang is part of github collab project 002's 3of4 */	

/* Share button */
.shareBtnForModalSharingSocials {
  background-color: #333;
  color: #fff;
  border: none;
  padding: 12px 24px;
  font-size: 16px;
  cursor: pointer;
  border-radius: 6px;
  transition: background 0.3s;
}
.shareBtnForModalSharingSocials:hover {
  background-color: #555;
}

/* Modal overlay */
.modalForModalSharingSocials {
  display: none;
  position: fixed;
  z-index: 99999; /* very high to ensure it overlays everything */
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  overflow: auto;
  background-color: rgba(0,0,0,0.8);
}

/* Modal content */
.modalContentForModalSharingSocials {
  background-color: #1e1e1e;
  margin: 5% auto;
  padding: 20px;
  border-radius: 8px;
  width: 90%;
  max-width: 600px;
  text-align: center;
  box-shadow: 0 0 15px rgba(0,0,0,0.5);
}

.modalContentForModalSharingSocials h2 {
  margin-top: 0;
  color: #fff;
  font-weight: bold;
}

/* Close button */
.closeForModalSharingSocials {
  color: #aaa;
  float: right;
  font-size: 24px;
  font-weight: bold;
  cursor: pointer;
}
.closeForModalSharingSocials:hover {
  color: #fff;
}

/* Social icons container */
.socialIconsForModalSharingSocials {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 20px;
  margin-top: 20px;
}

.socialIconsForModalSharingSocials a {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 60px;
  height: 60px;
  background: #222;
  border-radius: 8px;
  transition: transform 0.2s, background 0.3s;
}
.socialIconsForModalSharingSocials a:hover {
  transform: scale(1.1);
  background: #333;
}

.socialIconsForModalSharingSocials img {
  max-width: 32px;
  max-height: 32px;
}

/* Tooltip styling */
.tooltipForModalSharingSocials {
  visibility: hidden;
  opacity: 0;
  width: max-content;
  background-color: #000;
  color: #fff;
  text-align: center;
  padding: 4px 8px;
  border-radius: 4px;
  position: absolute;
  bottom: 70px;
  font-size: 12px;
  transition: opacity 0.3s;
  white-space: nowrap;
  pointer-events: none;
}

.socialIconsForModalSharingSocials a:hover .tooltipForModalSharingSocials {
  visibility: visible;
  opacity: 1;
}

			/* ********* Inline row to keep controls on the same line and allow shrink */
.controlsRowForModalSharingSocials {
  display: inline-flex;
  align-items: center;
  gap: 8px;          /* small space between play and share */
  white-space: nowrap;
  max-width: 100%;   /* prevent overflow */
}

/* Play stays fixed size */
.controlsRowForModalSharingSocials .playBtnForModalSharingSocials {
  flex: 0 0 auto;    /* no grow, no shrink, auto width */
  cursor: pointer;
  vertical-align: middle;
}

/* Share auto-shrinks to fit on the same line */
.controlsRowForModalSharingSocials .shareBtnForModalSharingSocials {
  flex: 1 1 auto;    /* can grow and shrink */
  min-width: 0;      /* critical: allows actual shrinking in flex */
  vertical-align: middle;
}





			/* Share button base */
.shareBtnForModalSharingSocials {
  display: inline-block;
  width: 65px;              /* fixed size so images fit nicely */
  height: 40px;
  background: url("/includesUserPictures/PotentialShareLogo008.01WITHsignature.webp") center/cover no-repeat;
  border: none;
  cursor: pointer;
  position: relative;
  overflow: hidden;
  vertical-align: middle;
}

/* Hover overlay text */
.shareBtnForModalSharingSocials::after {
  content: "Share";
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  color: white;
  font-weight: bold;
  font-size: 14px;
  opacity: 0;
  transition: opacity 0.3s;
  pointer-events: none;
}

.shareBtnForModalSharingSocials:hover::after {
  opacity: 1;
}





/* This Area Below is the CSS code for the "BetaButtonV001" section */

			
/* =========================
   BetaButtonV001 - SCOPED STYLES (all selectors within .BetaButtonV001-root)
   Uses Group 1 palette only; JS will set inline background-images for tiles/controls.
   ========================= */

.BetaButtonV001-root{
  --bb-radius: 12px;
  --bb-gap: 10px;
  --bb-font: "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --bb-overlay: rgba(0,0,0,0.45);
}

/* Scope safety */
.BetaButtonV001-root * { box-sizing: border-box; }
.BetaButtonV001-root { display:block; font-family: var(--bb-font); color:#111; background:transparent; padding:16px; }

/* Launcher button (fallback until JS applies Group 1 merged gradient) */
.BetaButtonV001-root #BetaButtonV001-mainBtn{
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 12px 18px;
  border-radius: calc(var(--bb-radius) + 2px);
  color: #ffffff;
  font-weight: 800;
  font-size: 15px;
  letter-spacing: 0.2px;
  border: none;
  cursor: pointer;
  transition: transform 150ms ease, box-shadow 150ms ease;
  background-image: linear-gradient(90deg, #9EEFD8 0%, #0B7F73 100%);
  box-shadow: 0 10px 30px rgba(0,0,0,0.24);
  text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000;
}
.BetaButtonV001-root #BetaButtonV001-mainBtn:hover{ transform: translateY(-3px); box-shadow: 0 16px 40px rgba(0,0,0,0.28); }
.BetaButtonV001-root #BetaButtonV001-mainBtn:active{ transform: translateY(-1px) scale(0.995); }
.BetaButtonV001-root #BetaButtonV001-mainBtn:focus{ outline: 3px solid rgba(11,127,115,0.22); outline-offset: 3px; }

/* Overlay / modal */
.BetaButtonV001-root #BetaButtonV001-overlay{
  position: fixed;
  inset: 0;
  background: var(--bb-overlay);
  display: none;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 20px;
}

/* Modal container */
.BetaButtonV001-root #BetaButtonV001-modal{
  width: 100%;
  max-width: 980px;
  background: #fff;
  border-radius: calc(var(--bb-radius) + 4px);
  padding: 14px;
  box-shadow: 0 28px 80px rgba(0,0,0,0.28);
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 90vh;
}

/* Header */
.BetaButtonV001-root #BetaButtonV001-modalHeader{
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  padding: 6px 12px 0 12px;
}
.BetaButtonV001-root #BetaButtonV001-modalTitle{
  font-size: 18px;
  font-weight: 800;
  color: #111;
  margin: 0;
  text-align: center;
}
.BetaButtonV001-root #BetaButtonV001-closeBtn{
  position: absolute;
  right: 8px;
  top: 6px;
  background: transparent;
  border: none;
  font-size: 18px;
  cursor: pointer;
  color: #444;
  padding: 6px 8px;
  border-radius: 8px;
}
.BetaButtonV001-root #BetaButtonV001-closeBtn:hover{ background: rgba(0,0,0,0.04); color: #000; }

/* Scrollable content area for grid */
.BetaButtonV001-root #BetaButtonV001-modalContent{
  overflow: auto;
  padding: 12px;
  max-height: calc(90vh - 140px);
}

/* 5x5 grid */
.BetaButtonV001-root #BetaButtonV001-grid{
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: var(--bb-gap);
  width: 100%;
}

/* Tile base */
.BetaButtonV001-root .BetaButtonV001-pageBtn{
  display: inline-flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1 / 1;
  width: 100%;
  min-height: 64px;
  border-radius: 10px;
  border: none;
  cursor: pointer;
  text-decoration: none;
  transition: transform 120ms ease, box-shadow 120ms ease;
  box-shadow: 0 8px 22px rgba(0,0,0,0.18);
  overflow: hidden;
  position: relative;
  background-repeat: no-repeat;
  background-size: cover;
  background-position: center;
}

/* Hover / active */
.BetaButtonV001-root .BetaButtonV001-pageBtn:hover{ transform: translateY(-6px); box-shadow: 0 18px 40px rgba(0,0,0,0.26); }
.BetaButtonV001-root .BetaButtonV001-pageBtn:active{ transform: translateY(-3px) scale(0.995); }

/* Label */
.BetaButtonV001-root .BetaButtonV001-pageBtn .label{
  color: #ffffff;
  font-weight: 900;
  font-size: 13px;
  letter-spacing: 0.6px;
  z-index: 3;
  pointer-events: none;
  text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 0 6px rgba(0,0,0,0.45);
}

/* Background overlay for image contrast */
.BetaButtonV001-root .BetaButtonV001-pageBtn .bg-overlay{
  position: absolute;
  inset: 0;
  background: rgba(0,0,0,0);
  z-index: 2;
  pointer-events: none;
  transition: background 160ms ease;
}
.BetaButtonV001-root .BetaButtonV001-pageBtn.has-image .bg-overlay{ background: rgba(0,0,0,0.28); }

/* Footer controls */
.BetaButtonV001-root #BetaButtonV001-controls{
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px 10px 12px;
}
.BetaButtonV001-root #BetaButtonV001-prevBtn,
.BetaButtonV001-root #BetaButtonV001-nextBtn{
  padding: 10px 14px;
  border-radius: 10px;
  border: none;
  cursor: pointer;
  font-weight: 800;
  font-size: 14px;
  color: #fff;
  box-shadow: 0 10px 28px rgba(0,0,0,0.22);
  transition: transform 110ms ease;
  text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000;
  background-repeat: no-repeat;
  background-size: cover;
  background-position: center;
}
.BetaButtonV001-root #BetaButtonV001-prevBtn[disabled],
.BetaButtonV001-root #BetaButtonV001-nextBtn[disabled]{ opacity: 0.5; cursor: not-allowed; transform: none; box-shadow: none; }
.BetaButtonV001-root #BetaButtonV001-pageCounter{ font-size: 13px; color: #222; font-weight: 700; text-align: center; }

/* Responsive */
@media (max-width: 880px){
  .BetaButtonV001-root #BetaButtonV001-grid{ grid-template-columns: repeat(4, 1fr); }
  .BetaButtonV001-root .BetaButtonV001-pageBtn{ min-height: 58px; }
}
@media (max-width: 520px){
  .BetaButtonV001-root #BetaButtonV001-grid{ grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .BetaButtonV001-root .BetaButtonV001-pageBtn{ min-height: 52px; font-size: 12px; }
}
@media (max-width: 360px){
  .BetaButtonV001-root #BetaButtonV001-controls{ flex-direction: column-reverse; align-items: stretch; gap: 8px; }
  .BetaButtonV001-root #BetaButtonV001-prevBtn,
  .BetaButtonV001-root #BetaButtonV001-nextBtn{ width: 100%; }
  .BetaButtonV001-root #BetaButtonV001-pageCounter{ text-align: center; }
}


/* This Area Above is the CSS code for the "BetaButtonV001" section */


			
			
        </style>
    </head>
    
    <body>
    <!-- Unlock this code to see more -->    
    <header class="header-container">
    
    <div class="containerForTopLeftSection" style="display: flex; flex-direction: column; min-height: 60px; justify-content: space-between;"> <!-- This is related to:>>> HHHHHHHHHHHHHHHHHHHEEEEEEEEEEAAAAAAADDDDDDERRRRRRRRRRRRRRR Part 1 of 11  <<< which is to let me know: "the header's size' is modified in multiple locations. this being one of em. ill try to mark down where else i see em as time flows by. -->
        <div class="header-left-top-container">

            <!-- TESTING TESTING: "AD00002 PLACARD" IS BEING PLACED BELOW HERE! IT IS DISTINGUISHED WITH 00002 INFO! -->

<!-- README 21.013 (V3.06, Salem H + K): removed the hidden AD00002 placard (.scene00002). -->

            <!-- TESTING TESTING: "AD00002 PLACARD" IS BEING PLACED ABOVE HERE! IT IS DISTINGUISHED WITH 00002 INFO! -->          



        </div> <!-- closing div for "header-left-top-container" i believe -->


        



        <div class="othertopleftbottomcontainer">
<?php /* ===== OUT OF DATE, COMMENTED OUT (README 13.054): legacy front-page UnionRadio, replaced by the uHub UnionRadio (lib/radio-engine.ts + features/unionradio/). To be DELETED before the push once the UnionRadio upgrade is concluded. mp3Form: record button, MP3 upload form, upload status =====
            <!-- Form for uploading MP3 files -->
            <form id="mp3Form" action="includes/submitMp3.php" method="post" enctype="multipart/form-data">
                
                <!-- New arrangement for mp3Details -->
                <div id="mp3Details" style="display: none; max-height: 250px;">
                    <!-- Label for the description field -->
                    <label for="mp3DetailsLabel" style="text-align: center; display: block; margin-bottom: 1px;"></label> <!-- Removed: "Schedule a Time for your Audio/Show/Episode to play, then (optional) choose a: Title, Description, & Logo" so words could fit better -6:45pm on 2/3/25 -->
                    
                    
                    <!-- Input for the title of the audio -->
                    <input type="text" id="mp3Title" name="mp3Title" placeholder="Title of Audio?" style="margin-bottom: 1px;">
                    
                    <!-- Label for the description field -->
                    <label for="OptionalDescriptionField" style="margin-bottom: 15px;"></label> <!-- Removed: "Description:" so words could fit better -6:45pm on 2/3/25 -->
                        <!-- Textarea for the optional description -->
                        <textarea id="OptionalDescriptionField" name="mp3Description" maxlength="1000" placeholder="Optional Description (max 1000 characters)" style="margin-bottom: 5px;"></textarea>
                        

                    <!-- Input for scheduling a time for the audio -->
                    <label for="mp3Time" style="text-align: center; display: block; margin-bottom: 1px; min-width: 180px;">When to Air?</label>
                        <input type="datetime-local" id="mp3Time" name="mp3Time" style="margin-bottom: 15px; max-width: 100px;">

                    <br>

                    <!-- Button to upload a logo -->
                    <div id="uploadLogoBtn" style="display: none; cursor: pointer; padding: 5px; background-color: #007BFF; color: white; text-align: center; border-radius: 5px; margin-bottom: 5px;">
                        Upload Logo
                    </div>
                        <!-- Input for selecting a logo file -->                     
                        <input type="file" id="logoInput" name="logoInput" accept="image/*" style="display: none;">
                        



                    <!-- Audio preview section -->
                    <div id="audioPreview" style="display: none; margin-bottom: 5px;">
                        <audio id="recordedAudio" controls style="max-width: 200px;"></audio>
                        <!-- Button to remove the recorded audio -->
                        <button id="removeAudioBtn">X</button>
                    </div>
                </div>

                <!-- Image that acts as a record button -->
                <div class="header-left-bottom-container" id="headerLeftBottomContainer">
                    <img loading="lazy" decoding="async" id="recordButton" class="exclude-zoom" src="/includesUserPictures/UnionRadioLogoVersion003ForUnionRadioWebsite.webp" alt="Union Radio Version 001" style="max-width: 200px; max-height: 200px; background-position: center;">
                </div>

                <!-- Section remaining below the image -->
                <!-- Button to submit the form -->
                <button type="submit" id="submitMp3" name="submit" value="Upload">Submit</button>
                <!-- Input for selecting the audio file, initially hidden -->
                <input type="file" id="fileInput" name="my_audio" style="display: none;">
                <!-- Button to trigger the upload of MP3 file -->
                <button type="button" id="uploadMp3Btn">Upload Mp3?</button>
                
            </form>

            <!-- Container to display the upload status -->
            <div id="uploadStatus">
            </div>
===== END of out-of-date legacy UnionRadio markup ===== */ ?>









			<!-- This Code BELOW is part of: "GitHub Quest#34's Part 1 of Z: (part of 'test001' of:) 'inserting the ROOT-id-code that our react will use for creating the 'MainHub' of our ReactNavBar"-->

            <div id="uhub-launcher-layout">
            <div id="emojiLineForGitHubQuest54onFrontPage"></div> <!-- Presently Completed (merged in from the old second page into this front page) as of 8/21/26 --> 
            <div id="emojiLineForGitHubQuest34onFrontPage"></div> <!-- Page007's uHub controls share this launcher grid with Pantry Finder. -->
            <div id="emojiLineForGitHubQuest34onFrontPage002"></div>
            <div id="emojiLineForGitHubQuest34onFrontPage003"></div>
            <div id="emojiLineForGitHubQuest34onFrontPage004"></div>
            <div id="emojiLineForGitHubQuest34onFrontPage005"></div>
            </div>



			<!-- This Code ABOVE is part of: "GitHub Quest#34's Part 1 of Z: (part of 'test001' of:) 'inserting the ROOT-id-code that our react will use for creating the 'MainHub' of our ReactNavBar"-->





			





			



			



			

        </div><!-- closing div for "othertopleftbottomcontainer" -->
	

    </div>  <!-- closing div for "containerForTopLeftSection" -->


            <!-- Main container for the header-left section -->
<div class="header-left-container" id="headerLeftContainer" style="position: absolute; top: 150px; left: 50%; transform: translateX(-50%);">







    <div class="containerForBannersABOVEandBELOWThe3BillboardPlacardThang" style="display: flex; flex-direction: column;">            
        <div class="innerDivAbovePlacard" style="position: absolute; top: -150px !important; left: 50%; transform: translateX(-50%);">
            <img loading="lazy" decoding="async" src="/includesUserPictures/Banner001.webp" data-original="/StoreProductsAndImagery/Banner001.png" id="BannerAtTopOfPage" alt="Banner Image" style="max-height: 190px;">
        </div>

            
            

            <!-- TESTING TESTING:> "3sidedplacard" IS BEING PLACED BELOW HERE! IT IS DISTINGUISHED WITH 0000002 INFO! -->

<!-- README 21.013 (V3.06, Salem H + K): removed the hidden three-sided store placard (.scene0000002) and its T-shirt buttons. -->


            <!-- TESTING TESTING:> "3sidedplacard" IS BEING PLACED ABOVE HERE! IT IS DISTINGUISHED WITH 0000002 INFO! -->



            <div class="innerDivBelowPlacard" style="position: absolute; top: 340px !important; left: 50%; transform: translateX(-50%);">
                <img loading="lazy" decoding="async" src="/includesUserPictures/Banner002.webp" data-original="/StoreProductsAndImagery/Banner002.png" id="BannerAtBottomOfPage" alt="Banner Image" style="max-height: 190px;">
            </div>


        </div> <!-- closing div for "containerForBannersABOVEandBELOWThe3BillboardPlacardThang" i believe -->
</div> <!-- closing div for "header-left-container" i believe -->




















            <!-- commented out signup/login form till im ready to implement it in -7:39am on 2/1/25 ***Upate:> Do i want this where banner002 presently is? underneath the 3billboard placard? -10:57am on 2/4/25 -->
            <?php /* 21.013 (V3.06): was if (empty($_SESSION["id"])), always true since there are no PHP sessions; the markup below is unchanged. */ ?>
                <!-- Container for Sign-up and Log-in forms -->
            <!--
                <div class="SignUpAndLoginContainer">
                    <small style="display: block;">
                        Welcome to <span style="background: linear-gradient(10deg, #f7ec9c, #ff8651); -webkit-background-clip: text; color: transparent;">Uminion's</span> 
                        <span style="background: linear-gradient(60deg, hsl(202deg 100% 75%), hsl(205deg 100% 64%), hsl(230deg 100% 75%), hsl(270deg 100% 72%)); -webkit-background-clip: text; color: transparent;">Union Radio</span>!
                        No Account is Necessary to Anonymously Post/Listen to Union Radio.
                    </small>

            -->
                    <!-- Sign-up form -->
            <!--
                    <form class="" action="" method="post" autocomplete="off"> 
            -->
                        <!-- Input field for username -->

            <!--
                        <input type="text" name="username" id="username" placeholder="Username"> --> <!-- i did NOT add "required value" as taught by the database teacher for this connection. is that okay? -->
                        <!-- Input field for password -->
            <!--          <input type="password" name="pwd" id="pwd" placeholder="Password"> -->
                        <!-- Input field for email -->
                <!--        <input type="email" name="email" id="email" placeholder="E-mail"> -->
                        <!-- Submit button for the sign-up form -->
            <!--          <button type="submit" name="submit1" id="submit1">Sign-up</button> --> <!-- QUEST:> find all your 'submit' buttons and check out where they each lead just in case you accidentally call some to lead the wrong places -->
            <!--       </form>
                    <small style="display: block;">
                        Signing-up allows you to be able to upvote/downvote & enter *Restricted Areas*
                    </small> 
            -->
                    <!-- Log-in form -->
                <!--
                    <form class="" action="" method="post" autocomplete="off">
            -->
                        <!-- Input field for username or email -->
                <!--
                        <input type="text" name="usernameemail" id="usernameemail" placeholder="Username or Email">
            -->
                        <!-- Input field for password -->
                <!--
                        <input type="password" name="pwd" id="pwd" placeholder="Password"> 
            -->
                        <!-- Submit button for the log-in form -->

                <!--
                        <button type="submit" name="submit2" id="submit2">Log-in</button>
                    </form>
                    <small style="display: block;">
                        Logging-in allows you to be able to Delete Uploaded Content.
                    </small>
                </div>

            -->
            <?php /* 21.013: end of the old always-shown legacy sign-up block (its if/endif on $_SESSION was removed). */ ?>















            <!-- Main container for the header-right section -->
            <div class="header-right-container" style="position: absolute; top: 0; right: 0; display: flex; flex-direction: column; justify-content: space-between; min-height: 500px;">

<?php /* ===== OUT OF DATE, COMMENTED OUT (README 13.054): legacy front-page UnionRadio, replaced by the uHub UnionRadio (lib/radio-engine.ts + features/unionradio/). To be DELETED before the push once the UnionRadio upgrade is concluded. header-right: video record/upload form, camera buttons, Now Playing / Coming Up Next / Channels / Recently Played =====


                <div id="headerRightContainerPre000" style="display: flex; flex-direction:column;">
                    <!-- Provided image to start and stop video recording -->
                    <img loading="lazy" decoding="async" id="recordButton02" class="exclude-zoom" src="/includesUserPictures/UnionRadioLogoVersion002ForUnionRadioWebsite.webp" alt="Recording Button">
                    
                    <!-- Form for uploading videos -->
                    <form id="videoForm" action="includes/videosubmit.php" method="post" enctype="multipart/form-data">
                        <!-- Hidden input for the video file (commented-out label and input) -->
                        <!-- <label for="videoFile">Upload Video:</label> -->
                        <!-- <input type="file" name="videoFile" id="videoFile" accept="video/*" style="display:none;"><br><br> -->
                        
                        <!-- Hidden input for the video title -->
                        <label for="videoTitle" style="display:none;"></label> <!-- commented out label of: "Video Title:" when trying to make room in header -->
                        <input type="text" name="videoTitle" id="videoTitle" placeholder="Coming Soon- Video, like: Title of Video?" style="display:none; position: relative; top: 5px;"><br><br>

                        
                        <!-- Hidden input for the video description -->
                        <label for="videoDescription" style="display:none;"></label> <!-- commented out label of: "Video Description:" when trying to make room in header -->
                        <textarea name="videoDescription" id="videoDescription" placeholder="Coming Soon- Video, like: Description of Video? (max 1000 characters)" maxlength="1000" style="display:none; position: relative; top: -15px;"></textarea><br><br>


                        <!-- Hidden input for the logo file -->
                        <label for="logoFile" style="display:none; position: relative; top: -45px;">Upload Logo:</label>
                        <input type="file" name="logoFile" id="logoFile" accept="image/*" style="display:none; position: relative; top: -15px;"><br><br> <!-- is that how you change to only accept images? -->

                        
                        <!-- Hidden input for scheduling the video -->
                        <label for="scheduleTime" style="display:none; position: relative; top: -35px;">When to Air?</label> <!-- commented out label of: "Schedule Time:" when trying to make room in header -->
                        <input type="datetime-local" name="scheduleTime" id="scheduleTime" style="display:none; position: relative; top: -35px;">
                        
                        <!-- Hidden submit button -->
                        <button id="submitVideo" style="display: none; position: relative;">Submit Video</button>

                        
                        <!-- Hidden delete button -->
                        <!-- <button id="deleteButton" style="display: none;">Delete</button> -->
                        
                        <!-- Hidden save button -->
                        <button id="saveButton" style="display: none;" disabled>Save? (Coming Soon)</button>
                        
                        

                        
                        <!-- Hidden inputs for secondary titles and descriptions -->
                        <input type="hidden" name="secondaryTitle1" id="secondaryTitle1">
                        <input type="hidden" name="secondaryDescription1" id="secondaryDescription1">
                        <input type="file" name="secondaryLogo1" id="secondaryLogo1" style="display:none;">
                        <input type="hidden" name="secondaryTitle2" id="secondaryTitle2">
                        <input type="hidden" name="secondaryDescription2" id="secondaryDescription2">
                        <input type="file" name="secondaryLogo2" id="secondaryLogo2" style="display:none;">
                    </form>
                    
                    <!-- Video preview -->
                    <video id="preview" width="320" height="240" controls style="display:none; position: relative; top: -140px !important; z-index: 50000;"></video>
                    
                    <!-- Hidden buttons for camera controls -->
                    <button id="switchCameraButton" style="display:none; position: relative; top: -140px !important;">Switch Camera</button>
                    <button id="pauseButton" style="display:none; position: relative; top: -140px !important;">Pause</button>

                    <!-- <button id="stopRestartButton" style="display: none;">Stop & Restart</button> -->


                    <!-- Container for the preview -->
                    <div id="previewContainer"></div> <!-- if i have this right; this is for "when previewing videos that got recorded" like "would you like to submit video 1? video 2?" stuff like so" -12:20pm on 2/4/25 -->

                </div> <!-- Main container for the headerRightContainerPre000 section -->


                <div class="collectionOfNowPlayingComingUpNextAndRecentlyPlayedSection">
            
                            <!-- Container for "Now Playing" section -->
                            <div id="headerRightContainer001">
                                <h2 style="color: linear-gradient(10deg, #f7ec9c, #ff8651);">Now Playing:</h2>
                            </div>

                            <!-- Container for entries of what scheduled MP3s are "Now Playing" (used via JavaScript) -->
                            <div id="headerRightContainer002">
                            </div>

                            <!-- Container for playing entries clicked from the calendar (used via JavaScript) -->
                            <div id="headerRightContainer002.01">
                            </div>

                            <!-- Container for "Coming Up Next" section (used via JavaScript) -->
                            <div id="headerRightContainer002.02">
                                <!-- Video will be played here -->
                                <video id="videoPlayer" controls style="width: 100%; max-width: 600px; display: none;"></video>
                            </div>

                            <!-- Container for "Now Playing" and Channels sections -->
                            <div class="NowPlayingAndChannelContainer" display="flex;" flex-direction="row;">
                                <!-- Left side container for "Coming Up Next" header and entries -->
                                <div id="headerRightContainer003">
                                    <h3 id="comingUpNextHeader" style="display: none; background: linear-gradient(45deg, #ff7f50, #ffa07a); -webkit-background-clip: text; -webkit-text-fill-color: transparent;">
                                        Coming Up Next:
                                    </h3>
                                    <div id="comingUpNextEntries"></div>
                                </div>
                                <!-- Container for Channels content (dynamically added) -->
                                <div id="Channels">
                                </div> <!-- closing div for the channels section -->                      
                            </div> <!-- closing div for the nowplayingandchannelcontainer section -->

                            <!-- Container for the next scheduled MP3s "Now Playing" (used via JavaScript) -->
                            <div id="headerRightContainer004">
                            </div>

                            <!-- Container for recently played entries -->
                            <div class="RecentlyPlayedContainer">
                                <div id="headerRightContainer005">
                                    <h3 id="recentlyPlayedHeader" style="display: none; background: linear-gradient(225deg, #ffc0cb, #ff69b4); -webkit-background-clip: text; -webkit-text-fill-color: transparent;">Recently Played:</h3>
                                    <div id="recentlyPlayedEntries"></div>
                                </div>
                                <!-- Additional container for future use -->
                                <div id="headerRightContainer006">
                                </div>
                            </div>
===== END of out-of-date legacy UnionRadio markup ===== */ ?>
					
                </div>



				

<!-- This Area Below is the HTML code for the "BetaButtonV001" section -->
<br>
<br>
<br>
<br>
<br>
<br>
<br>
<br>
<br>
  <div class="BetaButtonV001-root">
    <div class="BetaButtonV001-container">
      <button id="BetaButtonV001-mainBtn" type="button" aria-haspopup="dialog" aria-controls="BetaButtonV001-modal">
        BETA: Features in Development
      </button>

      <div id="BetaButtonV001-overlay" aria-hidden="true">
        <div id="BetaButtonV001-modal" role="dialog" aria-modal="true" aria-labelledby="BetaButtonV001-modalTitle">
          <div id="BetaButtonV001-modalHeader">
            <h2 id="BetaButtonV001-modalTitle">Beta Pages</h2>
            <button id="BetaButtonV001-closeBtn" type="button" aria-label="Close Beta Pages">✕</button>
          </div>

          <div id="BetaButtonV001-modalContent">
            <div id="BetaButtonV001-grid">
              <!-- 25 tiles -->
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-001" data-index="1" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 001</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-002" data-index="2" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 002</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-003" data-index="3" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 003</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-004" data-index="4" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 004</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-005" data-index="5" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 005</span></a>

              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-006" data-index="6" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 006</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-007" data-index="7" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 007</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-008" data-index="8" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 008</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-009" data-index="9" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 009</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-010" data-index="10" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 010</span></a>

              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-011" data-index="11" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 011</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-012" data-index="12" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 012</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-013" data-index="13" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 013</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-014" data-index="14" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 014</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-015" data-index="15" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 015</span></a>

              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-016" data-index="16" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 016</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-017" data-index="17" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 017</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-018" data-index="18" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 018</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-019" data-index="19" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 019</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-020" data-index="20" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 020</span></a>

              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-021" data-index="21" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 021</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-022" data-index="22" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 022</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-023" data-index="23" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 023</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-024" data-index="24" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 024</span></a>
              <a class="BetaButtonV001-pageBtn" id="BetaButtonV001-pageBtn-025" data-index="25" href="#" role="button"><span class="bg-overlay"></span><span class="label">Beta 025</span></a>
            </div>
          </div>

          <div id="BetaButtonV001-controls">
            <button id="BetaButtonV001-prevBtn" type="button" disabled>Previous Page</button>
            <div id="BetaButtonV001-pageCounter" aria-live="polite">Page 1 of 4</div>
            <button id="BetaButtonV001-nextBtn" type="button">Next Page</button>
          </div>
        </div>
      </div>
    </div>
  </div>


<!-- This Area Above is the HTML code for the "BetaButtonV001" section -->










            </div> <!-- Main container for the header-right-container section -->

            <!-- Main container for the header right section -->
            <div id="headerRightContainer000" style="display: flex; flex-direction: row; position: absolute; top: 15px; left: 200px;">


                <!-- Menu container with icons to toggle the dropdown -->
                <div class="menu-container">
                    <div class="menu-icon" onclick="toggleDropdown()"></div>
                    <div class="menu-icon" onclick="toggleDropdown()"></div>
                    <div class="menu-icon" onclick="toggleDropdown()"></div>
                </div>
                <!-- Dropdown menu with various links -->
                <ul class="dropdown" id="dropdownMenu">
<?php /* ===== OUT OF DATE, COMMENTED OUT (README 13.054): legacy front-page UnionRadio, replaced by the uHub UnionRadio (lib/radio-engine.ts + features/unionradio/). To be DELETED before the push once the UnionRadio upgrade is concluded. old UnionRadio menu link =====
                    <li><a href="">UnionRadio</a></li>
===== END of out-of-date legacy UnionRadio markup ===== */ ?>
                    <li><a href="UnionChatRooms.php">*ChatRooms*</a></li>
<?php /* ===== OUT OF DATE, COMMENTED OUT (README 13.056, Salem KK, the one front-page change Salem OK'd): the old PHP Logout link. Log In, Sign Up and Log Out all live in the uHub now (top right of the uHub, and Settings). includes/logout.php is KEPT until the Security quest looks at it (Quest 114). To be DELETED before the push. old Logout link =====
                    <li><a href="includes/logout.php">Logout</a></li>
===== END of the out-of-date Logout link ===== */ ?>
<?php /* ===== OUT OF DATE, COMMENTED OUT (README 13.054): legacy front-page UnionRadio, replaced by the uHub UnionRadio (lib/radio-engine.ts + features/unionradio/). To be DELETED before the push once the UnionRadio upgrade is concluded. old calendar/archive clear links =====
                    <li><a href="#" id="clearSingleEntry" onclick="enableSingleEntryDeletion()">Clear Single Calendar or Archive Entry?</a></li>
                    <li><a href="#" id="clearAllCalendar" onclick="clearAllCalendarEntries()">Clear All Calendar Entries?</a></li>
                    <li><a href="#" id="clearAllArchive" onclick="clearAllArchiveEntries()">Clear All Archive Entries?</a></li>
===== END of out-of-date legacy UnionRadio markup ===== */ ?>
                </ul>
                <?php /* 21.013 (V3.06): the legacy UnionRadio "Welcome <name>" block (PHP session login) was removed; the uHub shows who is logged in. */ ?>
            </div>

            

</header>


<!-- Main container for the body section -->
<div class="body-container" id="BodyContainer">
    <div id="uhub-body-avatar" class="uhub-root dark"></div>
    <!-- Container for the schedule section -->
    <div class="schedule-container" id="scheduleContainer">
        <!-- Calendar grid will be dynamically generated here -->
    </div>
</div>

		<!-- this modal share thang is part of github collab project 002 4of4 (found in github wiki) as of 1:27am on 10/17/25

		<!-- Static modal container -->
<div id="modalForModalSharingSocials" class="modalForModalSharingSocials">
  <div class="modalContentForModalSharingSocials">
    <span class="closeForModalSharingSocials" id="closeBtnForModalSharingSocials">&times;</span>
    <img loading="lazy" decoding="async" 
      id="ModalTitleOfShareUtoSocials001" 
      src="/includesUserPictures/ShareToSocialsBanner002.01.webp" 
      alt="Share To Socials" 
      style="max-width: 100%; height: auto; margin-bottom: 20px;"
    >
    <div class="socialIconsForModalSharingSocials" id="iconsContainerForModalSharingSocials"></div>
  </div>
</div>



		
<!-- Main container for the footer section -->
<footer class="footer-container">
    <div id="uhub-footer-launcher" class="uhub-root dark"></div>

    <div class="archive-container">
        <!-- Archive container (currently only has the top archive container) -->

        <div class="top-archive-container">
            <!-- This only has a popup at the moment -->

            <!-- Popup container -->
            <div class="popup">
                <div class="tabs">
                    <!-- Container for the tabs -->
                    <div class="tab-container">
                        


<!-- Note:> Some of these are out of order. this is because i 'coming sooned' a lot of them. and reorganized the order via removing repeats. on 5:12am on 2/1/25-->

<!-- Radio button for "Historical Archive" tab ***Update:> After being moved to the top of the list, "Historical Arhive has been renamed to "Archive""-->
<input type="radio" id="tab6" name="tab" checked="true" />
<!-- Label for "Historical Archive" tab -->
<label for="tab6" style="
    background: linear-gradient(10deg, #02ce85, #02ceab);
    -webkit-background-clip: text;
    color: transparent;">
    Archive:
</label>
<!-- Container for the content of "Historical Archive" tab -->
<div class="text-container text-container-6" id="bottomArchiveContainer006">
    <!-- "Place Data From Database in here" -->
</div>













                        <!-- Radio button and label for the "Most Upvoted" tab -->
                        <input type="radio" id="tab2" name="tab" />
                        <label for="tab2" style=
                            "background: linear-gradient(10deg, #02ce85, #02ceab);
                            -webkit-background-clip: text;
                            color: transparent;">
                            Most Upvoted:
                        </label>
                        <!-- Container for the content of the "Most Upvoted" tab -->
                        <div class="text-container text-container-2" id="bottomArchiveContainer002">
                            <!-- "Place Specific Data From Database in here" -->
                        </div>









<!-- Radio button for "Random" tab -->
<input type="radio" id="tab10" name="tab" />
<!-- Label for "Random" tab -->
<label for="tab10" style=
    "background: linear-gradient(10deg, #02ce85, #02ceab);
    -webkit-background-clip: text;
    color: transparent;">
    Random:
</label>
<!-- Container for the content of "Random" tab -->
<div class="text-container text-container-10" id="bottomArchiveContainer010">
    <!-- "Place Random Data Items From Database in here" -->
</div>








<!-- Radio button for "This (Y)'s Archive" tab -->
<input type="radio" id="tab4" name="tab" />
<!-- Label for "This (Y)'s Archive" tab -->
<label for="tab4" style=
    "background: linear-gradient(10deg, #02ce85, #02ceab);
    -webkit-background-clip: text;
    color: transparent;">
    Coming Soon:
</label>
<!-- Container for the content of "This (Y)'s Archive" tab -->
<div class="text-container text-container-4">
    Broadcasting Channels <!-- ***Quest:> Fill this in please <3-->
</div>





                        <!-- Radio button and label for the "Recently Played" tab -->
                        <input type="radio" id="tab3" name="tab" />
                        <label for="tab3" style=
                            "background: linear-gradient(10deg, #02ce85, #02ceab);
                            -webkit-background-clip: text;
                            color: transparent;">
                            Coming Soon:
                        </label>
                        <!-- Container for the content of the "Recently Played" tab -->
                        <div class="text-container text-container-3" id="bottomArchiveContainer003">
                            <!-- "Place Recent Data From Database in here" -->
                        </div>


<!-- Radio button for "Last (Y)'s Archive" tab -->
<input type="radio" id="tab5" name="tab" />
<!-- Label for "Last (Y)'s Archive" tab -->
<label for="tab5" style=
    "background: linear-gradient(10deg, #02ce85, #02ceab);
    -webkit-background-clip: text;
    color: transparent;">
    Coming Soon:
</label>
<!-- Container for the content of "Last (Y)'s Archive" tab -->
<div class="text-container text-container-5">
    Personalized Radio/Music/Ppl Feed <!-- ***Quest:> Fill this in please <3-->
</div>






                        <!-- Radio button and label for the "Archive" tab -->
                        <input type="radio" id="tab1" name="tab"  />
                        <label for="tab1" style=
                            "background: linear-gradient(10deg, #02ce85, #02ceab);
                            -webkit-background-clip: text;
                            color: transparent;">
                            Coming Soon: <!--QUEST:> Rename to "UserSub before launch please" =D! -->
                        </label>
                        <!-- Container for the content of the "Archive" tab -->
                        <div class="text-container text-container-1" id="bottomArchiveContainer">
                            <!-- Played MP3s will be listed here -->
                        </div>












<!-- Radio button for "Yday's Archive" tab -->
<input type="radio" id="tab7" name="tab" />
<!-- Label for "Yday's Archive" tab -->
<label for="tab7" style=
    "background: linear-gradient(10deg, #02ce85, #02ceab);
    -webkit-background-clip: text;
    color: transparent;">
    Coming Soon:
</label>
<!-- Container for the content of "Yday's Archive" tab -->
<div class="text-container text-container-7">
    Followers & Followings <!-- ***Quest:> Fill this in please <3-->
</div>

<!-- Radio button for "Tomorrow's Archive" tab -->
<input type="radio" id="tab8" name="tab" />
<!-- Label for "Tomorrow's Archive" tab -->
<label for="tab8" style=
    "background: linear-gradient(10deg, #02ce85, #02ceab);
    -webkit-background-clip: text;
    color: transparent;">
    Coming Soon:
</label>
<!-- Container for the content of "Tomorrow's Archive" tab -->
<div class="text-container text-container-8">
    Community Recommended Features! <!-- ***Quest:> Fill this in please <3-->
</div>


              <!-- Radio button for "Recent" tab -->
<input type="radio" id="tab9" name="tab" />
<!-- Label for "Recent" tab -->
<label for="tab9" style=
    "background: linear-gradient(10deg, #02ce85, #02ceab);
    -webkit-background-clip: text;
    color: transparent;">
    Coming Soon:
</label>
<!-- Container for the content of "Recent" tab -->
<div class="text-container text-container-9">
    Union Chat! <!-- ***Quest:> Fill this in please <3-->
</div>














<!-- Ending div for "div class tab container" -->
</div>

<!-- Marker div (likely helps the tab pick the right text container) -->
<div class="marker">
    <div id="top"></div>
    <div id="bottom"></div>
</div>

<!-- Ending div for "div tabs container" -->
</div>

<!-- Ending div for "popup" -->
</div>

<!-- Ending div for "top archive container" -->
</div>


<div class="footer-container-for-bug-and-neighbors">

    <!-- View Cart/Checkout -->
    <button id="ViewCartButton" onclick="window.open('https://uminion.com/cart/', '_blank');"
    style="display: flex; align-items: center; justify-content: center; min-height: 45px; min-width: 165px; padding: 0.5em; box-sizing: border-box; background: linear-gradient(135deg, #da4453, #89216b) !important; color: #fff !important; border-radius: 5px; transform: scale(0.7);">
    &#128722 View Cart/Checkout
</button>


    <a href="https://WeBuildWebsitesAndApps.com" class="footer-link-for-bug-and-neighbors" style="color: gray; transform: scale(0.7); text-decoration: none;" 
        onmouseover="this.style.color='#45a049';" onmouseout="this.style.color='gray';">
        Website Built By: "<span style="text-decoration: underline;">WeBuildWebsitesAndApps.com</span>"
    </a>

    <a href="#" class="footer-link-for-bug-and-neighbors footer-link" style="color: gray; text-decoration: none; transform: scale(0.7);">
        Terms of Service & Privacy Policy
    </a>

    <img loading="lazy" decoding="async" id="bugReportImage" src="/includesUserPictures/ReportABugImage001.webp" alt="Report a Bug" class="footer-image-for-bug exclude-zoom" style="width: 50px; height: 50px; cursor: pointer;">
</div>

<!-- Toast Container for Bug Image -->
<div id="toastcontainerforbugimage" class="toast-container-for-bug-image"></div>

<!--Implementing GitHubIssue#35 Part 2 of 3 -->

  <div class="CarouselContainerForLogoBar">
    <button class="CarouselButtonForLogoBar" onclick="scrollLeftForLogoBar()">◀</button>
    <div class="LogoStripForLogoBar" id="LogoStripForLogoBar"></div>
    <button class="CarouselButtonForLogoBar" onclick="scrollRightForLogoBar()">▶</button>
  </div>

		
<!-- Ending div for "Archive Container" -->
</div>

<!-- note to self. if i add stuff IN THIS LINE it MIGHT create a banner like opportunity, but can, also, mess with archive and store section too.) -->




            <div class="extra-content-container"> <!-- This is where i'm putting up my 'store' (20billboard thang) -->

                <!-- Quest:> Create a reality where every now and then someone can click, ANOTHER ARROW, that shows you "DIFF STORES" and "Above this billboard" announces "what type of store this is", so that way, there's arrows next to that, that will advertise diff products. you know? =) -10:21pm on 11/9/24 -->


<!-- README 21.013 (V3.06, Salem H + K): removed the hidden 20-billboard store (.scene, placard001-020, with its data-sku buttons). Stores live in the uHub (mountain buttons, UnionSAM#20). -->
                </div>  <!-- ending /div for "extra-content-container" -->
                    
            </footer>







<!--

Table of Contents for PLACARDS: (use this, to understsand what's connected to what.) (((((Note; you might wanna look in:>>> "// ********NotDOMed**************Part 36 <<< &&& >>> <<< -7:05am on 12/16/25)


    
    
    UStoreButton004.X = Ukranian Related Wares and Products
    UStoreButton005.X = Uminion Union related wares and products
    
    UStoreButton004.001 = UkraineLogo001
    UStoreButton005.001 = Uminion BYO Tapestry (25 Posters)
    (the entry found (in XXX) here:> 001 002 003 after (UStoreButton005.XXX) i believe, is +1 per entry i make/find =). so CTRL+F the last number, to find the last entry in or so; for there shouldnt be any extras or so <3 -12:17am on 2/3/25)
    
    UStoreButton000.000A = $69.95 Poster
    UStoreButton000.000AA = $84.95 Poster
    UStoreButton000.000AAA = $99.95 Poster
    UStoreButton000.000AAAA = $124.95 Poster
    UStoreButton000.000AAAAA = $1,499.95 BYO Tapestry (25 Posters)
    UStoreButton000.000AAAAAA = $1,999.95 BYO Tapestry (All the Posters) (adjust price please accordingly)

    UStoreButton000.000B.01 = Donation to Uminion
    UStoreButton000.000B.02 = Weekly Subscription to Uminion News
    UStoreButton000.000B.03 = Monthly Subscription to Uminion News
    
    UStoreButton000.000C.01.A.B.C.D = Tshirt (Random) A = Size, B = Quantity, C = T-shirt Color, D = Logo Color (not sure how to plug in A B C D yet as of 12:28am on 2/3/25)
    UStoreButton000.000C.02.A.B.C.D = Tshirt (Custom) A = Size, B = Quantity, C = T-shirt Color, D = Logo Color (not sure how to plug in A B C D yet as of 12:28am on 2/3/25)
    UStoreButton000.000C.03.A.B.C.D = Tshirt (Bulk) A = Size, B = Quantity, C = T-shirt Color, D = Logo Color (not sure how to plug in A B C D yet as of 12:28am on 2/3/25)

    UStoreButton000.000D.01 = Union Card
    UStoreButton000.000D.02 = Union Card & Bracelet Combo
    UStoreButton000.000D.02.01 = Orange Bracelet
    UStoreButton000.000D.02.02 = Black Bracelet
    UStoreButton000.000D.02.03 = Orange Bracelet With Black Secondary Color/Font
    UStoreButton000.000D.02.04 = Black Bracelet With Orange Secondary Color/Font
    UStoreButton000.000D.02.05 = Gold Bracelet
    UStoreButton000.000D.02.06 = Gold Bracelet with Black Secondary Color/Font
    UStoreButton000.000D.02.07 = Custom/Special Bracelet


    (Note to self/cheat sheet:
    
    UStoreButton005.000.X = Posters/Products Related to: Sister Union #00 Specifically.
                    UStoreButton005.000.01 = 2024 Sister Union #00 Classic (iArt06,505.20)
                    UStoreButton005.000.02 = 2025 Sister Union #00 Classic (iArt06,505.20.01)
    UStoreButton005.013.X = Posters/Products Related to: Sister Union #01 Specifically.
                    UStoreButton005.013.01 = 2024 Sister Union #01 Classic (iArt06,505.02)
                    UStoreButton005.013.02 = 2025 Sister Union #01 Classic (iArt06,505.01)
    UStoreButton005.014.X = Posters/Products Related to: Sister Union #02 Specifically.
                    UStoreButton005.014.01 = 2024 Sister Union #02 Classic (iArt06,505.03)
                    UStoreButton005.014.02 = 2025 Sister Union #02 Classic (iArt06,505.03.01)
                    UStoreButton005.014.03 = 2025 Sister Union #02 Classic (iArt06,505.03.02)
                    UStoreButton005.014.04 = 2025 Sister Union #02 Classic (iArt06,505.03.03)
    UStoreButton005.015.X = Posters/Products Related to: Sister Union #03 Specifically.
                    UStoreButton005.015.01 = 2024 Sister Union #03 Classic (iArt06,505.04)
                    UStoreButton005.015.02 = 2025 Sister Union #03 Classic (iArt06,505.04.01)
                    UStoreButton005.015.03 = 2025 Sister Union #03 Classic (iArt06,505.04.02)
    UStoreButton005.016.X = Posters/Products Related to: Sister Union #04 Specifically.
                    UStoreButton005.016.01 = 2024 Sister Union #04 Classic (iArt06,505.05)
                    UStoreButton005.016.02 = 2025 Sister Union #04 Classic (iArt06,505.05.01)
    UStoreButton005.017.X = Posters/Products Related to: Sister Union #05 Specifically.
                    UStoreButton005.017.01 = 2024 Sister Union #05 Classic (iArt06,505.06)
                    UStoreButton005.017.02 = 2025 Sister Union #05 Classic (iArt06,505.06.01)
    UStoreButton005.018.X = Posters/Products Related to: Sister Union #06 Specifically.
                    UStoreButton005.018.01 = 2024 Sister Union #06 Classic (iArt06,505.07)
                    UStoreButton005.018.02 = 2025 Sister Union #06 Classic (iArt06,505.07.01)
                    UStoreButton005.018.03 = 2025 Sister Union #06 Classic (iArt06,505.07.02)
    UStoreButton005.019.X = Posters/Products Related to: Sister Union #07 Specifically.
                    UStoreButton005.019.01 = 2024 Sister Union #07 Classic (iArt06,505.09)
                    UStoreButton005.019.02 = 2025 Sister Union #07 Classic (iArt06,505.09.04)
                    UStoreButton005.019.03 = 2025 Sister Union #07 Classic (iArt06,505.09.01)
                    UStoreButton005.019.04 = 2025 Sister Union #07 Classic (iArt06,505.09.02)
                    UStoreButton005.019.05 = 2025 Sister Union #07 Classic (iArt06,505.09.03)
    UStoreButton005.020.X = Posters/Products Related to: Sister Union #08 Specifically.
                    UStoreButton005.020.01 = 2024 Sister Union #08 Classic (iArt06,505.08)
                    UStoreButton005.020.02 = 2025 Sister Union #08 Classic (iArt06,505.08.01)
                    UStoreButton005.020.03 = 2025 Sister Union #08 Classic (iArt06,505.08.02)
    UStoreButton005.021.X = Posters/Products Related to: Sister Union #09 Specifically.
                    UStoreButton005.021.01 = 2024 Sister Union #09 Classic (iArt06,505.10)
    UStoreButton005.022.X = Posters/Products Related to: Sister Union #10 Specifically.
                    UStoreButton005.022.01 = 2024 Sister Union #10 Classic (iArt06,505.11)
    UStoreButton005.023.X = Posters/Products Related to: Sister Union #11 Specifically.
                    UStoreButton005.023.01 = 2024 Sister Union #11 Classic (iArt06,505.12)
    UStoreButton005.024.X = Posters/Products Related to: Sister Union #12 Specifically.
                    UStoreButton005.024.01 = 2024 Sister Union #12 Classic (iArt06,505.13)
    UStoreButton005.025.X = Posters/Products Related to: Sister Union #13 Specifically.
                    UStoreButton005.025.01 = 2024 Sister Union #13 Classic (iArt06,505.14)
                    UStoreButton005.025.02 = 2025 Sister Union #13 Classic (iArt06,505.14.01)
    UStoreButton005.026.X = Posters/Products Related to: Sister Union #14 Specifically.
                    UStoreButton005.026.01 = 2024 Sister Union #14 (14.01) Classic (iArt06,505.15)
                    UStoreButton005.026.02 = 2025 Sister Union #14 Classic (iArt06,505.15.02)
                    UStoreButton005.026.03 = 2024 Sister Union #14.02 Propaganda (iArt06,505.15.00.01)
                    UStoreButton005.026.04 = 2024 Sister Union #14.03 Tips Tricks and Stories (iArt06,505.15.00.02)
    UStoreButton005.027.X = Posters/Products Related to: Sister Union #15 Specifically.
                    UStoreButton005.027.01 = 2024 Sister Union #15 Classic (iArt06,505.16) (Union Radio Logo- Audio)
                    UStoreButton005.027.02 = 2024 Sister Union #15.01 Classic (iArt06,505.22) (Union Radio Logo- Video (/Union Video/Union TV)/Uminion TV Network)
    UStoreButton005.028.X = Posters/Products Related to: Sister Union #16 Specifically.
                    UStoreButton005.028.01 = 2024 Sister Union #16 Classic (iArt06,505.17)
    UStoreButton005.029.X = Posters/Products Related to: Sister Union #17 Specifically.
                    UStoreButton005.029.01 = 2024 Sister Union #17 Classic (iArt06,505.18)
                    UStoreButton005.029.02 = 2024 Sister Union #17.01 Union Archive Classic (iArt06,505.18.00.01)
                    UStoreButton005.029.03 = 2024 Sister Union #17.02 Union Education Classic (iArt06,505.18.00.02)
    UStoreButton005.030.X = Posters/Products Related to: Sister Union #18 Specifically.
                    UStoreButton005.030.01 = 2024 Sister Union #18 Classic (iArt06,505.19)
    UStoreButton005.031.X = Posters/Products Related to: Sister Union #19 Specifically.
                    UStoreButton005.031.01 = 2024 Sister Union #19 Classic (iArt06,505.21)

    UStoreButton005.032.X = Posters/Products Related to: Sister Union #20 Specifically.
    UStoreButton005.033.X = Posters/Products Related to: Sister Union #21 Specifically.
    UStoreButton005.034.X = Posters/Products Related to: Sister Union #22 Specifically.
    UStoreButton005.035.X = Posters/Products Related to: Sister Union #23 Specifically.
    UStoreButton005.036.X = Posters/Products Related to: Sister Union #24 Specifically.
    

    
    )


    (Note to self: There is no "UStoreButton001.X to UStoreButton003.X because its original names was 'StoreButton001.X' but that was related to my WYS website/store products. and so i wanted to keep some general trend where my mind will know what products im talking about/looking at when i look at them; while at the same time, the "U" in front of: UStoreButton001.X will help me know its Uminion/Union Related =) -12:34am on 2/3/25)










***Note to self; create something similar to this:>>> via bringing in 001 and 003 from WYS place =) -12:45am on 2/3/25
    ***Update:> ****************Note to self of:>>>>>>>> "ImHereToAddStuffToMyStore Part 002 of 003" <<<<<<<<<< check out this commented out stuff here ^^^. it shares with you the different products and how to sell them. is it a wys product? a storytellingsalem product? an other? this list ^^^ is how to create it. next entry, ill show you how to plug em in:! -12:07am on 1/9/25


-->






<script>

// README 21.013 (V3.06, Salem H + K): removed the commented-out legacy UnionRadio audio/video block (out of date since 13.054; the uHub UnionRadio replaced it). Undo: git show of the commit before 21.013.






// ********NotDOMed**************Part 33





//This is for creating a "zoom" feature, via clicking on an image.
// Create the modal and overlay elements
const modalOverlay = document.createElement('div'); // Create a new div element for the modal overlay
modalOverlay.className = 'modal-overlay'; // Set the class name for the modal overlay
const modalImg = document.createElement('img'); // Create a new img element for the modal image
modalImg.className = 'modal-img'; // Set the class name for the modal image
modalOverlay.appendChild(modalImg); // Append the modal image to the modal overlay
document.body.appendChild(modalOverlay); // Append the modal overlay to the document body






















// ********NotDOMed**************Part 34


// Quest 50: click-to-original. The on-screen picture shows at once, then the original replaces it.
// Order tried: picture store (/data/originals/, from catalog.json) -> data-original (old location) -> the picture itself.
let uminionPictureCatalog = null;
function loadUminionPictureCatalog() {
    if (!uminionPictureCatalog) {
        uminionPictureCatalog = fetch('/data/originals/catalog.json', { cache: 'no-cache' })
            .then(function (response) { return response.ok ? response.json() : {}; })
            .catch(function () { return {}; });
    }
    return uminionPictureCatalog;
}
function showOriginalPicture(img) {
    const shown = img.currentSrc || img.src;
    const shownPath = new URL(shown, location.href).pathname;
    const candidates = [];
    modalImg.onerror = null;
    modalImg.src = shown;
    loadUminionPictureCatalog().then(function (catalog) {
        const entry = catalog[shownPath];
        if (entry && entry.original) candidates.push(entry.original);
        if (img.dataset.original) candidates.push(img.dataset.original);
        const tryNext = function () {
            const next = candidates.shift();
            if (!next || !modalOverlay.classList.contains('visible')) { modalImg.onerror = null; return; }
            const loader = new Image();
            loader.onload = function () { if (modalOverlay.classList.contains('visible')) modalImg.src = next; };
            loader.onerror = tryNext;
            loader.src = next;
        };
        tryNext();
    });
}

// Function to handle image click and zoom for all images
function handleImageClickAndZoom() {
    document.addEventListener('click', function(event) { // Add a click event listener to the document
        if (event.target.tagName === 'IMG' && !event.target.classList.contains('exclude-zoom') && !modalOverlay.classList.contains('visible')) {
            // Check if the clicked element is an image, doesn't have the 'exclude-zoom' class, and the modal is not already visible
            const img = event.target; // Get the clicked image
            // Quest 44 + 50: pages show small web versions (/includesUserPictures/*.webp); clicking opens the TRUE original.
            // Originals live in the uHub data volume (/data/originals/..., listed in /data/originals/catalog.json).
            // Until that store is filled on a server, the old location in data-original is used instead.
            showOriginalPicture(img);
            modalImg.dataset.zoomLevel = 1; // Initialize the zoom level for the modal image

            modalImg.style.maxWidth = '600px'; // Set the maximum width of the modal image
            modalImg.style.maxHeight = '600px'; // Set the maximum height of the modal image
            modalOverlay.classList.add('visible'); // Add the 'visible' class to the modal overlay to display it
            console.log("Image clicked for zoom:", img.src); // Log the source of the clicked image
        } else if (modalOverlay.classList.contains('visible')) {
            // Hide the modal if any area, including the modal image, is clicked
            modalOverlay.classList.remove('visible'); // Remove the 'visible' class from the modal overlay to hide it
            console.log("Modal closed"); // Log that the modal has been closed
        }
    });
}


// ********NotDOMed**************Part 35

// Initialize the zoom functionality
handleImageClickAndZoom(); // Call the function to handle image click and zoom







// README 21.013 (V3.06, Salem H + K): removed Part 36 (rotation of the 20 hidden billboard-store placards, removed).
// README 21.013 (V3.06, Salem H + K): removed Part 37 (rotation of the hidden AD00002 placard, removed).
// ********NotDOMed**************Part 38








//this content in here was for ad00003; which has been temporarily removed. -8:21am on 2/1/25 through mergethisversion035.01+













// ********NotDOMed**************Part 39




//This Script below is for terms of service/terms of use thang:

    
    let isTooltipVisible = false;

function showTooltip(elem, text) {
  if (isTooltipVisible) return;

  let tooltip = document.createElement('span');
  tooltip.innerText = text;
  tooltip.className = 'tooltip';
  tooltip.style.position = 'absolute';
  tooltip.style.top = '40px';
  tooltip.style.left = '0';  // Adjust based on your needs
  tooltip.style.maxWidth = '750px';  // Set max width
  tooltip.style.background = '#f0f0f0';
  tooltip.style.color = '#333';
  tooltip.style.border = '1px solid #ccc';
  tooltip.style.borderRadius = '4px';
  tooltip.style.padding = '10px';
  tooltip.style.boxShadow = '0 2px 4px rgba(0, 0, 0, 0.1)';
  tooltip.style.zIndex = '1000000';

  elem.appendChild(tooltip);
  isTooltipVisible = true;

  // Hide tooltip when clicking outside
  document.addEventListener('click', (event) => {
    if (!elem.contains(event.target)) {
      hideTooltip(elem);
    }
  });
}

function hideTooltip(elem) {
  let tooltip = elem.querySelector('.tooltip');
  if (tooltip) {
    tooltip.style.opacity = '0';
    tooltip.style.visibility = 'hidden';
    setTimeout(() => {
      if (tooltip) {
        elem.removeChild(tooltip);
        isTooltipVisible = false;
      }
    }, 200);
  }
}

// Toggle tooltip on click
document.querySelector('.footer-link').addEventListener('click', (event) => {
  event.preventDefault();  // Prevent the default action
  event.stopPropagation();
  let elem = event.currentTarget;
  if (isTooltipVisible) {
    hideTooltip(elem);
  } else {
    showTooltip(elem, "By interacting with this site (via sharing an audio/video recording and/or interacting with:> 'The Calendar/Archive/Stores full of entries:') <:-you agree to our: 'Terms of Service/Terms of Use' & confirm you've reviewed our 'Privacy Statement.'\n\nTerms of Service/Terms of Use -&- Privacy Statement for:\n\n\"Uminion.com\"\n\nUminion is a \"Roar & Rally\" Union.\nA Union of people, that, every 24th of the month; from 9am to 9pm; \nrally outside of local City Halls & State Houses; and ROAR for a higher tied to inflation minimum wage.\n\nThis website, is to help fruition this union's goal into reality.\n\nAll shared content that gets added to this site's calendar and the archive: 'becomes part of Uminions copyrighted (& commercial use) property' to help clean up the site (via deleting any content not helping us reach our goals) & to help self-finance a movement that helps raise a tied to inflation minimum wage.\n\nThis website will be runned by the Uminion Union's General Union Secretary (G.U.S. (Presently, the G.U.S., is the creator of the Uminion Union: \"StorytellingSalem\")).\n\nProfits made from products sold from Uminion.com's stores; will be split into three parts:> 33% goes to the Uminion Treasury's Cash at Hand (To help pay for any immediate bills & people; taken care of by the G.U.S.). 33% goes to either the Person/Sister Union selling such a product/ or The Union Treasury/Uminion Treasury (for example: If someone buys a Sister Union #01 Poster. This 33% would go to Sister Union #01. But if that person buys a Tapestry involving all the sister unions and then some. Then such 33% goes to the general Union Treasury). & the remaining 34%, goes to the: Union Treasury/Uminion Treasury. At the beginning of each month, 33% of the collective Union Treasury (and 33% of each respective sister union's treasury), gets moved to the Uminion Treasury's Cash at Hand to make sure we're not behind on any bills/payments- managed by the G.U.S.\n\nWhen it comes to certain products being sold: ***A.) All Posters sold through the Union, unless product runs out, are: 'Sticker Posters.' Posters that can be used as Posters, or large Stickers (Sticker-Posters).\n ***B.) Unless a custom special is going on, Bracelets are made out of silicone.\n Unless a special event is going on, the general rule of thumb for bracelets are: \n***1.) If one buys a regular bracelet. The Main Color is Orange. \n***2.) if one buys a regular bracelet, along, with a Union Membership Card; then the main color is Black (with, when supplies last: orange secondary color). \n***3.) When someone signs up for Uminion News Weekly Subscription, after 10 consistent weeks, they can sign up to receive their free gold (colored) bracelet'. \n***4.) When someone signs up for Uminion News Monthly Subscription, after 10 consistent months, they can sign up to receive their free gold (colored with black secondary colored) bracelet'. \n ***C.) BYO (& BYOCT) Tapestry stands for 'Build Your Own (Custom) Tapestry.' Meaning, pending on the option, we either send you a set amount of posters, that, when put together- create a large tapestry. &/or if you wish to custom put them in any order you want, the BYOCT option- allows you to get all of the posters; to customize your sized tapestry(/ies) however way you wish.\n ***D.) The Support for the Ukraine initiative (raising money for ammo & selling ukranian posters to fund the war effort) through Uminion is fully runned by the G.U.S (StorytellingSalem) and all questions should be directed to him. \n ***E.) Participating in the montly/weekly subscription for Union News means you are helping support Uminion.com with a weekly and/or monthly contribution. Union News will be the main benefactor of this contribution, to help keep Uminion Radio/Union Radio/Union News/Uminion News alive. \n ***F.) The general rule of thumb, for T-Shirt sizes we are working with, are as followed: \n S= 28inches Body Length 18inches Body Width (laid flat) \n M= 29 1/4inches Body Length 20inches Body Width (laid flat) \n L= 30 1/4inches Body Length 22inches Body Width (laid flat) \n XL= 31 1/4inches Body Length 24inches Body Width (laid flat) \n 2XL= 32 1/2inches Body Length 26inches Body Width (laid flat) \n 3XL= 33 1/2inches Body Length 28inches Body Width (laid flat) \n ***G.) When one purchases a 'Union Card;' one will receive two cards. They will both be signed by the G.U.S. The first card is for the receiver to sign and keep. The second card is to sign and send back to the G.U.S., so they can add it to the official record; along with everyone else's signed cards. This is how we know: who are official members. \n ***H.) All Donations made to the Uminion Union go directly into the Union Treasury. \n\nSister Union Treasury is accessable via the 100hr debate, once, 100 members from that Sister Union, participate in the monthly \"Union Roar & Rally Event\". (Example: if:> \"Sister Union #02 had 200 members come out for the Roar & Rally.\" <:then:> \"Those 200 members can discuss and vote on- how this Sister Union's Treasury gets invested/spent/used up -during their 100hr debate.\" )\n\nUnion Treasury is accessable via the 100hr debate, once, more than half of the Sister Unions each have 100 members from each of those Sister Unions, participate in the monthly \"Union Roar & Rally Event\". (Example: if 5 of 9 Sister Unions, each have, 100 members, from each of those Sister Unions, participate in the monthly event. Then those people have access to vote and decide on how to use up the Union Treasury money.)\n\nThis website is presently in its BETA Stage. So many features are still on their way; and any help finding bugs (or ideas for features) would be greatly appreciated.\n\nFor that: 'Any shared audios/videos/content (which are, what gets shared after any of the 'Submit Buttons' have been clicked:) are presently un-deletable.'\nBecause of this, it is recommended, that anything be shared, be shared: anonymously.\n(As in, this site recommends NOT sharing your name [nor other personal details].\n\n{*Because of these Terms of Use and Privacy Statement, this site, through the G.U.S., does reserve the right to update (& upgrade) our Terms of Use/Terms of Service- and Privacy Policy- as time goes by, aswell as delete [anything else found in Uminion.com'] any submitted entries, that may include someone else's name and/or personal details and/or anything of the like that hinders the goals of this Union's Mission, Site, & future evolving goals.\n& for that, any and all Content submitted, transfer all Copyrights & Commercial Use Rights of such content to only this Site, to be able to delete/hide/modify and/or use/sell/distribute (anyway that the G.U.S sees fit) to keep The Uminion Union & Site financed, live, & running- for multi-generations.*}\n\nBut this site, does not intend to delete, regardless of the details of the content shared.)\n\n ('Terms of Service & Privacy Policy' as of: 2/1/25+)");
  }
});


//This script above is for terms of service/terms of use thang:



























// README 21.013 (V3.06, Salem H + K): removed the commented-out legacy UnionRadio Parts 40-43 (out of date since 13.054).


// ********NotDOMed**************Part 44 Adding the bug report image and button thang in the footer =) -5:25pm on 1/31/25

function showToastForBugImage(message) {
    const toast = document.createElement('div');
    toast.className = 'toast-for-bug-image';
    toast.textContent = message;
    
    const toastContainer = document.getElementById('toastcontainerforbugimage');
    toastContainer.appendChild(toast);

    // Remove the toast after 10 seconds
    setTimeout(() => {
        toast.remove();
    }, 10000);
}

document.getElementById('bugReportImage').addEventListener('click', function() {
    showToastForBugImage('Found a Bug? Let StorytellingSalem know -in the Union Chats!');
});



// README 21.013 (V3.06, Salem H + K): removed Parts 45-48: the hidden three-sided header placard, its T-shirt dropdowns and the old cart script (it posted to /wp-json/custom/v1/add-to-cart, which no longer exists). Buying now goes through the uHub cart panel (WooCommerce checkout).
// README 21.013 (V3.06, Salem H + K): removed the commented-out legacy UnionRadio Parts 49-50 (out of date since 13.054).
	
	
// README 21.013 (V3.06, Salem H + K): removed Parts 51-52 (dates on the hidden AD00001/AD00002 placards, which were removed).
// ********NotDOMed**************Part 53 This code below, is the code for: 


// code in here is for GitHubIssue#35 part 3 of 3

	// scriptForLogoBar.js
const LogosForLogoBar = [
  { name: "Facebook", url: "https://www.facebook.com/share/g/16rAWr8eDn/", img: "https://upload.wikimedia.org/wikipedia/commons/5/51/Facebook_f_logo_%282019%29.svg" },
  { name: "YouTube", url: "https://www.youtube.com/@UminionUnion", img: "https://upload.wikimedia.org/wikipedia/commons/b/b8/YouTube_Logo_2017.svg" },

  // Bluesky (working source)
  { name: "Bluesky", url: "https://bsky.app/profile/uminion.bsky.social", img: "https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/bluesky.svg" },

  { name: "Instagram", url: "https://www.instagram.com/theuminionunion?igsh=ajdjeGUycHRmczVs&ut-m_source=qr", img: "https://upload.wikimedia.org/wikipedia/commons/e/e7/Instagram_logo_2016.svg" },
  { name: "Twitch", url: "https://www.twitch.tv/theuminionunion", img: "https://upload.wikimedia.org/wikipedia/commons/2/26/Twitch_logo.svg" },
  { name: "Discord", url: "https://discord.com/channels/1357919291428573204/1357919292280144075", img: "https://1000logos.net/wp-content/uploads/2021/04/Discord-logo.png" },
  { name: "Threads", url: "https://www.threads.com/@theuminionunion", img: "https://1000logos.net/wp-content/uploads/2023/07/Threads-Logo.png" },

  // Mastodon (working source)
  { name: "Mastodon", url: "https://mastodon.social/@uminion", img: "https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/mastodon.svg" },

  { name: "Patreon", url: "https://www.patreon.com/uminion", img: "https://upload.wikimedia.org/wikipedia/commons/9/94/Patreon_logo.svg" },
  { name: "Telegram", url: "https://t.me/TheUminionUnion", img: "https://upload.wikimedia.org/wikipedia/commons/8/82/Telegram_logo.svg" },

  // Snapchat (working source)
  { name: "Snapchat", url: "https://snapchat.com/t/Qjp6doq5", img: "https://1000logos.net/wp-content/uploads/2017/08/Snapchat-logo.png" },

  { name: "Tumblr", url: "https://www.tumblr.com/blog/theuminionunion", img: "https://1000logos.net/wp-content/uploads/2017/06/Tumblr-logo.png" },
  { name: "Pinterest", url: "https://www.pinterest.com/theuminionunion/", img: "https://upload.wikimedia.org/wikipedia/commons/0/08/Pinterest-logo.png" },

  // TikTok (working source)
  { name: "TikTok", url: "https://www.tiktok.com/@theuminionunion?_t=ZT-8zoud0oiVCf&_r=1", img: "https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/tiktok.svg" },

  // Twitter/X (working source)
  { name: "Twitter/X", url: "https://x.com/theuminionunion", img: "https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/x.svg" }
];

let CurrentIndexForLogoBar = 0;

function renderLogosForLogoBar() {
  const strip = document.getElementById("LogoStripForLogoBar");
  strip.innerHTML = "";

  // Randomize order
  const shuffledForLogoBar = [...LogosForLogoBar].sort(() => 0.5 - Math.random());
  const visibleForLogoBar = shuffledForLogoBar.slice(CurrentIndexForLogoBar, CurrentIndexForLogoBar + 5);

  visibleForLogoBar.forEach(logo => {
    const div = document.createElement("div");
    div.className = "LogoForLogoBar";
    div.onclick = () => window.open(logo.url, "_blank");

    const img = document.createElement("img");
    img.src = logo.img;
    img.alt = logo.name;
    img.referrerPolicy = "no-referrer";

    div.appendChild(img);
    strip.appendChild(div);
  });
}

function scrollLeftForLogoBar() {
  CurrentIndexForLogoBar = (CurrentIndexForLogoBar - 5 + LogosForLogoBar.length) % LogosForLogoBar.length;
  renderLogosForLogoBar();
}

function scrollRightForLogoBar() {
  CurrentIndexForLogoBar = (CurrentIndexForLogoBar + 5) % LogosForLogoBar.length;
  renderLogosForLogoBar();
}

renderLogosForLogoBar();

// This modal share thang is part of github collab project 002 2of4 (found in github wiki) as of 2:10am on 10/15/25
	// ===== Share Button Feature JS =====

// Modal references
const modalForModalSharingSocials = document.getElementById("modalForModalSharingSocials");
const closeBtnForModalSharingSocials = document.getElementById("closeBtnForModalSharingSocials");
const iconsContainerForModalSharingSocials = document.getElementById("iconsContainerForModalSharingSocials");

// Socials list
const socialsForModalSharingSocials = [
  { name: "Facebook", url: "https://www.facebook.com/share/g/16rAWr8eDn/", img: "https://upload.wikimedia.org/wikipedia/commons/5/51/Facebook_f_logo_%282019%29.svg" },
  { name: "YouTube", url: "https://www.youtube.com/@UminionUnion", img: "https://upload.wikimedia.org/wikipedia/commons/b/b8/YouTube_Logo_2017.svg" },
  { name: "Bluesky", url: "https://bsky.app/profile/uminion.bsky.social", img: "https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/bluesky.svg" },
  { name: "Instagram", url: "https://www.instagram.com/theuminionunion?igsh=ajdjeGUycHRmczVs&ut-m_source=qr", img: "https://upload.wikimedia.org/wikipedia/commons/e/e7/Instagram_logo_2016.svg" },
  { name: "Twitch", url: "https://www.twitch.tv/theuminionunion", img: "https://upload.wikimedia.org/wikipedia/commons/2/26/Twitch_logo.svg" },
  { name: "Discord", url: "https://discord.com/channels/1357919291428573204/1357919292280144075", img: "https://1000logos.net/wp-content/uploads/2021/04/Discord-logo.png" },
  { name: "Threads", url: "https://www.threads.com/@theuminionunion", img: "https://1000logos.net/wp-content/uploads/2023/07/Threads-Logo.png" },
  { name: "Mastodon", url: "https://mastodon.social/@uminion", img: "https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/mastodon.svg" },
  { name: "Patreon", url: "https://www.patreon.com/uminion", img: "https://upload.wikimedia.org/wikipedia/commons/9/94/Patreon_logo.svg" },
  { name: "Telegram", url: "https://t.me/TheUminionUnion", img: "https://upload.wikimedia.org/wikipedia/commons/8/82/Telegram_logo.svg" },
  { name: "Snapchat", url: "https://snapchat.com/t/Qjp6doq5", img: "https://1000logos.net/wp-content/uploads/2017/08/Snapchat-logo.png" },
  { name: "Tumblr", url: "https://www.tumblr.com/blog/theuminionunion", img: "https://1000logos.net/wp-content/uploads/2017/06/Tumblr-logo.png" },
  { name: "Pinterest", url: "https://www.pinterest.com/theuminionunion/", img: "https://upload.wikimedia.org/wikipedia/commons/0/08/Pinterest-logo.png" },
  { name: "TikTok", url: "https://www.tiktok.com/@theuminionunion?_t=ZT-8zoud0oiVCf&_r=1", img: "https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/tiktok.svg" },
  { name: "Twitter/X", url: "https://x.com/theuminionunion", img: "https://raw.githubusercontent.com/simple-icons/simple-icons/develop/icons/x.svg" }
];

// Shuffle array
function shuffleForModalSharingSocials(array) {
  return array.sort(() => Math.random() - 0.5);
}

// Render icons
function renderIconsForModalSharingSocials() {
  iconsContainerForModalSharingSocials.innerHTML = "";
  const shuffled = shuffleForModalSharingSocials([...socialsForModalSharingSocials]);
  shuffled.forEach(social => {
    const a = document.createElement("a");
    a.href = social.url;
    a.target = "_blank";

    const img = document.createElement("img");
    img.src = social.img;
    img.alt = social.name;

    // Tooltip
    const tooltip = document.createElement("div");
    tooltip.className = "tooltipForModalSharingSocials";
    tooltip.textContent = social.name;

    a.appendChild(img);
    a.appendChild(tooltip);
    iconsContainerForModalSharingSocials.appendChild(a);
  });
}

// Open modal (called by each Share button next to ID)
function openShareModalForModalSharingSocials(entryId) {
  renderIconsForModalSharingSocials();
  modalForModalSharingSocials.style.display = "block";
}

// Close modal
closeBtnForModalSharingSocials.onclick = () => {
  modalForModalSharingSocials.style.display = "none";
};

// Close when clicking outside modal content
window.onclick = (event) => {
  if (event.target === modalForModalSharingSocials) {
    modalForModalSharingSocials.style.display = "none";
  }
};

// List of possible background images
const shareButtonImages = [
  "/includesUserPictures/PotentialShareLogo001.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo002.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo003.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo004.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo005.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo006.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo007.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo008.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo009.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo010.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo011.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo012.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo013.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo014.01WITHsignature.webp",
  "/includesUserPictures/PotentialShareLogo015.01WITHsignature.webp"
];

// Helper: pick a random image
function getRandomShareImage() {
  const idx = Math.floor(Math.random() * shareButtonImages.length);
  return shareButtonImages[idx];
}

// Helper: pick a random interval between 3–10 seconds
function getRandomInterval() {
  return (Math.floor(Math.random() * 8) + 3) * 1000;
}

// Initialize a share button with random cycling
function initShareButton(btn) {
  // Set initial random background
  btn.style.backgroundImage = `url('${getRandomShareImage()}')`;

  // Function to change background periodically
  function cycleBackground() {
    btn.style.backgroundImage = `url('${getRandomShareImage()}')`;
    setTimeout(cycleBackground, getRandomInterval());
  }

  // Start cycling
  setTimeout(cycleBackground, getRandomInterval());
}





	

// This Area Below is the JS code for the "BetaButtonV001" section

	
  // =========================
  // BetaButtonV001 JavaScript (uses BetaButtonV001_pages map)
  // - All gradients use Group 1 palette only
  // - Prev/Next working, modal scrollable
  // - Edit BetaButtonV001_pages object inside to set URLs/images for 1..100
  // =========================

  (function(){
    const root = document.querySelector('.BetaButtonV001-root');
    if (!root) return console.warn('BetaButtonV001: root element not found');

    // Scoped elements
    const mainBtn = root.querySelector('#BetaButtonV001-mainBtn');
    const overlay = root.querySelector('#BetaButtonV001-overlay');
    const modalContent = root.querySelector('#BetaButtonV001-modalContent');
    const grid = root.querySelector('#BetaButtonV001-grid');
    const closeBtn = root.querySelector('#BetaButtonV001-closeBtn');
    const prevBtn = root.querySelector('#BetaButtonV001-prevBtn');
    const nextBtn = root.querySelector('#BetaButtonV001-nextBtn');
    const pageCounter = root.querySelector('#BetaButtonV001-pageCounter');

    // Config
    const PAGE_SIZE = 25;
    const TOTAL = 100;
    const TOTAL_PAGES = Math.ceil(TOTAL / PAGE_SIZE);

    // --- Editable map for pages 1..100 ---
    // Each entry is an object with { url: 'https://...', image: 'https://... or null' }
    // Edit any entry here to customize the destination URL and optional background image for that page.
    const BetaButtonV001_pages = {
      1:  { url: 'https://uminion.com', image: null }, 2:  { url: 'https://www.uminion.com', image: null },
      3:  { url: 'https://uminion.com', image: null }, 4:  { url: 'https://uminion.com', image: null },
      5:  { url: 'https://uminion.com', image: null }, 6:  { url: 'https://uminion.com', image: null },
      7:  { url: 'https://uminion.com', image: null }, 8:  { url: 'https://uminion.com', image: null },
      9:  { url: 'https://uminion.com', image: null }, 10: { url: 'https://uminion.com', image: null },
      11: { url: 'https://uminion.com', image: null }, 12: { url: 'https://uminion.com', image: null },
      13: { url: 'https://uminion.com', image: null }, 14: { url: 'https://uminion.com', image: null },
      15: { url: 'https://uminion.com', image: null }, 16: { url: 'https://uminion.com', image: null },
      17: { url: 'https://uminion.com', image: null }, 18: { url: 'https://uminion.com', image: null },
      19: { url: 'https://uminion.com', image: null }, 20: { url: 'https://uminion.com', image: null },
      21: { url: 'https://uminion.com', image: null }, 22: { url: 'https://uminion.com', image: null },
      23: { url: 'https://uminion.com', image: null }, 24: { url: 'https://uminion.com', image: null },
      25: { url: 'https://uminion.com', image: null }, 26: { url: 'https://uminion.com', image: null },
      27: { url: 'https://uminion.com', image: null }, 28: { url: 'https://uminion.com', image: null },
      29: { url: 'https://uminion.com', image: null }, 30: { url: 'https://uminion.com', image: null },
      31: { url: 'https://uminion.com', image: null }, 32: { url: 'https://uminion.com', image: null },
      33: { url: 'https://uminion.com', image: null }, 34: { url: 'https://uminion.com', image: null },
      35: { url: 'https://uminion.com', image: null }, 36: { url: 'https://uminion.com', image: null },
      37: { url: 'https://uminion.com', image: null }, 38: { url: 'https://uminion.com', image: null },
      39: { url: 'https://uminion.com', image: null }, 40: { url: 'https://uminion.com', image: null },
      41: { url: 'https://uminion.com', image: null }, 42: { url: 'https://uminion.com', image: null },
      43: { url: 'https://uminion.com', image: null }, 44: { url: 'https://uminion.com', image: null },
      45: { url: 'https://uminion.com', image: null }, 46: { url: 'https://uminion.com', image: null },
      47: { url: 'https://uminion.com', image: null }, 48: { url: 'https://uminion.com', image: null },
      49: { url: 'https://uminion.com', image: null }, 50: { url: 'https://uminion.com', image: null },
      51: { url: 'https://uminion.com', image: null }, 52: { url: 'https://uminion.com', image: null },
      53: { url: 'https://uminion.com', image: null }, 54: { url: 'https://uminion.com', image: null },
      55: { url: 'https://uminion.com', image: null }, 56: { url: 'https://uminion.com', image: null },
      57: { url: 'https://uminion.com', image: null }, 58: { url: 'https://uminion.com', image: null },
      59: { url: 'https://uminion.com', image: null }, 60: { url: 'https://uminion.com', image: null },
      61: { url: 'https://uminion.com', image: null }, 62: { url: 'https://uminion.com', image: null },
      63: { url: 'https://uminion.com', image: null }, 64: { url: 'https://uminion.com', image: null },
      65: { url: 'https://uminion.com', image: null }, 66: { url: 'https://uminion.com', image: null },
      67: { url: 'https://uminion.com', image: null }, 68: { url: 'https://uminion.com', image: null },
      69: { url: 'https://uminion.com', image: null }, 70: { url: 'https://uminion.com', image: null },
      71: { url: 'https://uminion.com', image: null }, 72: { url: 'https://uminion.com', image: null },
      73: { url: 'https://uminion.com', image: null }, 74: { url: 'https://uminion.com', image: null },
      75: { url: 'https://uminion.com', image: null }, 76: { url: 'https://uminion.com', image: null },
      77: { url: 'https://uminion.com', image: null }, 78: { url: 'https://uminion.com', image: null },
      79: { url: 'https://uminion.com', image: null }, 80: { url: 'https://uminion.com', image: null },
      81: { url: 'https://uminion.com', image: null }, 82: { url: 'https://uminion.com', image: null },
      83: { url: 'https://uminion.com', image: null }, 84: { url: 'https://uminion.com', image: null },
      85: { url: 'https://uminion.com', image: null }, 86: { url: 'https://uminion.com', image: null },
      87: { url: 'https://uminion.com', image: null }, 88: { url: 'https://uminion.com', image: null },
      89: { url: 'https://uminion.com', image: null }, 90: { url: 'https://uminion.com', image: null },
      91: { url: 'https://uminion.com', image: null }, 92: { url: 'https://uminion.com', image: null },
      93: { url: 'https://uminion.com', image: null }, 94: { url: 'https://uminion.com', image: null },
      95: { url: 'https://uminion.com', image: null }, 96: { url: 'https://uminion.com', image: null },
      97: { url: 'https://uminion.com', image: null }, 98: { url: 'https://uminion.com', image: null },
      99: { url: 'https://uminion.com', image: null }, 100:{ url: 'https://uminion.com', image: null }
    };
    // --- end editable map ---

    // Group 1 palette (only)
    const colors = [
      '#FF0054','#FF6A00','#FFD200','#FFF200','#00E676','#00B8D9','#0057FF','#2979FF','#6A00FF','#D500F9',
      '#FF1744','#F57F17','#FF3D00','#FF6D00','#FF8A65','#FF5252','#FF9100','#FFC400','#00C853','#00E5FF'
    ];

    function pad(n){ return String(n).padStart(3,'0'); }
    function pickDistinctIndices(n){
      const pool = Array.from({length: colors.length}, (_,i) => i);
      const out = [];
      while (out.length < n && pool.length){
        const idx = Math.floor(Math.random() * pool.length);
        out.push(pool.splice(idx,1)[0]);
      }
      return out;
    }
    function randomQuadColors(){ return pickDistinctIndices(4).map(i => colors[i]); }
    function mergedGradient(l,t,r,b){ return `linear-gradient(135deg, ${l} 0%, ${t} 33%, ${r} 66%, ${b} 100%)`; }

    // tiles
    let tiles = Array.from(grid.querySelectorAll('.BetaButtonV001-pageBtn'));
    (function normalizeTiles(){
      if (tiles.length < PAGE_SIZE){
        const missing = PAGE_SIZE - tiles.length;
        for (let i = 0; i < missing; i++){
          const a = document.createElement('a');
          a.className = 'BetaButtonV001-pageBtn';
          a.href = '#';
          a.setAttribute('role','button');
          a.innerHTML = '<span class="bg-overlay"></span><span class="label"></span>';
          grid.appendChild(a);
        }
      } else if (tiles.length > PAGE_SIZE){
        for (let i = PAGE_SIZE; i < tiles.length; i++) grid.removeChild(tiles[i]);
      }
      tiles = Array.from(grid.querySelectorAll('.BetaButtonV001-pageBtn'));
    })();

    // Render view
    let currentView = 1;
    function renderView(view){
      currentView = Math.min(Math.max(1, view), TOTAL_PAGES);
      const startIndex = (currentView - 1) * PAGE_SIZE + 1;

      tiles.forEach((tile, idx) => {
        const pageNum = startIndex + idx;
        const labelText = 'Beta ' + pad(pageNum);

        let labelEl = tile.querySelector('.label');
        if (!labelEl){ labelEl = document.createElement('span'); labelEl.className = 'label'; tile.appendChild(labelEl); }
        labelEl.textContent = labelText;
        tile.id = 'BetaButtonV001-pageBtn-' + pad(pageNum);
        tile.dataset.index = String(pageNum);

        const def = BetaButtonV001_pages[pageNum] || { url: 'https://uminion.com', image: null };
        tile.href = def.url || 'https://uminion.com';

        if (def.image){
          tile.classList.add('has-image');
          const [l,t,r,b] = randomQuadColors();
          tile.style.backgroundImage = `url("${def.image}"), ${mergedGradient(l,t,r,b)}`;
          const ov = tile.querySelector('.bg-overlay'); if (ov) ov.style.background = 'rgba(0,0,0,0.28)';
        } else {
          tile.classList.remove('has-image');
          const [l,t,r,b] = randomQuadColors();
          tile.style.backgroundImage = mergedGradient(l,t,r,b);
          const ov = tile.querySelector('.bg-overlay'); if (ov) ov.style.background = 'rgba(0,0,0,0)';
        }

        tile.onclick = function(ev){
          const target = tile.href || def.url || 'https://uminion.com';
          if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
          ev.preventDefault();
          window.location.href = target;
        };
      });

      // style controls and main button
      (function styleControls(){
        const [pl,pt,pr,pb] = randomQuadColors(); prevBtn.style.backgroundImage = mergedGradient(pl,pt,pr,pb);
        const [nl,nt,nr,nb] = randomQuadColors(); nextBtn.style.backgroundImage = mergedGradient(nl,nt,nr,nb);
        const [ml,mt,mr,mb] = randomQuadColors(); mainBtn.style.backgroundImage = mergedGradient(ml,mt,mr,mb);
      })();

      prevBtn.disabled = currentView === 1;
      nextBtn.disabled = currentView === TOTAL_PAGES;
      pageCounter.textContent = `Page ${currentView} of ${TOTAL_PAGES}`;

      if (modalContent) modalContent.scrollTop = 0;
    }

    // open/close
    function openModal(){
      overlay.style.display = 'flex';
      overlay.setAttribute('aria-hidden','false');
      renderView(currentView);
      const first = tiles[0]; (first || closeBtn).focus();
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    }
    function closeModal(){
      overlay.style.display = 'none';
      overlay.setAttribute('aria-hidden','true');
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      if (mainBtn) mainBtn.focus();
    }

    // events
    if (mainBtn) mainBtn.addEventListener('click', openModal);
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (overlay) overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });

    document.addEventListener('keydown', (e) => {
      if (!overlay || overlay.style.display !== 'flex') return;
      if (e.key === 'Escape'){ e.preventDefault(); closeModal(); return; }
      if (e.key === 'ArrowLeft'){ e.preventDefault(); if (!prevBtn.disabled) renderView(currentView - 1); return; }
      if (e.key === 'ArrowRight'){ e.preventDefault(); if (!nextBtn.disabled) renderView(currentView + 1); return; }
    });

    if (prevBtn) prevBtn.addEventListener('click', () => { if (currentView > 1) renderView(currentView - 1); });
    if (nextBtn) nextBtn.addEventListener('click', () => { if (currentView < TOTAL_PAGES) renderView(currentView + 1); });

    // initial render
    renderView(1);

    // Public API to update pages programmatically while preserving the exact map name
    window.BetaButtonV001 = {
      open: openModal,
      close: closeModal,
      // set single entry: setPage(3, { url:'https://x', image:'https://x.jpg' })
      setPage: function(index, obj){
        if (!Number.isInteger(index) || index < 1 || index > TOTAL) return;
        if (!obj || typeof obj !== 'object') return;
        BetaButtonV001_pages[index] = { url: typeof obj.url === 'string' && obj.url.length ? obj.url : (BetaButtonV001_pages[index] && BetaButtonV001_pages[index].url) || 'https://uminion.com', image: typeof obj.image === 'string' && obj.image.length ? obj.image : null };
        renderView(currentView);
      },
      // setPagesMap({1:{...}, 5:{...}})
      setPagesMap: function(map){
        if (!map || typeof map !== 'object') return;
        Object.keys(map).forEach(k => {
          const idx = Number(k);
          if (!Number.isInteger(idx) || idx < 1 || idx > TOTAL) return;
          const val = map[k];
          if (val && typeof val === 'object'){
            BetaButtonV001_pages[idx] = { url: typeof val.url === 'string' && val.url.length ? val.url : (BetaButtonV001_pages[idx] && BetaButtonV001_pages[idx].url) || 'https://uminion.com', image: typeof val.image === 'string' && val.image.length ? val.image : null };
          }
        });
        renderView(currentView);
      },
      // replaceAllPagesMap: provide an object map with 1..100 keys
      replaceAllPagesMap: function(map){
        if (!map || typeof map !== 'object') return;
        for (let i = 1; i <= TOTAL; i++){
          if (map[i] && typeof map[i] === 'object'){
            BetaButtonV001_pages[i] = { url: typeof map[i].url === 'string' && map[i].url.length ? map[i].url : 'https://uminion.com', image: typeof map[i].image === 'string' && map[i].image.length ? map[i].image : null };
          } else {
            BetaButtonV001_pages[i] = { url: 'https://uminion.com', image: null };
          }
        }
        renderView(currentView);
      },
      gotoView: function(viewNum){ if (Number.isInteger(viewNum)) renderView(viewNum); },
      getPagesMap: function(){ return JSON.parse(JSON.stringify(BetaButtonV001_pages)); }
    };

  })();


// This Area Above is the JS code for the "BetaButtonV001" section 




</script>
</body>
</html>
