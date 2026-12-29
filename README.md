# TuneMe

TuneMe is an Expo / React Native private-beta project for app-to-app calls with contact-specific ring tunes.

## Prototype features

- Familiar searchable contacts and a contact detail screen.
- Separate standard-call and music-ring actions.
- A music library grouped into recorded artists, independent artists, and archived sounds.
- A dedicated searchable catalogue and four persistent active-track slots for quick call-time selection.
- Link a library item to a contact as their default music ring, or choose any active track when starting a music call.
- Original generated music loops and sound effects, with working previews and incoming-call ring playback from the call service.
- A ringtone studio screen for assembling a simple sample-based ringtone concept.
- Persistent local storage for ring choices, custom mix arrangements, and manually added contacts.
- Optional device-contact import with an explicit permission prompt.
- An invite-only call service with account sign-in, call invitations, accept/decline/hang-up, block/report endpoints, and short-lived LiveKit room tokens.
- Synthesized original demo ring tones sent by track ID; these are not commercial recordings.

The contacts begin with local sample data. The demo music is procedurally generated from original seeded melodies and synthesis rules; it is not produced by a trained AI model and is not a substitute for music-rights review. The LiveKit call path needs a deployed HTTPS call-service URL and LiveKit server credentials, then a native development build; neither service is provisioned here. Incoming-call detection currently polls while the app is open, so push notifications and background call delivery are not implemented. Artist uploads, licensed catalogue content, ads, and payouts remain future work. A music ring is intended for calls between TuneMe users; it cannot change the ringtone for ordinary cellular calls.

## Run locally

Install Node.js, then run:

```sh
npm install
npm run android
# or on macOS, `npm run ios`
```

This project includes native WebRTC modules and requires a development build; it cannot run in standard Expo Go. Set `EXPO_PUBLIC_CALL_API_URL` to your HTTPS call-service URL before building. Android local builds need Android Studio/SDK; building iOS locally requires macOS. EAS build profiles are included for cloud development/preview builds.

## Private beta calling

See [`server/README.md`](server/README.md) for running the invite-only call service, setting LiveKit credentials on the server, configuring `EXPO_PUBLIC_CALL_API_URL`, and creating native development builds. Never put LiveKit API secrets or beta invite codes in the app or repository. Internal EAS build profiles are in [`eas.json`](eas.json).
