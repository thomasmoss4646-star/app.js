# TuneMe

TuneMe is an Expo / React Native prototype for app-to-app calls with contact-specific ring tunes.

## Prototype features

- Familiar searchable contacts and a contact detail screen.
- Separate standard-call and music-ring actions.
- A music library grouped into recorded artists, independent artists, and archived sounds.
- A dedicated searchable catalogue and four persistent active-track slots for quick call-time selection.
- Link a library item to a contact as their default music ring, or choose any active track when starting a music call.
- A ringtone studio screen for assembling a simple sample-based ringtone concept.
- Persistent local storage for ring choices, custom mix arrangements, and manually added contacts.
- Optional device-contact import with an explicit permission prompt.

The screens currently use local sample data. Calls, audio playback, contact permissions, accounts, uploads, cloud storage, advertising, and payouts are not connected yet. A music ring is intended for calls between TuneMe users; it cannot change the ringtone for ordinary cellular calls.

## Run locally

Install Node.js, then run:

```sh
npm install
npm start
```

Open the project with Expo Go or use the Android/iOS simulator. Building for iOS requires macOS locally; Expo's cloud build service is another option.
