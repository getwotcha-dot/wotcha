# Wotcha

Find mates, not dates. A small, invite-only test version for people aged 18 or over.

- `src/` is the app. `static/` holds fonts, pictures and the icon.
- `supabase/` is the database, its rules, and the server function for joining, password resets and deleting accounts.
- `android/` wraps the app for Android.
- `test/` runs the whole thing on one machine, with a stand-in for Supabase.

| Do this | Run |
| --- | --- |
| Build the app | `npm ci`, then `npm run build` |
| Test the database rules | `npm test` |
| Make the website | Push to `main`. GitHub Pages does the rest |
| Make the Android files | Actions, Android app, Run workflow |

The Supabase key in `build.mjs` is the publishable one. It's meant to be public, and it only opens what the database rules allow. Never put a secret key in this repository.

`app.wotcha.friends` is the Android app ID. It can't be changed after the first upload to Google Play.

Before strangers can join, Wotcha needs a real 18+ check, the Online Safety Act paperwork, someone reading reports every day, and a security check by a professional.

Icons are from Phosphor (MIT licence). Fonts are Gabarito and Onest (SIL Open Font License).
