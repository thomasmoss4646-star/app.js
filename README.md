# ChooneRing

ChooneRing lets people share music, ring other app users with a track, rate indie songs, and upload free tracks.

## Open it on your phone

1. Install **Node.js 20+** on your computer and **Expo Go** on your phone.
2. Create a free Supabase project at [supabase.com](https://supabase.com). In its **SQL Editor**, paste and run `supabase/schema.sql`. This creates the app's tables and audio bucket.
3. In the project folder, copy `.env.example` to `.env` and replace the placeholders with your Supabase **Project URL** and **anon/public key**. Find both under **Project Settings → API Keys** in Supabase.
4. In a terminal in the project folder, run:

   ```bash
   npm install
   npm start
   ```

5. Scan the QR code with Expo Go (Android) or your iPhone Camera app. Keep your computer and phone on the same Wi-Fi network.

For a fresh checkout, first download the repository from GitHub and open a terminal in the downloaded `app.js` folder. If scanning does not connect, run `npx expo start --tunnel`.

## Important

- Both people must register in ChooneRing. Incoming rings arrive while the receiver app is open; this prototype does not place cellular calls or provide background push notifications.
- Track unlocks are recorded in the database but are **not real payments**. Connect a payment provider before charging users.
- You own and control the code in your GitHub repository, subject to any third-party components and applicable law. This repository has no `LICENSE` file, so others do not automatically receive permission to reuse or redistribute it. Expo, React Native, Supabase, and other dependencies have their own licenses.
