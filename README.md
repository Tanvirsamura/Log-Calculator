# Log Calculator

Production-oriented React/Vite application for log measurement, dealer management, daily sheets, PDF reports, offline use, Firebase synchronization, and JSON backup/restore.

## Project structure

```text
src/
  App.jsx                  Application routes and pages
  context/AppContext.jsx   Authentication, local state, Firestore sync
  data/db.js               Dexie IndexedDB schema
  firebase.js              Firebase initialization
  services/
    backupService.js       Backup creation and validation
    pdfService.js          jsPDF report generation
  utils/calculation.js     Custom log calculation and normalization
public/                    PWA icons
firestore.rules            Firebase ownership/security rules
```

## Setup

1. Install Node.js 20 or newer.
2. Install dependencies:
   ```powershell
   npm install
   ```
3. Copy `.env.example` to `.env`.
4. Add Firebase Web configuration values.
5. Start locally:
   ```powershell
   npm run dev
   ```

## Firebase configuration

1. Create a Firebase project.
2. Add a Web app and copy its configuration into `.env`.
3. Enable **Email/Password** under Authentication > Sign-in method.
4. Create a Firestore database.
5. Deploy `firestore.rules`:
   ```powershell
   firebase deploy --only firestore:rules
   ```
   Install Firebase CLI with `npm install -g firebase-tools` first.

Environment variables:

```text
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET
VITE_FIREBASE_MESSAGING_SENDER_ID
VITE_FIREBASE_APP_ID
```

Do not place service-account credentials in frontend environment variables.

## Data model

```text
users/{uid}
users/{uid}/dealers/{dealerId}
users/{uid}/treeTypes/{treeTypeId}
users/{uid}/records/{recordId}
```

The Firestore rules only allow the signed-in UID to read or write their own data.

## Calculation formula

```text
rawOutput = (girth * girth * length) / 2304
```

The utility extracts whole feet, rounds the decimal fraction to a percentage, maps that percentage to the custom inch table, and normalizes 12 inches into one foot.

## Offline behavior

- Calculation and management records are saved in IndexedDB first.
- Unsynchronized writes are queued in the `pending` table.
- On reconnection, pending writes are synchronized to Firestore.
- Firestore persistence is enabled where supported.
- PWA service-worker precaching makes the shell available after initial installation.

## Backup and restore

- **Create Full Backup** downloads every local dealer, tree type, and calculation for the signed-in UID.
- Restore validates JSON structure, app name, version, IDs, sheets, and log references.
- **Merge** adds records absent from the current account and does not overwrite matching IDs.
- **Replace** requires confirmation and replaces all current local records for the signed-in UID.
- Uploaded backup `userId` values are ignored; the authenticated UID is always used.

## PDF reports

Individual sheet and complete daily PDF reports are generated locally with jsPDF and jsPDF-AutoTable. Bengali glyph rendering may require registering an appropriate Unicode TTF in jsPDF for the target deployment.

## Production build

```powershell
npm run build
npm run preview
```

## Vercel deployment

1. Push the project to a Git repository.
2. Import it into Vercel.
3. Set the `VITE_FIREBASE_*` environment variables in Project Settings.
4. Deploy.
5. Add the Vercel domain as an authorized Firebase Authentication domain.
