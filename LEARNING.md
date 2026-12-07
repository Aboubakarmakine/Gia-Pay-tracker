# Learning roadmap: Gig Pay Tracker

Goal: add each building block of a real system to this app, and understand
the logic behind each one well enough to use it in future projects.

For every step: (1) learn the idea, (2) draw how it connects, (3) build it,
(4) explain it back in your own words.

## Where we are now (done)
- Frontend: `public/index.html` (structure), `style.css` (look), `app.js` (logic)
- Business logic in the browser: tax engine, budgets, insights, goals, reports
- Storage: localStorage (one browser, one device)
- Hosting: Firebase Hosting (`firebase deploy`)
- Version control: GitHub (`git pull`, `git push`)
- Integrations: Apple Card CSV import, iPhone Shortcuts link (`#add&amount=..&merchant=..`)

## Step 1: Authentication (login)
- Idea: how an app proves who you are. Passwords vs "Sign in with Google", tokens, sessions.
- Build: Firebase Authentication with Google sign-in.
- You'll understand: why apps never store your password, what a user ID is.

## Step 2: Cloud database
- Idea: data lives on a server so every device sees the same thing.
  Tables vs documents, reads and writes, security rules (who can see what).
- Build: move shifts, spending, budgets and goals from localStorage to Firestore.
- You'll understand: data modeling, why security rules matter, sync and offline.

## Step 3: Backend (server code)
- Idea: some code must run on a server, not in the browser (secrets, other companies' APIs).
- Build: Firebase Cloud Functions. Let the iPhone Shortcut send purchases straight
  to your database without opening Safari (an API endpoint).
- You'll understand: client vs server, APIs, requests and responses, API keys.

## Step 4: Bank connection
- Idea: third-party integrations and webhooks (a service calls your server when something happens).
- Build: Plaid (free trial, up to 10 accounts) through a Cloud Function.
- You'll understand: OAuth-style account linking, webhooks, handling money data safely.

## Step 5: Notifications and scheduled jobs
- Idea: work that runs on a timer or event, not when someone opens the page.
- Build: weekly summary email, budget alerts, quarterly tax reminders.
- You'll understand: cron jobs, queues, background work.

## Step 6: Make it an app on your phone
- Idea: Progressive Web Apps (installable websites, offline support).
- Build: manifest + service worker, home-screen icon.

## Step 7: System design review
- Draw the whole system, then ask: what breaks with 10,000 users?
  Caching, scaling, costs, monitoring, backups.

## How to continue
Open the chat where we built this, or start a new one and say:
"Continue the Gig Pay Tracker learning roadmap, next step is Step 1."
