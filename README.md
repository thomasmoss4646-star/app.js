# ChooneRing

ChooneRing is an Expo/React Native mobile app for sharing tracks, ringing another registered user's phone, and rating indie music.

## Features

- Phone-number onboarding and terms consent
- Searchable and category-filtered track library
- Audio previews
- Normal ringtone calls and 1-5 promo grading calls
- Real-time incoming-call notifications through Supabase
- Indie artist leaderboard
- Free MP3/WAV uploads

## Run locally

1. Install Node.js 20 or newer.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env` and add your Supabase project URL and anonymous key.
4. Apply `supabase/schema.sql` in the Supabase SQL editor.
5. Create a public `audio-files` storage bucket in Supabase.
6. Start Expo:

   ```bash
   npm start
   ```

Scan the QR code with Expo Go, or press `a` or `i` to use an Android or iOS emulator.

## Supabase configuration

The schema creates `users`, `tracks`, `purchases`, and `calls`, plus the `increment_plays` and `rate_track` RPC functions.

Purchases are represented locally through the `purchases` table. Connect the unlock button to a payment provider before accepting real payments.
