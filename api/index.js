// The Vercel build compiles this same Express application for Cloud Run.
import { createApp } from '../dist/server/app.js';

const cloudSettings = ['GOOGLE_CLOUD_PROJECT', 'GCS_BUCKET', 'FIREBASE_WEB_API_KEY', 'FIREBASE_AUTH_DOMAIN', 'FIREBASE_SERVICE_ACCOUNT_JSON', 'GEMINI_API_KEY'];
const demo = process.env.APP_MODE === 'demo' ||
  (!process.env.APP_MODE && cloudSettings.every(key => !process.env[key]));
export default createApp(demo);
