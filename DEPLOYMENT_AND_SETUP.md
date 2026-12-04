# Basaliza Hub - Deployment, Firebase & Netlify Setup Guide

This guide provides step-by-step instructions for setting up **Basaliza Hub** with **Firebase Authentication**, **Cloud Firestore**, **Firebase Cloud Functions**, and deploying to a free subdomain on **Netlify**.

---

## 1. Firebase Project Setup

1. Go to the [Firebase Console](https://console.firebase.google.com/).
2. Click **Add project** and follow the prompts to create your Basaliza Hub Firebase project.
3. Register your web app in project settings to obtain your Firebase configuration keys (`apiKey`, `authDomain`, `projectId`, etc.).

---

## 2. Enable Firebase Authentication (Email/Password)

1. In the Firebase Console, navigate to **Build > Authentication**.
2. Click **Get started** and select the **Sign-in method** tab.
3. Enable **Email/Password**.
4. **Authorized Domains**: Go to **Authentication > Settings > Authorized domains** and add:
   - `localhost`
   - Your Netlify site domain (e.g., `your-hub.netlify.app`)
   - Your custom domain (if applicable)

---

## 3. Set Up Cloud Firestore

1. In the Firebase Console, go to **Build > Firestore Database**.
2. Click **Create database** and select your preferred Cloud region.
3. Set up security rules (`firestore.rules`) to enforce that only authenticated administrators with `admin: true` custom claims can manage members, while members can read and update their own profile and activation status (`ACTIVATED`).

---

## 4. Deploy Firebase Cloud Functions

Basaliza Hub's backend functions handle secure member invitation link generation via the Firebase Admin SDK:

1. Install Firebase CLI:
   ```bash
   npm install -g firebase-tools
   firebase login
   ```
2. Initialize and deploy functions:
   ```bash
   firebase init functions
   npm install
   firebase deploy --only functions
   ```

---

## 5. Environment Variables

Define the following environment variables in your `.env` file for local development and in your Netlify site settings for production:

```env
VITE_FIREBASE_API_KEY=your_firebase_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project_id.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project_id.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id
```

---

## 6. Hosting on Firebase Hosting (`*.web.app`)

Basaliza Hub is pre-configured for Firebase Hosting via `firebase.json`, `.firebaserc`, and `firestore.indexes.json` so it can be published directly to `https://<your-project-id>.web.app`:

1. **Install Firebase CLI & Sign In**:
   ```bash
   npm install -g firebase-tools
   firebase login
   ```
2. **Select Your Firebase Project**:
   ```bash
   firebase use --add
   ```
   (Choose your Firebase project ID; `.firebaserc` defaults to `basalizahub`.)
3. **Add Your `.web.app` Domain to Firebase Auth**:
   - In **Authentication > Settings > Authorized domains**, ensure `<your-project-id>.web.app` and `<your-project-id>.firebaseapp.com` are listed.
4. **Build & Deploy to `.web.app`**:
   ```bash
   npm run deploy:hosting
   ```
   Or build and deploy Hosting, Firestore Rules, and Cloud Functions together:
   ```bash
   npm run deploy:firebase
   ```
   Your app will be live at `https://<your-project-id>.web.app` with SPA routing (`** -> /index.html`), clean URLs, and PWA cache headers.

---

## 7. In-App External Email Relay (Optional Server Configuration)

Members can compose and send emails to external email addresses from the **Mailbox** tab.
- **Direct In-App Delivery**: Configure `RESEND_API_KEY` (works on both Express `server.ts` and Firebase Cloud Function `sendExternalEmail` mapped to `/api/send-email`) or standard `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` environment variables.
- **No Secrets Fallback**: Without server email secrets configured, sent external emails are logged in the member's Sent folder with one-click **Open in Gmail** and **Open in Email App** links.

---

## 8. Alternative Free Hosting (Netlify)

Netlify also provides free subdomains (`*.netlify.app`):

1. **Build the Application**:
   ```bash
   npm run build
   ```
2. **Deploy**:
   - Drag and drop your `dist` folder into [Netlify Drop](https://app.netlify.com/drop) or connect your GitHub repository.

