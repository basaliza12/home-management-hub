# Basaliza Hub

A household operations workspace for managing room-by-room **Household Requests** and **Bills & Utilities** (recurring rules, due-date calendar, and monthly payment summaries).

## Free Deployment (No Billing / No Credit Card Required)

Basaliza Hub is built as a 100% static React + Vite single-page application. All household data is stored locally in your browser (`localStorage`) with built-in JSON backup/restore and CSV exports—no paid servers, databases, or API keys are required.

### Option 1: Google AI Studio Starter Tier
1. Click **Share** or **Deploy** in Google AI Studio.
2. If the free **Starter Tier** option is available on your account, select it to publish directly without linking a billing account.

### Option 2: GitHub + Netlify or Vercel (100% Free Forever)
1. Export or push this repository to a **GitHub** repository.
2. Sign in with GitHub on **Netlify** (`app.netlify.com`) or **Vercel** (`vercel.com`)—neither requires a credit card for free static hosting.
3. Import your repository. Both `netlify.toml` and `vercel.json` are already configured (`npm run build` → `dist`).
4. Click **Deploy**.
5. **Continuous Updates**: Every time you push new commits to GitHub (or export updated files from AI Studio to your GitHub repo), Netlify/Vercel automatically rebuilds and publishes the update.

## Local Development
```bash
npm install
npm run dev
```
