# Manual test: the full spoken loop on two devices, the receipt, and a look at every screen (about 12 minutes)

Selvam = your Mac (Chrome). Deepak = your iPhone (Safari), connected through the HTTPS tunnel.
Add `?debug=1` to both addresses to see tap-to-view timings in the corner; the overlay also shows `sse` or `polling`.

## 0. Start (1 min)
1. Mac: `docker compose up --build -d`, then `npm run tunnel`. Copy the printed `https://….trycloudflare.com` address.
2. Mac: open `https://….trycloudflare.com/garage?debug=1` (the tunnel address, not localhost). Enter the garage passcode.
3. New case: vehicle "Demo bike", customer "Deepak", Tamil name "தீபக்", language हिन्दी → **New case**.

## 1. Selvam speaks the findings (1.5 min)
1. Mac: the big round **Record in Tamil** button (a red ring counts down the 25 s). Allow the microphone. Say the A1 line, for example "அண்ணா, front brake pad ரொம்ப தேஞ்சிருக்கு, இதை urgent மாத்தணும். chain loose-ஆ இருக்கு, chain set மாத்தினா நல்லது. horn work ஆகல, அதை அப்புறம் பாத்துக்கலாம்." Tap **Stop** (it stops by itself at 25 s).
2. Check the Tamil transcript and correct any wrong word (for example a part it misheard). Tap **Use this transcript**.
3. **Decide each finding**: each proposal shows your words highlighted and the urgency it heard. **Accept** brake, chain and horn. If something says *Needs attention*, **Map** it to the right item or **Dismiss** it.
   You cannot send while something is undecided.
4. **Send 3 to Deepak**. Each item now shows "Selvam said: …", the Hindi Deepak sees (blue), and a **Tamil check** of that Hindi underneath (a longer reason offers **Check in Tamil**). If a reason was not translated, a plain line says why (for example "the translation service did not respond") and **Translate again** shows a new Hindi with its Tamil check first; **Use this translation** replaces what Deepak sees.
   Optional (B4 fix): in a new case, tap **Type instead**, paste the A1 line, and send: the reasons must translate exactly like a spoken turn.
5. **Create customer link** → scan the QR code with the iPhone. Add `?debug=1` at the end of the link if you want timings.

## 2. Deepak hears and asks by voice (1.5 min)
1. iPhone: each item shows the Hindi reason with the chip "सेल्वम ने कहा · मशीन अनुवाद". Tap **हिंदी में सुनिए** on one item.
2. In "बोलकर पूछिए या बताइए", tap **बोलिए** and ask: "ब्रेक अभी बदलना ज़रूरी है क्या? और हॉर्न बाद में बदल सकते हैं?" Tap **रोकिए**.
3. Check "मैंने यह सुना" (edit if needed) → **सवाल भेजिए**. You should see "सेल्वम के जवाब का इंतज़ार…".

## 3. Selvam answers by voice (1 min)
1. Mac: the question appears in Tamil (chip "Machine-translated from Hindi"), with Deepak's Hindi under it.
2. **Record in Tamil**: "பிரேக்கை இப்பவே மாத்திடுங்க. ஹாரனை அப்புறம் பார்த்துக்கலாம்." Correct the Tamil → **Check translation**. There is no Send button before this check.
3. Read the **Tamil check** ("Back into Tamil, so you can check the meaning"). If the automatic check finds a problem (for example "पहले ही", "already"), a red box says **This translation may change the meaning** with the reasons, and **Send answer to Deepak** stays grey. Try **Translate again**, or **Use simpler wording** (for example the Tanglish "Brake-ஐ இப்பவே change பண்ணிடுங்க. Horn-ஐ அப்புறம் பார்த்துக்கலாம்."), or, if you read it and it is right, tick **I checked it, send anyway (recorded)**. Then **Send answer to Deepak**: Deepak gets exactly the Hindi you saw.
4. iPhone: the answer appears with "सेल्वम का जवाब · मशीन अनुवाद · आवाज़ Greenlight की". Tap **सुनिए**, and tap again to pause.

## 4. Budget and selection by voice, then the tap (1.5 min)
1. iPhone: **बोलिए** → "मेरे पास सात सौ रुपये हैं" → **रोकिए** → tap **बजट रखिए ₹700**. The budget line and the options appear.
2. **काम चुनिए** → in the speak card: **बोलिए** → "ब्रेक और चेन कर दो, हॉर्न बाद में" → tap **ये देखिए: …**. Brake and chain are ticked, and Horn is marked बाद में.
3. **देखिए और पक्का कीजिए**: the review opens at once with the green bar disabled ("तैयार हो रहा है…") until it is ready. The line says "मैंने जो सुना वह देखिए…".
4. Tap **सुनिए** (the read-back was prefetched). Say "हाँ" into the mic if you like: nothing gets confirmed.
5. Tap the green **पक्का करें ₹570 · Confirm ₹570**. You should see "सेल्वम आपकी पुष्टि देख सकते हैं।" and **सारे काम देखिए**.
   Mac: "Deepak confirmed work worth ₹570" and "தீபக் ₹570 மதிப்புள்ள வேலைகளை உறுதி செய்தார்".

## 5. Price change and reconnect (1 min)
1. Mac: brake **Edit** → 480 → **Apply change**.
2. iPhone: within about 2 s, the red banner appears and the brake shows ₹480, "पहले ₹450". Tap **देखिए और पक्का कीजिए** → the line now says "अपना चयन देखिए…" → **Confirm ₹480**. Total ₹600.
3. iPhone: turn on Airplane mode for 10 s. You should see "दोबारा जुड़ रहे हैं…" and a disabled green button. Turn it off: the screen catches up by itself.

## 6. Receipt and verify (3 min)
1. iPhone: on the confirmed screen tap **🧾 रसीद** (also in the top bar). Check: "पक्का किया गया काम" with brake ₹480 and chain ₹120, **कुल ₹600**, "बजट ₹700: कुल रकम बजट के अंदर है", and under "मंज़ूरी का इतिहास" the brake **v1 ₹450** line in red, struck through, "…रद्द, क्योंकि कीमत ₹480 हो गई". Tap **EN** to see the English twin under each line.
2. iPhone: tap **तकनीकी जानकारी** (Technical details): record code (8 characters) and entry count. Note the record code.
3. iPhone: **WhatsApp पर भेजें**: WhatsApp opens with a Hindi and an English summary ending in the record code (no contact chosen for you). Come back; **सारांश कॉपी करें** shows "कॉपी हो गया".
4. iPhone: **रिकॉर्ड डाउनलोड करें (.json)**: a notice about conversation text appears first; tap the button again to download.
5. Mac: on the case screen, the green banner has **🧾 Open the receipt**: English with Tamil names, the same total and record code.
6. Mac: **Verify this record** (or open `…/verify`). **Choose a record file** → the downloaded .json (AirDrop it, or download it on the Mac with **Download record** on the garage receipt). Expect **VALID**, "The printed summary in the file matches the record", and the recomputed summary below.
7. Mac: **Try tampering** → **INVALID**, "Entry N was changed after it was recorded." → **Undo tampering** → VALID again. **Load the sample record** also shows VALID ("Sample scooter").
8. Mac (optional): **Print or save as PDF** on the receipt: an A4 black-on-white page without buttons.
9. Optional, in a new case: after Deepak confirms, Selvam changes a confirmed price. Before Deepak confirms again, open the receipt on both sides: "Updated record: Deepak needs to confirm again" lists the voided line, and the total leaves out the changed item.

## 7. Look at every screen (2 min)
Open each screen on the iPhone and on the Mac (narrow and wide window): the landing page `/`, garage sign-in and cases, the case workspace, every customer step (the progress dots at the top: काम › पूछिए › चुनिए › देखिए › पक्का), the receipt on both sides, `/verify`, and `/diag/mic`. Reference screenshots: `docs/screens/` (synthetic data). Over the tunnel, the top bar shows "Updated Ns ago" while live updates come by polling.
Report anything ugly, unclear, hard to read (Hindi or Tamil marks cut off), or hard to tap.

## 8. Clean up
Mac: **Revoke link** (the iPhone shows "यह लिंक अब मान्य नहीं है…"), then **Delete case**.

Please report anything that felt wrong: wording, speed, the Hindi, the Tamil, a misheard part, anything on the receipt or /verify that was unclear to a first-time reader, or anything that suggested the app, rather than Deepak's tap, approved something.

## 9. Sample mode (B6, keyless; about 10 minutes)

> B8: the step strip and "Do this step" are replaced by the coach (section 11). Sample mode is now called the guided demo, and "What's real here" is "How the demo works". The checks below still hold where they do not mention the strip.

No key is used. Run a keyless copy: `GL_PORT=3001 GL_MODE=sample docker compose -p gl-sample up --build -d` (or a fresh clone with no `.env`). Open http://localhost:3001.

**Mac, Brave (split screen):**
1. Home: "Try it now (no key needed)" is the main button. The Live card says "Speech provider key not set", and "Run it live" opens three steps.
2. /sample: five cards (S1, S2, S3, S4, GATE). Start S1.
3. Check the layout: the banner "Sample mode: AI results are recorded real outputs; Greenlight's logic runs live here", the step strip, the garage on the left and the phone on the right. "What's real here" opens two columns.
4. Press "Do this step" through all eight steps; also try your own clicks in either pane. At each stage look for the chips:
   - transcript: "Recorded from Sarvam · Saaras v4"
   - reasons: "Recorded from Sarvam · Mayura v1"
   - question: "Synthetic customer voice"
   - totals and receipt: "Computed by Greenlight"
   - expandable chip details: model, capture date, scenario/step, "Recorded result, not a live request"
5. Answer step (S1's answer is your own voice now):
   - Since B7 Task 0 the meaning check reads "बिना delay" as urgent, so S1's answer passes or warns depending on the recorded take; the strip carries on either way.
   - The pause is shown in S2: the strip PAUSES at the warning, outlined in Selvam's screen with the caption "Greenlight's check warns…". Nothing is sent until you press "Selvam checks it and sends anyway (recorded as an override)".
   - Open a translation chip: its details say "Selected from 6 recorded takes".
6. Confirm ₹570 by tap. The strip then changes the brake to ₹480; confirm again, for ₹600.
7. Receipt, then Verify: the record is VALID; "Try tampering" makes it INVALID.
8. Try what needs a key:
   - type a new Tamil sentence in "Type instead" and send → the reason says "Translating new text needs a Sarvam key…";
   - record with the microphone → "Transcribing a new recording needs a Sarvam key…".

   Type the exact S1 transcript in a new S1 sample: the reasons say "Matches a recorded result".
9. GATE: the answer's Hindi says "पहले ही" (already); the check blocks Send and the strip pauses; the honest copy is shown. Then use "Change my words" → Discard → "Simpler wording (Tanglish)" → Check translation: that passes, and the strip shows no override step.
10. S4: the oil leak sits under "Needs attention"; nothing can be sent until you map or dismiss it.
11. Narrow the window below 1100 px: one pane at a time with a toggle.
12. Leave sample, then open /garage: it works again.

**iPhone (customer view only):** on the same Wi-Fi, open `http://<Mac LAN IP>:3001/sample`, start S1, and switch the toggle to "Deepak (phone)". Check that the Hindi is legible (no cut-off marks), the buttons are easy to tap, and the audio line behaves:
- with no recorded audio in this copy: "Hindi voice from Sarvam plays in Live mode and in the demo video", and the "Hear it (browser voice, on-device, not Sarvam)" button only if iOS has a Hindi voice installed;
- with recorded audio present (your local build): "Recorded from Sarvam · Bulbul v4 Flash".

Report anything ugly, unclear, hard to read or hard to tap. Clean up: `docker compose -p gl-sample down -v`.

## 10. Design pass (B7; light and dark; about 10 minutes)

> B8 changed the home page and the guided demo; use section 11 for those.

Use the keyless copy: http://localhost:3001 on the Mac, and `http://<Mac LAN IP>:3001` on the iPhone (same Wi-Fi). Switch themes with the System / Light / Dark control in any app bar. On the iPhone, the system setting also works: Settings > Display & Brightness.

**Mac, Brave (light first, then dark):**
1. Home: the headline, the Hindi line under it, and the vignette playing five beats (Tamil → Hindi with English → tick → green Confirm ₹450 → Record sealed). Reload in dark: no white flash.
2. Footer links (GitHub, README, Verify, Licence and NOTICE), and the browser tab icon (legible in both themes).
3. /sample: five cards; start S1. In the split screen:
   - the laptop frame (Selvam) and the phone frame (Deepak);
   - the guided strip;
   - the display toggles (தமிழ் + English | தமிழ் | English on the left, हिंदी + English | हिंदी | English on the right).
4. Glosses: under each reason, question and answer there is an "English gloss · Machine-translated" line with its chip. Switching the toggle changes the display only; nothing is re-sent.
5. Run S1 to the receipt and Verify, in dark: everything readable; green appears only on Confirm, success and valid.
6. If the server runs with GL_DESIGN=1: /design (tokens in both themes, components, the identity sheet with the four concepts).
7. System Settings > Accessibility > Display > Reduce motion: the home vignette shows its complete final frame and does not move.

**iPhone, Safari (light, then dark):**
1. Home: no sideways scrolling; the headline wraps cleanly; "Try it now" is easy to tap.
2. /sample → S1 → "Deepak (phone)":
   - the strip shows numbered dots, with the step named below;
   - the app bar fits on one line (icons for "What's real here" and "Leave sample");
   - the Hindi is not clipped.
3. Go through to the receipt:
   - the customer's app bar shows "रसीद" and the display toggle without the page shrinking;
   - taps land where you touch.
4. Add to Home Screen: the icon is the dark tile with the mark.

Report anything ugly, hard to read or hard to tap.

## 11. B8 manual pass (guided demo, workspace, bilingual, home; light and dark; about 20 minutes)

Use the keyless copy: http://localhost:3001 on the Mac and `http://<Mac LAN IP>:3001` on the iPhone (same Wi-Fi). Do light first, then dark (System / Light / Dark in the app bar; on phones it is the round theme button).

**Mac, Brave:**
1. **Home.**
   - The eyebrow and headline: "Every repair should be understood. Every approval should be explicit."
   - The line "Selvam speaks Tamil. Deepak hears Hindi. Only Deepak's tap approves." above the picture.
   - The picture: a laptop workspace (recording, Tamil transcript, three finding cards) beside a phone (Hindi with English, choices, Confirm ₹570, Record sealed), joined by "தமிழ் → हिंदी".
   - There is no "key not set" chip.
   - Zoom the browser to 400 % (Cmd +): no sideways scrolling, and the headline wraps.
2. **Start S1.** Press "Explore the guided demo", then "Start scenario S1". Check:
   - the page does not scroll;
   - the coach bar is pinned;
   - Selvam's laptop and Deepak's phone fill the window.
   At 1280×720 (or a small window) all three must stay visible.
3. **Step 1.** The coach says "Selvam's workspace" and outlines "Play the Tamil recording".
   - Play it: it is your own voice, labelled "Original mechanic recording (maintainer's own voice)".
   - Press "Use Selvam's recorded clip", or "Do this step for me", which presses the same thing.
   - The transcript appears for review; press "Use this transcript".
4. **Step 2.** Each finding card shows the Tamil name with English beneath, your own words, an urgency icon with words, the price and "Proposed".
   - The coach offers no shortcut here.
   - Accept each card. Also try Edit (urgency, quantity).
5. **Step 3.** Send. The coach moves to "Deepak's phone →".
6. **Step 4.** The phone offers only the question line, labelled "Synthetic customer voice. Selected from 2 recorded speech generations…". It now reads "अभी".
   - Use it. "What I heard" appears for review.
   - Send the question.
7. **Step 5.** The coach returns to Selvam's Conversation tab.
   - Use the recorded answer.
   - Check the translation: the Tamil check shows, and the preview and the meaning check behave as before.
   - Send.
8. **Step 6.** On the phone, only the budget line shows on the budget screen and only the selection line on the choose screen. The coach outlines the budget input, then the choices. The total updates; press Review.
9. **Step 7.** The coach says "Only Deepak's own tap confirms" and offers no shortcut. Press Show me, then try Guided/Explore: nothing confirms. Tap the green Confirm yourself.
10. **Price change.** The coach then points to Selvam's Edit for the brake: Edit → 480 → Apply change. Deepak chooses and reviews again, and you confirm again: ₹600.
11. **Steps 8 and 9.**
    - Open the receipt (or Do this step for me).
    - Open /verify: it shows in the right-hand pane as VALID.
    - Tamper: INVALID. The map shows all nine steps done.
12. **Explore and Restart.** Switch to Explore: the coach collapses and nothing is outlined. Restart starts a fresh S1.
13. **Display toggles.** Switch both, at any step:
    - தமிழ் + English shows Tamil with English beneath;
    - தமிழ் shows Tamil only;
    - English shows English only.
    The same goes for हिंदी + English, हिंदी and English. Check the buttons, the stepper, the lock note and the back link. The choice is kept after a reload.
14. **Controls.** The language and theme controls are crisp, with no blur behind them. Hover, the selected state and keyboard focus (Tab) are all clearly visible in light and dark.
15. **S2, GATE, S4.**
    - S2: the coach waits at the meaning-check warning and offers no shortcut; tick "send anyway" yourself.
    - GATE: reword instead.
    - S4: the oil leak is under "Needs attention".

**iPhone, Safari:**
1. **Home.** No sideways scrolling. The picture stacks: workspace, then the bridge line, then the phone.
2. **Guided demo.** Open /sample → S1. The coach is pinned; the tabs switch between Selvam (garage) and Deepak (phone), and a dot marks where the next action is.
3. **Phone screens.** Go through Findings → Budget → Choose → Review → Confirm → Receipt in Deepak's pane. Check:
   - the page never shrinks (no zoom-out), including after Selvam changes the price;
   - taps land where you touch;
   - the total and the primary button stay at the bottom;
   - every button is easy to tap.
4. **Display and theme.** Use the round theme button in the app bar (System / Light / Dark). Use हिंदी + EN | हिंदी | EN on every screen: the stepper shows one label at a time, never split mid-word.
5. **Hindi and Tamil.** Nothing is clipped (matras and Tamil vowel signs intact).

Clean up when done: `docker compose -p gl-sample down -v` (only if you want to remove the copy).


## 12. B9 final pass: Mac Brave at 100% zoom and iPhone Safari, light and dark (about 25 minutes)

Use the manual-test copy on port 3001 (keyless guided demo). Mac: http://localhost:3001/. iPhone, same Wi-Fi: http://<Mac LAN IP>:3001/ (printed by the release step).

**Mac Brave.** Window about 1470 px wide, zoom 100% (Cmd-0), bookmarks bar on, as a judge would have it.

1. **First visit is Light.** Open a private window, then http://localhost:3001/. The page is light even if macOS is in dark mode. The theme control is in the top bar.
2. **Home.** One hero: the eyebrow, the H1 "India runs on two wheels. Repair conversations need to work both ways.", the problem line, three beneficiaries, **Explore the demo** and **See how it works**. The laptop + phone visual sits beside the text in the first screen. Below it:
   - the evidence strip shows two figures, each with a scope line and a source;
   - the language scope has a **Roadmap** tag;
   - "How it works" has exactly four equal cards in one row;
   - the footer credit reads "Voice-directed development with Wispr Flow.";
   - there is no "limitations" link.
3. **Start S1.** Explore the demo → S1. Check:
   - no page scrollbar;
   - the top bar (scenario name, How the demo works, Leave, theme) is slim;
   - one coach bar;
   - the workspace shows two columns, and "Type instead" and "Add a repair item" are visible without scrolling;
   - Deepak's phone is readable without zooming.
4. **Display worst case.** In the workspace summary bar choose **தமிழ் + English**; on the phone choose **हिंदी + EN**. Nothing is cut off, and each column scrolls on its own.
5. **Walk the nine steps** with **Show me** and your own clicks.
   - Use "Do this step for me" only for the voice note, the question line, the answer clip, the receipt and verify.
   - At step 7 the coach says only Deepak's tap confirms. Press **Confirm** yourself.
   - On each customer line card, the Hindi has English beneath it. The device-voice button appears only if the Mac reports a local Hindi voice.
   - The direction lines read "Deepak asked in Hindi → …" and "You answered in Tamil → …".
6. **Receipt.** On the phone open the receipt. Check:
   - "Record sealed", "Approved by the customer's own confirm tap", a fingerprint with Copy and "Check it at /verify", and "Not a bill or a contract";
   - "Print or save as PDF": the preview is black on white, even in Dark.
7. **Verify.** Step 9: VALID, then "Try tampering": INVALID. Open http://localhost:3001/verify?code=<the fingerprint> in a new tab and load the record file (Download record) → "The fingerprint matches the one on the receipt."
8. **Explore mode.** Switch to Explore. Every module is open with a one-line caption, and Voice notes lists every voice in the case, with "Hear Selvam" and its duration where audio exists.
9. **Dark.** Choose Dark in the top bar. The page, both panes and the verify card turn dark together. Reload, Leave and come back, browser Back and Forward: still dark everywhere, never mixed. Choose Light again.
10. **/diag.** http://localhost:3001/diag shows the version, Demo mode, key set: no, passcode set: no, the library counts, storage writable, and outbound requests blocked: 0.
11. **Keyless /garage.** http://localhost:3001/garage shows a calm "The live workspace needs a speech key" with Explore the demo.

**iPhone Safari** (light, then dark via Settings or the theme menu):

12. Open the LAN URL. The home page has no sideways scroll, and the hero, the four steps and the footer read well.
13. Explore the demo → S2. The demo shows one pane at a time with a pane switch. Walk to Confirm and tap it yourself. Text is at least 16 px with Hindi larger, and no label is cut off.
14. Open the receipt: the fingerprint is visible and Copy works. Open /verify from the receipt.
15. Switch the theme in the menu: the whole demo follows. Reload: it stays.

Note anything that is clipped, overlapping, untranslated (Hindi or Tamil with no English in the "+ English" displays), or hard to tap.

## 13. B10 pass: Mac Brave at 100% (about 1470 px wide) and iPhone Safari (about 15 minutes)

1. **Density.** Start S1 at 100% zoom. The workspace looks the way 80% zoom looked before: the two columns, the phone and the coach all fit, with no page scroll. Every button is easy to hit.
2. **Voice notes.** Open the Voice notes module. Each card's title, duration and buttons sit cleanly, wrapping when narrow, never overlapping.
3. **English first.** In a private window, both the garage and the phone start in English. The small hint says Tamil and Hindi originals are one tap away. Switch the garage to தமிழ் + English and reload: the choice is remembered and the hint is gone.
4. **Spotlight.**
   - Press "Hear Selvam": it stays lit while playing. Pause it: "Send Selvam's voice note" lights up.
   - Restart the scenario and press Send without playing: the transcript review lights up next.
   - Walk to the end with "Show me"; the light is always on the control you need.
5. **Verify everywhere.** After confirming:
   - open the receipt on the phone and press "Verify this record" and "Check it at /verify";
   - both open the right-hand Verify module with this case's record (VALID, then "Try tampering": INVALID);
   - "Open in a new tab" opens the standalone /verify with the same record.
6. **Price change.** When Selvam changes the brake price, the phone moves to the re-confirm screen by itself, and its banner pulses once. The garage shows "Waiting for Deepak to confirm the new price".
7. **Theme.** With macOS in Dark and nothing chosen, the app is dark; in Light, it is light. Choose Light explicitly: it stays light even with macOS dark. The panes always match.
8. **Home.** The two evidence figures are fully visible below the hero animation. "View the code on GitHub" sits under the two buttons and opens GitHub in a new tab. No "Live demo" link appears unless a live URL is configured.
9. **iPhone Safari.**
   - Open the LAN URL and run S2 to Deepak's confirm. The phone layout is unscaled and readable.
   - English is the default.
   - The theme follows iOS.

## 14. Voice commands on a phone (GL_VOICE=1; narrow layout, DEC-309; about 5 minutes)

Start the app with `GL_VOICE=1` (add `GL_VOICE_DEBUG=1` locally to type commands instead of speaking; never on a host). Open the customer link on the phone, and the garage case in a window narrower than 1100 px.

1. **One round mic.** At the bottom right sits one round mic button, icon only, just above the page's bottom buttons ("Choose the work", "Set a budget", "Save budget", or "Send N to <customer>"). There is no "Voice N" bar. Scroll to the end: the last content clears the mic, and the bottom buttons are never covered.
2. **Listening.** Tap the mic: it fills purple with a pulsing ring (a steady ring with reduced motion). Tap again to stop.
3. **Toast.** Say (or type) a command: a short note appears to the left of the mic for 4 seconds, "Heard: …" over "Doing: …", "Not understood" or "Tap <button>". It never sits on the bottom buttons.
4. **History.** A small history button with a count sits above the mic once there is an entry (or the debug box). Tap it: a sheet opens above the bottom buttons (at most 45% of the screen), with the feed and Close. The budget field and the bottom buttons stay visible below it.
5. **Highlight.** Say "send" on the garage case (or "confirm" on the phone's review screen): the button is outlined and stays fully visible; the mic never hides it.
6. **Wide screens unchanged.** On a laptop wider than 1100 px, the voice panel is the expandable "Voice N" panel with the labelled mic pill, exactly as before.

Automated: `npm run build && node scripts/voice-mobile-check.ts` asserts by bounding boxes, at 390x844 and 360x740, that the mic, toast and sheet never meet the primary bottom button or its bar (screenshots in /tmp/gl-mobile-voice/).

## 15. Verify showcase: confirmation fingerprint, QR, chain explorer, signed head (about 8 minutes)

Start the app with `GL_SIGNING_KEY_FILE=<a path outside DATA_DIR>` (for example `/tmp/gl-keys/signing.pem`; it is generated at start when missing). Use a Live or Sample case with three sent items and the customer link open on a phone. Keep a second device (or a private window) for the juror.

1. **Confirm.** On the phone, choose two items and tap Confirm.
   Expect: the confirmed screen shows a "Confirmation code" card below the Receipt button: two groups of four characters (like `ab12 cd34`), the caption "A short code for this confirmation. Compare it on the receipt.", and a QR code.
2. **Nothing covered.** Scroll the confirmed screen to the top, then to the bottom.
   Expect: the code and the QR never overlap the Receipt button or the "See all work" bar.
3. **Download the record.** Tap Receipt, then Download record.
   Expect: a `greenlight-record-….json` file is saved on the phone.
4. **Scan.** Scan the QR with the juror device's camera.
   Expect: the juror device opens `/verify` and shows "Fingerprint from the confirmation QR: <8 characters>… (full 64-character hash)".
5. **Check the file.** On the juror device, choose or paste the record file from step 3.
   Expect: VALID, and a green line "Fingerprint match: entry N (CUSTOMER_CONFIRM) has exactly this hash, and every entry up to it is linked and unchanged."
6. **Later entries.** On the garage screen, add one more item and send it. On the phone, download the record again; check that new file on the juror device with the same QR address.
   Expect: still a fingerprint match at the same entry N, with "1 entry was added after it" (or the number of new entries).
7. **Short code.** On the juror device open `/verify#fp=<the 8 characters from step 1, no space>` and check the same file.
   Expect: "Short code match (weaker): …" at the same entry.
8. **Mismatch.** Open `/verify#h=` followed by 64 zeros, and check the same file.
   Expect: red "No event with this fingerprint in this record."
9. **No fragment.** Open plain `/verify` and check the same file.
   Expect: no fingerprint line at all; the page looks as before.
10. **Chain explorer.** Open "How this record is chained".
    Expect: one row per entry (entry, event, by Mechanic/Customer/System, time, hash and previous hash, 8 characters each) with "linked" ticks; no item names, prices or transcripts; below the table, "This server signs each record's latest entry with its Ed25519 key <16 characters>…".
11. **Tampering demo.** Tap "Try tampering".
    Expect: INVALID; in the chain explorer the changed entry shows "fails" and later rows "not checked".
12. **Public key.** Open `/api/signing-key`.
    Expect: JSON with `key_id` (the same 16 characters as step 10), `public_key_pem` and `"algorithm":"Ed25519"`; no private key.
13. **Keyless.** Restart without `GL_SIGNING_KEY_FILE`; open `/verify`, check any record and open the chain explorer.
    Expect: "This server does not sign records."; `/api/signing-key` answers 404; everything else works as before.

Wording: the signature shows origin only (this server signed this head). Its time is this server's own clock, not an independent time source. Automated: `npm run build && node scripts/verify-showcase-check.ts` (port 3210, Chrome debug port 3211; screenshots in /tmp/gl-verify/).

## 16. Price-sanity note on the mechanic's item card (DEC-350; about 5 minutes)
Use a Live or Sample garage case on a laptop, with the customer link open on a phone. The note is for the mechanic only: it never blocks anything and is never stored.

1. **Card price.** Accept a brake pad set finding (rate card ₹450).
   Expect: the item card shows ₹450 and no amber "Rate card" line.
2. **Typo.** Tap Edit on that item, type 4500 as the unit price and tap Set.
   Expect: the card shows ₹4,500, and inside it an amber line with a warning icon: "Rate card: ₹450. You set ₹4,500." (Tamil above it in the Tamil + EN display).
3. **Just below the line.** Edit the price to 1349.
   Expect: no amber line (1349 is under 3 × 450 = 1350).
4. **On the line.** Edit the price to 1350.
   Expect: the amber line returns with "You set ₹1,350".
5. **Low side.** Edit the price to 150.
   Expect: the amber line shows "You set ₹150" (150 × 3 = 450).
6. **Just above the low line.** Edit the price to 151.
   Expect: no amber line.
7. **Never blocks.** Edit the price back to 4500, then tap Send.
   Expect: Send works as usual; the amber line stays on the mechanic card.
8. **Customer side.** Look at the item on the phone, then open the receipt after a confirm.
   Expect: the phone and the receipt show ₹4,500 with no "Rate card" line and no mention of ₹450.
9. **Voice only prepares a price.** With GL_VOICE=1, say a new price for the item.
   Expect: the edit form opens with the spoken price filled in, but nothing is saved and the amber line does not change until you tap Set.
10. **Phone width.** Open the garage on a phone (about 390 × 844) with the amber line showing, and scroll the item list.
    Expect: the amber line is never under the mic button, and it rests above the Send bar when scrolled into view.
11. **RO case** (GL_DOMAIN_RO=1). Add an RO membrane (card ₹1,800) and set it to 180.
    Expect: "Rate card: ₹1,800. You set ₹180."

Automated: `npm run build && node scripts/price-sanity-mobile-check.ts` (port 3240, Chrome debug port 9491; screenshots and JSON in /tmp/gl-price-sanity/).

## 17. Telugu customer language (GL_TELUGU, default off; reviewed by a native Telugu speaker, DEC-372; about 10 minutes)
Telugu is offered only in Live mode with a key. It is never offered in keyless Sample mode, because no recorded Telugu exists. Hindi stays the stage language. Start a Live server by hand on a port from 3250 to 3259: `GL_PORT=3250 GL_TELUGU=1 node --env-file=.env server/index.ts`. The committed Telugu labels and core strings were reviewed by a native Telugu speaker (docs/reviews/), so `GL_TELUGU=1` alone opens the gate; `GL_TELUGU_UNREVIEWED` is only for unreviewed tables and changes nothing here. Keep the garage on a laptop and the customer link on a phone.

1. **Gate off.** Restart without `GL_TELUGU`. Open /garage and look at "Customer language".
   Expect: only हिन्दी and English; `/api/config` has no `telugu`.
2. **Gate open.** Restart with `GL_TELUGU=1` only.
   Expect: `/api/config` has `"telugu":true` and no `teluguDraft`.
3. **Choice.** Open /garage.
   Expect: a third choice "తెలుగు · தெலுங்கு" with no "(draft)"; हिन्दी is still selected by default.
4. **Create.** Choose Telugu, enter a vehicle, tap New case.
   Expect: the case opens; its chip shows తెలుగు.
5. **Findings.** Type a Tamil turn that names the horn and "later". Accept the finding, add Brake pad set from the rate card, then tap Send.
   Expect: each item shows a Telugu reason with a Tamil check under it, in the same place the Hindi reason appears today.
6. **Customer link.** Create the link and open it on the phone.
   Expect: no "Draft translation" note (the tables are reviewed).
7. **Item names.** Read the item cards.
   Expect: the item names are the reviewed Telugu label-table names; English names sit beneath when "తెలుగు + English" is on. Prices are digits from the rate card.
8. **Display toggle.** Tap the display control.
   Expect: three choices, "తెలుగు + English", "తెలుగు" and "English". No draft note in any choice.
9. **Ask.** Type a short Telugu question and send it.
   Expect: the garage shows it in Tamil, marked machine-translated.
10. **Answer.** In the garage, type a Tamil answer and tap Check translation.
    Expect: the preview shows Telugu and a Tamil read-back. Send works after the check; with no read-back, Send needs "I checked it, send anyway".
11. **Budget.** On the phone, set a budget of 1000.
    Expect: a budget line with "1,000" and a Telugu currency word.
12. **Choose and confirm.** Choose two items, tap Review, then tap the green button.
    Expect: the read-back lists the Telugu names and the total; the button shows a Telugu label with the same amount; after the tap the work is confirmed.
13. **Receipt and verify.** Open Receipt, tap Download record, and check the file at /verify.
    Expect: Telugu item names on the receipt; /verify says VALID.
14. **Audio.** Look for a Listen button on any item.
    Expect: a Listen button now (Telugu voice, DEC-371). Section 18 tests it.
15. **Keyless.** Start keyless (`docker compose up`, no `.env`) with both flags in the environment.
    Expect: Sample mode as before. No Telugu choice anywhere.

Review: the native Telugu speaker edits `telugu-labels-review.csv` and `telugu-strings-review.csv` (column `ok` = y or n; `corrected_telugu` when the draft is wrong). Then run `node scripts/apply-telugu-review.ts <file>` for each file. Only when every row is ok=y does step 2 offer Telugu, and step 6 then has no draft note. Done on 2026-12-11 (DEC-372): 50 labels and 146 core strings, all ok=y; the reviewed files are kept in docs/reviews/. Automated: `server/telugu-flow.test.ts`, `server/telugu-speech.test.ts`, `client/src/customer/telugu.test.tsx`, `scripts/lib/telugu-review.test.ts`, `src/engine/telugu-locale.test.ts`.

## 18. Telugu voice: Listen and a spoken question (DEC-371; same gate as section 17; about 8 minutes)
Use the server from section 17 (`GL_PORT=3250 GL_TELUGU=1 node --env-file=.env server/index.ts`), a Telugu case with items sent, and the customer link on a phone over HTTPS (`npm run tunnel`). Every step makes paid calls: a few paise each.

1. **Listen.** On the phone, tap Listen on the Brake pad set card.
   Expect: the item is read in Telugu (speaker kavitha_te_conversation), with the rate-card amount.
2. **Listen to the read-back.** Choose items, tap Review, then tap Listen on the read-back.
   Expect: the Telugu read-back is spoken. The Confirm button does not change while it plays; only your tap confirms.
3. **Speak a question.** Tap the microphone and say in Telugu "బ్రేక్ ఇప్పుడే మార్చాలా?" (must the brake be changed now?). Stop.
   Expect: the Telugu transcript appears for you to check and edit. Nothing is sent yet.
4. **Send it.** Tap Send.
   Expect: the garage shows the question in Tamil, marked machine-translated; the answer flow is as in section 17 step 10.
5. **Wrong language.** Tap the microphone and say a sentence in Hindi.
   Expect: "I could not understand this language, please speak Telugu."; nothing is sent.
6. **No voice commands.** Say "confirm" or "అవును" (yes) into the microphone.
   Expect: it is only a transcript to review. Nothing is confirmed or selected; the green button still needs a tap.
7. **Gate closed.** Restart the server without `GL_TELUGU` and reopen the same customer link.
   Expect: no Listen buttons; the microphone answers "speech unavailable, type instead". The server log and `data/usage.jsonl` show no new Bulbul or Saaras call for this case.
8. **Hindi unchanged.** Open a Hindi case's customer link and tap Listen, then ask a spoken Hindi question.
   Expect: the Hindi voice and the Hindi question flow, exactly as before.

Automated: `server/telugu-voice.test.ts` (fake providers: TTS carries te-IN, STT carries te-IN with no keyterms, question end to end, gate closed = no Telugu audio call, Hindi unchanged).

## 19. RO guided scene R1: Murugan and Priya (DEC-375; about 6 minutes)
Precondition: R1 has been recorded (`node --env-file=.env scripts/record-samples.ts --scenario R1 --cap-paise <approved cap>`; check first with `node scripts/record-samples.ts --estimate --scenario R1`, which makes no call). Until then R1 is not offered, by design. Start the app keyless: `docker compose up --build` (or `GL_PORT=3281 docker compose up --build`).

1. **Picker.** Open `/sample`.
   Expect: S1-S4 and the meaning-check demo as before, then "Scenario R1 · Membrane urgent, filter later". Before the recording, R1 is absent and nothing else changed.
2. **Start R1.** Press "Start scenario R1".
   Expect: the left pane is Murugan's workspace, the right pane Priya's phone; the step strip says "Murugan's voice note", "Send to Priya", "Priya confirms". The coach says "Murugan has checked Priya's water purifier. Hear his voice note, then send it." No "Selvam", "Deepak", scooter or brake anywhere in the coach.
3. **Findings.** Hear the clip, send it, accept the transcript.
   Expect: three findings from the RO card: RO membrane (urgent, ₹1,800), Sediment (spun) filter (can wait, ₹300), Service visit (₹299). Nothing in Needs attention.
4. **Send and greet.** Send to Priya.
   Expect: Priya's phone greets in Hindi naming Murugan and the water purifier ("मुरुगन ने आपका वॉटर प्यूरीफ़ायर देख लिया है…").
5. **Ask, answer, budget, choose.** Use the recorded question, Murugan's recorded answer (preview and meaning check stay yours), the ₹2,200 budget and the recorded selection.
   Expect: membrane + service visit selected, spun filter later; total ₹2,099 within ₹2,200.
6. **Confirm.** Tap Confirm yourself.
   Expect: the coach says only Priya's own tap approves; there is no shortcut. Confirmed ₹2,099.
7. **Price change.** Edit the membrane to ₹1,900 and save.
   Expect: the approval no longer counts; Priya confirms ₹2,199 with her own tap; the receipt and /verify behave as in S1 (VALID, then INVALID on the tampered copy).
8. **Garage scenes unchanged.** Start S1.
   Expect: Selvam, Deepak and the S1 coaching exactly as before.

Automated: `server/sample-ro.test.ts` (RO case IDs, loading from samples/scenarios/ro/, offered only when recorded, RO card findings and Murugan greeting on a fixture library), `client/src/sample/walkthrough-ro.test.ts` (every coach state in the R1 story; garage text unchanged).

## 20. Stage procedure: finale MacBook through a quick tunnel (about 5 minutes)
Precondition: `.env` in the repo folder holds SARVAM_API_KEY and GARAGE_PASSCODE, and nothing else that starts with GL_VOICE_DEBUG, GL_SECOND_TRANSLATOR or GL_TELUGU_UNREVIEWED. Two Terminal windows, both in the repo folder. The quick-tunnel URL changes on every start, so steps 1-4 are repeated each time. **GL_VOICE_DEBUG must never be set on stage**; `stage-start.sh` refuses to start if it is.

1. **Start the tunnel.** In terminal 1: `cloudflared tunnel --url http://localhost:3160`
   Expect: a box with `https://<words>.trycloudflare.com`. Leave it running.
2. **Copy the URL.** Copy that https address exactly, without a slash at the end.
   Expect: it starts with `https://` and ends in `.trycloudflare.com`.
3. **Start the stage server.** In terminal 2: `scripts/stage-start.sh <the URL>`
   Expect: a banner listing GL_VOICE=1, GL_DOMAIN_RO=1, GL_TELUGU=1, GL_SAMPLE_ENABLED=1, PORT=3160, your URL, SARVAM_API_KEY: set, GARAGE_PASSCODE: set; then the build; then "Greenlight listening" and "Garage access: passcode required". A line starting with REFUSED means nothing started: do what it says and run the command again. Leave it running.
4. **Check the stage.** In a third terminal tab: `npm run stage:check -- <the URL>`
   Expect: 16 PASS lines and `STAGE CHECK: PASS`. Any FAIL: stop the server (Ctrl-C), fix what the line names, go back to step 3.
5. **Open the Mac and the iPhone.** On the Mac open `<the URL>` and enter the garage passcode; on the iPhone open the customer link from the garage screen (or `<the URL>/sample` for the Guided demo).
   Expect: the garage screen in Live mode; the customer page on the iPhone; the Guided demo picker shows six cards ending with R1.
6. **Shut down.** Ctrl-C in terminal 2 (server), then Ctrl-C in terminal 1 (tunnel).
   Expect: both return to the prompt. Cases stay in `~/greenlight-stage/data` and the signing key in `~/greenlight-stage/signing.key` for the next start; old customer links stop working once the tunnel URL changes.

Automated: `scripts/stage-start.test.ts` (refusals, dry-run banner, no secret values printed) and `scripts/stage-check.test.ts` (Live-mode pass, keyless skips, GL_VOICE_DEBUG server fails). `scripts/stage-start.sh --dry-run <URL>` prints the banner and the command without building or starting anything.
