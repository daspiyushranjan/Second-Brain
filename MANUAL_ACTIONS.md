# SECOND BRAIN - MANUAL SETUP ACTIONS GUIDE (LOOP 5)

This guide walks you through the exact steps needed to connect **real email (Resend)** and **real calendar (Google Calendar)** to Second Brain. 

> **Important Note:** You do **not** need to do these immediately for the app to function. By default, Second Brain runs in **Simulation Mode** (mock providers), allowing full development and testing without any external accounts or billing.
>
> When you are ready to send and receive real emails and create real Google Calendar events, follow these simple numbered steps.

---

## Part 1: Real Email Integration (Resend)

We chose **Resend** because it is the simplest modern email service for beginners:
- Free tier includes **3,000 emails per month**.
- Only takes ~2 minutes to generate an API key.
- Webhook setup requires only copy-pasting a URL from your Second Brain dashboard.

### Step 1.1: Create a Free Resend Account
1. Open your browser and go to: [https://resend.com/signup](https://resend.com/signup)
2. Sign up with your email or GitHub account.

### Step 1.2: Generate an API Key
1. Once logged into your Resend dashboard, click **API Keys** in the left sidebar.
2. Click **Create API Key**.
3. Name it: `Second Brain Development`.
4. Permissions: Leave as **Full Access**.
5. Click **Add**.
6. Copy the generated key (it starts with `re_...`). **Save it somewhere safe**; it is only displayed once!

### Step 1.3: Configure Inbound Webhook (Optional - for real inbound email)
1. In the Resend sidebar, go to **Webhooks**.
2. Click **Add Webhook**.
3. In **Endpoint URL**, enter your public Second Brain webhook URL:
   - For local development with a tunnel (e.g. ngrok or Cloudflare Tunnel): `https://<your-tunnel-subdomain>/api/webhooks/email`
   - For production: `https://your-domain.com/api/webhooks/email`
4. In **Events**, check `email.received` (or all events).
5. Copy the **Signing Secret** provided by Resend.

### Step 1.4: Update Your `.env` File
In your `.env` file in the project root, update the following keys:
```bash
EMAIL_INTEGRATION_PROVIDER="resend"
EMAIL_API_KEY="re_your_api_key_here"
EMAIL_FROM="events@yourdomain.com" # or "onboarding@resend.dev" for free test domain
EMAIL_WEBHOOK_SECRET="your_webhook_secret_here"
```

---

## Part 2: Real Google Calendar Integration (OAuth 2.0)

We use **Google Calendar API v3** with OAuth 2.0 so you can connect your personal or organization Google Calendar directly from the Second Brain UI with a single click.

### Step 2.1: Open Google Cloud Console
1. Go to: [https://console.cloud.google.com](https://console.cloud.google.com)
2. Log in with the Google account that owns the calendar you want to sync.
3. At the top left, click the project dropdown and click **New Project**.
4. Name the project `Second Brain Event Operations` and click **Create**.
5. Make sure your new project is selected in the top bar.

### Step 2.2: Enable the Google Calendar API
1. In the search bar at the top, type `Google Calendar API`.
2. Click **Google Calendar API** from Marketplace results.
3. Click the blue **Enable** button.

### Step 2.3: Configure the OAuth Consent Screen
1. In the left navigation menu, go to **APIs & Services** > **OAuth consent screen**.
2. Select **External** (or **Internal** if using Google Workspace) and click **Create**.
3. Fill in the required fields:
   - **App name**: `Second Brain Operations`
   - **User support email**: Your email address
   - **Developer contact information**: Your email address
4. Click **Save and Continue**.
5. Under **Scopes**, click **Add or Remove Scopes**:
   - Filter or search for `calendar.events`.
   - Select `https://www.googleapis.com/auth/calendar.events` (View and edit events on all your calendars).
   - Click **Update**, then click **Save and Continue**.
6. Under **Test Users** (since the app is in testing mode):
   - Click **Add Users**.
   - Enter your own Google email address (the one you will sign into during testing).
   - Click **Save and Continue**.

### Step 2.4: Create OAuth 2.0 Client Credentials
1. In the left navigation menu, go to **APIs & Services** > **Credentials**.
2. At the top, click **+ Create Credentials** > **OAuth client ID**.
3. Application type: Select **Web application**.
4. Name: `Second Brain Web Client`.
5. Under **Authorized redirect URIs**, click **+ Add URI**:
   - For local development: `http://localhost:3000/api/integrations/calendar/callback`
   - For production: `https://your-domain.com/api/integrations/calendar/callback`
6. Click **Create**.
7. A dialog will show your **Client ID** and **Client Secret**. Copy both values!

### Step 2.5: Update Your `.env` File
In your `.env` file in the project root, update the following keys:
```bash
CALENDAR_INTEGRATION_PROVIDER="google"
CALENDAR_CLIENT_ID="your_client_id.apps.googleusercontent.com"
CALENDAR_CLIENT_SECRET="your_client_secret"
CALENDAR_REDIRECT_URI="http://localhost:3000/api/integrations/calendar/callback"
```

### Step 2.6: Connect Calendar from the UI
1. Restart your local server (`npm run dev`) so the new `.env` values are loaded.
2. In Second Brain, navigate to **Integrations & Settings** (`/integrations`).
3. Under the **Google Calendar API v3** card, click **Connect Google Calendar**.
4. Google's consent screen will appear. Select your account and grant calendar permission.
5. You will automatically be redirected back to Second Brain with a confirmation banner:
   *"Google Calendar successfully connected! OAuth tokens were verified and stored."*

---

## Part 3: Testing Your Real Integrations

### Testing Real Email Dispatch:
1. In `/integrations`, click **Test Email Dispatch** on the email connector card.
2. Enter your personal recipient email address and click **Send Test Email**.
3. Check your inbox to confirm arrival.

### Testing Inbound Email Triage:
- Send an email to your verified Resend domain address (or use a test webhook runner).
- The incoming email will automatically appear in `/inbox` and trigger the multi-agent triage workflow!

### Testing Calendar Event Creation:
1. When the Planning Agent breaks down an approved event milestone or task with a deadline:
2. Approving the plan in `/agents` automatically instructs the Execution Agent to schedule the event on your Google Calendar.
3. The Verification Agent independently verifies the event ID on Google's servers and logs the verified evidence in `/activity`.
